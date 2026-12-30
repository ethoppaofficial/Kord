/**
 * Repository (Supabase data access): organisationRepository.js. Exports: registerOrganisation, getMyOrganisations, updateOrganisationProfile.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
import { requireSupabaseClient, supabase } from '../supabase.js';
import { validateOrganisationForm } from '../validators.js';

/**
 * Organisation registration + profile. All writes go through validating
 * RPCs; verification state is administrator-managed in the database.
 * @typedef {import('../../types/kord.d.ts').Organisation} Organisation
 */

/**
 * @param {{ name: string; websiteUrl: string; contactEmail: string; country?: string; description?: string; logoUrl?: string }} payload
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function registerOrganisation(payload, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const { valid, errors } = validateOrganisationForm(payload);
  if (!valid) throw new Error(Object.values(errors)[0]);
  const { data, error } = await client.rpc('register_organisation', {
    p_name: payload.name.trim(),
    p_website_url: payload.websiteUrl.trim(),
    p_contact_email: payload.contactEmail.trim(),
    p_country: (payload.country || '').trim(),
    p_description: (payload.description || '').trim(),
    p_logo_url: (payload.logoUrl || '').trim() || null,
  });
  if (error) throw error;
  return data;
}

/**
 * Organisations the signed-in user actively belongs to (never includes
 * private admin verification notes).
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @returns {Promise<Organisation[]>}
 */
export async function getMyOrganisations(clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client.rpc('get_my_organisations');
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

/**
 * @param {string} organisationId
 * @param {{ name: string; websiteUrl: string; contactEmail: string; country?: string; description?: string; logoUrl?: string }} payload
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function updateOrganisationProfile(organisationId, payload, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const { valid, errors } = validateOrganisationForm(payload);
  if (!valid) throw new Error(Object.values(errors)[0]);
  const { data, error } = await client.rpc('update_organisation_profile', {
    p_organisation_id: organisationId,
    p_name: payload.name.trim(),
    p_website_url: payload.websiteUrl.trim(),
    p_contact_email: payload.contactEmail.trim(),
    p_country: (payload.country || '').trim(),
    p_description: (payload.description || '').trim(),
    p_logo_url: (payload.logoUrl || '').trim() || null,
  });
  if (error) throw error;
  return data;
}
