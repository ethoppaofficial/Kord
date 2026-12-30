/**
 * Core library module: turnstile.js. Exports: resolveTurnstileSiteKey, renderTurnstileField, mountTurnstile, bindTurnstileToSubmit.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
// Cloudflare Turnstile integration (SEC-13).
//
// The site key is public by design (it ships in every visitor's browser);
// the secret key lives only in Supabase Auth settings and never in this repo.
// VITE_TURNSTILE_SITE_KEY overrides the built-in default so the key can be
// rotated from Vercel without a code change.
//
// Enforcement is server-side in Supabase Auth. Until Ibrahim enables it in
// the dashboard, tokens are sent but ignored. Client behaviour:
//  - submit is disabled while the widget is loading/rendered without a token
//  - if the widget script is blocked or errors, submit re-enables (fail-open
//    client-side) with a retry affordance; once dashboard enforcement is on,
//    Supabase itself rejects token-less requests, so this cannot be used to
//    bypass the captcha — it only avoids locking out users with blocked
//    third-party scripts before enablement.
//  - tokens are single-use: reset() after every auth attempt.

const DEFAULT_TURNSTILE_SITE_KEY = '0x4AAAAAAG8NF25RHxmRKmH7';
const TURNSTILE_SCRIPT_SRC =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

/**
 * @param {{ env?: Record<string, unknown> }} [opts]
 * @returns {string}
 */
export function resolveTurnstileSiteKey({ env = import.meta.env || {} } = {}) {
  const configured = String(env?.VITE_TURNSTILE_SITE_KEY || '').trim();
  return configured || DEFAULT_TURNSTILE_SITE_KEY;
}

/** @type {Promise<unknown> | null} */
let scriptPromise = null;

function loadTurnstileScript() {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Turnstile unavailable outside a browser.'));
  }
  const win = /** @type {any} */ (window);
  if (win.turnstile) return Promise.resolve(win.turnstile);
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(
      'script[src^="https://challenges.cloudflare.com/turnstile/"]'
    );
    const script = /** @type {HTMLScriptElement} */ (
      existing || document.createElement('script')
    );
    const timer = setTimeout(() => {
      scriptPromise = null;
      reject(new Error('Turnstile script timed out.'));
    }, 10000);

    script.addEventListener('load', () => {
      clearTimeout(timer);
      if (win.turnstile) resolve(win.turnstile);
      else {
        scriptPromise = null;
        reject(new Error('Turnstile failed to initialise.'));
      }
    });
    script.addEventListener('error', () => {
      clearTimeout(timer);
      scriptPromise = null;
      reject(new Error('Turnstile script was blocked or failed to load.'));
    });

    if (!existing) {
      script.src = TURNSTILE_SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }
  });
  return scriptPromise;
}

/**
 * Markup for a Turnstile mount point. Pair with mountTurnstile().
 * @param {{ id: string }} params
 */
export function renderTurnstileField({ id }) {
  return `
    <div class="field turnstile-field">
      <div
        id="${id}"
        class="turnstile-widget"
        role="group"
        aria-label="Security verification"
      ></div>
      <div class="field-error" id="${id}-error" role="alert"></div>
    </div>
  `;
}

/**
 * Mount a managed Turnstile widget.
 *
 * @param {{
 *   container: HTMLElement | null;
 *   action: string;
 *   onStateChange?: (state: 'loading' | 'ready' | 'error', token: string | null) => void;
 *   siteKey?: string;
 * }} params
 * @returns {{
 *   getToken: () => string | null;
 *   getState: () => 'loading' | 'ready' | 'error';
 *   reset: () => void;
 *   destroy: () => void;
 * }}
 */
export function mountTurnstile({ container, action, onStateChange, siteKey }) {
  /** @type {string | null} */
  let token = null;
  let state = /** @type {'loading' | 'ready' | 'error'} */ ('loading');
  /** @type {string | null} */
  let widgetId = null;
  let destroyed = false;

  const errorEl = container?.parentElement?.querySelector(
    `#${container.id}-error`
  );

  /**
   * @param {'loading' | 'ready' | 'error'} next
   * @param {string | null} [nextToken]
   */
  function setState(next, nextToken = null) {
    state = next;
    token = nextToken;
    if (!destroyed && typeof onStateChange === 'function') {
      onStateChange(state, token);
    }
  }

  /** @param {string} message */
  function showError(message) {
    if (!errorEl) return;
    errorEl.innerHTML = '';
    const text = document.createElement('span');
    text.textContent = `${message} `;
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'link-btn';
    retry.textContent = 'Retry verification';
    retry.addEventListener('click', () => {
      errorEl.innerHTML = '';
      setState('loading');
      render();
    });
    errorEl.append(text, retry);
  }

  async function render() {
    if (!container || destroyed) return;
    try {
      const turnstile = /** @type {any} */ (await loadTurnstileScript());
      if (destroyed || !container.isConnected) return;
      if (widgetId !== null) {
        try {
          turnstile.remove(widgetId);
        } catch {
          // Widget already gone (SPA re-render); render fresh below.
        }
        widgetId = null;
      }
      container.innerHTML = '';
      widgetId = turnstile.render(container, {
        sitekey: siteKey || resolveTurnstileSiteKey(),
        action,
        theme: 'auto',
        callback: (/** @type {string} */ value) => {
          if (errorEl) errorEl.innerHTML = '';
          setState('ready', value || null);
        },
        'expired-callback': () => setState('loading'),
        'error-callback': () => {
          setState('error');
          showError('Security verification could not load.');
        },
      });
    } catch {
      if (destroyed) return;
      setState('error');
      showError('Security verification could not load.');
    }
  }

  render();

  return {
    getToken: () => token,
    getState: () => state,
    reset() {
      token = null;
      const win = /** @type {any} */ (
        typeof window !== 'undefined' ? window : null
      );
      if (win?.turnstile && widgetId !== null) {
        try {
          win.turnstile.reset(widgetId);
          setState('loading');
          return;
        } catch {
          // Fall through to full re-render.
        }
      }
      setState('loading');
      render();
    },
    destroy() {
      destroyed = true;
      const win = /** @type {any} */ (
        typeof window !== 'undefined' ? window : null
      );
      if (win?.turnstile && widgetId !== null) {
        try {
          win.turnstile.remove(widgetId);
        } catch {
          // Already removed by SPA teardown.
        }
      }
      widgetId = null;
      token = null;
    },
  };
}

/**
 * Wire a submit button to captcha state: disabled while loading, enabled
 * with a token or on widget error (fail-open client-side; see header note).
 *
 * @param {{
 *   container: HTMLElement | null;
 *   submitBtn: HTMLButtonElement | null;
 *   action: string;
 * }} params
 */
export function bindTurnstileToSubmit({ container, submitBtn, action }) {
  if (submitBtn) submitBtn.disabled = true;
  const captcha = mountTurnstile({
    container,
    action,
    onStateChange(state) {
      if (!submitBtn) return;
      // Don't fight the form's own pending state: only manage the button
      // when it still shows its idle label (data-captcha-idle marker).
      if (submitBtn.dataset.captchaIdle !== 'false') {
        submitBtn.disabled = state === 'loading';
      }
    },
  });
  return captcha;
}
