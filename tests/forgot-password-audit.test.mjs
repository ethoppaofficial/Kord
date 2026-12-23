import test from 'node:test';
import assert from 'node:assert/strict';

import { createAuthStorage } from '../src/lib/supabase.js';
import { createAuthService } from '../src/lib/repositories/authRepository.js';

/** @typedef {import('../src/types/kord.d.ts').AppSupabaseClient} AppSupabaseClient */

function memoryStore() {
  /** @type {Map<string, string>} */
  const map = new Map();
  return {
    map,
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    /** @param {string} key */
    getItem(key) {
      return map.has(key) ? /** @type {string} */ (map.get(key)) : null;
    },
    /** @param {number} index */
    key(index) {
      return [...map.keys()][index] ?? null;
    },
    /** @param {string} key */
    removeItem(key) {
      map.delete(key);
    },
    /**
     * @param {string} key
     * @param {string} value
     */
    setItem(key, value) {
      map.set(key, String(value));
    },
  };
}

test('auth storage: session persists in localStorage across tabs/restarts', () => {
  const persistentStore = memoryStore();
  const legacyStore = memoryStore();
  const storage = createAuthStorage({
    persistentStore: /** @type {Storage} */ (/** @type {unknown} */ (persistentStore)),
    legacyStore: /** @type {Storage} */ (/** @type {unknown} */ (legacyStore)),
  });
  assert.ok(storage);

  storage.setItem('kord-auth', 'session-json');
  storage.setItem('kord-auth-user', 'user-json');
  storage.setItem('kord-auth-code-verifier', 'legacy-verifier');
  storage.setItem('kord-auth-flow-abc123-code-verifier', 'slot-verifier');

  // Tokens and verifiers alike live in the persistent store, so a
  // new tab or a browser restart keeps the user signed in and an
  // email link opened in a new tab can complete the PKCE exchange.
  assert.equal(persistentStore.map.get('kord-auth'), 'session-json');
  assert.equal(persistentStore.map.get('kord-auth-user'), 'user-json');
  assert.equal(persistentStore.map.get('kord-auth-code-verifier'), 'legacy-verifier');
  assert.equal(
    persistentStore.map.get('kord-auth-flow-abc123-code-verifier'),
    'slot-verifier'
  );
  assert.equal(legacyStore.map.size, 0);

  assert.equal(storage.getItem('kord-auth'), 'session-json');

  // Sign-out removes from both stores: no resurrection.
  legacyStore.map.set('kord-auth', 'stale-session');
  storage.removeItem('kord-auth');
  assert.equal(persistentStore.map.has('kord-auth'), false);
  assert.equal(legacyStore.map.has('kord-auth'), false);
  assert.equal(storage.getItem('kord-auth'), null);
});

test('auth storage: legacy per-tab session migrates on first read', () => {
  const persistentStore = memoryStore();
  const legacyStore = memoryStore();
  legacyStore.map.set('kord-auth', 'old-tab-session');
  const storage = createAuthStorage({
    persistentStore: /** @type {Storage} */ (/** @type {unknown} */ (persistentStore)),
    legacyStore: /** @type {Storage} */ (/** @type {unknown} */ (legacyStore)),
  });
  assert.ok(storage);
  // Deploying persistent storage must not sign anyone out.
  assert.equal(storage.getItem('kord-auth'), 'old-tab-session');
  assert.equal(persistentStore.map.get('kord-auth'), 'old-tab-session');
  assert.equal(legacyStore.map.has('kord-auth'), false);
});

test('auth storage: v2 key isolates new tabs from old-bundle tabs', () => {
  const persistentStore = memoryStore();
  const legacyStore = memoryStore();
  // Old bundle session + verifier under the old key, both stores.
  persistentStore.map.set('kord-auth', 'old-shared-session');
  legacyStore.map.set('kord-auth', 'old-tab-session');
  legacyStore.map.set('kord-auth-code-verifier', 'verifier-1');
  const storage = createAuthStorage({
    persistentStore: /** @type {Storage} */ (/** @type {unknown} */ (persistentStore)),
    legacyStore: /** @type {Storage} */ (/** @type {unknown} */ (legacyStore)),
  });
  assert.ok(storage);
  // Old session is NOT migrated: sharing its refresh-token family
  // with old tabs revokes fresh sign-ins ("session ended").
  assert.equal(storage.getItem('kord-auth-v2'), null);
  // PKCE verifier migrates so in-flight email links still work.
  assert.equal(storage.getItem('kord-auth-v2-code-verifier'), 'verifier-1');
  assert.equal(persistentStore.map.get('kord-auth-v2-code-verifier'), 'verifier-1');
  assert.equal(legacyStore.map.has('kord-auth-code-verifier'), false);
  // Fresh sign-in writes v2 and clears every legacy copy.
  storage.setItem('kord-auth-v2', 'fresh-session');
  assert.equal(persistentStore.map.get('kord-auth-v2'), 'fresh-session');
  assert.equal(persistentStore.map.has('kord-auth'), false);
  assert.equal(legacyStore.map.has('kord-auth'), false);
  // Sign-out clears v2 and legacy everywhere: no resurrection.
  legacyStore.map.set('kord-auth', 'stale');
  storage.removeItem('kord-auth-v2');
  assert.equal(storage.getItem('kord-auth-v2'), null);
  assert.equal(legacyStore.map.has('kord-auth'), false);
});

test('auth storage: write falls back to per-tab store when localStorage throws', () => {
  const legacyStore = memoryStore();
  const throwingStore = {
    ...memoryStore(),
    setItem() {
      throw new Error('QuotaExceededError');
    },
    getItem() {
      return null;
    },
  };
  const storage = createAuthStorage({
    persistentStore: /** @type {Storage} */ (/** @type {unknown} */ (throwingStore)),
    legacyStore: /** @type {Storage} */ (/** @type {unknown} */ (legacyStore)),
  });
  assert.ok(storage);
  storage.setItem('kord-auth', 'session-json');
  assert.equal(legacyStore.map.get('kord-auth'), 'session-json');
  assert.equal(storage.getItem('kord-auth'), 'session-json');
});

/**
 * @param {{ message: string; code?: string } | null} error
 */
function recoverAuthWithError(error) {
  return createAuthService({
    supabaseClient: /** @type {AppSupabaseClient} */ (
      /** @type {unknown} */ ({
        auth: {
          async resetPasswordForEmail() {
            return { data: null, error };
          },
          onAuthStateChange() {
            return { data: { subscription: { unsubscribe() {} } } };
          },
        },
      })
    ),
  });
}

test('recoverPassword maps server errors to safe messages', async () => {
  await assert.rejects(
    () =>
      recoverAuthWithError({
        message: 'captcha verification process failed',
      }).recoverPassword('ada@example.com'),
    /Security verification failed/
  );
  await assert.rejects(
    () =>
      recoverAuthWithError({
        message:
          'For security purposes, you can only request this after 42 seconds.',
      }).recoverPassword('ada@example.com'),
    /wait 42 seconds/
  );
  await assert.rejects(
    () =>
      recoverAuthWithError({
        message: 'email rate limit exceeded',
        code: 'over_email_send_rate_limit',
      }).recoverPassword('ada@example.com'),
    /Too many reset requests/
  );
  // Raw internals never reach the user.
  await assert.rejects(
    () =>
      recoverAuthWithError({
        message: 'pq: connection to auth-db.internal failed',
      }).recoverPassword('ada@example.com'),
    (/** @type {Error} */ err) =>
      /Unable to send reset instructions/.test(err.message) &&
      !/auth-db/.test(err.message)
  );
});

test('recoverPassword stays enumeration-safe for unknown accounts', async () => {
  const res = await recoverAuthWithError({
    message: 'User not found',
  }).recoverPassword('ghost@example.com');
  assert.equal(res.sent, true);
  assert.match(res.note, /If an account exists for that email/);
});

test('updatePassword revokes other sessions and maps errors', async () => {
  /** @type {Array<unknown>} */
  const signOutCalls = [];
  const user = { id: 'u1', email: 'ada@example.com', user_metadata: {} };
  const auth = createAuthService({
    supabaseClient: /** @type {AppSupabaseClient} */ (
      /** @type {unknown} */ ({
        auth: {
          async getSession() {
            return { data: { session: { user } }, error: null };
          },
          async updateUser() {
            return { data: { user }, error: null };
          },
          /** @param {unknown} opts */
          async signOut(opts) {
            signOutCalls.push(opts);
            return { error: null };
          },
          onAuthStateChange() {
            return { data: { subscription: { unsubscribe() {} } } };
          },
        },
        from() {
          return {
            select() {
              return this;
            },
            eq() {
              return this;
            },
            async single() {
              return {
                data: {
                  id: 'u1',
                  email: 'ada@example.com',
                  first_name: 'Ada',
                  full_name: 'Ada Lovelace',
                  role: 'learner',
                  account_status: 'active',
                },
                error: null,
              };
            },
          };
        },
      })
    ),
  });
  const session = await auth.updatePassword('brand-new-password-1');
  assert.equal(session?.user.email, 'ada@example.com');
  assert.deepEqual(signOutCalls, [{ scope: 'others' }]);

  const samePasswordAuth = createAuthService({
    supabaseClient: /** @type {AppSupabaseClient} */ (
      /** @type {unknown} */ ({
        auth: {
          async getSession() {
            return { data: { session: { user } }, error: null };
          },
          async updateUser() {
            return {
              data: null,
              error: {
                message:
                  'New password should be different from the old password.',
              },
            };
          },
          onAuthStateChange() {
            return { data: { subscription: { unsubscribe() {} } } };
          },
        },
      })
    ),
  });
  await assert.rejects(
    () => samePasswordAuth.updatePassword('brand-new-password-1'),
    /different from your current one/
  );
});

test('auth storage: clock-skewed fresh session expiry is corrected, normal session untouched', async () => {
  const { getDetectedClockSkewSeconds } = await import('../src/lib/supabase.js');
  const persistentStore = memoryStore();
  const legacyStore = memoryStore();
  const storage = createAuthStorage({
    persistentStore: /** @type {Storage} */ (/** @type {unknown} */ (persistentStore)),
    legacyStore: /** @type {Storage} */ (/** @type {unknown} */ (legacyStore)),
  });
  assert.ok(storage);
  const nowSeconds = Math.round(Date.now() / 1000);

  // Device clock ~1h ahead: server expires_at (server now + 3600)
  // is already in the device's past. Without correction auth-js
  // refresh-loops until rate-limited, then removes the session —
  // "Your session ended" right after sign-in, every time.
  const skewed = JSON.stringify({
    access_token: 'access',
    refresh_token: 'refresh',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: nowSeconds - 30,
    user: { id: 'u1' },
  });
  storage.setItem('kord-auth-v2', skewed);
  const stored = JSON.parse(/** @type {string} */ (persistentStore.map.get('kord-auth-v2')));
  assert.ok(
    stored.expires_at > nowSeconds + 3500,
    'expiry rewritten to device now + expires_in'
  );
  assert.ok(getDetectedClockSkewSeconds() > 3500, 'skew recorded for the UI warning');
  assert.equal(stored.access_token, 'access');
  assert.equal(stored.refresh_token, 'refresh');

  // Normal session: byte-identical, no rewrite.
  const normal = JSON.stringify({
    access_token: 'access2',
    refresh_token: 'refresh2',
    expires_in: 3600,
    expires_at: nowSeconds + 3590,
    user: { id: 'u1' },
  });
  storage.setItem('kord-auth-v2', normal);
  assert.equal(persistentStore.map.get('kord-auth-v2'), normal);

  // Non-session values (PKCE verifier etc.) pass through untouched.
  storage.setItem('kord-auth-v2-code-verifier', 'verifier-xyz');
  assert.equal(persistentStore.map.get('kord-auth-v2-code-verifier'), 'verifier-xyz');
});

test('subscribeAuthChanges: TOKEN_REFRESHED and stale INITIAL_SESSION never notify (no refresh loop, no false sign-out)', async () => {
  /** @type {((event: string, session: unknown) => void) | null} */
  let emit = null;
  let profileFetches = 0;
  const fakeClient = {
    auth: {
      onAuthStateChange(/** @type {(event: string, session: unknown) => void} */ cb) {
        emit = cb;
        return { data: { subscription: { unsubscribe() {} } } };
      },
    },
    from() {
      profileFetches += 1;
      throw new Error('profile fetch must not run for TOKEN_REFRESHED/INITIAL_SESSION');
    },
  };
  const auth = createAuthService({
    supabaseClient: /** @type {AppSupabaseClient} */ (/** @type {unknown} */ (fakeClient)),
  });
  /** @type {unknown[]} */
  const seen = [];
  const unsubscribe = auth.subscribeAuthChanges((payload) => seen.push(payload));
  assert.ok(emit);
  const fire = /** @type {(event: string, session: unknown) => void} */ (emit);
  fire('TOKEN_REFRESHED', { user: { id: 'u1' } });
  fire('INITIAL_SESSION', null);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(seen, []);
  assert.equal(profileFetches, 0);
  // Genuine sign-out still notifies.
  fire('SIGNED_OUT', null);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(seen.length, 1);
  assert.equal(/** @type {{event: string}} */ (seen[0]).event, 'SIGNED_OUT');
  unsubscribe();
});
