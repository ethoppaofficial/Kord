/**
 * Repository (Supabase data access): skillsRepository.js. Exports: getUserSkills, declareUserSkill.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
import { requireSupabaseClient, supabase } from '../supabase.js';

/**
 * @param {string} userId
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @returns {Promise<import('../../types/kord.d.ts').UserSkill[]>}
 */
export async function getUserSkills(userId, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client
    .from('user_skills')
    .select('*')
    .eq('user_id', userId);
  if (error) throw error;
  return (data || []).map((row) => ({
    id: row.id,
    userId: row.user_id,
    skillId: row.skill_id,
    level: row.level,
    updatedAt: row.updated_at,
  }));
}

/**
 * @param {string} _userId
 * @param {string} skillId
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function declareUserSkill(_userId, skillId, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client.rpc('declare_user_skill', { p_skill_id: skillId });
  if (error) throw error;
  return data;
}
