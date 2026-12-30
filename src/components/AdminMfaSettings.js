/**
 * UI component: AdminMfaSettings.js. Exports: renderAdminMfaSettingsHtml, bindAdminMfaSettings.
 * Full documentation: docs/codebase/02-COMPONENTS.md
 */
import {
  mfaListFactors,
  mfaEnrollTotp,
  mfaChallengeAndVerify,
  mfaUnenroll,
} from '../lib/repositories/authRepository.js';
import { escapeHtml } from '../lib/formatters.js';
import { showToast } from './Toast.js';

/**
 * SEC-06: admin TOTP MFA enrollment section.
 *
 * AAL2 IS enforced for administrators: the UI challenges an admin at
 * aal1 before any admin page renders, and the database is_admin()
 * requires an aal2 JWT, so admin data/RPCs are unavailable until a
 * verified factor is used. An admin with no verified factor is sent
 * to an enrol-first screen. Removing the only verified factor means
 * the next sign-in cannot reach the admin console until a new factor
 * is enrolled and verified; losing the authenticator while a factor
 * is enrolled needs break-glass recovery outside Kord.
 *
 * The QR code returned by Supabase is rendered as an <img> with a
 * data: URI, never injected as raw SVG markup into the DOM.
 */

export function renderAdminMfaSettingsHtml() {
  return `
    <section class="card" id="admin-mfa-settings" aria-label="Administrator multi-factor authentication" style="margin-bottom:18px;">
      <h2 style="font-size:1.05rem; margin-bottom:6px;">Multi-factor authentication (authenticator app)</h2>
      <p style="font-size:13.5px; color:var(--color-text-secondary); margin-bottom:12px;">
        Enrol a time-based one-time password (TOTP) factor for this administrator
        account. Administrator access requires a second factor (AAL2): after
        password sign-in you must enter an authenticator code before the admin
        console or any admin data is available.
      </p>
      <div id="admin-mfa-body" style="font-size:13.5px; color:var(--color-text-secondary);">
        Loading MFA factors…
      </div>
    </section>
  `;
}

/**
 * @param {HTMLElement} root
 * @param {{ auth?: Partial<import('../types/kord.d.ts').AuthService> | null }} [opts]
 */
export function bindAdminMfaSettings(root, { auth = null } = {}) {
  const bodyEl = root.querySelector('#admin-mfa-body');
  if (!bodyEl) return;
  const body = /** @type {HTMLElement} */ (bodyEl);

  const listFactors = /** @type {NonNullable<import('../types/kord.d.ts').AuthService['mfaListFactors']>} */ (
    auth?.mfaListFactors || mfaListFactors
  );
  const enrollTotp = /** @type {NonNullable<import('../types/kord.d.ts').AuthService['mfaEnrollTotp']>} */ (
    auth?.mfaEnrollTotp || mfaEnrollTotp
  );
  const challengeAndVerify = /** @type {NonNullable<import('../types/kord.d.ts').AuthService['mfaChallengeAndVerify']>} */ (
    auth?.mfaChallengeAndVerify || mfaChallengeAndVerify
  );
  const unenroll = /** @type {NonNullable<import('../types/kord.d.ts').AuthService['mfaUnenroll']>} */ (
    auth?.mfaUnenroll || mfaUnenroll
  );

  /** @type {{ factorId: string; qrCode: string; secret: string } | null} */
  let pendingEnrollment = null;
  let busy = false;

  /** @param {string} message */
  function renderError(message) {
    body.innerHTML = `
      <p role="alert" style="color:var(--color-red);">${escapeHtml(message)}</p>
      <button type="button" class="btn btn-secondary btn-sm" id="admin-mfa-retry" style="margin-top:8px;">Retry</button>
    `;
    body.querySelector('#admin-mfa-retry')?.addEventListener('click', () => {
      void refresh();
    });
  }

  /** @param {import('../types/kord.d.ts').MfaFactor[]} factors */
  function renderFactors(factors) {
    const verified = factors.filter((f) => f.status === 'verified');
    const unverified = factors.filter((f) => f.status !== 'verified');

    const factorRows = factors
      .map(
        (f) => `
          <div class="divider-row" style="align-items:center; flex-wrap:wrap; gap:12px;">
            <div style="flex:1; min-width:220px;">
              <div style="font-weight:600; color:var(--color-navy);">${escapeHtml(f.friendlyName || 'Authenticator app')}</div>
              <div class="meta-line" style="margin-top:2px;">
                <span>${escapeHtml(f.factorType.toUpperCase())}</span>
                <span class="meta-sep">·</span>
                <span>${f.status === 'verified' ? 'Verified' : 'Not verified yet'}</span>
              </div>
            </div>
            <button type="button" class="btn btn-danger btn-sm" data-admin-mfa-unenroll="${escapeHtml(f.id)}">
              Remove factor
            </button>
          </div>
        `
      )
      .join('');

    body.innerHTML = `
      ${
        factors.length > 0
          ? `<div class="divider-list" style="margin-bottom:12px;">${factorRows}</div>`
          : '<p style="margin-bottom:12px;">No MFA factor is enrolled for this account yet.</p>'
      }
      ${
        verified.length > 0
          ? '<p style="margin-bottom:12px;">A verified factor is enrolled and required at admin sign-in. Keep the authenticator entry safe: without it you cannot complete the second-factor challenge.</p>'
          : ''
      }
      ${
        unverified.length > 0 && !pendingEnrollment
          ? '<p style="margin-bottom:12px;">An unverified factor exists from an unfinished enrollment. Remove it, then enrol again to get a fresh QR code.</p>'
          : ''
      }
      ${
        pendingEnrollment
          ? `
            <div style="display:flex; gap:18px; flex-wrap:wrap; align-items:flex-start;">
              <img
                src="data:image/svg+xml;utf8,${encodeURIComponent(pendingEnrollment.qrCode)}"
                alt="QR code for authenticator app enrollment"
                width="180" height="180"
                style="background:#fff; padding:8px; border:1px solid var(--color-border); border-radius:8px;"
              />
              <div style="flex:1; min-width:240px;">
                <p style="margin-bottom:8px;">1. Scan the QR code with your authenticator app, or enter this secret manually:</p>
                <p class="mono-num" style="word-break:break-all; font-size:13px; margin-bottom:12px;">${escapeHtml(pendingEnrollment.secret)}</p>
                <label class="field-label" for="admin-mfa-code">2. Enter the 6-digit code from the app</label>
                <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:6px;">
                  <input class="input" id="admin-mfa-code" inputmode="numeric" autocomplete="one-time-code"
                    placeholder="123456" maxlength="7" style="max-width:160px;" />
                  <button type="button" class="btn btn-primary btn-sm" id="admin-mfa-verify">Verify and enrol</button>
                  <button type="button" class="btn btn-ghost btn-sm" id="admin-mfa-cancel-enroll">Cancel</button>
                </div>
                <div class="field-error" id="admin-mfa-verify-error" role="alert" style="margin-top:8px;"></div>
              </div>
            </div>
          `
          : '<button type="button" class="btn btn-primary btn-sm" id="admin-mfa-enroll">Enrol authenticator app</button>'
      }
    `;

    body.querySelectorAll('[data-admin-mfa-unenroll]').forEach((node) => {
      const btn = /** @type {HTMLButtonElement} */ (node);
      btn.addEventListener('click', async () => {
        if (busy) return;
        const factorId = btn.dataset.adminMfaUnenroll || '';
        if (!factorId) return;
        const isOnlyVerified =
          verified.length === 1 && verified[0].id === factorId;
        if (
          typeof window !== 'undefined' &&
          typeof window.confirm === 'function' &&
          !window.confirm(
            isOnlyVerified
              ? 'This is your only verified factor. Removing it means admin access will be blocked at your next sign-in until you enrol and verify a new factor. Remove it?'
              : 'Remove this MFA factor from your administrator account?'
          )
        ) {
          return;
        }
        busy = true;
        btn.disabled = true;
        try {
          await unenroll({ factorId });
          if (pendingEnrollment?.factorId === factorId) pendingEnrollment = null;
          showToast('MFA factor removed.', 'success');
          await refresh();
        } catch (err) {
          showToast(
            err instanceof Error ? err.message : 'Unable to remove MFA factor.',
            'error'
          );
          btn.disabled = false;
        } finally {
          busy = false;
        }
      });
    });

    body.querySelector('#admin-mfa-enroll')?.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      try {
        pendingEnrollment = await enrollTotp({ friendlyName: 'Kord admin' });
        await refresh();
      } catch (err) {
        renderError(
          err instanceof Error ? err.message : 'Unable to start MFA enrollment.'
        );
      } finally {
        busy = false;
      }
    });

    body.querySelector('#admin-mfa-cancel-enroll')?.addEventListener('click', async () => {
      // Best effort: drop the unverified factor so a fresh QR code can
      // be issued next time. Failure here is harmless (factor stays
      // unverified and can be removed from the list above).
      const factorId = pendingEnrollment?.factorId;
      pendingEnrollment = null;
      if (factorId) {
        try {
          await unenroll({ factorId });
        } catch {
          // Ignore: unverified factor remains listed for manual removal.
        }
      }
      await refresh();
    });

    body.querySelector('#admin-mfa-verify')?.addEventListener('click', async () => {
      if (busy || !pendingEnrollment) return;
      const input = /** @type {HTMLInputElement | null} */ (
        body.querySelector('#admin-mfa-code')
      );
      const errEl = body.querySelector('#admin-mfa-verify-error');
      busy = true;
      try {
        await challengeAndVerify({
          factorId: pendingEnrollment.factorId,
          code: String(input?.value || ''),
        });
        pendingEnrollment = null;
        showToast('Authenticator app enrolled and verified.', 'success');
        await refresh();
      } catch (err) {
        if (errEl) {
          errEl.textContent =
            err instanceof Error ? err.message : 'Verification failed. Try a fresh code.';
        }
      } finally {
        busy = false;
      }
    });
  }

  async function refresh() {
    try {
      const factors = await listFactors();
      renderFactors(Array.isArray(factors) ? factors : []);
    } catch (err) {
      renderError(
        err instanceof Error
          ? `MFA factors could not be loaded: ${err.message}`
          : 'MFA factors could not be loaded.'
      );
    }
  }

  void refresh();
}
