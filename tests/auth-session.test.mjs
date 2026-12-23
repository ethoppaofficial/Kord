import test, { beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { installDomHarness, flushMicrotasks } from './helpers/domHarness.mjs';
import { createCurriculumTestDatabase } from './helpers/mockSupabase.mjs';
import { resolveSupabaseRuntimeConfig, requireSupabaseClient } from '../src/lib/supabase.js';
import {
  createAuthService,
  signOut as defaultSignOut,
  requestPasswordReset as defaultRequestPasswordReset,
} from '../src/lib/repositories/authRepository.js';
import { enrollInCourse } from '../src/lib/repositories/progressRepository.js';
import { submitChallengeEvidence } from '../src/lib/repositories/submissionRepository.js';
import { getCourseBySlug } from '../src/lib/repositories/contentRepository.js';
import { registerSessionCleanup, runSessionCleanup } from '../src/lib/sessionLifecycle.js';
import { buildIdempotencyKey, runIdempotent } from '../src/lib/idempotency.js';
import { mountApp } from '../src/app/app.js';

const ADMIN_EMAIL = 'admin@test.local';
const ADMIN_PASS = 'admin-secret-99';
const LEARNER_EMAIL = 'learner@test.local';
const LEARNER_PASS = 'learner-secret-99';

/** @typedef {import('../src/types/kord.d.ts').AppSupabaseClient} AppSupabaseClient */
/** @typedef {import('../src/types/kord.d.ts').AuthService} AuthService */

/** @type {ReturnType<typeof installDomHarness> | null} */
let harness = null;
/** @type {Array<ReturnType<typeof mountApp>>} */
const mountedApps = [];
/** @type {ReturnType<typeof createCurriculumTestDatabase>} */
let db;

function createIsolatedSessionStorage() {
  /** @type {Map<string, string>} */
  const map = new Map();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    /** @param {string} key */
    getItem(key) {
      return map.get(key) ?? null;
    },
    /**
     * @param {string} key
     * @param {string} value
     */
    setItem(key, value) {
      map.set(String(key), String(value));
    },
    /** @param {string} key */
    removeItem(key) {
      map.delete(key);
    },
  };
}

/** @param {string} [pathname] */
function resetLocation(pathname = '/') {
  window.location.pathname = pathname;
  window.location.search = '';
  window.location.hash = '';
}

/** @param {{ auth?: AuthService; supabaseClient?: AppSupabaseClient | null; configError?: string | null }} [options] */
function mountTestApp(options = {}) {
  assert.ok(harness, 'DOM harness installed');
  const rootEl = harness.createRoot();
  const ctrl = mountApp(/** @type {HTMLElement} */ (/** @type {unknown} */ (rootEl)), options);
  mountedApps.push(ctrl);
  return { rootEl, ctrl };
}

beforeEach(() => {
  globalThis.localStorage.clear();
  globalThis.sessionStorage.clear();
  globalThis.sessionStorage.setItem(
    'kord_ip_tz_v1',
    JSON.stringify({ timezone: 'UTC', cachedAt: Date.now() })
  );
  resetLocation('/');
  harness = installDomHarness();

  db = createCurriculumTestDatabase({ seedCurriculum: true });
  db.seedUser({
    id: 'user-admin-1',
    email: ADMIN_EMAIL,
    password: ADMIN_PASS,
    firstName: 'Jordan',
    lastName: 'Admin',
    fullName: 'Jordan Admin',
    role: 'admin',
  });
  db.seedUser({
    id: 'user-learner-1',
    email: LEARNER_EMAIL,
    password: LEARNER_PASS,
    firstName: 'Sam',
    lastName: 'Learner',
    fullName: 'Sam Learner',
    role: 'learner',
  });
});

afterEach(() => {
  while (mountedApps.length > 0) {
    mountedApps.pop()?.destroy();
  }
  harness?.cleanup();
  harness = null;
});

test('Unconfigured Supabase fails closed in runtime config, repositories, and app mount', async () => {
  const devMissing = resolveSupabaseRuntimeConfig({ env: { PROD: false } });
  assert.equal(devMissing.hasSupabaseEnv, false);
  assert.match(devMissing.supabaseConfigError || '', /Supabase configuration is required/i);

  const prodMissing = resolveSupabaseRuntimeConfig({ env: { PROD: true } });
  assert.equal(prodMissing.hasSupabaseEnv, false);
  assert.match(prodMissing.supabaseConfigError || '', /Supabase configuration is required in production/i);

  const configured = resolveSupabaseRuntimeConfig({
    env: { VITE_SUPABASE_URL: 'https://example.supabase.co', VITE_SUPABASE_ANON_KEY: 'anon-key' },
  });
  assert.equal(configured.hasSupabaseEnv, true);
  assert.equal(configured.supabaseConfigError, null);

  assert.throws(() => requireSupabaseClient(null), /Supabase configuration is required/i);
  await assert.rejects(() => defaultSignOut(), /Supabase configuration is required/i);
  await assert.rejects(
    () => defaultRequestPasswordReset(LEARNER_EMAIL),
    /Supabase configuration is required/i
  );

  resetLocation('/');
  const { rootEl, ctrl } = mountTestApp();
  await ctrl.ready;
  assert.ok(rootEl.innerHTML.includes('Supabase Configuration Required'));
});

test('Scenario 1: Administrator logs in normally and accesses Admin Console only', async () => {
  const client = db.createClient();
  const auth = createAuthService({ supabaseClient: client });

  resetLocation('/login');
  const { rootEl, ctrl } = mountTestApp({ auth, supabaseClient: client });
  await ctrl.ready;

  const form = rootEl.querySelector('#login-form');
  const emailInput = rootEl.querySelector('#login-email');
  const passwordInput = rootEl.querySelector('#login-password');
  assert.ok(form && emailInput && passwordInput, 'Login form rendered');
  emailInput.value = ADMIN_EMAIL;
  passwordInput.value = ADMIN_PASS;
  await form.dispatchEvent({ type: 'submit' });
  await flushMicrotasks();

  assert.equal(window.location.pathname, '/admin');
  assert.ok(rootEl.innerHTML.includes('Administrator console'));
  assert.ok(rootEl.innerHTML.includes('Pending reviews'));
  assert.ok(!rootEl.innerHTML.includes('href="/explore"'), 'Admin nav must not include learner Explore link');
  const current = await auth.getCurrentSession();
  assert.equal(current?.user.id, 'user-admin-1');
  assert.equal(current?.user.role, 'admin');
});

test('Scenario 2: Learner logs in normally and accesses Learner Dashboard', async () => {
  const client = db.createClient();
  const auth = createAuthService({ supabaseClient: client });

  resetLocation('/login');
  const { rootEl, ctrl } = mountTestApp({ auth, supabaseClient: client });
  await ctrl.ready;

  const form = rootEl.querySelector('#login-form');
  const emailInput = rootEl.querySelector('#login-email');
  const passwordInput = rootEl.querySelector('#login-password');
  assert.ok(form && emailInput && passwordInput, 'Login form rendered');
  emailInput.value = LEARNER_EMAIL;
  passwordInput.value = LEARNER_PASS;
  await form.dispatchEvent({ type: 'submit' });
  await flushMicrotasks();

  assert.equal(window.location.pathname, '/dashboard');
  assert.ok(rootEl.innerHTML.includes('1. Learning'));
  assert.ok(rootEl.innerHTML.includes('href="/explore"'));
  assert.ok(!rootEl.innerHTML.includes('href="/admin"'), 'Learner nav must not include Admin link');
  const current = await auth.getCurrentSession();
  assert.equal(current?.user.id, 'user-learner-1');
});

test('Scenario 3: Administrator opening learner-only routes is strictly blocked', async () => {
  const client = db.createClient();
  const auth = createAuthService({ supabaseClient: client });
  await auth.signIn({ email: ADMIN_EMAIL, password: ADMIN_PASS });

  for (const learnerPath of [
    '/explore',
    '/dashboard',
    '/skills',
    '/opportunities',
    '/courses/frontend-development-foundations',
  ]) {
    resetLocation(learnerPath);
    const { rootEl, ctrl } = mountTestApp({ auth, supabaseClient: client });
    await ctrl.ready;
    assert.ok(
      rootEl.innerHTML.includes('Administrator workspace isolation'),
      `Expected isolation block on ${learnerPath}`
    );
    assert.ok(!rootEl.innerHTML.includes('1. Learning'), 'Learner dashboard content must never render for admin');
    assert.ok(!rootEl.innerHTML.includes('href="/explore"'), 'Learner nav must never render for admin');
    ctrl.destroy();
  }
});

test('Scenario 4: Learner opening administrator-only routes is strictly blocked', async () => {
  const client = db.createClient();
  const auth = createAuthService({ supabaseClient: client });
  await auth.signIn({ email: LEARNER_EMAIL, password: LEARNER_PASS });

  for (const adminPath of [
    '/admin',
    '/admin/submissions',
    '/admin/content',
    '/admin/quizzes',
    '/admin/opportunities',
  ]) {
    resetLocation(adminPath);
    const { rootEl, ctrl } = mountTestApp({ auth, supabaseClient: client });
    await ctrl.ready;
    assert.ok(
      rootEl.innerHTML.includes('Administrator access required'),
      `Expected admin block on ${adminPath}`
    );
    assert.ok(!rootEl.innerHTML.includes('Administrator console'), 'Admin console must never render for learner');
    ctrl.destroy();
  }
});

test('Per-Tab Isolation: Admin in Tab 1 and Learner in Tab 2 stay logged in simultaneously, keep accounts on refresh, and Tab 2 sign-out leaves Tab 1 logged in', async () => {
  const tab1Storage = createIsolatedSessionStorage();
  const tab2Storage = createIsolatedSessionStorage();
  const tab1Client = db.createClient({ storage: tab1Storage });
  const tab2Client = db.createClient({ storage: tab2Storage });
  const tab1Auth = createAuthService({ supabaseClient: tab1Client });
  const tab2Auth = createAuthService({ supabaseClient: tab2Client });

  const adminSession = await tab1Auth.signIn({ email: ADMIN_EMAIL, password: ADMIN_PASS });
  assert.ok(adminSession);
  assert.equal(adminSession.user.role, 'admin');

  const learnerSession = await tab2Auth.signIn({ email: LEARNER_EMAIL, password: LEARNER_PASS });
  assert.ok(learnerSession);
  assert.equal(learnerSession.user.role, 'learner');

  assert.equal((await tab1Auth.getCurrentSession())?.user?.role, 'admin');
  assert.equal((await tab2Auth.getCurrentSession())?.user?.role, 'learner');

  resetLocation('/admin');
  const tab1Mount = mountTestApp({ auth: tab1Auth, supabaseClient: tab1Client });
  await tab1Mount.ctrl.ready;
  assert.ok(tab1Mount.rootEl.innerHTML.includes('Administrator console'));

  resetLocation('/dashboard');
  const tab2Mount = mountTestApp({ auth: tab2Auth, supabaseClient: tab2Client });
  await tab2Mount.ctrl.ready;
  assert.ok(tab2Mount.rootEl.innerHTML.includes('1. Learning'));

  tab1Mount.ctrl.destroy();
  tab2Mount.ctrl.destroy();

  resetLocation('/admin');
  const tab1Refreshed = mountTestApp({ auth: tab1Auth, supabaseClient: tab1Client });
  await tab1Refreshed.ctrl.ready;
  assert.ok(tab1Refreshed.rootEl.innerHTML.includes('Administrator console'));

  resetLocation('/dashboard');
  const tab2Refreshed = mountTestApp({ auth: tab2Auth, supabaseClient: tab2Client });
  await tab2Refreshed.ctrl.ready;
  assert.ok(tab2Refreshed.rootEl.innerHTML.includes('1. Learning'));

  await tab2Auth.signOut();
  assert.equal(await tab2Auth.getCurrentSession(), null);
  assert.equal((await tab1Auth.getCurrentSession())?.user?.role, 'admin');
});

test('Shared Backend Sync: Learner submission saved in Tab 2 appears in Admin Tab 1 without breaking Admin session', async () => {
  const tab1Storage = createIsolatedSessionStorage();
  const tab2Storage = createIsolatedSessionStorage();
  const tab1Client = db.createClient({ storage: tab1Storage });
  const tab2Client = db.createClient({ storage: tab2Storage });
  const tab1Auth = createAuthService({ supabaseClient: tab1Client });
  const tab2Auth = createAuthService({ supabaseClient: tab2Client });

  const adminSession = await tab1Auth.signIn({ email: ADMIN_EMAIL, password: ADMIN_PASS });
  const learnerSession = await tab2Auth.signIn({ email: LEARNER_EMAIL, password: LEARNER_PASS });
  assert.ok(adminSession && learnerSession);

  const course = await getCourseBySlug('frontend-development-foundations', { client: tab2Client });
  assert.ok(course);
  await enrollInCourse(learnerSession.user.id, course.id, tab2Client);
  const challenge = db.tables.challenges.find((c) => c.course_id === course.id);
  assert.ok(challenge, 'Frontend course challenge exists');

  const explanationText =
    'Submitted refactored HTML structure with accessible landmarks and responsive grid.';
  await submitChallengeEvidence(
    {
      userId: learnerSession.user.id,
      challengeId: challenge.id,
      courseId: course.id,
      explanation: explanationText,
      evidenceUrl: 'https://example.com/portfolio',
    },
    tab2Client
  );

  resetLocation('/admin/submissions');
  const { rootEl, ctrl } = mountTestApp({ auth: tab1Auth, supabaseClient: tab1Client });
  await ctrl.ready;

  assert.equal((await tab1Auth.getCurrentSession())?.user?.role, 'admin');
  assert.ok(rootEl.innerHTML.includes('Administrator console'));
  assert.ok(
    rootEl.innerHTML.includes(explanationText),
    'Learner submission should appear in Admin review queue'
  );
});

test('Supabase Auth Configuration uses split storage with storageKey kord-auth and clean lifecycle', async () => {
  const supaSrc = fs.readFileSync(path.resolve('src/lib/supabase.js'), 'utf8');
  // Session tokens per-tab (sessionStorage); PKCE verifiers in
  // localStorage so email links opened in a new tab can exchange.
  assert.match(supaSrc, /storage:\s*createAuthStorage\(\)/);
  assert.match(supaSrc, /window\.sessionStorage/);
  assert.match(supaSrc, /window\.localStorage/);
  assert.match(supaSrc, /endsWith\('-code-verifier'\)/);
  assert.match(supaSrc, /storageKey:\s*['"]kord-auth['"]/);
  assert.match(supaSrc, /persistSession:\s*true/);
  assert.match(supaSrc, /autoRefreshToken:\s*true/);

  const client = db.createClient();
  const auth = createAuthService({ supabaseClient: client });
  await auth.signIn({ email: LEARNER_EMAIL, password: LEARNER_PASS });

  let cleaned = false;
  const unreg = registerSessionCleanup(() => {
    cleaned = true;
  });
  const key = buildIdempotencyKey('k', 'a');
  let count = 0;
  await runIdempotent(key, async () => ++count, { cacheResult: true });
  await auth.signOut();
  assert.equal(cleaned, true);
  await runIdempotent(key, async () => ++count, { cacheResult: true });
  assert.equal(count, 2);
  unreg();
  runSessionCleanup();
});

test('Logging out clears protected DOM and blocks subsequent navigation or popstate back-navigation', async () => {
  const client = db.createClient();
  const auth = createAuthService({ supabaseClient: client });
  await auth.signIn({ email: LEARNER_EMAIL, password: LEARNER_PASS });

  resetLocation('/dashboard');
  const { rootEl, ctrl } = mountTestApp({ auth, supabaseClient: client });
  await ctrl.ready;

  assert.ok(rootEl.innerHTML.includes('1. Learning'));

  const signOutBtn = rootEl.querySelector('[data-sign-out]');
  assert.ok(signOutBtn, 'Sign out button present');
  await signOutBtn.click();
  await flushMicrotasks();

  assert.equal(window.location.pathname, '/login');
  assert.equal(await auth.getCurrentSession(), null);
  assert.ok(rootEl.innerHTML.includes('Sign in to Kord'));
  assert.ok(!rootEl.innerHTML.includes('1. Learning'));

  window.location.pathname = '/dashboard';
  await window.dispatchEvent(/** @type {Event} */ (/** @type {unknown} */ ({ type: 'popstate' })));
  await flushMicrotasks();

  assert.equal(window.location.pathname, '/login');
  assert.ok(rootEl.innerHTML.includes('Sign in to Kord'));
  assert.ok(!rootEl.innerHTML.includes('1. Learning'), 'Protected content must remain inaccessible after logout');
});

test('Password reset request and PASSWORD_RECOVERY update flow continue working cleanly', async () => {
  const recoveryDb = createCurriculumTestDatabase({ seedCurriculum: false });
  const { authUser } = recoveryDb.seedUser({
    id: 'supa-learner-2',
    email: 'ada@kord.app',
    firstName: 'Ada',
    lastName: 'Lovelace',
    fullName: 'Ada Lovelace',
    role: 'learner',
  });
  const client = recoveryDb.createClient({ initialUserEmail: 'ada@kord.app' });
  const supaAuth = createAuthService({ supabaseClient: client });

  const res = await supaAuth.requestPasswordReset('ada@kord.app');
  assert.equal(res.sent, true);

  resetLocation('/login');
  const { rootEl, ctrl } = mountTestApp({ auth: supaAuth, supabaseClient: client });
  await ctrl.ready;

  client.__emitAuthEvent('PASSWORD_RECOVERY', {
    id: authUser.id,
    email: authUser.email,
    user_metadata: authUser.user_metadata,
  });
  await flushMicrotasks();

  assert.equal(window.location.pathname, '/reset-password');
  assert.ok(rootEl.innerHTML.includes('Set a new password'));

  const resetForm = rootEl.querySelector('#update-password-form');
  const newPassInput = rootEl.querySelector('#new-password');
  const confirmPassInput = rootEl.querySelector('#confirm-new-password');
  assert.ok(resetForm && newPassInput && confirmPassInput);
  newPassInput.value = 'newSecurePass99';
  confirmPassInput.value = 'newSecurePass99';
  await resetForm.dispatchEvent({ type: 'submit' });
  await flushMicrotasks();

  assert.equal(recoveryDb.tables.auth_users[0].password, 'newSecurePass99');
  assert.ok(rootEl.querySelector('#reset-password-success'));
  const continueBtn = rootEl.querySelector('#reset-continue-workspace');
  assert.ok(continueBtn);
  await continueBtn.click();
  await flushMicrotasks();
  assert.equal(window.location.pathname, '/dashboard');

  ctrl.destroy();
  await supaAuth.signOut();
  assert.equal(await supaAuth.getCurrentSession(), null);
});

test('Dashboard Cleanup: Unenrolled learner sees no Available Flagship Courses card, while enrolled learner sees active courses', async () => {
  const client = db.createClient();
  const auth = createAuthService({ supabaseClient: client });
  const session = await auth.signIn({ email: LEARNER_EMAIL, password: LEARNER_PASS });
  assert.ok(session);

  // 1. Unenrolled learner dashboard
  resetLocation('/dashboard');
  const { rootEl, ctrl } = mountTestApp({ auth, supabaseClient: client });
  await ctrl.ready;

  assert.ok(rootEl.innerHTML.includes('1. Learning'));
  assert.ok(rootEl.innerHTML.includes('Weekly learning minutes'));
  assert.ok(
    !rootEl.innerHTML.includes('Available Flagship Courses'),
    'Dashboard must not render Available Flagship Courses card when learner has no enrolled courses'
  );
  assert.ok(
    !rootEl.innerHTML.includes('course-catalog-grid'),
    'Dashboard must not render course catalog grid'
  );
  ctrl.destroy();

  // 2. Enroll learner in a course and re-render dashboard
  const course = await getCourseBySlug('frontend-development-foundations', { client });
  assert.ok(course);
  await enrollInCourse(session.user.id, course.id, client);

  resetLocation('/dashboard');
  const enrolledMount = mountTestApp({ auth, supabaseClient: client });
  await enrolledMount.ctrl.ready;

  assert.ok(
    enrolledMount.rootEl.innerHTML.includes('Your active &amp; completed courses'),
    'Dashboard must still show Your active & completed courses for enrolled learners'
  );
  assert.ok(enrolledMount.rootEl.innerHTML.includes(course.title));
});

test('Auth Pages: Password fields allow users to view and hide passwords across login, signup, and reset forms', async () => {
  const client = db.createClient();
  const auth = createAuthService({ supabaseClient: client });

  // 1. Login page
  resetLocation('/login');
  const loginMount = mountTestApp({ auth, supabaseClient: client });
  await loginMount.ctrl.ready;

  const loginInput = loginMount.rootEl.querySelector('#login-password');
  const loginToggle = loginMount.rootEl.querySelector('[data-password-toggle="login-password"]');
  assert.ok(loginInput && loginToggle, 'Login password input and toggle exist');
  assert.equal(loginInput.getAttribute('type'), 'password');
  assert.equal(loginToggle.getAttribute('aria-pressed'), 'false');

  await loginToggle.click();
  assert.equal(loginInput.getAttribute('type'), 'text');
  assert.equal(loginToggle.getAttribute('aria-pressed'), 'true');
  assert.equal(loginToggle.getAttribute('aria-label'), 'Hide password');

  await loginToggle.click();
  assert.equal(loginInput.getAttribute('type'), 'password');
  assert.equal(loginToggle.getAttribute('aria-pressed'), 'false');
  assert.equal(loginToggle.getAttribute('aria-label'), 'Show password');
  loginMount.ctrl.destroy();

  // 2. Sign up page (both password and confirm password)
  resetLocation('/signup');
  const signupMount = mountTestApp({ auth, supabaseClient: client });
  await signupMount.ctrl.ready;

  for (const fieldId of ['signup-password', 'signup-confirm']) {
    const input = signupMount.rootEl.querySelector(`#${fieldId}`);
    const toggle = signupMount.rootEl.querySelector(`[data-password-toggle="${fieldId}"]`);
    assert.ok(input && toggle, `Signup toggle exists for ${fieldId}`);
    assert.equal(input.getAttribute('type'), 'password');
    await toggle.click();
    assert.equal(input.getAttribute('type'), 'text');
    await toggle.click();
    assert.equal(input.getAttribute('type'), 'password');
  }
  signupMount.ctrl.destroy();

  // 3. Reset password page (new password and confirm new password)
  await auth.signIn({ email: ADMIN_EMAIL, password: ADMIN_PASS });
  resetLocation('/reset-password');
  const resetMount = mountTestApp({ auth, supabaseClient: client });
  await resetMount.ctrl.ready;

  for (const fieldId of ['new-password', 'confirm-new-password']) {
    const input = resetMount.rootEl.querySelector(`#${fieldId}`);
    const toggle = resetMount.rootEl.querySelector(`[data-password-toggle="${fieldId}"]`);
    assert.ok(input && toggle, `Reset password toggle exists for ${fieldId}`);
    assert.equal(input.getAttribute('type'), 'password');
    await toggle.click();
    assert.equal(input.getAttribute('type'), 'text');
    await toggle.click();
    assert.equal(input.getAttribute('type'), 'password');
  }
  resetMount.ctrl.destroy();
});

test('SEC-14: session resolution distinguishes transient errors from genuine sign-out', async () => {
  const fakeUser = { id: 'u-1', email: 'learner@test.local', user_metadata: {} };

  /**
   * @param {{ sessionError?: { message: string } | null; profileResult?: { data: Record<string, unknown> | null; error: { code?: string; message: string } | null }; hasSession?: boolean }} opts
   * @returns {AppSupabaseClient}
   */
  const makeClient = ({ sessionError = null, profileResult, hasSession = true }) =>
    /** @type {AppSupabaseClient} */ (/** @type {unknown} */ ({
      auth: {
        async getSession() {
          return {
            data: { session: hasSession ? { user: fakeUser } : null },
            error: sessionError,
          };
        },
        onAuthStateChange() {
          return { data: { subscription: { unsubscribe() {} } } };
        },
      },
      from() {
        return {
          select() {
            return {
              eq() {
                return {
                  async single() {
                    return profileResult;
                  },
                };
              },
            };
          },
        };
      },
    }));

  const sessionErrorAuth = createAuthService({
    supabaseClient: makeClient({ sessionError: { message: 'network unavailable' } }),
  });
  assert.equal((await sessionErrorAuth.getCurrentSessionResult?.())?.status, 'error');
  assert.equal(await sessionErrorAuth.getCurrentSession(), null);

  const profileErrorAuth = createAuthService({
    supabaseClient: makeClient({
      profileResult: { data: null, error: { message: 'Internal Error' } },
    }),
  });
  assert.equal((await profileErrorAuth.getCurrentSessionResult?.())?.status, 'error');

  const missingProfileAuth = createAuthService({
    supabaseClient: makeClient({
      profileResult: { data: null, error: { code: 'PGRST116', message: 'No rows' } },
    }),
  });
  assert.equal((await missingProfileAuth.getCurrentSessionResult?.())?.status, 'signed_out');

  const signedOutAuth = createAuthService({
    supabaseClient: makeClient({ hasSession: false }),
  });
  assert.equal((await signedOutAuth.getCurrentSessionResult?.())?.status, 'signed_out');
});

test('SEC-14: transient verification failure keeps the learner signed in and coalesces concurrent checks', async () => {
  const client = db.createClient();
  const auth = createAuthService({ supabaseClient: client });
  await auth.signIn({ email: LEARNER_EMAIL, password: LEARNER_PASS });

  resetLocation('/dashboard');
  const { rootEl, ctrl } = mountTestApp({ auth, supabaseClient: client });
  await ctrl.ready;
  assert.ok(rootEl.innerHTML.includes('1. Learning'));

  let checks = 0;
  auth.getCurrentSessionResult = async () => {
    checks += 1;
    return { status: 'error', session: null, error: new Error('network unavailable') };
  };

  await Promise.all([
    ctrl.verifyActiveSession(),
    ctrl.verifyActiveSession(),
    ctrl.verifyActiveSession(),
  ]);

  // One coalesced verification: initial attempt + single retry.
  assert.equal(checks, 2);
  assert.equal(window.location.pathname, '/dashboard');
  assert.ok(rootEl.innerHTML.includes('1. Learning'));
  assert.ok(document.body.textContent.includes('could not verify your session'));
  assert.ok(!document.body.textContent.includes('session ended'));
});

test('SEC-14: genuine sign-out discovered on verification redirects with honest wording', async () => {
  const client = db.createClient();
  const auth = createAuthService({ supabaseClient: client });
  await auth.signIn({ email: LEARNER_EMAIL, password: LEARNER_PASS });

  resetLocation('/dashboard');
  const { rootEl, ctrl } = mountTestApp({ auth, supabaseClient: client });
  await ctrl.ready;
  assert.ok(rootEl.innerHTML.includes('1. Learning'));

  auth.getCurrentSessionResult = async () => ({
    status: 'signed_out',
    session: null,
    error: null,
  });
  auth.getCurrentSession = async () => null;

  await ctrl.verifyActiveSession();
  await flushMicrotasks();

  assert.equal(window.location.pathname, '/login');
  assert.ok(document.body.textContent.includes('Your session ended. Please sign in again.'));
  assert.ok(!document.body.textContent.includes('another tab'));
});

test('SEC-14: normal sign-out uses explicit local scope', async () => {
  const client = db.createClient();
  const auth = createAuthService({ supabaseClient: client });
  await auth.signIn({ email: LEARNER_EMAIL, password: LEARNER_PASS });

  const originalSignOut = client.auth.signOut.bind(client.auth);
  /** @type {unknown[]} */
  const signOutArgs = [];
  client.auth.signOut = /** @type {typeof client.auth.signOut} */ (
    /** @type {unknown} */ (
      async (/** @type {unknown} */ options) => {
        signOutArgs.push(options);
        return originalSignOut(/** @type {never} */ (options));
      }
    )
  );

  await auth.signOut();
  assert.deepEqual(signOutArgs, [{ scope: 'local' }]);
  assert.equal(await auth.getCurrentSession(), null);
});

test('SEC-06: admin at aal1 gets MFA challenge before admin pages, aal2 proceeds', async () => {
  const client = db.createClient();
  const auth = createAuthService({ supabaseClient: client });
  await auth.signIn({ email: ADMIN_EMAIL, password: ADMIN_PASS });

  let level = 'aal1';
  auth.mfaAssuranceLevel = async () => ({
    currentLevel: level,
    nextLevel: 'aal2',
  });
  auth.mfaListFactors = async () => [
    { id: 'factor-1', factorType: 'totp', friendlyName: 'Kord admin', status: 'verified' },
  ];
  auth.mfaChallengeAndVerify = async ({ factorId, code }) => {
    assert.equal(factorId, 'factor-1');
    assert.equal(code, '123456');
    level = 'aal2';
    return null;
  };

  resetLocation('/admin');
  const { rootEl, ctrl } = mountTestApp({ auth, supabaseClient: client });
  await ctrl.ready;
  assert.ok(rootEl.innerHTML.includes("Verify it's you"));
  assert.ok(rootEl.innerHTML.includes('admin-mfa-challenge-code'));

  const codeInput = rootEl.querySelector('#admin-mfa-challenge-code');
  assert.ok(codeInput);
  codeInput.value = '123456';
  const verifyBtn = rootEl.querySelector('#admin-mfa-challenge-verify');
  assert.ok(verifyBtn);
  await verifyBtn.click();
  await flushMicrotasks();

  assert.ok(!rootEl.innerHTML.includes('admin-mfa-challenge-code'));
  assert.equal(window.location.pathname, '/admin');
});
