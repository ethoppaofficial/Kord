/**
 * Repository (Supabase data access): attemptUnlockRepository.js. Exports: getAttemptStatus, requestAttemptUnlock, adminListAttemptUnlocks, adminDecideAttemptUnlock.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
import { requireSupabaseClient, supabase } from '../supabase.js';

/**
 * @typedef {{ kind: string, targetId: string, attemptsUsed: number, allowance: number,
 *   attemptsRemaining: number, latestStatus: string | null, unlockPending: boolean,
 *   exhausted: boolean }} AttemptStatus
 */

/**
 * @param {'lesson_assignment'|'challenge'} kind
 * @param {string} targetId
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @returns {Promise<AttemptStatus>}
 */
export async function getAttemptStatus(kind, targetId, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client.rpc('get_attempt_status', {
    p_kind: kind,
    p_target_id: targetId,
  });
  if (error) throw new Error(error.message);
  return /** @type {AttemptStatus} */ (data);
}

/**
 * @param {'lesson_assignment'|'challenge'} kind
 * @param {string} targetId
 * @param {string} note
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function requestAttemptUnlock(kind, targetId, note, clientOverride = supabase) {
  const clean = String(note || '').trim();
  if (clean.length < 20) {
    throw new Error('Explain what you will change in your next attempt (at least 20 characters).');
  }
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client.rpc('request_attempt_unlock', {
    p_kind: kind,
    p_target_id: targetId,
    p_note: clean,
  });
  if (error) throw new Error(error.message);
  return data;
}

/**
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @returns {Promise<Array<Record<string, any>>>}
 */
export async function adminListAttemptUnlocks(clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client.rpc('admin_list_attempt_unlocks', {});
  if (error) throw new Error(error.message);
  return Array.isArray(data) ? data : [];
}

/**
 * @param {string} requestId
 * @param {boolean} grant
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function adminDecideAttemptUnlock(requestId, grant, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client.rpc('admin_decide_attempt_unlock', {
    p_request_id: requestId,
    p_grant: grant,
  });
  if (error) throw new Error(error.message);
  return data;
}
