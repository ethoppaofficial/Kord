/**
 * Repository (Supabase data access): adminOrganisationRepository.js. Exports: adminListOrganisations, adminSetOrganisationVerification, adminListOpportunities, adminApproveFirstListing, adminRejectListing, adminModerateListing.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
import { requireSupabaseClient, supabase } from '../supabase.js';

/**
 * Admin governance for organisations + listing moderation. Every RPC
 * requires AAL2 is_admin() in the database. Organisation verification
 * and first-listing approval are separate actions by design.
 */

/**
 * @param {string | null} [status]
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function adminListOrganisations(status = null, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client.rpc('admin_list_organisations', { p_status: status });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

/**
 * @param {string} organisationId
 * @param {string} action verify|reject|suspend|restore
 * @param {{ notes?: string | null; feedback?: string | null }} [opts]
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function adminSetOrganisationVerification(
  organisationId, action, { notes = null, feedback = null } = {}, clientOverride = supabase
) {
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client.rpc('admin_set_organisation_verification', {
    p_organisation_id: organisationId,
    p_action: action,
    p_notes: notes,
    p_feedback: feedback,
  });
  if (error) throw error;
  return data;
}

/** @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride] */
export async function adminListOpportunities(clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client.rpc('admin_list_opportunities');
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

/**
 * Atomically publish a pending first listing and unlock direct publishing.
 * @param {string} opportunityId
 * @param {string | null} [notes]
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function adminApproveFirstListing(opportunityId, notes = null, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client.rpc('admin_approve_first_listing', {
    p_opportunity_id: opportunityId,
    p_notes: notes,
  });
  if (error) throw error;
  return data;
}

/**
 * @param {string} opportunityId
 * @param {string} feedback employer-visible rejection reason (required)
 * @param {string | null} [internalNotes]
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function adminRejectListing(opportunityId, feedback, internalNotes = null, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client.rpc('admin_reject_listing', {
    p_opportunity_id: opportunityId,
    p_feedback: feedback,
    p_internal_notes: internalNotes,
  });
  if (error) throw error;
  return data;
}

/**
 * @param {string} opportunityId
 * @param {string} action suspend|close|restore
 * @param {{ feedback?: string | null; internalNotes?: string | null }} [opts]
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function adminModerateListing(
  opportunityId, action, { feedback = null, internalNotes = null } = {}, clientOverride = supabase
) {
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client.rpc('admin_moderate_listing', {
    p_opportunity_id: opportunityId,
    p_action: action,
    p_feedback: feedback,
    p_internal_notes: internalNotes,
  });
  if (error) throw error;
  return data;
}
