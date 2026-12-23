import test, { beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import { installDomHarness, flushMicrotasks } from './helpers/domHarness.mjs';
import { createAuthService } from '../src/lib/repositories/authRepository.js';
import { validateResetPasswordForm } from '../src/lib/validators.js';
import { mountApp } from '../src/app/app.js';

/** @typedef {import('../src/types/kord.d.ts').AppSupabaseClient} AppSupabaseClient */
/** @typedef {import('../src/types/kord.d.ts').SupabaseAuthUserLike} SupabaseAuthUserLike */
/** @typedef {import('../src/types/kord.d.ts').SupabaseAuthSessionLike} SupabaseAuthSessionLike */

/** @type {ReturnType<typeof installDomHarness> | null} */
let harness = null;
/** @type {Array<ReturnType<typeof mountApp>>} */
const mountedApps = [];

/**
 * @typedef {{ data: { session: SupabaseAuthSessionLike | null }; error: { message: string } | null }} RecoverySessionResult
 * @typedef {{ data: { user: SupabaseAuthUserLike | null } | null; error: { message: string } | null }} UpdateUserResult
 * @param {{
 *   initialSessionUser?: SupabaseAuthUserLike | null;
 *   exchangeResult?: ((code: string, options?: unknown) => RecoverySessionResult | Promise<RecoverySessionResult>) | RecoverySessionResult | null;
 *   verifyOtpResult?: ((params: unknown) => RecoverySessionResult | Promise<RecoverySessionResult>) | RecoverySessionResult | null;
 *   updateUserHandler?: ((attrs: { password?: string; data?: Record<string, unknown> }, activeUser: SupabaseAuthUserLike | null) => UpdateUserResult | Promise<UpdateUserResult>) | null;
 *   role?: string;
 * }} [opts]
 */
function createMockSupabaseForRecovery({
  initialSessionUser = null,
  exchangeResult = null,
  verifyOtpResult = null,
  updateUserHandler = null,
  role = 'learner',
} = {}) {
  /** @type {SupabaseAuthUserLike | null} */
  let activeUser = initialSessionUser;
  /** @type {Array<{ code: string; options?: unknown }>} */
  const exchangeCalls = [];
  /** @type {Array<unknown>} */
  const verifyOtpCalls = [];
  /** @type {Array<{ password?: string; data?: Record<string, unknown> }>} */
  const updateCalls = [];
  let signOutCount = 0;
  /** @type {((event: string, session: unknown) => void) | null} */
  let authStateCallback = null;

  const client = {
    auth: {
      async getSession() {
        return {
          data: { session: activeUser ? { user: activeUser } : null },
          error: null,
        };
      },
      /**
       * @param {string} code
       * @param {unknown} [options]
       */
      async exchangeCodeForSession(code, options) {
        exchangeCalls.push({ code, options });
        const res =
          typeof exchangeResult === 'function'
            ? await exchangeResult(code, options)
            : exchangeResult;
        if (res?.data?.session?.user) {
          activeUser = res.data.session.user;
        }
        return res || { data: { session: null }, error: { message: 'Invalid code' } };
      },
      /** @param {{ token_hash: string; type: string }} params */
      async verifyOtp(params) {
        verifyOtpCalls.push(params);
        const res =
          typeof verifyOtpResult === 'function'
            ? await verifyOtpResult(params)
            : verifyOtpResult;
        if (res?.data?.session?.user) {
          activeUser = res.data.session.user;
        }
        return res || { data: { session: null }, error: { message: 'Invalid token' } };
      },
      /** @param {{ password?: string; data?: Record<string, unknown> }} attrs */
      async updateUser(attrs) {
        updateCalls.push(attrs);
        if (typeof updateUserHandler === 'function') {
          return updateUserHandler(attrs, activeUser);
        }
        return { data: { user: activeUser }, error: null };
      },
      /** @param {{ scope?: string }} [options] */
      async signOut(options) {
        signOutCount += 1;
        // scope 'others' keeps the current session (real semantics).
        if (options?.scope !== 'others') activeUser = null;
        return { error: null };
      },
      /** @param {(event: string, session: unknown) => void} callback */
      onAuthStateChange(callback) {
        authStateCallback = callback;
        return { data: { subscription: { unsubscribe() {} } } };
      },
    },
    async rpc() {
      return { data: {}, error: null };
    },
    /** @param {string} table */
    from(table) {
      /** @type {any} */
      const emptyChain = {
        data: [],
        error: null,
        select() {
          return emptyChain;
        },
        eq() {
          return emptyChain;
        },
        order() {
          return Promise.resolve({ data: [], error: null });
        },
        then(/** @type {any} */ resolve, /** @type {any} */ reject) {
          return Promise.resolve({ data: [], error: null }).then(resolve, reject);
        },
      };
      if (table !== 'profiles') {
        return emptyChain;
      }
      return {
        select() {
          return {
            eq() {
              return {
                async single() {
                  if (!activeUser) {
                    return { data: null, error: { message: 'No rows' } };
                  }
                  return {
                    data: {
                      id: activeUser.id,
                      email: activeUser.email,
                      first_name: activeUser.user_metadata?.first_name || 'Ada',
                      full_name: activeUser.user_metadata?.full_name || 'Ada Lovelace',
                      role,
                      account_status: 'active',
                    },
                    error: null,
                  };
                },
              };
            },
          };
        },
      };
    },
  };

  return {
    client: /** @type {AppSupabaseClient} */ (/** @type {unknown} */ (client)),
    getActiveUser: () => activeUser,
    getExchangeCalls: () => exchangeCalls,
    getVerifyOtpCalls: () => verifyOtpCalls,
    getUpdateCalls: () => updateCalls,
    getSignOutCount: () => signOutCount,
    /**
     * @param {string} event
     * @param {unknown} session
     */
    emitAuthEvent: (event, session) => {
      authStateCallback?.(event, session);
    },
  };
}

/** @param {string} fullPath */
function setUrl(fullPath) {
  const [pathPart, hashPart = ''] = fullPath.split('#');
  const [pathname, search = ''] = pathPart.split('?');
  window.location.pathname = pathname || '/';
  window.location.search = search ? `?${search}` : '';
  window.location.hash = hashPart ? `#${hashPart}` : '';
}

beforeEach(() => {
  globalThis.localStorage.clear();
  globalThis.sessionStorage.clear();
  globalThis.sessionStorage.setItem(
    'kord_ip_tz_v1',
    JSON.stringify({ timezone: 'UTC', cachedAt: Date.now() })
  );
  setUrl('/');
  harness = installDomHarness();
});

afterEach(() => {
  while (mountedApps.length > 0) {
    mountedApps.pop()?.destroy();
  }
  harness?.cleanup();
  harness = null;
});

test('validateResetPasswordForm enforces length bounds and confirmation match', () => {
  assert.equal(
    validateResetPasswordForm({ password: '', confirmPassword: '' }).password,
    'Password must be at least 10 characters.'
  );
  assert.equal(
    validateResetPasswordForm({ password: '12345', confirmPassword: '12345' }).password,
    'Password must be at least 10 characters.'
  );
  assert.equal(
    validateResetPasswordForm({
      password: 'a'.repeat(129),
      confirmPassword: 'a'.repeat(129),
    }).password,
    'Password must be 128 characters or fewer.'
  );
  assert.equal(
    validateResetPasswordForm({ password: 'secret9999', confirmPassword: '' }).confirmPassword,
    'Confirm your new password.'
  );
  assert.equal(
    validateResetPasswordForm({ password: 'secret9999', confirmPassword: 'different999' })
      .confirmPassword,
    'Passwords do not match.'
  );
  assert.deepEqual(
    validateResetPasswordForm({ password: 'secret9999', confirmPassword: 'secret9999' }),
    {}
  );
});

test('Valid PKCE recovery callback (?code=...) exchanges session, strips URL, updates password, and supports navigation to login', async () => {
  const recoveryUser = {
    id: 'supa-pkce-1',
    email: 'ada@kord.app',
    user_metadata: { first_name: 'Ada', full_name: 'Ada Lovelace' },
  };
  const mock = createMockSupabaseForRecovery({
    exchangeResult: {
      data: { session: { user: recoveryUser } },
      error: null,
    },
  });
  const auth = createAuthService({ supabaseClient: mock.client });
  assert.ok(harness, 'DOM harness installed');

  setUrl('/reset-password?code=pkce-code-123&type=recovery');
  const rootEl = harness.createRoot();
  const ctrl = mountApp(/** @type {HTMLElement} */ (/** @type {unknown} */ (rootEl)), {
    auth,
    supabaseClient: mock.client,
  });
  mountedApps.push(ctrl);
  await ctrl.ready;

  assert.equal(mock.getExchangeCalls().length, 1);
  assert.equal(mock.getExchangeCalls()[0].code, 'pkce-code-123');
  assert.equal(window.location.search, '', 'Callback code must be stripped from URL');
  const form = rootEl.querySelector('#update-password-form');
  const passInput = rootEl.querySelector('#new-password');
  const confirmInput = rootEl.querySelector('#confirm-new-password');
  assert.ok(form && passInput && confirmInput, 'Password update form renders');

  passInput.value = 'newStrongPass42';
  confirmInput.value = 'newStrongPass42';
  await form.dispatchEvent({ type: 'submit' });
  await flushMicrotasks();

  assert.equal(mock.getUpdateCalls().length, 1);
  assert.equal(mock.getUpdateCalls()[0].password, 'newStrongPass42');
  assert.ok(rootEl.querySelector('#reset-password-success'), 'Success confirmation renders');
  assert.equal(auth.isPasswordRecoveryMode(), false);

  const returnLoginBtn = rootEl.querySelector('#reset-return-login');
  assert.ok(returnLoginBtn);
  await returnLoginBtn.click();
  await flushMicrotasks();

  // 1x scope 'others' after the password change + 1x local sign-out
  // for Return to sign in.
  assert.equal(mock.getSignOutCount(), 2);
  assert.equal(window.location.pathname, '/login');
  assert.ok(rootEl.querySelector('#login-form'));
});

test('Valid OTP token_hash recovery callback verifies via verifyOtp and navigates to workspace when chosen', async () => {
  const recoveryUser = {
    id: 'supa-otp-1',
    email: 'ada@kord.app',
    user_metadata: { first_name: 'Ada', full_name: 'Ada Lovelace' },
  };
  const mock = createMockSupabaseForRecovery({
    verifyOtpResult: {
      data: { session: { user: recoveryUser } },
      error: null,
    },
  });
  const auth = createAuthService({ supabaseClient: mock.client });
  assert.ok(harness, 'DOM harness installed');

  setUrl('/reset-password?token_hash=hash-xyz-999&type=recovery');
  const rootEl = harness.createRoot();
  const ctrl = mountApp(/** @type {HTMLElement} */ (/** @type {unknown} */ (rootEl)), {
    auth,
    supabaseClient: mock.client,
  });
  mountedApps.push(ctrl);
  await ctrl.ready;

  assert.equal(mock.getVerifyOtpCalls().length, 1);
  assert.deepEqual(mock.getVerifyOtpCalls()[0], {
    token_hash: 'hash-xyz-999',
    type: 'recovery',
  });
  assert.equal(window.location.search, '');
  const form = rootEl.querySelector('#update-password-form');
  const passInput = rootEl.querySelector('#new-password');
  const confirmInput = rootEl.querySelector('#confirm-new-password');
  assert.ok(form && passInput && confirmInput);

  passInput.value = 'updatedPass77';
  confirmInput.value = 'updatedPass77';
  await form.dispatchEvent({ type: 'submit' });
  await flushMicrotasks();

  assert.ok(rootEl.querySelector('#reset-password-success'));
  const continueBtn = rootEl.querySelector('#reset-continue-workspace');
  assert.ok(continueBtn);
  await continueBtn.click();
  await flushMicrotasks();

  assert.equal(window.location.pathname, '/dashboard');
});

test('Invalid, expired, reused, or missing recovery links block the password update form and preserve existing login sessions', async () => {
  assert.ok(harness, 'DOM harness installed');

  // 1. Missing session (direct visit)
  const emptyMock = createMockSupabaseForRecovery();
  const emptyAuth = createAuthService({ supabaseClient: emptyMock.client });
  setUrl('/reset-password');
  const root1 = harness.createRoot();
  const ctrl1 = mountApp(/** @type {HTMLElement} */ (/** @type {unknown} */ (root1)), { auth: emptyAuth });
  mountedApps.push(ctrl1);
  await ctrl1.ready;
  assert.equal(root1.querySelector('#update-password-form'), null);
  assert.ok(root1.querySelector('#reset-missing-state'));
  ctrl1.destroy();

  // 2. Bare ?type=recovery URL param without a real session must NOT unlock the form
  setUrl('/reset-password?type=recovery');
  const root2 = harness.createRoot();
  const ctrl2 = mountApp(/** @type {HTMLElement} */ (/** @type {unknown} */ (root2)), { auth: emptyAuth });
  mountedApps.push(ctrl2);
  await ctrl2.ready;
  assert.equal(root2.querySelector('#update-password-form'), null);
  assert.ok(root2.querySelector('#reset-invalid-state'));
  ctrl2.destroy();

  // 3. Expired URL error (?error=access_denied&error_code=otp_expired) preserves existing session without granting reset form
  const signedInUser = {
    id: 'supa-existing-1',
    email: 'existing@kord.app',
    user_metadata: { first_name: 'Ada', full_name: 'Ada User' },
  };
  const existingMock = createMockSupabaseForRecovery({
    initialSessionUser: signedInUser,
    exchangeResult: {
      data: { session: null },
      error: { message: 'AuthApiError: invalid or already used code' },
    },
  });
  const existingAuth = createAuthService({ supabaseClient: existingMock.client });

  setUrl(
    '/reset-password?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'
  );
  const root3 = harness.createRoot();
  const ctrl3 = mountApp(/** @type {HTMLElement} */ (/** @type {unknown} */ (root3)), { auth: existingAuth });
  mountedApps.push(ctrl3);
  await ctrl3.ready;

  assert.equal(root3.querySelector('#update-password-form'), null);
  const invalidCard = root3.querySelector('#reset-invalid-state');
  assert.ok(invalidCard);
  assert.match(invalidCard.textContent, /expired/i);
  assert.ok(existingMock.getActiveUser(), 'Existing valid session must not be destroyed');
  assert.equal(existingMock.getSignOutCount(), 0);
  ctrl3.destroy();

  // 4. Failed PKCE code exchange blocks form and preserves existing session
  setUrl('/reset-password?code=reused-or-bad-code');
  const root4 = harness.createRoot();
  const ctrl4 = mountApp(/** @type {HTMLElement} */ (/** @type {unknown} */ (root4)), { auth: existingAuth });
  mountedApps.push(ctrl4);
  await ctrl4.ready;

  assert.equal(existingMock.getExchangeCalls().length, 1);
  assert.equal(root4.querySelector('#update-password-form'), null);
  assert.ok(root4.querySelector('#reset-invalid-state'));
  assert.ok(existingMock.getActiveUser(), 'Failed code exchange must not destroy existing session');
});

test('Password reset form enforces validation, handles failed updateUser calls, and blocks duplicate submissions', async () => {
  const recoveryUser = {
    id: 'supa-dup-1',
    email: 'ada@kord.app',
    user_metadata: { first_name: 'Ada', full_name: 'Ada Lovelace' },
  };

  /** @type {((value: UpdateUserResult) => void) | undefined} */
  let resolveFirstUpdate;
  let attemptNumber = 0;
  const mock = createMockSupabaseForRecovery({
    exchangeResult: {
      data: { session: { user: recoveryUser } },
      error: null,
    },
    updateUserHandler() {
      attemptNumber += 1;
      if (attemptNumber === 1) {
        return new Promise((resolve) => {
          resolveFirstUpdate = resolve;
        });
      }
      return Promise.resolve({ data: { user: recoveryUser }, error: null });
    },
  });
  const auth = createAuthService({ supabaseClient: mock.client });
  assert.ok(harness, 'DOM harness installed');

  setUrl('/reset-password?code=valid-dup-code');
  const rootEl = harness.createRoot();
  const ctrl = mountApp(/** @type {HTMLElement} */ (/** @type {unknown} */ (rootEl)), {
    auth,
    supabaseClient: mock.client,
  });
  mountedApps.push(ctrl);
  await ctrl.ready;

  const form = rootEl.querySelector('#update-password-form');
  const passInput = rootEl.querySelector('#new-password');
  const confirmInput = rootEl.querySelector('#confirm-new-password');
  const submitBtn = rootEl.querySelector('#update-password-submit');
  const formErr = rootEl.querySelector('#update-password-error');
  const confirmErr = rootEl.querySelector('[data-error-for="confirmPassword"]');
  const passErr = rootEl.querySelector('[data-error-for="password"]');
  assert.ok(form && passInput && confirmInput && submitBtn && formErr && confirmErr && passErr);

  // Mismatched confirmation blocks submission
  passInput.value = 'validPass123';
  confirmInput.value = 'mismatchPass';
  await form.dispatchEvent({ type: 'submit' });
  assert.equal(confirmErr.textContent, 'Passwords do not match.');
  assert.equal(mock.getUpdateCalls().length, 0);

  // Too-short password blocks submission
  passInput.value = '123';
  confirmInput.value = '123';
  await form.dispatchEvent({ type: 'submit' });
  assert.equal(passErr.textContent, 'Password must be at least 10 characters.');
  assert.equal(mock.getUpdateCalls().length, 0);

  // Valid submission while in-flight rejects duplicate submit
  passInput.value = 'securePass2026';
  confirmInput.value = 'securePass2026';
  const firstSubmitPromise = form.dispatchEvent({ type: 'submit' });
  assert.equal(submitBtn.disabled, true);
  await form.dispatchEvent({ type: 'submit' });
  assert.equal(mock.getUpdateCalls().length, 1, 'Duplicate submission must be blocked');

  // First attempt fails -> error message shown, form re-enabled for retry
  assert.ok(resolveFirstUpdate);
  resolveFirstUpdate({ data: null, error: { message: 'New password should be different from old password.' } });
  await firstSubmitPromise;
  await flushMicrotasks();

  assert.match(formErr.textContent, /different from your current one/i);
  assert.equal(submitBtn.disabled, false);
  assert.equal(rootEl.querySelector('#reset-password-success'), null);

  // Retry succeeds
  await form.dispatchEvent({ type: 'submit' });
  await flushMicrotasks();
  assert.equal(mock.getUpdateCalls().length, 2);
  assert.ok(rootEl.querySelector('#reset-password-success'));
});

test('Reset password inputs are editable and typed values survive late PASSWORD_RECOVERY events and re-renders', async () => {
  const recoveryUser = {
    id: 'supa-typing-1',
    email: 'ada@kord.app',
    user_metadata: { first_name: 'Ada', full_name: 'Ada Lovelace' },
  };
  const mock = createMockSupabaseForRecovery({
    exchangeResult: {
      data: { session: { user: recoveryUser } },
      error: null,
    },
  });
  const auth = createAuthService({ supabaseClient: mock.client });
  assert.ok(harness, 'DOM harness installed');

  setUrl('/reset-password?code=typing-code-1&type=recovery');
  const rootEl = harness.createRoot();
  const ctrl = mountApp(/** @type {HTMLElement} */ (/** @type {unknown} */ (rootEl)), {
    auth,
    supabaseClient: mock.client,
  });
  mountedApps.push(ctrl);
  await ctrl.ready;

  const passInput = rootEl.querySelector('#new-password');
  const confirmInput = rootEl.querySelector('#confirm-new-password');
  assert.ok(passInput && confirmInput, 'Password inputs render');
  assert.equal(passInput.disabled, false, 'New password input must not be disabled');
  assert.equal(confirmInput.disabled, false, 'Confirm input must not be disabled');
  assert.equal(passInput.getAttribute('readonly'), null, 'New password input must not be readonly');
  assert.equal(confirmInput.getAttribute('readonly'), null, 'Confirm input must not be readonly');

  passInput.value = 'typedWhileEventArrives1';
  confirmInput.value = 'typedWhileEventArrives1';

  // Supabase may deliver PASSWORD_RECOVERY after the form already
  // rendered; it must not wipe the boxes.
  mock.emitAuthEvent('PASSWORD_RECOVERY', { user: recoveryUser });
  await flushMicrotasks();
  assert.equal(rootEl.querySelector('#new-password')?.value, 'typedWhileEventArrives1');
  assert.equal(rootEl.querySelector('#confirm-new-password')?.value, 'typedWhileEventArrives1');

  // Any other re-render of the reset route also preserves typing.
  await ctrl.renderCurrentRoute();
  await flushMicrotasks();
  assert.equal(rootEl.querySelector('#new-password')?.value, 'typedWhileEventArrives1');
  assert.equal(rootEl.querySelector('#confirm-new-password')?.value, 'typedWhileEventArrives1');
  assert.equal(rootEl.querySelector('#new-password')?.disabled, false);
});
