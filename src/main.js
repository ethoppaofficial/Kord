/**
 * Module: main.js.
 * Full documentation: docs/codebase/02-COMPONENTS.md
 */
import './styles/tokens.css';
import './styles/globals.css';
import { mountApp } from './app/app.js';

// SEC-09: delegated image-error fallback (replaces inline onerror
// handlers, which the Content-Security-Policy blocks). Error events do
// not bubble, so listen in the capture phase.
document.addEventListener(
  'error',
  (event) => {
    const target = /** @type {HTMLElement | null} */ (event.target);
    if (target?.tagName === 'IMG' && target.hasAttribute('data-img-fallback')) {
      target.style.display = 'none';
      const fallback = /** @type {HTMLElement | null} */ (target.nextElementSibling);
      if (fallback) fallback.style.display = 'flex';
    }
  },
  true
);

const rootEl = document.getElementById('root');
if (rootEl) {
  mountApp(rootEl);
}
