/**
 * Core library module: greeting.js. Exports: extractFirstName, getLocalTimezone, periodForHour, getTimePeriodForTimezone, buildUserGreeting, bindLiveGreeting.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
/**
 * Dashboard greeting, based on the user's own device timezone and clock.
 *
 * The greeting deliberately follows the browser's local time
 * (`Intl.DateTimeFormat().resolvedOptions().timeZone` + local `Date`),
 * not IP geolocation: an IP lookup reflects the ISP/VPN exit point,
 * which can be hours away from where the user actually is, and it made
 * the greeting wrong (and blocked dashboard rendering on a network
 * fetch). Device local time is what the user sees on their own clock,
 * so it is what the greeting must match.
 */

const HONORIFIC_PATTERN = /^(mr|mrs|ms|miss|mx|dr|prof|eng|engr|sir|chief)\.?$/i;

/**
 * @param {unknown} fullName
 * @param {string} [fallback]
 */
export function extractFirstName(fullName, fallback = 'there') {
  const clean = String(fullName || '').trim();
  if (!clean) return fallback;
  const parts = clean.split(/\s+/);
  if (parts.length >= 2 && HONORIFIC_PATTERN.test(parts[0])) {
    return `${parts[0]} ${parts[1]}`;
  }
  return parts[0];
}

/** @param {unknown} tz @returns {tz is string} */
function isValidTimeZone(tz) {
  if (!tz || typeof tz !== 'string') return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/**
 * The user's current timezone as reported by their browser/device.
 * Falls back to 'UTC' only if the platform reports nothing usable;
 * the hour itself still comes from the local clock in that case.
 */
export function getLocalTimezone() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (isValidTimeZone(tz)) return tz;
  } catch {
    // fall through
  }
  return 'UTC';
}

/**
 * Greeting period for an hour of the user's local day:
 *   05:00–11:59  morning
 *   12:00–16:59  afternoon
 *   17:00–21:59  evening
 *   22:00–04:59  night ("Good evening" — "good night" is a farewell,
 *                not a greeting, so late-night sign-ins keep evening)
 * @param {number} hour 0–23 local hour
 */
export function periodForHour(hour) {
  if (hour >= 5 && hour < 12) return { period: 'morning', greeting: 'Good morning' };
  if (hour >= 12 && hour < 17) return { period: 'afternoon', greeting: 'Good afternoon' };
  if (hour >= 17 && hour < 22) return { period: 'evening', greeting: 'Good evening' };
  return { period: 'night', greeting: 'Good evening' };
}

/**
 * @param {string} timezone IANA timezone the hour is read in
 * @param {Date} [date]
 */
export function getTimePeriodForTimezone(timezone, date = new Date()) {
  const safeTz = isValidTimeZone(timezone) ? timezone : getLocalTimezone();
  let hour = date.getHours();

  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: safeTz,
      hour: 'numeric',
      hour12: false,
    }).formatToParts(date);
    const hourPart = parts.find((p) => p.type === 'hour')?.value;
    const parsedHour = Number(hourPart);
    if (!Number.isNaN(parsedHour)) {
      hour = parsedHour === 24 ? 0 : parsedHour;
    }
  } catch {
    // fallback to local Date hour
  }

  let localTime;
  try {
    localTime = new Intl.DateTimeFormat('en-US', {
      timeZone: safeTz,
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(date);
  } catch {
    localTime = '';
  }

  return { ...periodForHour(hour), hour, localTime, timezone: safeTz };
}

/**
 * Synchronous: no network, no IP lookup. The timezone is the user's
 * browser/device timezone and the hour is their local clock hour.
 * @param {Partial<import('../types/kord.d.ts').KordUser> | null | undefined} user
 * @param {Date} [date]
 */
export function buildUserGreeting(user, date = new Date()) {
  const firstName =
    String(user?.firstName || '').trim() ||
    extractFirstName(user?.fullName, user?.email?.split('@')[0] || 'there');

  const timezone = getLocalTimezone();
  const { period, greeting, localTime } = getTimePeriodForTimezone(timezone, date);

  return {
    text: `${greeting}, ${firstName}`,
    greeting,
    firstName,
    period,
    timezone,
    localTime,
    source: 'browser',
  };
}

/**
 * Keep a rendered greeting correct while the page stays open across a
 * period boundary (e.g. dashboard opened 11:58, still open at 12:01).
 * The element must carry `data-user-greeting`. Checks every 30s and
 * stops itself once the element leaves the DOM (route change), so no
 * teardown hook is needed from the page.
 * @param {ParentNode} root
 * @param {Partial<import('../types/kord.d.ts').KordUser> | null | undefined} user
 */
export function bindLiveGreeting(root, user) {
  const el = root.querySelector('[data-user-greeting]');
  if (!el) return;
  const refresh = () => {
    const { text } = buildUserGreeting(user);
    if (el.textContent !== text) el.textContent = text;
  };
  refresh();
  const timer = setInterval(() => {
    if (!el.isConnected) {
      clearInterval(timer);
      return;
    }
    refresh();
  }, 30_000);
}
