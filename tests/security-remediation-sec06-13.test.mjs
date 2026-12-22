import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

import {
  MIN_PASSWORD_LENGTH,
  validateLoginForm,
  validateResetPasswordForm,
  validateSignupForm,
} from '../src/lib/validators.js';
import { safeHref } from '../src/lib/formatters.js';
import { renderVideoPlayerHtml } from '../src/lib/videoProvider.js';
import * as lessonBlocks from '../src/lib/lessonBlocks.js';
import { createAuthService } from '../src/lib/repositories/authRepository.js';

// SEC-06: password minimum is 10 for new passwords; sign-in must not
// enforce it (legacy shorter passwords must not be locked out).
test('SEC-06 password minimum is 10 for signup/reset, not for login', () => {
  assert.equal(MIN_PASSWORD_LENGTH, 10);
  assert.equal(
    validateSignupForm({
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'ada@example.com',
      password: '123456789',
      confirmPassword: '123456789',
    }).password,
    'Password must be at least 10 characters.'
  );
  assert.deepEqual(
    validateSignupForm({
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'ada@example.com',
      password: '1234567890',
      confirmPassword: '1234567890',
    }),
    {}
  );
  assert.equal(
    validateResetPasswordForm({ password: '123456789', confirmPassword: '123456789' })
      .password,
    'Password must be at least 10 characters.'
  );
  // Legacy 6-character password can still attempt sign-in.
  assert.deepEqual(
    validateLoginForm({ email: 'ada@example.com', password: '123456' }),
    {}
  );
  assert.equal(
    validateLoginForm({ email: 'ada@example.com', password: '' }).password,
    'Enter your password.'
  );
});

// SEC-10: safeHref scheme allowlist.
test('SEC-10 safeHref allows https/http/mailto only', () => {
  assert.equal(safeHref('https://example.com/x?y=1'), 'https://example.com/x?y=1');
  assert.equal(safeHref('http://example.com'), 'http://example.com');
  assert.equal(safeHref('mailto:ada@example.com'), 'mailto:ada@example.com');
  assert.equal(safeHref('javascript:alert(1)'), '');
  assert.equal(safeHref('JaVaScRiPt:alert(1)'), '');
  assert.equal(safeHref('data:text/html,<script>alert(1)</script>'), '');
  assert.equal(safeHref('vbscript:msgbox(1)'), '');
  assert.equal(safeHref('//evil.example.com'), '');
  assert.equal(safeHref('/relative/path'), '');
  assert.equal(safeHref('java\tscript:alert(1)'), '');
  assert.equal(safeHref(' https://example.com/a b'), '');
  assert.equal(safeHref('mailto:not-an-address'), '');
  assert.equal(safeHref(''), '');
  assert.equal(safeHref(null), '');
  assert.equal(safeHref(undefined), '');
});

// SEC-10: video embeds are rebuilt from the validated ID, never from
// stored embedUrl/url, and the iframe is sandboxed.
test('SEC-10 video player rebuilds embed URL and sandboxes iframe', () => {
  const poisoned = renderVideoPlayerHtml({
    id: 'v1',
    provider: 'youtube',
    videoId: 'dQw4w9WgXcQ',
    url: 'javascript:alert(1)',
    embedUrl: 'https://evil.example.com/embed',
    title: 'Lesson video',
  });
  assert.match(
    poisoned,
    /src="https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?rel=0&amp;modestbranding=1"/
  );
  assert.doesNotMatch(poisoned, /evil\.example\.com/);
  assert.doesNotMatch(poisoned, /javascript:/);
  assert.match(poisoned, /sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"/);
  assert.match(poisoned, /href="https:\/\/www\.youtube\.com\/watch\?v=dQw4w9WgXcQ"/);

  // ID recoverable only from a host-validated stored URL.
  const fromUrl = renderVideoPlayerHtml({
    id: 'v2',
    provider: 'youtube',
    url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    title: 'Lesson video',
  });
  assert.match(fromUrl, /youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/);

  // No valid ID anywhere: no iframe, no unsafe link.
  const invalid = renderVideoPlayerHtml({
    id: 'v3',
    provider: 'youtube',
    videoId: 'not-valid!',
    url: 'javascript:alert(1)',
    embedUrl: 'https://evil.example.com/embed',
    title: 'Lesson video',
  });
  assert.doesNotMatch(invalid, /<iframe/);
  assert.doesNotMatch(invalid, /evil\.example\.com/);
  assert.doesNotMatch(invalid, /javascript:/);
});

// SEC-11: dead data-correct renderer is gone; catalog remains.
test('SEC-11 lessonBlocks exposes no answer-bearing renderer', () => {
  assert.equal(
    /** @type {Record<string, unknown>} */ (lessonBlocks).renderLessonBlocks,
    undefined
  );
  assert.ok(Array.isArray(lessonBlocks.BLOCK_TYPE_CATALOG));
  assert.ok(lessonBlocks.BLOCK_TYPE_CATALOG.length > 0);
});

// SEC-09 / SEC-12: headers, CSP hash matches index.html, gitignore.
test('SEC-09 vercel.json security headers and CSP inline-script hash', () => {
  const vercel = JSON.parse(
    readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')
  );
  const headers = Object.fromEntries(
    vercel.headers[0].headers.map((/** @type {{ key: string; value: string }} */ h) => [h.key, h.value])
  );
  const csp = headers['Content-Security-Policy'];
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /frame-src https:\/\/www\.youtube-nocookie\.com/);
  assert.match(csp, /connect-src 'self' (?:https:\/\/challenges\.cloudflare\.com )?https:\/\/\*\.supabase\.co wss:\/\/\*\.supabase\.co/);
  assert.match(csp, /object-src 'none'/);
  assert.doesNotMatch(csp, /script-src[^;]*'unsafe-inline'/);
  assert.match(headers['Strict-Transport-Security'], /max-age=\d+/);
  assert.equal(headers['X-Content-Type-Options'], 'nosniff');
  assert.match(headers['Permissions-Policy'], /camera=\(\)/);
  assert.match(headers['Permissions-Policy'], /microphone=\(\)/);

  // The sha256 in script-src must match the exact inline script text.
  const indexHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const inline = indexHtml.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(inline, 'inline theme script present');
  const hash =
    'sha256-' + createHash('sha256').update(inline[1]).digest('base64');
  assert.ok(csp.includes(`'${hash}'`), `CSP contains ${hash}`);

  const gitignore = readFileSync(new URL('../.gitignore', import.meta.url), 'utf8');
  assert.match(gitignore, /^\.env\*$/m);
  assert.doesNotMatch(gitignore, /!\.env\.production/);
});

/** Minimal fake Supabase client recording auth calls. */
function makeFakeClient() {
  /** @type {any[]} */
  const calls = [];
  const client = {
    auth: {
      async getSession() {
        return { data: { session: null }, error: null };
      },
      async signInWithPassword(/** @type {any} */ creds) {
        calls.push(['signInWithPassword', creds]);
        return { data: { user: null, session: null }, error: null };
      },
      async signUp(/** @type {any} */ creds) {
        calls.push(['signUp', creds]);
        return { data: { user: null, session: null }, error: null };
      },
      async resetPasswordForEmail(/** @type {any} */ email, /** @type {any} */ options) {
        calls.push(['resetPasswordForEmail', email, options]);
        return { data: {}, error: null };
      },
      async updateUser(/** @type {any} */ attrs) {
        calls.push(['updateUser', attrs]);
        return { data: { user: null }, error: null };
      },
      mfa: {
        async enroll(/** @type {any} */ params) {
          calls.push(['mfa.enroll', params]);
          return {
            data: {
              id: 'factor-1',
              type: 'totp',
              totp: {
                qr_code: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
                secret: 'JBSWY3DPEHPK3PXP',
                uri: 'otpauth://totp/Kord:admin?secret=JBSWY3DPEHPK3PXP',
              },
            },
            error: null,
          };
        },
        async listFactors() {
          calls.push(['mfa.listFactors']);
          return {
            data: {
              all: [
                {
                  id: 'factor-1',
                  factor_type: 'totp',
                  friendly_name: 'Kord admin',
                  status: 'verified',
                  created_at: '2026-12-22T00:00:00Z',
                },
              ],
              totp: [],
            },
            error: null,
          };
        },
        async challenge(/** @type {any} */ params) {
          calls.push(['mfa.challenge', params]);
          return { data: { id: 'challenge-1' }, error: null };
        },
        async verify(/** @type {any} */ params) {
          calls.push(['mfa.verify', params]);
          return { data: {}, error: null };
        },
        async challengeAndVerify(/** @type {any} */ params) {
          calls.push(['mfa.challengeAndVerify', params]);
          return { data: {}, error: null };
        },
        async unenroll(/** @type {any} */ params) {
          calls.push(['mfa.unenroll', params]);
          return { data: { id: params.factorId }, error: null };
        },
        async getAuthenticatorAssuranceLevel() {
          calls.push(['mfa.getAuthenticatorAssuranceLevel']);
          return {
            data: { currentLevel: 'aal1', nextLevel: 'aal2' },
            error: null,
          };
        },
      },
    },
    from() {
      return {
        select() { return this; },
        eq() { return this; },
        async single() { return { data: null, error: { code: 'PGRST116', message: 'none' } }; },
      };
    },
  };
  return { client, calls };
}

// SEC-06: MFA repository methods delegate to supabase auth.mfa.
test('SEC-06 MFA enrollment methods delegate to auth.mfa', async () => {
  const { client, calls } = makeFakeClient();
  const auth = /** @type {Required<import('../src/types/kord.d.ts').AuthService>} */ (
    createAuthService({
      supabaseClient: /** @type {never} */ (client),
    })
  );

  const enrollment = await auth.mfaEnrollTotp();
  assert.equal(enrollment.factorId, 'factor-1');
  assert.equal(enrollment.secret, 'JBSWY3DPEHPK3PXP');
  assert.match(enrollment.qrCode, /^<svg/);

  const factors = await auth.mfaListFactors();
  assert.deepEqual(factors, [
    {
      id: 'factor-1',
      factorType: 'totp',
      friendlyName: 'Kord admin',
      status: 'verified',
      createdAt: '2026-12-22T00:00:00Z',
    },
  ]);

  await auth.mfaChallengeAndVerify({ factorId: 'factor-1', code: '123 456' });
  await assert.rejects(
    () => auth.mfaChallengeAndVerify({ factorId: 'factor-1', code: '12' }),
    /6-digit code/
  );
  await auth.mfaUnenroll({ factorId: 'factor-1' });
  assert.deepEqual(await auth.mfaAssuranceLevel(), {
    currentLevel: 'aal1',
    nextLevel: 'aal2',
  });

  const names = calls.map((c) => c[0]);
  assert.ok(names.includes('mfa.enroll'));
  assert.ok(names.includes('mfa.challengeAndVerify'));
  assert.ok(names.includes('mfa.unenroll'));
  const verifyCall = calls.find((c) => c[0] === 'mfa.challengeAndVerify');
  assert.equal(verifyCall[1].code, '123456');
});

// SEC-06/SEC-13: short new passwords rejected at repository level;
// captchaToken is passed through only when supplied.
test('SEC-06/13 repository password floor and captcha passthrough', async () => {
  const { client, calls } = makeFakeClient();
  const auth = createAuthService({
    supabaseClient: /** @type {never} */ (client),
  });

  await assert.rejects(
    () =>
      auth.signUp({
        firstName: 'Ada',
        lastName: 'Lovelace',
        email: 'ada@example.com',
        password: '123456789',
      }),
    /at least 10 characters/
  );
  await assert.rejects(() => auth.updatePassword('123456789'), /at least 10/);

  await auth.signIn({ email: 'ada@example.com', password: '123456' });
  const signInCall = calls.find((c) => c[0] === 'signInWithPassword');
  assert.equal(signInCall[1].options, undefined);

  await auth.signIn({
    email: 'ada@example.com',
    password: '123456',
    captchaToken: 'token-1',
  });
  const signInCalls = calls.filter((c) => c[0] === 'signInWithPassword');
  assert.deepEqual(signInCalls[1][1].options, { captchaToken: 'token-1' });

  await auth.signUp({
    firstName: 'Ada',
    lastName: 'Lovelace',
    email: 'ada@example.com',
    password: '1234567890',
    captchaToken: 'token-2',
  });
  const signUpCall = calls.find((c) => c[0] === 'signUp');
  assert.equal(signUpCall[1].options.captchaToken, 'token-2');

  await auth.recoverPassword('ada@example.com', { captchaToken: 'token-3' });
  const resetCall = calls.find((c) => c[0] === 'resetPasswordForEmail');
  assert.equal(resetCall[2].captchaToken, 'token-3');
});
