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

test('auth storage: session per-tab, PKCE verifier cross-tab', () => {
  const sessionStore = memoryStore();
  const verifierStore = memoryStore();
  const storage = createAuthStorage({
    sessionStore: /** @type {Storage} */ (/** @type {unknown} */ (sessionStore)),
    verifierStore: /** @type {Storage} */ (/** @type {unknown} */ (verifierStore)),
  });
  assert.ok(storage);

  storage.setItem('kord-auth', 'session-json');
  storage.setItem('kord-auth-user', 'user-json');
  storage.setItem('kord-auth-code-verifier', 'legacy-verifier');
  storage.setItem('kord-auth-flow-abc123-code-verifier', 'slot-verifier');
  storage.setItem('kord-auth-flows-code-verifier', '["abc123"]');

  // Tokens never leave the tab store.
  assert.equal(sessionStore.map.get('kord-auth'), 'session-json');
  assert.equal(verifierStore.map.has('kord-auth'), false);
  assert.equal(verifierStore.map.has('kord-auth-user'), false);
  // Every verifier-shaped key is cross-tab so an email link opened in
  // a new tab of the same browser can complete the PKCE exchange.
  assert.equal(verifierStore.map.get('kord-auth-code-verifier'), 'legacy-verifier');
  assert.equal(
    verifierStore.map.get('kord-auth-flow-abc123-code-verifier'),
    'slot-verifier'
  );
  assert.equal(verifierStore.map.get('kord-auth-flows-code-verifier'), '["abc123"]');
  assert.equal(sessionStore.map.has('kord-auth-code-verifier'), false);

  assert.equal(storage.getItem('kord-auth'), 'session-json');
  assert.equal(storage.getItem('kord-auth-code-verifier'), 'legacy-verifier');

  storage.removeItem('kord-auth-code-verifier');
  assert.equal(verifierStore.map.has('kord-auth-code-verifier'), false);
});

test('auth storage: verifier write falls back when localStorage throws', () => {
  const sessionStore = memoryStore();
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
    sessionStore: /** @type {Storage} */ (/** @type {unknown} */ (sessionStore)),
    verifierStore: /** @type {Storage} */ (/** @type {unknown} */ (throwingStore)),
  });
  assert.ok(storage);
  storage.setItem('kord-auth-code-verifier', 'v1');
  assert.equal(sessionStore.map.get('kord-auth-code-verifier'), 'v1');
  assert.equal(storage.getItem('kord-auth-code-verifier'), 'v1');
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
