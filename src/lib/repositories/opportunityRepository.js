/**
 * Repository (Supabase data access): opportunityRepository.js. Exports: getMatchTier, listOpportunities, listRankedOpportunities, getOpportunityByIdForUser, adminUpsertOpportunity, adminDeleteOpportunity.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
import { requireSupabaseClient, supabase } from '../supabase.js';
import { PROGRESSION_RANK, PROGRESSION_WEIGHT, PROGRESSION_LABEL } from '../constants.js';
import { getUserSkills } from './skillsRepository.js';
import { listSkills } from './contentRepository.js';
import { buildIdempotencyKey, runIdempotent } from '../idempotency.js';
import { validateOpportunityForm } from '../validators.js';
import { normaliseRequiredSkills } from './employerOpportunityRepository.js';

/** @param {number} pct */
export function getMatchTier(pct) {
  if (pct >= 80) return 'Strong match';
  if (pct >= 60) return 'Good match';
  if (pct >= 35) return 'Developing match';
  return 'Early match';
}

/**
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @returns {Promise<import('../../types/kord.d.ts').Opportunity[]>}
 */
export async function listOpportunities(clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  // Public view enforces published + unexpired + (legacy OR verified
  // organisation) and exposes public columns only. The filter below is
  // defence in depth; ranking semantics are unchanged.
  const { data, error } = await client
    .from('public_opportunities')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  const now = Date.now();
  return (data || [])
    .filter((o) => (o.status || 'published') === 'published'
      && (!o.expires_at || Date.parse(o.expires_at) > now))
    .map((o) => ({
      id: o.id,
      title: o.title,
      organization: o.organization,
      opportunityType: o.opportunity_type,
      workMode: o.work_mode,
      location: o.location,
      summary: o.summary,
      aboutRole: o.about_role || o.summary,
      responsibilities: o.responsibilities || [],
      requirements: o.requirements || [],
      requiredSkills: o.required_skills || [],
      requiredSkillSlugs: o.required_skill_slugs || [],
      otherInfo: o.other_info || {},
      orgTips: o.org_tips || {},
      applyUrl: o.apply_url || '',
      isSample: Boolean(o.is_sample),
      status: o.status || 'published',
      organisationId: o.organisation_id || null,
      organisationSlug: o.organisation_slug || null,
      organisationLogoUrl: o.organisation_logo_url || null,
      organisationWebsiteUrl: o.organisation_website_url || null,
      organisationCountry: o.organisation_country || null,
      compensation: o.compensation || o.other_info?.compensation || null,
      duration: o.duration || o.other_info?.duration || null,
      applicationDeadline: o.application_deadline || null,
      expiresAt: o.expires_at || null,
      publishedAt: o.published_at || null,
      createdAt: o.created_at || null,
    }));
}

/**
 * SEC-03: evidence comes from the learner's own attempts/submissions only.
 * Quizzes/challenges are gated rows, so scanning them would return empty for
 * non-enrolled learners (and must not be used to derive CTA ids). Attempts
 * and submissions carry course_id, which maps to skills via public course
 * metadata.
 * @param {string} userId
 * @param {string} skillId
 * @param {{
 *   courseIdsBySkillId: Map<string, Set<string>>;
 *   quizAttempts: Array<{ userId: string; quizId: string; courseId?: string | null; percentage?: number }>;
 *   submissions: Array<{ userId: string; challengeId: string; courseId?: string | null; status: string; rubricTotal?: number | null; rubricMax?: number }>;
 * }} state
 */
function getSkillEvidenceForUser(userId, skillId, state) {
  const courseIds = state.courseIdsBySkillId.get(skillId) || new Set();
  const attempts = state.quizAttempts.filter(
    (qa) => qa.userId === userId && qa.courseId && courseIds.has(qa.courseId)
  );
  const bestQuizPct =
    attempts.length > 0 ? Math.max(...attempts.map((a) => Number(a.percentage || 0))) : 0;

  const reviewedSubs = state.submissions.filter(
    (s) =>
      s.userId === userId &&
      s.courseId &&
      courseIds.has(s.courseId) &&
      s.status === 'approved' &&
      s.rubricTotal != null &&
      Boolean(s.rubricMax)
  );
  const bestReviewedPct =
    reviewedSubs.length > 0
      ? Math.max(...reviewedSubs.map((s) => Math.round((Number(s.rubricTotal) / Number(s.rubricMax)) * 100)))
      : 0;

  return { bestQuizPct, bestReviewedPct };
}

/**
 * @param {{
 *   skill: { id: string; slug: string; title: string; skillCheckQuizId?: string | null; challengeId?: string | null };
 *   neededLevel: string;
 *   userLevel: string | null;
 *   bestQuizPct: number;
 *   bestReviewedPct: number;
 * }} params
 */
function computeSkillRowScore({ skill, neededLevel, userLevel, bestQuizPct, bestReviewedPct }) {
  /** @type {Record<string, number>} */
  const rankMap = PROGRESSION_RANK;
  /** @type {Record<string, string>} */
  const labelMap = PROGRESSION_LABEL;
  /** @type {Record<string, number>} */
  const weightMap = PROGRESSION_WEIGHT;

  const neededRank = rankMap[neededLevel] || 2;
  const userRank = userLevel ? rankMap[userLevel] || 0 : 0;

  if (!userLevel || userRank < neededRank) {
    return {
      slug: skill.slug,
      skillId: skill.id,
      title: skill.title,
      skillCheckQuizId: skill.skillCheckQuizId || null,
      challengeId: skill.challengeId || null,
      neededLevel,
      neededLabel: labelMap[neededLevel] || 'Practising',
      userLevel: userLevel || null,
      userLabel: userLevel ? labelMap[userLevel] || 'Declared' : 'Not started',
      levelPart: 0,
      evidencePart: 0,
      skillScore: 0,
      bestQuizPct,
      bestReviewedPct,
      isMissing: true,
    };
  }

  const weight = weightMap[userLevel] || 0.3;
  const levelPart = weight * 0.7;
  const evidenceAvg = (bestQuizPct + bestReviewedPct) / 2 / 100;
  const evidencePart = evidenceAvg * 0.3;
  const skillScore = Math.round((levelPart + evidencePart) * 100);

  return {
    slug: skill.slug,
    skillId: skill.id,
    title: skill.title,
    skillCheckQuizId: skill.skillCheckQuizId || null,
    challengeId: skill.challengeId || null,
    neededLevel,
    neededLabel: labelMap[neededLevel] || 'Practising',
    userLevel,
    userLabel: labelMap[userLevel] || 'Declared',
    levelPart: Number(levelPart.toFixed(2)),
    evidencePart: Number(evidencePart.toFixed(2)),
    skillScore,
    bestQuizPct,
    bestReviewedPct,
    isMissing: false,
  };
}

/**
 * @param {string | null | undefined} userId
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function listRankedOpportunities(userId, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const [opportunities, skills, userSkills] = await Promise.all([
    listOpportunities(client),
    listSkills({ client }),
    userId ? getUserSkills(userId, client) : Promise.resolve([]),
  ]);

  // SEC-03: no all-quizzes/all-challenges scan (gated rows). Own evidence
  // only; empty attempts/submissions are a normal state, not an error.
  const [attemptsRes, submissionsRes] = await Promise.all([
    userId
      ? client.from('quiz_attempts').select('quiz_id, course_id, percentage').eq('user_id', userId)
      : Promise.resolve({ data: [], error: null }),
    userId
      ? client
          .from('submissions')
          .select('challenge_id, course_id, status, rubric_total, rubric_max')
          .eq('user_id', userId)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (attemptsRes.error) throw attemptsRes.error;
  if (submissionsRes.error) throw submissionsRes.error;

  /** @type {Map<string, Set<string>>} */
  const courseIdsBySkillId = new Map();
  skills.forEach((skill) => {
    const ids = new Set((skill.courses || []).map((c) => c.id).filter(Boolean));
    courseIdsBySkillId.set(skill.id, ids);
  });

  const evidenceState = {
    courseIdsBySkillId,
    quizAttempts: (attemptsRes.data || []).map((a) => ({
      userId: userId || '',
      quizId: a.quiz_id,
      courseId: a.course_id || null,
      percentage: a.percentage,
    })),
    submissions: (submissionsRes.data || []).map((s) => ({
      userId: userId || '',
      challengeId: s.challenge_id,
      courseId: s.course_id || null,
      status: s.status,
      rubricTotal: s.rubric_total,
      rubricMax: s.rubric_max,
    })),
  };

  const skillBySlug = new Map(skills.map((s) => [s.slug, s]));
  const userSkillBySkillId = new Map(userSkills.map((us) => [us.skillId, us]));

  return opportunities
    .map((opp) => {
      const reqDefs =
        Array.isArray(opp.requiredSkills) && opp.requiredSkills.length > 0
          ? opp.requiredSkills
          : (opp.requiredSkillSlugs || []).map((slug) => ({ slug, neededLevel: 'practising' }));

      const breakdown = /** @type {ReturnType<typeof computeSkillRowScore>[]} */ ([]);
      const matchedSkills = /** @type {import('../../types/kord.d.ts').OpportunityMatchSkill[]} */ ([]);
      const missingSkills = /** @type {import('../../types/kord.d.ts').OpportunityMatchSkill[]} */ ([]);

      reqDefs.forEach((def) => {
        const rawSkill = skillBySlug.get(def.slug) || {
          id: def.slug,
          slug: def.slug,
          title: def.slug,
          skillCheckQuizId: null,
          challengeId: null,
        };
        // SEC-03: quiz/challenge CTA ids come only from accessible rows
        // (listSkills metadata carries none), so they stay null here and the
        // UI falls back to explore/enrol prompts instead of gated links.
        const skill = {
          ...rawSkill,
          skillCheckQuizId: rawSkill.skillCheckQuizId || null,
          challengeId: rawSkill.challengeId || null,
        };

        const userSkill = userSkillBySkillId.get(skill.id);
        const evidence =
          userId && evidenceState
            ? getSkillEvidenceForUser(userId, skill.id, evidenceState)
            : { bestQuizPct: 0, bestReviewedPct: 0 };

        const row = computeSkillRowScore({
          skill,
          neededLevel: def.neededLevel || 'practising',
          userLevel: userSkill?.level || null,
          bestQuizPct: evidence.bestQuizPct,
          bestReviewedPct: evidence.bestReviewedPct,
        });

        breakdown.push(row);
        if (row.isMissing) {
          missingSkills.push({ slug: skill.slug, title: skill.title, neededLabel: row.neededLabel });
        } else {
          matchedSkills.push({ slug: skill.slug, title: skill.title, level: row.userLevel, label: row.userLabel });
        }
      });

      const matchPercent =
        breakdown.length > 0
          ? Math.round(breakdown.reduce((acc, r) => acc + r.skillScore, 0) / breakdown.length)
          : 0;

      // Compute projected match lift if the lowest-scoring skill reaches Demonstrated (or Verified)
      const sortedLowest = breakdown.slice().sort((a, b) => a.skillScore - b.skillScore);
      const focusRow = sortedLowest[0] || null;
      let projectedMatchPercent = matchPercent;
      let projectedTargetLabel = 'Demonstrated';

      if (focusRow && breakdown.length > 0) {
        const rankByLevel = /** @type {Record<string, number>} */ (PROGRESSION_RANK);
        const currentRank = focusRow.userLevel ? rankByLevel[focusRow.userLevel] || 0 : 0;
        const targetLevel = currentRank >= 3 ? 'verified' : 'demonstrated';
        projectedTargetLabel = PROGRESSION_LABEL[targetLevel];
        const simulatedRow = computeSkillRowScore({
          skill: {
            id: focusRow.skillId,
            slug: focusRow.slug,
            title: focusRow.title,
            skillCheckQuizId: focusRow.skillCheckQuizId,
            challengeId: focusRow.challengeId,
          },
          neededLevel: focusRow.neededLevel,
          userLevel: targetLevel,
          bestQuizPct: Math.max(focusRow.bestQuizPct, 75),
          bestReviewedPct: targetLevel === 'verified' ? Math.max(focusRow.bestReviewedPct, 80) : focusRow.bestReviewedPct,
        });
        const totalWithoutFocus = breakdown
          .filter((r) => r.slug !== focusRow.slug)
          .reduce((sum, r) => sum + r.skillScore, 0);
        projectedMatchPercent = Math.round((totalWithoutFocus + simulatedRow.skillScore) / breakdown.length);
      }

      return {
        ...opp,
        matchPercent,
        matchTier: getMatchTier(matchPercent),
        breakdown,
        matchedSkills,
        missingSkills,
        focusSkill: focusRow,
        projectedMatchPercent,
        projectedTargetLabel,
      };
    })
    .sort((a, b) => b.matchPercent - a.matchPercent);
}

/**
 * @param {string} oppId
 * @param {string | null | undefined} userId
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function getOpportunityByIdForUser(oppId, userId, clientOverride = supabase) {
  const ranked = await listRankedOpportunities(userId, clientOverride);
  return ranked.find((o) => o.id === oppId) || null;
}

/**
 * @param {Partial<import('../../types/kord.d.ts').Opportunity> & {
 *   title: string;
 *   organization: string;
 *   opportunityType: string;
 *   workMode: string;
 *   location: string;
 *   summary: string;
 * }} payload
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function adminUpsertOpportunity(payload, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const { requiredSkills, requiredSkillSlugs } = normaliseRequiredSkills(
    payload.requiredSkills, payload.requiredSkillSlugs
  );
  const { valid, errors } = validateOpportunityForm({ ...payload, requiredSkillSlugs });
  if (!valid) throw new Error(Object.values(errors)[0]);
  if (!String(payload.organization || '').trim()) {
    throw new Error('Organization is required.');
  }
  const key = buildIdempotencyKey('admin-opp', payload.id || payload.title, payload.organization);
  return runIdempotent(key, async () => {
    const { data, error } = await client.rpc('admin_upsert_opportunity', {
      p_payload: {
        id: payload.id || null,
        title: payload.title,
        organization: payload.organization,
        opportunityType: payload.opportunityType,
        workMode: payload.workMode,
        location: payload.location,
        summary: payload.summary,
        aboutRole: payload.aboutRole || payload.summary,
        responsibilities: payload.responsibilities || [],
        requirements: payload.requirements || [],
        // neededLevel preserved per skill (previously flattened).
        requiredSkills,
        requiredSkillSlugs,
        otherInfo: payload.otherInfo || {},
        orgTips: payload.orgTips || {},
        applyUrl: payload.applyUrl ? String(payload.applyUrl).trim() : '',
        compensation: payload.compensation || payload.otherInfo?.compensation || null,
        duration: payload.duration || payload.otherInfo?.duration || null,
        applicationDeadline: payload.applicationDeadline || null,
        expiresAt: payload.expiresAt || payload.applicationDeadline || null,
        status: payload.status || null,
      },
    });
    if (error) throw error;
    return data;
  });
}

/**
 * @param {string} id
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function adminDeleteOpportunity(id, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const key = buildIdempotencyKey('admin-opp-del', id);
  return runIdempotent(key, async () => {
    const { error } = await client.from('opportunities').delete().eq('id', id);
    if (error) throw error;
  });
}
