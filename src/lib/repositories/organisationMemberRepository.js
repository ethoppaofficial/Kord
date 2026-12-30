/**
 * Repository (Supabase data access): organisationMemberRepository.js. Exports: listOrganisationMembers, manageOrganisationMember.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
import { requireSupabaseClient, supabase } from '../supabase.js';

/**
 * Membership lookup + owner-managed team changes. The database blocks
 * self-promotion and self-reactivation; v1 UI is owner-only.
 */

/**
 * @param {string} organisationId
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function listOrganisationMembers(organisationId, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client
    .from('organisation_members')
    .select('id, organisation_id, user_id, member_role, membership_status, created_at, updated_at')
    .eq('organisation_id', organisationId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data || []).map((m) => ({
    id: m.id,
    organisationId: m.organisation_id,
    userId: m.user_id,
    memberRole: m.member_role,
    membershipStatus: m.membership_status,
    createdAt: m.created_at,
    updatedAt: m.updated_at,
  }));
}

/**
 * @param {string} organisationId
 * @param {string} userId
 * @param {string} memberRole owner|recruiter|editor
 * @param {string} membershipStatus active|invited|revoked
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function manageOrganisationMember(
  organisationId, userId, memberRole, membershipStatus, clientOverride = supabase
) {
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client.rpc('manage_organisation_member', {
    p_organisation_id: organisationId,
    p_user_id: userId,
    p_member_role: memberRole,
    p_membership_status: membershipStatus,
  });
  if (error) throw error;
  return data;
}
