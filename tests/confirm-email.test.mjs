// @ts-nocheck
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAuthService } from '../src/lib/repositories/authRepository.js';
import { renderSignupPage, renderLoginPage, renderAuthCallbackPage } from '../src/pages/public/AuthPages.js';

function setUrl(path) {
  const url = new URL(path, 'https://kord-lcec.vercel.app');
  globalThis.window = {
    location: { pathname: url.pathname, search: url.search, hash: url.hash, origin: url.origin, href: url.href },
    history: { state: {}, replaceState(_s, _t, u) { const n = new URL(u, url.origin); this._u = n; globalThis.window.location.pathname = n.pathname; globalThis.window.location.search = n.search; globalThis.window.location.hash = n.hash; } },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {}, clear() {}, length: 0, key: () => null },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {}, clear() {}, length: 0, key: () => null },
  };
}
const user = { id: 'u1', email: 'a@example.com', user_metadata: { first_name: 'A', full_name: 'A B' } };
function client(auth) {
  return {
    auth,
    from() {
      const q = { select: () => q, eq: () => q, single: async () => ({ data: { id: 'u1', email: 'a@example.com', first_name: 'A', full_name: 'A B', role: 'learner', account_status: 'active' }, error: null }) };
      return q;
    },
  };
}
const svc = (auth) => createAuthService({ supabaseClient: /** @type {any} */ (client(auth)) });

test('confirm OFF: signUp returns session, emailRedirectTo + captcha passed', async () => {
  setUrl('/signup'); let seen;
  const auth = svc({ signUp: async (c) => { seen = c; return { data: { user, session: { user } }, error: null }; }, getSession: async () => ({ data: { session: { user } }, error: null }) });
  const r = await auth.signUp({ firstName: 'A', lastName: 'B', email: 'A@Example.com', password: 'long-password-1', captchaToken: 'tok' });
  assert.equal(r.user.role, 'learner');
  assert.equal(seen.options.emailRedirectTo, 'https://kord-lcec.vercel.app/auth/callback');
  assert.equal(seen.options.captchaToken, 'tok');
});

test('confirm ON: signUp no session => confirmationRequired, no bounce', async () => {
  setUrl('/signup');
  const auth = svc({ signUp: async () => ({ data: { user, session: null }, error: null }), getSession: async () => ({ data: { session: null }, error: null }) });
  const r = await auth.signUp({ firstName: 'A', lastName: 'B', email: 'a@example.com', password: 'long-password-1' });
  assert.deepEqual(r, { confirmationRequired: true, email: 'a@example.com', session: null, user: null });
});

test('resendConfirmation: type signup + redirect + captcha; rate limit mapped', async () => {
  setUrl('/login'); let seen;
  const ok = svc({ resend: async (c) => { seen = c; return { data: {}, error: null }; } });
  const r = await ok.resendConfirmation('A@Example.com', { captchaToken: 't2' });
  assert.equal(r.sent, true); assert.equal(seen.type, 'signup');
  assert.equal(seen.options.emailRedirectTo, 'https://kord-lcec.vercel.app/auth/callback');
  assert.equal(seen.options.captchaToken, 't2');
  const limited = svc({ resend: async () => ({ data: null, error: { message: 'For security purposes, you can only request this after 42 seconds.' } }) });
  await assert.rejects(() => limited.resendConfirmation('a@example.com'), /wait 42 seconds/);
});

test('login unconfirmed: plain message + code for resend UI', async () => {
  setUrl('/login');
  const auth = svc({ signInWithPassword: async () => ({ data: { user: null, session: null }, error: { message: 'Email not confirmed', code: 'email_not_confirmed' } }) });
  await assert.rejects(() => auth.signIn({ email: 'a@example.com', password: 'x' }), (e) => e.code === 'email_not_confirmed' && /confirm your email/.test(e.message));
});

test('callback token_hash type=signup verifies and hydrates profile', async () => {
  setUrl('/auth/callback?token_hash=abc&type=signup'); let seen;
  const auth = svc({
    verifyOtp: async (c) => { seen = c; return { data: { user, session: { user } }, error: null }; },
    getSession: async () => ({ data: { session: null }, error: null }),
  });
  const r = await auth.resolveOAuthCallback();
  assert.equal(r.status, 'authenticated'); assert.equal(r.kind, 'confirmation');
  assert.deepEqual(seen, { token_hash: 'abc', type: 'signup' });
  assert.equal(globalThis.window.location.search, '');
});

test('callback expired confirmation + hash signup shapes', async () => {
  setUrl('/auth/callback?error=access_denied&error_code=otp_expired&type=signup');
  let auth = svc({ getSession: async () => ({ data: { session: null }, error: null }) });
  let r = await auth.resolveOAuthCallback();
  assert.equal(r.status, 'error'); assert.equal(r.kind, 'confirmation'); assert.match(r.error, /expired/);

  setUrl('/auth/callback#access_token=x&type=signup');
  auth = svc({ getSession: async () => ({ data: { session: { user } }, error: null }) });
  r = await auth.resolveOAuthCallback();
  assert.equal(r.status, 'authenticated'); assert.equal(r.kind, 'confirmation');
});

test('UI: signup/login/callback expose check-email + resend affordances', () => {
  assert.match(renderSignupPage({ navigate() {} }).html, /signup-card/);
  assert.match(renderLoginPage({ navigate() {} }).html, /login-unconfirmed-wrap/);
  const cb = renderAuthCallbackPage({ oauthCallbackState: { status: 'error', session: null, error: 'expired', kind: 'confirmation' } });
  assert.match(cb.html, /Confirmation link invalid or expired/);
  assert.match(cb.html, /callback-resend-btn/);
});
