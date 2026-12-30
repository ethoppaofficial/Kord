/**
 * Core library module: reviewPolicy.js. Exports: MAX_ATTEMPTS, TURNAROUND_TARGET_BUSINESS_DAYS, TURNAROUND_MAX_BUSINESS_DAYS, TURNAROUND_TEXT, businessDaysBetween, queueAge.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
/**
 * Resubmission & turnaround policy (approved 2026-12-22).
 * 3 attempts per lesson assignment / challenge (initial + 2 resubmits);
 * after the final failed attempt the learner requests an admin unlock and
 * each grant adds exactly one attempt. Review turnaround: target 2 business
 * days, maximum 5.
 */
export const MAX_ATTEMPTS = 3;
export const TURNAROUND_TARGET_BUSINESS_DAYS = 2;
export const TURNAROUND_MAX_BUSINESS_DAYS = 5;
export const TURNAROUND_TEXT =
  'Expect feedback within 2 business days (maximum 5 business days).';

/**
 * Business days elapsed between two dates (Mon–Fri), fractional days ignored.
 * @param {string | Date} from
 * @param {string | Date} [to]
 * @returns {number}
 */
export function businessDaysBetween(from, to = new Date()) {
  const start = new Date(from);
  const end = new Date(to);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) return 0;
  let days = 0;
  const cursor = new Date(start);
  cursor.setHours(0, 0, 0, 0);
  const endDay = new Date(end);
  endDay.setHours(0, 0, 0, 0);
  while (cursor < endDay) {
    cursor.setDate(cursor.getDate() + 1);
    const dow = cursor.getDay();
    if (dow !== 0 && dow !== 6) days += 1;
  }
  return days;
}

/**
 * Queue age flag for a pending submission.
 * @param {string | Date} submittedAt
 * @param {string | Date} [now]
 * @returns {{ businessDays: number, level: 'ok'|'approaching'|'overdue', label: string }}
 */
export function queueAge(submittedAt, now = new Date()) {
  const businessDays = businessDaysBetween(submittedAt, now);
  const level =
    businessDays > TURNAROUND_MAX_BUSINESS_DAYS
      ? 'overdue'
      : businessDays >= TURNAROUND_MAX_BUSINESS_DAYS - 1
        ? 'approaching'
        : 'ok';
  const label =
    businessDays === 0
      ? 'Submitted today'
      : `Waiting ${businessDays} business day${businessDays === 1 ? '' : 's'}` +
        (level === 'overdue'
          ? ' · overdue (max 5)'
          : level === 'approaching'
            ? ' · approaching 5-day maximum'
            : '');
  return { businessDays, level, label };
}

/**
 * @param {number} attemptsUsed
 * @param {number} [allowance]
 * @returns {{ used: number, allowance: number, remaining: number, exhausted: boolean, label: string }}
 */
export function attemptSummary(attemptsUsed, allowance = MAX_ATTEMPTS) {
  const used = Math.max(0, Number(attemptsUsed) || 0);
  const allow = Math.max(MAX_ATTEMPTS, Number(allowance) || MAX_ATTEMPTS);
  const remaining = Math.max(0, allow - used);
  return {
    used,
    allowance: allow,
    remaining,
    exhausted: remaining === 0,
    label:
      remaining === 0
        ? `All ${allow} attempts used`
        : `Attempt ${used + 1} of ${allow} · ${remaining} remaining`,
  };
}
