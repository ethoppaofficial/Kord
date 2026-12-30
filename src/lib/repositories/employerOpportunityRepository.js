/**
 * Repository (Supabase data access): employerOpportunityRepository.js. Exports: normaliseRequiredSkills, listMyOpportunities, saveEmployerOpportunity, submitOpportunityForReview, publishOpportunity, closeOpportunity.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
import { requireSupabaseClient, supabase } from '../supabase.js';
import { validateOpportunityForm } from '../validators.js';

/**
 * Employer-scoped opportunity operations. Draft/content writes use the
 * RLS + guard-trigger protected table path; lifecycle transitions use
 * RPCs that re-verify membership, role, verification and the
 * first-listing unlock in the database.
 */

const LEVELS = ['declared', 'practising', 'demonstrated', 'verified'];

/**
 * Normalise required skills preserving neededLevel per slug.
 * @param {Array<{ slug: string; neededLevel?: string }> | undefined} requiredSkills
 * @param {string[] | undefined} requiredSkillSlugs
 */
export function normaliseRequiredSkills(requiredSkills, requiredSkillSlugs) {
  const bySlug = new Map();
  for (const entry of requiredSkills || []) {
    if (!entry?.slug) continue;
    bySlug.set(entry.slug, {
      slug: entry.slug,
      neededLevel: LEVELS.includes(String(entry.neededLevel)) ? String(entry.neededLevel) : 'practising',
    });
  }
  for (const slug of requiredSkillSlugs || []) {
    if (!bySlug.has(slug)) bySlug.set(slug, { slug, neededLevel: 'practising' });
  }
  const skills = [...bySlug.values()];
  return { requiredSkills: skills, requiredSkillSlugs: skills.map((s) => s.slug) };
}

/**
 * @param {string} organisationId
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @returns {Promise<import('../../types/kord.d.ts').Opportunity[]>}
 */
export async function listMyOpportunities(organisationId, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client.rpc('list_my_opportunities', {
    p_organisation_id: organisationId,
  });
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

/**
 * Create or update a listing's content. `status` may be draft (always),
 * pending_review (verified org, owner/recruiter) or published (only when
 * direct publishing is unlocked) — the database enforces all of it.
 * @param {Partial<import('../../types/kord.d.ts').Opportunity> & {
 *   organisationId: string; title: string; opportunityType: string;
 *   workMode: string; summary: string; status?: string;
 * }} payload
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function saveEmployerOpportunity(payload, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const status = payload.status || 'draft';
  const { requiredSkills, requiredSkillSlugs } = normaliseRequiredSkills(
    payload.requiredSkills, payload.requiredSkillSlugs
  );
  const { valid, errors } = validateOpportunityForm(
    { ...payload, requiredSkillSlugs },
    { requireApplyUrl: status === 'pending_review' || status === 'published' }
  );
  if (!valid) throw new Error(Object.values(errors)[0]);

  const deadline = payload.applicationDeadline || null;
  const row = {
    title: payload.title.trim(),
    // Display snapshot is forced from the organisation record by trigger.
    organization: payload.organization || 'Organisation',
    opportunity_type: payload.opportunityType,
    work_mode: payload.workMode,
    location: (payload.location || 'Remote').trim() || 'Remote',
    summary: payload.summary.trim(),
    about_role: (payload.aboutRole || payload.summary).trim(),
    responsibilities: payload.responsibilities || [],
    requirements: payload.requirements || [],
    required_skills: requiredSkills,
    required_skill_slugs: requiredSkillSlugs,
    other_info: payload.otherInfo || {},
    org_tips: payload.orgTips || {},
    apply_url: (payload.applyUrl || '').trim(),
    organisation_id: payload.organisationId,
    status,
    compensation: (payload.compensation || '').trim() || null,
    duration: (payload.duration || '').trim() || null,
    application_deadline: deadline,
    // Deadline doubles as visibility expiry so expired listings hide.
    expires_at: payload.expiresAt || deadline,
  };

  if (payload.id) {
    const { data, error } = await client
      .from('opportunities')
      .update(row)
      .eq('id', payload.id)
      .select('id, status')
      .single();
    if (error) throw error;
    return data;
  }
  const { data, error } = await client
    .from('opportunities')
    .insert(row)
    .select('id, status')
    .single();
  if (error) throw error;
  return data;
}

/** @param {string} id @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride] */
export async function submitOpportunityForReview(id, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client.rpc('submit_opportunity_for_review', { p_opportunity_id: id });
  if (error) throw error;
  return data;
}

/** @param {string} id @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride] */
export async function publishOpportunity(id, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client.rpc('publish_opportunity', { p_opportunity_id: id });
  if (error) throw error;
  return data;
}

/** @param {string} id @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride] */
export async function closeOpportunity(id, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client.rpc('close_opportunity', { p_opportunity_id: id });
  if (error) throw error;
  return data;
}
