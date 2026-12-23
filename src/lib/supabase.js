import { createClient } from '@supabase/supabase-js';

/**
 * @param {{ env?: Record<string, unknown> }} [opts]
 */
export function resolveSupabaseRuntimeConfig({
  env = import.meta.env || {},
} = {}) {
  const supabaseUrl = String(env?.VITE_SUPABASE_URL || '').trim();
  const supabaseAnonKey = String(env?.VITE_SUPABASE_ANON_KEY || '').trim();
  const hasSupabaseEnv = Boolean(supabaseUrl && supabaseAnonKey);
  const isProdBuild = Boolean(env?.PROD);

  const supabaseConfigError = hasSupabaseEnv
    ? null
    : isProdBuild
      ? 'Supabase configuration is required in production. Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY before deploying.'
      : 'Supabase configuration is required. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your environment.';

  return {
    supabaseUrl,
    supabaseAnonKey,
    hasSupabaseEnv,
    isProdBuild,
    supabaseConfigError,
  };
}

const runtimeConfig = resolveSupabaseRuntimeConfig();

export const hasSupabaseEnv = runtimeConfig.hasSupabaseEnv;
export const isProdBuild = runtimeConfig.isProdBuild;
export const supabaseConfigError = runtimeConfig.supabaseConfigError;

const APPROVED_LOCAL_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];

const APPROVED_AISTUDIO_ORIGINS = [
  'https://ais-dev-4bmcxts2gpl7n5lowmiyw3-371147082506.europe-west2.run.app',
  'https://ais-pre-4bmcxts2gpl7n5lowmiyw3-371147082506.europe-west2.run.app',
  'https://ais-dev-hndjp6s5npt4acl3a62e54-564723309739.europe-west2.run.app',
  'https://ais-pre-hndjp6s5npt4acl3a62e54-564723309739.europe-west2.run.app',
];

const DEFAULT_PRODUCTION_ORIGIN = 'https://kord-lcec.vercel.app';

const APPROVED_AUTH_CALLBACK_PATHS = new Set(['/reset-password', '/auth/callback']);

/** @param {unknown} rawOrigin */
export function normalizeApprovedOrigin(rawOrigin) {
  const value = String(rawOrigin || '').trim();
  if (!value) return null;
  try {
    const parsed = new URL(value);
    if (parsed.username || parsed.password) return null;
    if (parsed.pathname && parsed.pathname !== '/') return null;
    if (parsed.search || parsed.hash) return null;

    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    const isHttps = parsed.protocol === 'https:';
    if (!isHttps && !isLocalHttp) return null;

    return parsed.origin;
  } catch {
    return null;
  }
}

/** @param {{ env?: Record<string, unknown> }} [opts] */
export function getAllowedAuthOrigins({ env = import.meta.env || {} } = {}) {
  const allowed = new Set([
    ...APPROVED_LOCAL_ORIGINS,
    ...APPROVED_AISTUDIO_ORIGINS,
    DEFAULT_PRODUCTION_ORIGIN,
  ]);
  const nodeEnv = typeof globalThis !== 'undefined' ? globalThis.process?.env : undefined;
  const configuredSiteUrl = normalizeApprovedOrigin(
    env?.VITE_SITE_URL || nodeEnv?.VITE_SITE_URL || ''
  );
  if (configuredSiteUrl) {
    allowed.add(configuredSiteUrl);
  }
  return allowed;
}

/**
 * @param {string} targetPath
 * @param {{ env?: Record<string, unknown>; currentOrigin?: string }} [opts]
 */
export function resolveAuthRedirectUrl(
  targetPath,
  { env = import.meta.env || {}, currentOrigin } = {}
) {
  const cleanPath = String(targetPath || '').trim();
  if (!APPROVED_AUTH_CALLBACK_PATHS.has(cleanPath)) {
    throw new Error('Unsupported authentication redirect path.');
  }

  const devOrigins = new Set([...APPROVED_LOCAL_ORIGINS, ...APPROVED_AISTUDIO_ORIGINS]);
  const allowedOrigins = getAllowedAuthOrigins({ env });
  const nodeEnv = typeof globalThis !== 'undefined' ? globalThis.process?.env : undefined;
  const configuredProdOrigin = normalizeApprovedOrigin(
    env?.VITE_SITE_URL || nodeEnv?.VITE_SITE_URL || ''
  );

  const rawCurrentOrigin =
    currentOrigin !== undefined
      ? currentOrigin
      : typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : '';
  const normalizedCurrentOrigin = normalizeApprovedOrigin(rawCurrentOrigin);

  let resolvedOrigin;
  if (normalizedCurrentOrigin && devOrigins.has(normalizedCurrentOrigin)) {
    resolvedOrigin = normalizedCurrentOrigin;
  } else if (configuredProdOrigin) {
    resolvedOrigin = configuredProdOrigin;
  } else if (normalizedCurrentOrigin && allowedOrigins.has(normalizedCurrentOrigin)) {
    resolvedOrigin = normalizedCurrentOrigin;
  } else if (env?.PROD) {
    resolvedOrigin = DEFAULT_PRODUCTION_ORIGIN;
  } else {
    resolvedOrigin = 'http://localhost:3000';
  }

  return `${resolvedOrigin}${cleanPath}`;
}

/**
 * Auth storage (session-persistence fix, 2026-12-23):
 * - Session tokens AND PKCE code-verifier entries live in
 *   localStorage, so sign-in survives closing the tab or the whole
 *   browser and is shared across tabs of the same browser. This is
 *   the supabase-js default and the behaviour users expect.
 *   Previously tokens lived in per-tab sessionStorage: every new
 *   tab and every browser restart silently signed the user out,
 *   in every browser, by design. Auth logs confirmed the symptom
 *   (repeated logins, healthy token refresh) rather than a refresh
 *   or revocation failure.
 * - Storage key is versioned (`kord-auth-v2`): tabs still running
 *   the pre-persistence bundle share the old `kord-auth` storage
 *   key AND BroadcastChannel, so an old tab whose per-tab session
 *   dies broadcasts SIGNED_OUT into new tabs and can overwrite /
 *   revoke the fresh session — "session ended" right after a
 *   successful sign-in. The v2 key isolates new tabs from old
 *   ones. The old session is deliberately NOT migrated (sharing
 *   its refresh-token family with old tabs is the bug); users
 *   sign in once more. PKCE verifiers are migrated so in-flight
 *   reset/OAuth links keep working. Sign-out removes v2 and
 *   legacy keys from both stores.
 * - Trade-off, accepted: a persisted refresh token is readable by
 *   any script running on the origin, so XSS would have a longer
 *   window than with per-tab storage. Mitigations already live:
 *   strict CSP, safeHref allowlist, sandboxed video iframes, admin
 *   MFA/AAL2. Explicit sign-out still revokes locally at once.
 * - Private mode: if localStorage throws, fall back to
 *   sessionStorage so same-tab flows still work (session then ends
 *   with the tab, as browsers intend for private windows).
 *
 * @param {{ persistentStore?: Storage | null; legacyStore?: Storage | null }} [opts]
 * @returns {Storage | undefined}
 */
export function createAuthStorage({ persistentStore, legacyStore } = {}) {
  const persistent =
    persistentStore !== undefined
      ? persistentStore
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
  const legacy =
    legacyStore !== undefined
      ? legacyStore
      : typeof window !== 'undefined'
        ? window.sessionStorage
        : null;
  if (!persistent && !legacy) return undefined;
  if (!persistent || !legacy || persistent === legacy) {
    return /** @type {Storage} */ (persistent || legacy);
  }
  /** Pre-v2 key for a v2 key, e.g. kord-auth-v2-code-verifier -> kord-auth-code-verifier. @param {string} key */
  const legacyKeyFor = (key) =>
    key.startsWith('kord-auth-v2') ? `kord-auth${key.slice('kord-auth-v2'.length)}` : null;
  /** @param {string} key */
  const removeEverywhere = (key) => {
    const legacyKey = legacyKeyFor(key);
    for (const store of [persistent, legacy]) {
      for (const k of legacyKey ? [key, legacyKey] : [key]) {
        try {
          store.removeItem(k);
        } catch {
          // Storage unavailable (private mode); nothing to remove.
        }
      }
    }
  };
  return /** @type {Storage} */ ({
    get length() {
      return persistent.length;
    },
    clear() {
      for (const store of [persistent, legacy]) {
        try {
          const keys = [];
          for (let i = 0; i < store.length; i += 1) {
            const key = store.key(i);
            if (key && key.startsWith('kord-auth')) keys.push(key);
          }
          keys.forEach((key) => store.removeItem(key));
        } catch {
          // Storage unavailable (private mode); nothing to clear.
        }
      }
    },
    /** @param {string} key */
    getItem(key) {
      try {
        const value = persistent.getItem(key);
        if (value !== null) return value;
      } catch {
        // Fall through to the legacy store below.
      }
      // The v2 session itself is never migrated from the old key:
      // its refresh-token family may still be live in old-bundle
      // tabs, and sharing it is what revokes fresh sign-ins.
      if (key === 'kord-auth-v2') return null;
      const legacyKey = legacyKeyFor(key);
      try {
        const legacyValue =
          legacy.getItem(key) ??
          (legacyKey ? persistent.getItem(legacyKey) ?? legacy.getItem(legacyKey) : null);
        if (legacyValue === null) return null;
        // Migrate PKCE verifiers so in-flight reset/OAuth links
        // keep working; drop legacy copies once moved.
        try {
          persistent.setItem(key, legacyValue);
          if (legacyKey) removeEverywhere(legacyKey);
          legacy.removeItem(key);
        } catch {
          // Private mode: keep serving from the legacy store.
        }
        return legacyValue;
      } catch {
        return null;
      }
    },
    /** @param {number} index */
    key(index) {
      return persistent.key(index);
    },
    /** @param {string} key */
    removeItem(key) {
      removeEverywhere(key);
    },
    /**
     * @param {string} key
     * @param {string} value
     */
    setItem(key, value) {
      try {
        persistent.setItem(key, value);
        // No stale legacy copy may outlive a newer value.
        try {
          legacy.removeItem(key);
          const legacyKey = legacyKeyFor(key);
          if (legacyKey) removeEverywhere(legacyKey);
        } catch {
          // Ignore: getItem prefers the persistent value anyway.
        }
      } catch {
        // localStorage may throw in private mode; fall back to the
        // per-tab store so same-tab flows still work.
        try {
          legacy.setItem(key, value);
        } catch {
          // Both stores unavailable; auth proceeds in-memory.
        }
      }
    },
  });
}

export const supabase = hasSupabaseEnv
  ? createClient(runtimeConfig.supabaseUrl, runtimeConfig.supabaseAnonKey, {
      auth: {
        storage: createAuthStorage(),
        storageKey: 'kord-auth-v2',
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

/**
 * @param {import('../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @returns {import('@supabase/supabase-js').SupabaseClient}
 */
export function requireSupabaseClient(clientOverride = supabase) {
  if (!clientOverride) {
    throw new Error(
      supabaseConfigError ||
        'Supabase configuration is required. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your environment.'
    );
  }
  return /** @type {import('@supabase/supabase-js').SupabaseClient} */ (clientOverride);
}


