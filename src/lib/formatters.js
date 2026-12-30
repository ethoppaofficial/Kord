/**
 * Core library module: formatters.js. Exports: escapeHtml, safeHref, formatMinutes, formatDate, formatDateTime, slugify.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
/** @param {unknown} value */
export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * SEC-10: render-time URL allowlist for DB/user-sourced links.
 * Returns the URL only when its scheme is https:, http: or mailto:
 * (mailto must carry a plain address); anything else — javascript:,
 * data:, vbscript:, protocol-relative, whitespace/control-character
 * smuggling — returns '' so callers can omit the link entirely.
 * Always pass the result through escapeHtml when interpolating.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function safeHref(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  // Reject whitespace/control characters anywhere (scheme smuggling
  // such as "java\tscript:" or leading-space tricks) and HTML breakers.
  // eslint-disable-next-line no-control-regex -- intentional: control chars are the attack
  if (/[\s\u0000-\u001f\u007f<>"'`\\]/.test(raw)) return '';
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return '';
  }
  if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
    return parsed.hostname ? raw : '';
  }
  if (parsed.protocol === 'mailto:') {
    const address = parsed.pathname;
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) ? raw : '';
  }
  return '';
}

/** @param {number | string | null | undefined} totalMinutes */
export function formatMinutes(totalMinutes) {
  const mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem === 0 ? `${hrs}h` : `${hrs}h ${rem}m`;
}

/** @param {string | number | Date | null | undefined} iso */
export function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/** @param {string | number | Date | null | undefined} iso */
export function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** @param {unknown} text */
export function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** @param {number | string | null | undefined} bytes */
export function formatFileSize(bytes) {
  const n = Math.max(0, Number(bytes) || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}
