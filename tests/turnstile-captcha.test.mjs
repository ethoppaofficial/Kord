import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  renderTurnstileField,
  resolveTurnstileSiteKey,
} from '../src/lib/turnstile.js';

test('Turnstile site key defaults to the public key and honours env override', () => {
  assert.equal(resolveTurnstileSiteKey({ env: {} }), '0x4AAAAAAG8NF25RHxmRKmH7');
  assert.equal(
    resolveTurnstileSiteKey({ env: { VITE_TURNSTILE_SITE_KEY: ' custom-key ' } }),
    'custom-key'
  );
});

test('Turnstile field markup is labelled for assistive technology', () => {
  const html = renderTurnstileField({ id: 'login-turnstile' });
  assert.match(html, /id="login-turnstile"/);
  assert.match(html, /aria-label="Security verification"/);
  assert.match(html, /id="login-turnstile-error"/);
});

test('auth forms mount Turnstile and pass captchaToken through', () => {
  const authPages = readFileSync(
    new URL('../src/pages/public/AuthPages.js', import.meta.url),
    'utf8'
  );
  const modal = readFileSync(
    new URL('../src/components/ForgotPasswordModal.js', import.meta.url),
    'utf8'
  );
  for (const id of ['login-turnstile', 'signup-turnstile', 'reset-turnstile']) {
    assert.ok(authPages.includes(id), `AuthPages mounts ${id}`);
  }
  assert.ok(modal.includes('forgot-modal-turnstile'));
  assert.ok(authPages.includes('captchaToken: captcha.getToken()'));
  assert.ok(modal.includes('captchaToken: captcha.getToken()'));
  // Single-use tokens are reset after attempts.
  assert.ok(authPages.includes('captcha.reset()'));
  assert.ok(modal.includes('captcha.reset()'));
});

test('CSP allows Turnstile script, frame and connect origins', () => {
  const vercel = JSON.parse(
    readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')
  );
  const csp = vercel.headers[0].headers.find(
    (/** @type {{ key: string; value: string }} */ h) => h.key === 'Content-Security-Policy'
  ).value;
  for (const directive of ['script-src', 'frame-src', 'connect-src']) {
    const segment = csp
      .split(';')
      .map((/** @type {string} */ part) => part.trim())
      .find((/** @type {string} */ part) => part.startsWith(directive));
    assert.ok(
      segment?.includes('https://challenges.cloudflare.com'),
      `${directive} allows challenges.cloudflare.com`
    );
  }
});
