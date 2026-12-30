/**
 * Core library module: theme.js. Exports: THEME_STORAGE_KEY, USER_THEME_STORAGE_PREFIX, normalizeTheme, getSystemTheme, resolvePreferredTheme, applyThemeToDocument.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
export const THEME_STORAGE_KEY = 'kord_theme_preference';
export const USER_THEME_STORAGE_PREFIX = 'kord_theme_preference:';

const VALID_THEMES = new Set(['light', 'dark']);

/** @type {'light' | 'dark'} */
let currentTheme = 'light';
/** @type {'system' | 'manual' | 'account'} */
let currentSource = 'system';
let mediaBound = false;

/**
 * @param {unknown} value
 * @returns {'light' | 'dark' | null}
 */
export function normalizeTheme(value) {
  return value === 'light' || value === 'dark' ? value : null;
}

/** @param {string} key */
function safeStorageGet(key) {
  try {
    return typeof window !== 'undefined' && window.localStorage
      ? window.localStorage.getItem(key)
      : null;
  } catch {
    return null;
  }
}

/**
 * @param {string} key
 * @param {string} value
 */
function safeStorageSet(key, value) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage quota/security errors
  }
}

export function getSystemTheme() {
  try {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
  } catch {
    // Fallback to light in non-browser/test contexts
  }
  return 'light';
}

/**
 * Resolve initial theme precedence:
 * 1. Explicit manual browser choice (`kord_theme_preference`)
 * 2. Signed-in user profile metadata preference (when supplied and no manual override yet)
 * 3. Per-user cached preference
 * 4. OS `prefers-color-scheme`
 * @param {{ user?: { id?: string | null; themePreference?: string | null } | null }} [opts]
 * @returns {{ theme: 'light' | 'dark'; source: 'system' | 'manual' | 'account' }}
 */
export function resolvePreferredTheme({ user = null } = {}) {
  const globalSaved = normalizeTheme(safeStorageGet(THEME_STORAGE_KEY));
  if (globalSaved) {
    return { theme: globalSaved, source: 'manual' };
  }

  const profilePref = normalizeTheme(user?.themePreference);
  if (profilePref) {
    return { theme: profilePref, source: 'account' };
  }

  if (user?.id) {
    const userSaved = normalizeTheme(safeStorageGet(`${USER_THEME_STORAGE_PREFIX}${user.id}`));
    if (userSaved) {
      return { theme: userSaved, source: 'account' };
    }
  }

  return { theme: getSystemTheme(), source: 'system' };
}

/**
 * Applies theme immediately to <html>, <meta name="theme-color">, and active toggle buttons.
 * @param {'light' | 'dark'} theme
 */
export function applyThemeToDocument(theme) {
  const resolved = normalizeTheme(theme) || 'light';
  currentTheme = resolved;

  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    if (root) {
      root.dataset.theme = resolved;
      root.classList?.toggle('dark', resolved === 'dark');
      if (root.style) {
        root.style.colorScheme = resolved;
      }
    }

    const themeMeta = document.querySelector?.('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', resolved === 'dark' ? '#0b1120' : '#f8fafc');
    }

    document.querySelectorAll?.('[data-theme-toggle]')?.forEach((node) => {
      const btn = /** @type {HTMLElement} */ (node);
      const nextLabel = resolved === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
      btn.setAttribute('aria-pressed', resolved === 'dark' ? 'true' : 'false');
      btn.setAttribute('aria-label', nextLabel);
      btn.setAttribute('title', nextLabel);
      btn.dataset.currentTheme = resolved;
    });
  }

  return resolved;
}

function ensureSystemMediaListener() {
  if (mediaBound) return;
  try {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      /** @param {MediaQueryListEvent} ev */
      const handler = (ev) => {
        if (currentSource === 'system' && !normalizeTheme(safeStorageGet(THEME_STORAGE_KEY))) {
          applyThemeToDocument(ev.matches ? 'dark' : 'light');
        }
      };
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', handler);
      } else if (typeof mq.addListener === 'function') {
        mq.addListener(handler);
      }
      mediaBound = true;
    }
  } catch {
    // Ignore in environments without matchMedia listener support
  }
}

/**
 * Initialize theme on app startup.
 * @param {{ user?: { id?: string | null; themePreference?: string | null } | null }} [opts]
 */
export function initTheme(opts = {}) {
  const resolved = resolvePreferredTheme(opts);
  currentSource = resolved.source;
  ensureSystemMediaListener();
  return applyThemeToDocument(resolved.theme);
}

/**
 * Persist explicit user theme choice locally and optionally update authenticated user metadata.
 * @param {'light' | 'dark'} nextTheme
 * @param {{ userId?: string | null; persistAccount?: ((theme: 'light' | 'dark') => Promise<unknown>) | null }} [opts]
 */
export function setTheme(nextTheme, { userId = null, persistAccount = null } = {}) {
  if (!VALID_THEMES.has(nextTheme)) {
    throw new Error('Theme must be "light" or "dark".');
  }
  currentSource = 'manual';
  safeStorageSet(THEME_STORAGE_KEY, nextTheme);
  if (userId) {
    safeStorageSet(`${USER_THEME_STORAGE_PREFIX}${userId}`, nextTheme);
  }
  const applied = applyThemeToDocument(nextTheme);
  if (typeof persistAccount === 'function') {
    Promise.resolve()
      .then(() => persistAccount(applied))
      .catch(() => {
        // Local persistence already succeeded; avoid breaking theme interaction if network is offline
      });
  }
  return applied;
}

/**
 * Toggle between light and dark theme immediately.
 * @param {{ userId?: string | null; persistAccount?: ((theme: 'light' | 'dark') => Promise<unknown>) | null }} [opts]
 */
export function toggleTheme(opts = {}) {
  const next = getTheme() === 'dark' ? 'light' : 'dark';
  return setTheme(next, opts);
}

/**
 * Synchronize theme with authenticated user profile preference on login / reload.
 * Preserves an existing manual selection if already saved by the user, or restores profile preference
 * when browser storage has no manual override yet (e.g. new device or cleared browser state).
 * @param {{ id?: string | null; themePreference?: string | null } | null} user
 * @param {{ persistAccount?: ((theme: 'light' | 'dark') => Promise<unknown>) | null }} [opts]
 */
export function syncUserThemePreference(user, { persistAccount = null } = {}) {
  if (!user) {
    const resolved = resolvePreferredTheme({ user: null });
    currentSource = resolved.source;
    return applyThemeToDocument(resolved.theme);
  }

  const manualGlobal = normalizeTheme(safeStorageGet(THEME_STORAGE_KEY));
  const profilePref = normalizeTheme(user.themePreference);

  if (profilePref && !manualGlobal) {
    currentSource = 'account';
    safeStorageSet(THEME_STORAGE_KEY, profilePref);
    if (user.id) {
      safeStorageSet(`${USER_THEME_STORAGE_PREFIX}${user.id}`, profilePref);
    }
    return applyThemeToDocument(profilePref);
  }

  if (manualGlobal) {
    currentSource = 'manual';
    if (user.id) {
      safeStorageSet(`${USER_THEME_STORAGE_PREFIX}${user.id}`, manualGlobal);
    }
    if (profilePref !== manualGlobal && typeof persistAccount === 'function') {
      Promise.resolve()
        .then(() => persistAccount(manualGlobal))
        .catch(() => {});
    }
    return applyThemeToDocument(manualGlobal);
  }

  const resolved = resolvePreferredTheme({ user });
  currentSource = resolved.source;
  return applyThemeToDocument(resolved.theme);
}

export function getTheme() {
  if (typeof document !== 'undefined') {
    const attr = normalizeTheme(document.documentElement?.dataset?.theme);
    if (attr) return attr;
  }
  return currentTheme;
}

export function getThemeSource() {
  return currentSource;
}
