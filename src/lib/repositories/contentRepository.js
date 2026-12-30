/**
 * Repository (Supabase data access): contentRepository.js. Exports: validateCourseForPublish, normalizeCourseContentCounts, getCourseContentCounts, attachCourseContentCounts, listCategories, adminUpsertCategory.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
import { supabase, requireSupabaseClient } from '../supabase.js';
import { slugify } from '../formatters.js';
import { buildIdempotencyKey, runIdempotent } from '../idempotency.js';
import { normalizeVideoEntry } from '../videoProvider.js';
import { validateRubricWeights, DEFAULT_ALLOWED_MIME_TYPES } from '../validators.js';
import {
  CONTENT_PACKAGE_SCHEMA_VERSION,
  parseContentPackageJson,
  buildDryRunImportPlan,
  buildCourseExportPackage,
  validateLessonInstructionalContent,
} from '../contentPackage.js';
import { validateLessonPublishReadiness } from '../lessonArticle.js';

/**
 * @param {import('../../types/kord.d.ts').Course | null | undefined} course
 * @param {{ assessments?: import('../../types/kord.d.ts').Quiz[] | null; challenges?: import('../../types/kord.d.ts').Challenge[] | null }} [opts]
 */
export function validateCourseForPublish(course, { assessments = null, challenges = null } = {}) {
  /** @type {string[]} */
  const errors = [];
  if (!course) {
    return { valid: false, errors: ['Course does not exist.'] };
  }
  if (!course.title || String(course.title).trim().length < 3) {
    errors.push('Course title must be at least 3 characters.');
  }
  if (!course.description || String(course.description).trim().length < 15) {
    errors.push('Course description must be at least 15 characters.');
  }
  if (!course.skillId) {
    errors.push('Associate the course with a primary competency before publishing.');
  }
  if (!Array.isArray(course.outcomes) || course.outcomes.length === 0) {
    errors.push('Add at least 1 learning objective before publishing.');
  }
  const phases = (course.phases || []).filter(
    (p) => (p.publicationStatus || 'published') === 'published'
  );
  if (phases.length === 0) {
    errors.push('Course must contain at least 1 published module/phase before publishing.');
  } else {
    const publishedLessons = phases.flatMap((p) =>
      (p.lessons || []).filter((l) => (l.publicationStatus || 'published') === 'published')
    );
    if (publishedLessons.length === 0) {
      errors.push('Course must contain at least 1 published lesson before publishing.');
    } else {
      for (const l of publishedLessons) {
        const lessonCheck = validateLessonInstructionalContent(l);
        if (!lessonCheck.valid) {
          errors.push(
            `Lesson "${l.title || 'Untitled'}": ${lessonCheck.errors[0]?.message || 'needs structured instructional content.'}`
          );
        }
      }
    }
  }

  const rules = course.completionRules || {};
  const courseAssessments = assessments ?? course.assessments ?? null;
  const courseChallenges = challenges ?? course.challenges ?? null;

  if (rules.requireAllAssessments && Array.isArray(courseAssessments)) {
    const withQuestions = courseAssessments.filter(
      (q) => !Array.isArray(q.questions) || q.questions.length > 0
    );
    if (withQuestions.length === 0) {
      errors.push('Add at least 1 knowledge assessment before publishing.');
    }
  }

  if ((rules.requireChallengeSubmission || rules.requireChallengeApproval) && Array.isArray(courseChallenges)) {
    if (courseChallenges.length === 0) {
      errors.push('Add a Final Practical Challenge with a rubric before publishing.');
    } else {
      for (const ch of courseChallenges) {
        const rubricCheck = validateRubricWeights(ch.rubric || []);
        if (!rubricCheck.valid) {
          errors.push(`Challenge "${ch.title}": ${rubricCheck.error}`);
        }
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * SEC-03: counts-only course content totals from the
 * `course_content_counts(p_course_id)` RPC (anon + authenticated). The RPC
 * returns aggregate counts only — never lesson/quiz/challenge rows or titles —
 * so catalogue and locked-state UI can show real denominators without
 * querying gated tables (anon SELECT on lessons/resources/activities is
 * revoked, so those queries would fail with 42501).
 *
 * The normalizer is deliberately tolerant of the RPC's exact shape: a single
 * object, a one-row array, per-phase rows, snake_case or camelCase keys, and
 * an optional per-phase breakdown (`phase_counts` / `per_phase` / `phases`).
 *
 * @param {unknown} raw
 * @returns {import('../../types/kord.d.ts').CourseContentCounts | null}
 */
export function normalizeCourseContentCounts(raw) {
  const pick = (/** @type {Record<string, any>} */ obj, /** @type {string[]} */ keys) => {
    for (const key of keys) {
      const value = obj?.[key];
      if (value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value))) {
        return Math.max(0, Math.trunc(Number(value)));
      }
    }
    return null;
  };
  const readCounts = (/** @type {Record<string, any>} */ obj) => ({
    phases: pick(obj, ['phases', 'phase_count', 'phaseCount', 'total_phases', 'totalPhases', 'modules', 'module_count']),
    lessons: pick(obj, ['lessons', 'lesson_count', 'lessonCount', 'total_lessons', 'totalLessons']),
    assignments: pick(obj, [
      'assignments',
      'assignment_count',
      'assignmentCount',
      'lesson_assignments',
      'lesson_assignment_count',
      'total_assignments',
      'totalAssignments',
    ]),
    quizzes: pick(obj, ['quizzes', 'quiz_count', 'quizCount', 'assessments', 'assessment_count', 'total_quizzes', 'totalQuizzes']),
    challenges: pick(obj, ['challenges', 'challenge_count', 'challengeCount', 'total_challenges', 'totalChallenges']),
    activities: pick(obj, ['activities', 'activity_count', 'activityCount', 'total_activities', 'totalActivities']),
  });

  let row = raw;
  if (Array.isArray(row)) {
    if (row.length === 0) return null;
    // Per-phase rows: sum them and keep the breakdown.
    const looksPerPhase = row.some(
      (r) => r && typeof r === 'object' && (r.phase_id || r.phaseId)
    );
    if (looksPerPhase && row.length > 1) {
      /** @type {Record<string, import('../../types/kord.d.ts').PhaseContentCounts>} */
      const perPhase = {};
      const totals = { phases: row.length, lessons: 0, assignments: 0, quizzes: 0, challenges: 0, activities: 0 };
      let sawAny = false;
      row.forEach((r) => {
        const c = readCounts(r || {});
        const phaseId = r?.phase_id || r?.phaseId;
        if (phaseId) perPhase[String(phaseId)] = { phaseId: String(phaseId), ...c };
        (Object.keys(totals)).forEach((k) => {
          if (k !== 'phases' && c[/** @type {keyof typeof c} */ (k)] !== null) {
            totals[/** @type {keyof typeof totals} */ (k)] += Number(c[/** @type {keyof typeof c} */ (k)]);
            sawAny = true;
          }
        });
      });
      return sawAny ? { ...totals, perPhase } : null;
    }
    row = row[0];
  }
  if (!row || typeof row !== 'object') return null;
  const counts = readCounts(/** @type {Record<string, any>} */ (row));
  if (Object.values(counts).every((v) => v === null)) return null;

  const perPhaseRaw =
    /** @type {Record<string, any>} */ (row).phase_counts ||
    /** @type {Record<string, any>} */ (row).per_phase ||
    /** @type {Record<string, any>} */ (row).perPhase ||
    (Array.isArray(/** @type {Record<string, any>} */ (row).phases) ? /** @type {Record<string, any>} */ (row).phases : null);
  /** @type {Record<string, import('../../types/kord.d.ts').PhaseContentCounts>} */
  const perPhase = {};
  if (Array.isArray(perPhaseRaw)) {
    perPhaseRaw.forEach((r) => {
      const phaseId = r?.phase_id || r?.phaseId || r?.id;
      if (phaseId) perPhase[String(phaseId)] = { phaseId: String(phaseId), ...readCounts(r || {}) };
    });
  } else if (perPhaseRaw && typeof perPhaseRaw === 'object') {
    Object.entries(perPhaseRaw).forEach(([phaseId, r]) => {
      perPhase[String(phaseId)] = { phaseId: String(phaseId), ...readCounts(r || {}) };
    });
  }
  return { ...counts, perPhase };
}

/**
 * Fetches counts-only totals for one course. Returns null (never throws) when
 * the RPC is unavailable or errors, so catalogue pages degrade to visible-row
 * counts / enrol prompts instead of failing outright.
 * @param {string} courseId
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @returns {Promise<import('../../types/kord.d.ts').CourseContentCounts | null>}
 */
export async function getCourseContentCounts(courseId, clientOverride = supabase) {
  if (!courseId) return null;
  try {
    const client = requireSupabaseClient(clientOverride);
    if (typeof client.rpc !== 'function') return null;
    const { data, error } = await client.rpc('course_content_counts', { p_course_id: courseId });
    if (error) return null;
    return normalizeCourseContentCounts(data);
  } catch {
    return null;
  }
}

/**
 * Attaches `contentCounts` (and per-phase counts) to mapped courses in place.
 * @template {{ id: string; phases?: Array<{ id: string; contentCounts?: unknown }> }} T
 * @param {T[]} courses
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @returns {Promise<T[]>}
 */
export async function attachCourseContentCounts(courses, clientOverride = supabase) {
  await Promise.all(
    (courses || []).map(async (course) => {
      const counts = await getCourseContentCounts(course.id, clientOverride);
      if (!counts) return;
      /** @type {any} */ (course).contentCounts = counts;
      (course.phases || []).forEach((phase) => {
        const phaseCounts = counts.perPhase?.[phase.id];
        if (phaseCounts) phase.contentCounts = phaseCounts;
      });
    })
  );
  return courses;
}

/** True for Postgres permission errors (e.g. anon querying a revoked table). */
function isPermissionError(/** @type {any} */ error) {
  if (!error) return false;
  return (
    error.code === '42501' ||
    /permission denied/i.test(String(error.message || ''))
  );
}

/**
 * @param {{ skillId?: string | null; associatedSkillIds?: string[] | null }} course
 * @returns {string[]}
 */
function getCourseLinkedSkillIds(course) {
  return /** @type {string[]} */ (
    Array.from(new Set([course.skillId, ...(course.associatedSkillIds || [])].filter(Boolean)))
  );
}

/**
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @returns {Promise<import('../../types/kord.d.ts').Category[]>}
 */
export async function listCategories(clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client.from('categories').select('*').order('position');
  if (error) throw error;
  return data || [];
}

/**
 * @param {{ id?: string; name: string; slug?: string; description?: string; position?: number }} payload
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function adminUpsertCategory(
  { id, name, slug, description = '', position },
  clientOverride = supabase
) {
  const client = requireSupabaseClient(clientOverride);
  const cleanName = String(name || '').trim();
  const cleanSlug = slug ? slugify(slug) : slugify(cleanName);
  const key = buildIdempotencyKey('admin-category', id || cleanSlug, cleanName);

  return runIdempotent(key, async () => {
    const { data, error } = await client
      .from('categories')
      .upsert(
        {
          id: id || undefined,
          slug: cleanSlug,
          name: cleanName,
          description: String(description || '').trim(),
          position: Number(position || 99),
        },
        { onConflict: 'slug' }
      )
      .select()
      .single();
    if (error) throw error;
    return data;
  });
}

/**
 * @param {{
 *   includeDrafts?: boolean;
 *   includeArchived?: boolean;
 *   includeRetired?: boolean;
 *   client?: import('../../types/kord.d.ts').AppSupabaseClient | null;
 * }} [opts]
 * @returns {Promise<import('../../types/kord.d.ts').Skill[]>}
 */
export async function listSkills({
  includeDrafts = false,
  includeArchived = false,
  includeRetired = false,
  client: clientOverride = supabase,
} = {}) {
  const client = requireSupabaseClient(clientOverride);
  const [
    { data: skillsData, error },
    { data: coursesData, error: coursesError },
    { data: linksData, error: linksError },
  ] = await Promise.all([
    client.from('skills').select('*').order('title'),
    client
      .from('courses')
      .select(
        'id, skill_id, slug, title, difficulty, estimated_duration_weeks, publication_status, thumbnail_url, author_name, version, position'
      ),
    client.from('course_skills').select('course_id, skill_id'),
  ]);
  if (error) throw error;
  if (coursesError) throw coursesError;
  if (linksError) throw linksError;
  /** @type {Map<string, string[]>} */
  const extraLinksByCourse = new Map();
  (linksData || []).forEach((row) => {
    const existingLinks = extraLinksByCourse.get(row.course_id) || [];
    existingLinks.push(row.skill_id);
    extraLinksByCourse.set(row.course_id, existingLinks);
  });
  const courses = (coursesData || []).map((c) =>
    mapCourseSummary({
      ...c,
      course_skills: (extraLinksByCourse.get(c.id) || []).map((/** @type {string} */ sid) => ({ skill_id: sid })),
    })
  );

  return (skillsData || [])
    .map((s) => {
      const allSkillCourses = courses
        .filter((c) => getCourseLinkedSkillIds(c).includes(s.id))
        .sort((a, b) => Number(a.position || 0) - Number(b.position || 0));
      const publishedCourses = allSkillCourses.filter((c) => c.publicationStatus === 'published');
      const draftCourseCount = allSkillCourses.filter((c) => c.publicationStatus === 'draft').length;
      const archivedCourseCount = allSkillCourses.filter((c) => c.publicationStatus === 'archived').length;
      const visibleCourses = allSkillCourses.filter(
        (c) =>
          c.publicationStatus === 'published' ||
          (includeDrafts && c.publicationStatus === 'draft') ||
          (includeArchived && c.publicationStatus === 'archived')
      );
      return {
        ...s,
        categoryId: s.category_id,
        competencyExpectations: s.competency_expectations || '',
        prerequisites: s.prerequisites || [],
        supportedByCourseSlug: s.supported_by_course_slug || null,
        publicationStatus: s.publication_status || 'published',
        isCatalogueActive: s.is_catalogue_active !== false,
        retiredAt: s.retired_at || null,
        roadmapStatus: publishedCourses.length > 0 ? 'full' : 'coming_soon',
        estHours: Number(s.est_hours || 4),
        courses: visibleCourses,
        courseCount: publishedCourses.length,
        draftCourseCount,
        archivedCourseCount,
        totalCourseCount: allSkillCourses.length,
      };
    })
    .filter((s) => {
      const showRetired = includeRetired || includeArchived;
      if (!s.isCatalogueActive && !showRetired) return false;
      if (!s.isCatalogueActive && showRetired) return true;
      return (
        s.publicationStatus === 'published' ||
        (includeDrafts && (s.publicationStatus === 'draft' || s.publicationStatus === 'coming_soon')) ||
        (includeArchived && s.publicationStatus === 'archived')
      );
    });
}

/**
 * @param {string} slug
 * @param {{
 *   includeDrafts?: boolean;
 *   includeArchived?: boolean;
 *   client?: import('../../types/kord.d.ts').AppSupabaseClient | null;
 * }} [opts]
 * @returns {Promise<import('../../types/kord.d.ts').Skill | null>}
 */
export async function getSkillBySlug(
  slug,
  { includeDrafts = false, includeArchived = false, client: clientOverride = supabase } = {}
) {
  const client = requireSupabaseClient(clientOverride);
  const allSkills = await listSkills({ includeDrafts, includeArchived, client });
  const skill = allSkills.find((s) => s.slug === slug);
  if (!skill) return null;

  // SEC-03: learner catalogue reads are metadata-only (skills/courses/phases).
  // Lesson/activity rows are gated behind enrolment + progression and anon
  // SELECT on them is revoked (42501), so never embed them here; real totals
  // come from the counts-only RPC below. Full embeds remain for admin callers
  // (includeDrafts), who have full RLS read.
  const phasesEmbed = includeDrafts
    ? 'phases(*, lessons(*), activities(*))'
    : 'phases(id, course_id, position, title, summary, objectives, difficulty, est_hours, publication_status)';
  const courseSelect = `*, course_skills!course_skills_course_id_fkey(skill_id), ${phasesEmbed}`;
  const [
    { data: extraLinks, error: extraLinksError },
    { data: directCourses, error: directCoursesError },
    { data: quizzesData, error: quizzesError },
    { data: challengesData, error: challengesError },
  ] = await Promise.all([
    client.from('course_skills').select('course_id').eq('skill_id', skill.id),
    client.from('courses').select(courseSelect).eq('skill_id', skill.id).order('position'),
    client
      .from('quizzes')
      .select('id, course_id, phase_id, quiz_type, title, publication_status')
      .eq('skill_id', skill.id),
    client
      .from('challenges')
      .select('id, course_id, title, publication_status')
      .eq('skill_id', skill.id),
  ]);
  if (extraLinksError) throw extraLinksError;
  if (directCoursesError) throw directCoursesError;
  // Quizzes/challenges are gated: rows the learner cannot access are simply
  // absent. Permission errors (e.g. anon, who has no grant) also mean
  // "not accessible" here, not a page failure; surface anything else.
  if (quizzesError && !isPermissionError(quizzesError)) throw quizzesError;
  if (challengesError && !isPermissionError(challengesError)) throw challengesError;

  const extraCourseIds = (extraLinks || []).map((r) => r.course_id);
  /** @type {Record<string, any>[]} */
  let extraCourses = [];
  if (extraCourseIds.length > 0) {
    const { data: ec, error: extraCoursesError } = await client
      .from('courses')
      .select(courseSelect)
      .in('id', extraCourseIds)
      .order('position');
    if (extraCoursesError) throw extraCoursesError;
    extraCourses = ec || [];
  }

  /** @type {Map<string, Record<string, any>>} */
  const mergedMap = new Map();
  /** @type {Record<string, any>[]} */ ([...(directCourses || []), ...extraCourses]).forEach(
    (row) => mergedMap.set(row.id, row)
  );

  const courses = [...mergedMap.values()]
    .map((c) => mapFullCourse(c, { includeDrafts, includeArchived }))
    .filter(
      (c) =>
        c.publicationStatus === 'published' ||
        (includeDrafts && c.publicationStatus === 'draft') ||
        (includeArchived && c.publicationStatus === 'archived')
    )
    .sort((a, b) => Number(a.position || 0) - Number(b.position || 0));

  if (!includeDrafts) {
    await attachCourseContentCounts(courses, client);
  }

  const visibleQuizzes = (quizzesData || []).filter(
    (q) =>
      (q.publication_status || 'published') === 'published' ||
      (includeDrafts && q.publication_status === 'draft') ||
      (includeArchived && q.publication_status === 'archived')
  );
  const visibleChallenges = (challengesData || []).filter(
    (ch) =>
      (ch.publication_status || 'published') === 'published' ||
      (includeDrafts && ch.publication_status === 'draft') ||
      (includeArchived && ch.publication_status === 'archived')
  );
  const skillCheck = visibleQuizzes.find((q) => q.quiz_type === 'skill_check');

  return {
    ...skill,
    courses,
    courseCount: courses.length,
    skillCheckQuizId: skillCheck?.id || null,
    challengeId: visibleChallenges[0]?.id || null,
  };
}

/**
 * @param {{
 *   includeDrafts?: boolean;
 *   includeArchived?: boolean;
 *   client?: import('../../types/kord.d.ts').AppSupabaseClient | null;
 * }} [opts]
 * @returns {Promise<(import('../../types/kord.d.ts').Course & { associatedSkills?: import('../../types/kord.d.ts').Skill[] })[]>}
 */
export async function listAllCourses({
  includeDrafts = true,
  includeArchived = false,
  client: clientOverride = supabase,
} = {}) {
  const client = requireSupabaseClient(clientOverride);
  // SEC-03: admin callers pass includeDrafts/includeArchived and keep the full
  // lesson/activity embed (admin RLS reads everything). Learner catalogue
  // callers get course + phase metadata only; totals come from the
  // counts-only RPC, so locked content never renders as "0 lessons" and anon
  // never queries revoked tables.
  const phasesEmbed =
    includeDrafts || includeArchived
      ? 'phases(*, lessons(*), activities(*))'
      : 'phases(id, course_id, position, title, summary, objectives, difficulty, est_hours, publication_status)';
  const { data, error } = await client
    .from('courses')
    .select(
      `*, skills!courses_skill_id_fkey(id, slug, title, category, category_id, level), course_skills!course_skills_course_id_fkey(skill_id, is_primary, skills!course_skills_skill_id_fkey(id, slug, title, category, category_id, level)), ${phasesEmbed}`
    )
    .order('title');
  if (error) throw error;
  const courses = (data || [])
    .map((c) => {
      const primarySkill = c.skills || null;
      /** @type {Map<string, import('../../types/kord.d.ts').Skill>} */
      const secondaryMap = new Map();
      if (primarySkill?.id) secondaryMap.set(primarySkill.id, primarySkill);
      (c.course_skills || []).forEach((/** @type {any} */ cs) => {
        if (cs?.skills?.id && !secondaryMap.has(cs.skills.id)) {
          secondaryMap.set(cs.skills.id, cs.skills);
        }
      });
      return {
        ...mapFullCourse(c, { includeDrafts, includeArchived }),
        categoryId: primarySkill?.category_id || null,
        categoryName: primarySkill?.category || '',
        skill: primarySkill,
        associatedSkills: Array.from(secondaryMap.values()),
      };
    })
    .filter(
      (c) =>
        c.publicationStatus === 'published' ||
        (includeDrafts && c.publicationStatus === 'draft') ||
        (includeArchived && c.publicationStatus === 'archived')
    );
  if (!includeDrafts && !includeArchived) {
    await attachCourseContentCounts(courses, client);
  }
  return courses;
}

/**
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | {
 *   includeDrafts?: boolean;
 *   includeArchived?: boolean;
 *   client?: import('../../types/kord.d.ts').AppSupabaseClient | null;
 * } | null} [optsOrClient]
 * @returns {Promise<import('../../types/kord.d.ts').Challenge[]>}
 */
export async function listAllChallenges(optsOrClient = supabase) {
  const isOptions =
    optsOrClient &&
    typeof optsOrClient === 'object' &&
    !('from' in optsOrClient) &&
    optsOrClient !== supabase;
  const includeDrafts = isOptions ? Boolean(/** @type {any} */ (optsOrClient).includeDrafts) : false;
  const includeArchived = isOptions ? Boolean(/** @type {any} */ (optsOrClient).includeArchived) : false;
  const client = requireSupabaseClient(
    isOptions ? /** @type {any} */ (optsOrClient).client ?? supabase : optsOrClient
  );
  const { data, error } = await client.from('challenges').select('*');
  if (error) throw error;
  return (data || [])
    .map(mapChallenge)
    .filter(
      (ch) =>
        (ch.publicationStatus || 'published') === 'published' ||
        (includeDrafts && ch.publicationStatus === 'draft') ||
        (includeArchived && ch.publicationStatus === 'archived')
    );
}

/**
 * @param {string} slug
 * @param {{
 *   includeDrafts?: boolean;
 *   includeArchived?: boolean;
 *   client?: import('../../types/kord.d.ts').AppSupabaseClient | null;
 * }} [opts]
 * @returns {Promise<(import('../../types/kord.d.ts').Course & { associatedSkills?: import('../../types/kord.d.ts').Skill[]; versions?: import('../../types/kord.d.ts').CourseVersion[] }) | null>}
 */
export async function getCourseBySlug(
  slug,
  { includeDrafts = false, includeArchived = false, client: clientOverride = supabase } = {}
) {
  const client = requireSupabaseClient(clientOverride);
  // SEC-03: course_versions snapshots are admin-only — never embed them in a
  // learner select. Admin callers (includeDrafts) fetch them separately below.
  // The lessons/activities embed returns only rows RLS lets this learner read
  // (enrolled + unlocked, own history, or admin). As anon those tables are
  // revoked and the whole query would fail with 42501, so fall back to a
  // metadata-only phases embed instead of erroring the course page.
  const courseSelectBase =
    '*, skills!courses_skill_id_fkey(*), course_skills!course_skills_course_id_fkey(skill_id, is_primary, skills!course_skills_skill_id_fkey(id, slug, title, level, category, category_id, publication_status))';
  /** @type {{ data: Record<string, any> | null; error: any }} */
  let { data, error } = await client
    .from('courses')
    .select(`${courseSelectBase}, phases(*, lessons(*), activities(*))`)
    .eq('slug', slug)
    .single();
  if (error && isPermissionError(error)) {
    ({ data, error } = await client
      .from('courses')
      .select(
        `${courseSelectBase}, phases(id, course_id, position, title, summary, objectives, difficulty, est_hours, publication_status)`
      )
      .eq('slug', slug)
      .single());
  }
  if (error || !data) return null;
  const status = data.publication_status || 'published';
  const isAllowed =
    status === 'published' ||
    (includeDrafts && status === 'draft') ||
    (includeArchived && status === 'archived');
  if (!isAllowed) return null;
  const course = mapFullCourse(data, { includeDrafts, includeArchived });
  const primarySkill = data.skills || null;
  /** @type {Map<string, import('../../types/kord.d.ts').Skill>} */
  const associatedSkillMap = new Map();
  if (primarySkill?.id) associatedSkillMap.set(primarySkill.id, primarySkill);
  (data.course_skills || []).forEach((/** @type {any} */ cs) => {
    const sk = cs?.skills;
    const skPub = sk?.publication_status || 'published';
    if (
      sk?.id &&
      (skPub === 'published' ||
        (includeDrafts && skPub === 'draft') ||
        (includeArchived && skPub === 'archived'))
    ) {
      if (!associatedSkillMap.has(sk.id)) associatedSkillMap.set(sk.id, sk);
    }
  });
  const [
    { data: assessments, error: assessmentsError },
    { data: challenges, error: challengesError },
    versionsResult,
    contentCounts,
  ] = await Promise.all([
    client
      .from('quizzes')
      .select(
        'id, skill_id, course_id, phase_id, lesson_id, quiz_type, title, description, pass_percent, time_limit_minutes, question_count, seconds_per_question, publication_status, max_attempts, questions(id, publication_status)'
      )
      .eq('course_id', course.id),
    client.from('challenges').select('*').eq('course_id', course.id),
    // Admin-only snapshot history; learners never query course_versions.
    includeDrafts
      ? client.from('course_versions').select('*').eq('course_id', course.id)
      : Promise.resolve({ data: [], error: null }),
    getCourseContentCounts(course.id, client),
  ]);
  // Gated rows are absent, not errors. Permission errors mean this role
  // (e.g. anon) has no grant at all — treat as "none accessible" so public
  // course metadata still renders; surface real failures.
  if (assessmentsError && !isPermissionError(assessmentsError)) throw assessmentsError;
  if (challengesError && !isPermissionError(challengesError)) throw challengesError;
  if (versionsResult.error) throw versionsResult.error;
  if (contentCounts) {
    course.contentCounts = contentCounts;
    (course.phases || []).forEach((phase) => {
      const phaseCounts = contentCounts.perPhase?.[phase.id];
      if (phaseCounts) phase.contentCounts = phaseCounts;
    });
  }
  return {
    ...course,
    categoryId: primarySkill?.category_id || null,
    categoryName: primarySkill?.category || '',
    skill: primarySkill,
    associatedSkills: Array.from(associatedSkillMap.values()),
    versions: (versionsResult.data || [])
      .slice()
      .sort((/** @type {any} */ a, /** @type {any} */ b) => Number(b.version_number || 0) - Number(a.version_number || 0))
      .map((/** @type {any} */ v) => ({
        id: v.id,
        courseId: v.course_id,
        versionNumber: v.version_number,
        changeNotes: v.change_notes,
        snapshotType: v.snapshot_type || 'manual',
        snapshot: v.snapshot || {},
        snapshotData: v.snapshot_data || null,
        sourceImportId: v.source_import_id || null,
        createdAt: v.created_at,
      })),
    assessments: (assessments || [])
      .filter((/** @type {any} */ a) => {
        const pub = a.publication_status || 'published';
        return (
          pub === 'published' ||
          (includeDrafts && pub === 'draft') ||
          (includeArchived && pub === 'archived')
        );
      })
      .map((/** @type {any} */ a) => {
        const qs = Array.isArray(a.questions)
          ? a.questions.filter((/** @type {any} */ q) => {
              const qPub = q.publication_status || 'published';
              return (
                qPub === 'published' ||
                (includeDrafts && qPub === 'draft') ||
                (includeArchived && qPub === 'archived')
              );
            })
          : [];
        return {
          id: a.id,
          skillId: a.skill_id || course.skillId,
          courseId: a.course_id,
          phaseId: a.phase_id,
          lessonId: a.lesson_id,
          quizType: a.quiz_type,
          title: a.title,
          description: a.description,
          passPercent: a.pass_percent ?? null,
          timeLimitMinutes: a.time_limit_minutes,
          questionCount: a.question_count ?? qs.length,
          secondsPerQuestion: a.seconds_per_question ?? 20,
          publicationStatus: a.publication_status || 'published',
          maxAttempts: a.max_attempts,
          questions: qs,
        };
      }),
    challenges: (challenges || [])
      .map(mapChallenge)
      .filter((/** @type {any} */ ch) => {
        const chPub = ch.publicationStatus || 'published';
        return (
          chPub === 'published' ||
          (includeDrafts && chPub === 'draft') ||
          (includeArchived && chPub === 'archived')
        );
      }),
  };
}

/**
 * @param {string} courseId
 * @param {{
 *   includeDrafts?: boolean;
 *   includeArchived?: boolean;
 *   client?: import('../../types/kord.d.ts').AppSupabaseClient | null;
 * }} [opts]
 */
export async function getCourseById(
  courseId,
  { includeDrafts = false, includeArchived = false, client: clientOverride = supabase } = {}
) {
  const client = requireSupabaseClient(clientOverride);
  const { data } = await client.from('courses').select('slug').eq('id', courseId).single();
  if (!data) return null;
  return getCourseBySlug(data.slug, { includeDrafts, includeArchived, client });
}

/**
 * Fetches archived legacy courses and skills linked to an authenticated learner's historical records.
 * @param {string | null | undefined} userId
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function listArchivedLearnerHistory(userId, clientOverride = supabase) {
  if (!userId) return { archivedCourses: [], archivedSkillLevels: [] };
  const client = requireSupabaseClient(clientOverride);
  const [{ data: enrollments }, { data: completions }, { data: userSkills }] = await Promise.all([
    client
      .from('course_enrollments')
      .select('id, course_id, skill_id, status, completion_state, enrolled_at, completed_at, updated_at, courses!course_enrollments_course_id_fkey(id, slug, title, difficulty, estimated_duration_weeks, publication_status, skills!courses_skill_id_fkey(title, slug))')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false }),
    client
      .from('course_completions')
      .select('course_id, completion_state, practical_approved, completed_at')
      .eq('user_id', userId),
    client
      .from('user_skills')
      .select('id, skill_id, level, updated_at, skills!user_skills_skill_id_fkey(id, slug, title, category, publication_status, is_catalogue_active, retired_at)')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false }),
  ]);

  const compByCourse = new Map((completions || []).map((/** @type {any} */ c) => [c.course_id, c]));

  const archivedCourses = (enrollments || [])
    .filter((/** @type {any} */ e) => e.courses?.publication_status === 'archived')
    .map((/** @type {any} */ e) => {
      const c = e.courses;
      const sk = Array.isArray(c.skills) ? c.skills[0] || null : c.skills || null;
      const comp = compByCourse.get(c.id);
      return {
        id: c.id,
        slug: c.slug,
        title: c.title,
        skillTitle: sk?.title || '',
        skillSlug: sk?.slug || '',
        difficulty: c.difficulty || 'Beginner',
        estimatedDurationWeeks: c.estimated_duration_weeks || 4,
        status: e.status,
        completionState: comp?.completion_state || e.completion_state || 'in_progress',
        practicalApproved: Boolean(comp?.practical_approved),
        completedAt: comp?.completed_at || e.completed_at || null,
        updatedAt: e.updated_at,
        publicationStatus: c.publication_status,
      };
    });

  const archivedSkillLevels = (userSkills || [])
    .filter(
      (/** @type {any} */ us) =>
        us.skills?.publication_status === 'archived' || us.skills?.is_catalogue_active === false
    )
    .map((/** @type {any} */ us) => ({
      skillId: us.skill_id,
      slug: us.skills.slug,
      title: us.skills.title,
      category: us.skills.category || '',
      level: us.level,
      updatedAt: us.updated_at,
      publicationStatus: us.skills.publication_status,
      isCatalogueActive: us.skills.is_catalogue_active !== false,
      retiredAt: us.skills.retired_at || null,
    }));

  return { archivedCourses, archivedSkillLevels };
}

/**
 * @param {string} challengeId
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function getChallengeById(challengeId, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client
    .from('challenges')
    .select('*, skills!challenges_skill_id_fkey(id, slug, title), courses!challenges_course_id_fkey(id, slug, title)')
    .eq('id', challengeId)
    .single();
  if (error || !data) return null;
  return {
    ...mapChallenge(data),
    skill: data.skills || null,
    course: data.courses || null,
  };
}

/**
 * @param {Omit<Partial<import('../../types/kord.d.ts').Skill>, 'outcomes'> & { outcomes?: string[] | string }} payload
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function adminUpsertSkill(payload, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const cleanTitle = String(payload.title || '').trim();
  const cleanSlug = payload.slug ? slugify(payload.slug) : slugify(cleanTitle);
  const key = buildIdempotencyKey('admin-skill', payload.id || cleanSlug, cleanTitle, payload.publicationStatus || '');

  const parsedOutcomes = Array.isArray(payload.outcomes)
    ? payload.outcomes.map((/** @type {unknown} */ x) => String(x || '').trim()).filter(Boolean)
    : String(payload.outcomes || '')
        .split('\n')
        .map((x) => x.trim())
        .filter(Boolean);

  return runIdempotent(key, async () => {
    const categories = await listCategories(client);
    const matchedCat =
      categories.find((c) => c.id === payload.categoryId) ||
      categories.find((c) => c.name === payload.category);

    const { data, error } = await client
      .from('skills')
      .upsert(
        {
          id: payload.id || undefined,
          category_id: matchedCat?.id || null,
          slug: cleanSlug,
          title: cleanTitle,
          category: matchedCat?.name || payload.category,
          level: payload.level || 'Beginner',
          summary: String(payload.summary || '').trim(),
          competency_expectations: String(payload.competencyExpectations || '').trim(),
          prerequisites: payload.prerequisites || [],
          supported_by_course_slug: payload.supportedByCourseSlug || null,
          publication_status: payload.publicationStatus || 'published',
          roadmap_status: payload.roadmapStatus || 'coming_soon',
          est_hours: Number(payload.estHours || 6),
          outcomes: parsedOutcomes,
        },
        { onConflict: 'slug' }
      )
      .select()
      .single();
    if (error) throw error;
    return data;
  });
}

/**
 * Retires or restores a skill in the active learner catalogue using additive
 * is_catalogue_active and retired_at columns without altering publication_status.
 * @param {string} skillId
 * @param {boolean} isActive
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function adminSetSkillCatalogueActive(skillId, isActive, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client
    .from('skills')
    .update({
      is_catalogue_active: Boolean(isActive),
      retired_at: isActive ? null : new Date().toISOString(),
    })
    .eq('id', skillId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

/**
 * @param {Omit<Partial<import('../../types/kord.d.ts').Course>, 'outcomes' | 'prerequisites'> & { outcomes?: string[] | string; prerequisites?: string[] | string }} payload
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function adminUpsertCourse(payload, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const cleanTitle = String(payload.title || '').trim();
  const cleanSlug = payload.slug ? slugify(payload.slug) : slugify(cleanTitle);
  const primarySkillId = payload.skillId || '';
  const linkedSkills = /** @type {string[]} */ (
    Array.from(new Set([primarySkillId, ...(payload.associatedSkillIds || [])].filter(Boolean)))
  );
  const key = buildIdempotencyKey(
    'admin-course',
    payload.id || cleanSlug,
    primarySkillId,
    cleanTitle,
    linkedSkills.join(','),
    payload.publicationStatus || ''
  );

  return runIdempotent(key, async () => {
    const parsedOutcomes = Array.isArray(payload.outcomes)
      ? payload.outcomes.map((/** @type {unknown} */ x) => String(x || '').trim()).filter(Boolean)
      : String(payload.outcomes || '')
          .split('\n')
          .map((x) => x.trim())
          .filter(Boolean);
    const parsedPrereqs = Array.isArray(payload.prerequisites)
      ? payload.prerequisites.map((/** @type {unknown} */ x) => String(x || '').trim()).filter(Boolean)
      : String(payload.prerequisites || '')
          .split('\n')
          .map((x) => x.trim())
          .filter(Boolean);

    const requestedStatus = payload.publicationStatus || 'draft';
    if (requestedStatus === 'published' && !payload.id) {
      throw new Error(
        'New courses must be saved as draft first and pass publish validation before publishing.'
      );
    }
    if (requestedStatus === 'published' && payload.id) {
      const existingFull = await getCourseById(payload.id, { includeDrafts: true, client });
      if (!existingFull) {
        throw new Error('Course not found');
      }
      const candidate = {
        ...existingFull,
        title: cleanTitle,
        description: String(payload.description || '').trim(),
        outcomes: parsedOutcomes,
        completionRules: payload.completionRules || existingFull.completionRules,
      };
      const check = validateCourseForPublish(candidate);
      if (!check.valid) {
        throw new Error(check.errors.join(' '));
      }
    }

    const nowIso = new Date().toISOString();

    const { data, error } = await client
      .from('courses')
      .upsert(
        {
          id: payload.id || undefined,
          skill_id: payload.skillId,
          slug: cleanSlug,
          title: cleanTitle,
          description: String(payload.description || '').trim(),
          target_audience: String(payload.targetAudience || '').trim(),
          outcomes: parsedOutcomes,
          difficulty: payload.difficulty || 'Beginner',
          estimated_duration_weeks: Number(payload.estimatedDurationWeeks || 4),
          recommended_weekly_hours: Number(payload.recommendedWeeklyHours || 4),
          recommended_schedule: String(payload.recommendedSchedule || 'Self-paced weekly milestones').trim(),
          prerequisites: parsedPrereqs,
          thumbnail_url: String(payload.thumbnailUrl || '').trim(),
          author_name: String(payload.authorName || 'Kord Curriculum Studio').trim(),
          completion_rules: payload.completionRules || {
            requireAllRequiredLessons: true,
            requireAllActivities: true,
            requireAllAssessments: true,
            requireChallengeSubmission: true,
            requireChallengeApproval: true,
          },
          publication_status: requestedStatus,
          position: Number(payload.position || 1),
          updated_at: nowIso,
        },
        { onConflict: 'slug' }
      )
      .select()
      .single();
    if (error) throw error;

    if (data?.id && linkedSkills.length > 0) {
      await client.from('course_skills').delete().eq('course_id', data.id);
      await client.from('course_skills').insert(
        linkedSkills.map((sid) => ({
          course_id: data.id,
          skill_id: sid,
          is_primary: sid === payload.skillId,
        }))
      );
    }
    return data;
  });
}

/**
 * @param {string} courseId
 * @param {string} status
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function adminSetCourseStatus(courseId, status, clientOverride = supabase) {
  const allowed = ['published', 'draft', 'archived'];
  if (!allowed.includes(status)) {
    throw new Error('Invalid course publication status.');
  }

  const client = requireSupabaseClient(clientOverride);
  const fullCourse = await getCourseById(courseId, { includeDrafts: true, client });
  if (!fullCourse) throw new Error('Course not found');

  if (status === 'published') {
    const check = validateCourseForPublish(fullCourse);
    if (!check.valid) {
      throw new Error(check.errors.join(' '));
    }
  }

  const key = buildIdempotencyKey('admin-course-status', courseId, status, Date.now());
  return runIdempotent(key, async () => {
    const nowIso = new Date().toISOString();
    const { data, error } = await client
      .from('courses')
      .update({ publication_status: status, updated_at: nowIso })
      .eq('id', courseId)
      .select()
      .single();
    if (error) throw error;
    return data;
  });
}

/**
 * @param {string} courseId
 * @param {string} [changeNotes]
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function adminCreateCourseVersion(
  courseId,
  changeNotes = '',
  clientOverride = supabase
) {
  const client = requireSupabaseClient(clientOverride);
  const cleanNotes = String(changeNotes || '').trim() || 'Curriculum update release';
  const key = buildIdempotencyKey('admin-course-version', courseId, cleanNotes, Date.now());
  return runIdempotent(key, async () => {
    const { data, error } = await client.rpc('admin_create_course_version', {
      p_course_id: courseId,
      p_change_notes: cleanNotes,
    });
    if (error) throw error;
    return data;
  });
}

/**
 * @param {Omit<Partial<import('../../types/kord.d.ts').Phase>, 'objectives'> & { courseId: string; title: string; objectives?: string[] | string }} payload
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function adminUpsertPhase(
  {
    id,
    courseId,
    title,
    summary = '',
    objectives = [],
    difficulty = 'Beginner',
    estHours = 3,
    publicationStatus = 'published',
    position,
  },
  clientOverride = supabase
) {
  const client = requireSupabaseClient(clientOverride);
  const key = buildIdempotencyKey('admin-phase', id || courseId, title, publicationStatus);
  return runIdempotent(key, async () => {
    const cleanObjectives = Array.isArray(objectives)
      ? objectives
      : String(objectives || '')
          .split('\n')
          .map((x) => x.trim())
          .filter(Boolean);

    const { data, error } = await client
      .from('phases')
      .upsert({
        id: id || undefined,
        course_id: courseId,
        position: Number(position || 1),
        title: String(title || '').trim(),
        summary: String(summary || '').trim(),
        objectives: cleanObjectives,
        difficulty,
        est_hours: Number(estHours || 3),
        publication_status: publicationStatus,
      })
      .select()
      .single();
    if (error) throw error;
    return data;
  });
}

/**
 * @param {string} courseId
 * @param {string[]} orderedPhaseIds
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function adminReorderPhases(courseId, orderedPhaseIds, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const key = buildIdempotencyKey('admin-phase-reorder', courseId, orderedPhaseIds.join(','), Date.now());
  return runIdempotent(key, async () => {
    const { error } = await client.rpc('admin_reorder_phases', {
      p_course_id: courseId,
      p_phase_ids: orderedPhaseIds,
    });
    if (error) throw error;
  });
}

/**
 * @param {Partial<import('../../types/kord.d.ts').PhaseActivity> & { courseId?: string; phaseId: string; title: string }} payload
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function adminUpsertActivity(
  {
    id,
    phaseId,
    lessonId = null,
    title,
    description = '',
    instructions = '',
    expectedOutput = '',
    estMinutes = 25,
    isRequired = true,
    position,
  },
  clientOverride = supabase
) {
  const client = requireSupabaseClient(clientOverride);
  const key = buildIdempotencyKey('admin-activity', id || phaseId, title);
  return runIdempotent(key, async () => {
    const { data, error } = await client
      .from('activities')
      .upsert({
        id: id || undefined,
        phase_id: phaseId,
        lesson_id: lessonId || null,
        position: Number(position || 1),
        title: String(title || '').trim(),
        description: String(description || '').trim(),
        instructions: String(instructions || '').trim(),
        expected_output: String(expectedOutput || '').trim(),
        est_minutes: Number(estMinutes || 25),
        is_required: Boolean(isRequired),
      })
      .select()
      .single();
    if (error) throw error;
    return data;
  });
}

/**
 * @param {Omit<Partial<import('../../types/kord.d.ts').Lesson>, 'objectives' | 'takeaways' | 'videos'> & {
 *   courseId?: string;
 *   phaseId: string;
 *   title: string;
 *   objectives?: string[] | string;
 *   takeaways?: string[] | string;
 *   videos?: Array<import('../../types/kord.d.ts').VideoEntry & { urlUpdated?: boolean }>;
 * }} payload
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function adminUpsertLesson(
  {
    id,
    phaseId,
    position,
    title,
    introduction = '',
    objectives = [],
    estMinutes = 25,
    blocks = [],
    videos = [],
    summary = '',
    takeaways = [],
    furtherReading = [],
    completionCriteria = 'Read the lesson carefully, complete the practical application, submit the assessment check, and mark this lesson complete.',
    publicationStatus = 'draft',
    isRequired = true,
  },
  clientOverride = supabase
) {
  const client = requireSupabaseClient(clientOverride);
  const cleanTitle = String(title || '').trim();
  if (cleanTitle.length < 3) {
    throw new Error('Lesson title must be at least 3 characters.');
  }
  const resolvedStatus = ['draft', 'published', 'archived'].includes(String(publicationStatus || '').trim())
    ? String(publicationStatus).trim()
    : 'draft';

  const key = buildIdempotencyKey(
    'admin-lesson',
    id || phaseId,
    cleanTitle,
    String(blocks.length),
    String(videos.length),
    resolvedStatus
  );
  return runIdempotent(key, async () => {
    const cleanVideos = (videos || []).map((v) => {
      if (v.videoId && v.embedUrl && !v.urlUpdated) return v;
      const normalized = normalizeVideoEntry(v);
      if (!normalized.valid || !normalized.video) throw new Error(normalized.error || 'Invalid video URL');
      return normalized.video;
    });

    const cleanObjectives = Array.isArray(objectives)
      ? objectives.map((x) => String(x || '').trim()).filter(Boolean)
      : String(objectives || '')
          .split('\n')
          .map((x) => x.trim())
          .filter(Boolean);

    const cleanTakeaways = Array.isArray(takeaways)
      ? takeaways.map((x) => String(x || '').trim()).filter(Boolean)
      : String(takeaways || '')
          .split('\n')
          .map((x) => x.trim())
          .filter(Boolean);

    const cleanResources = (furtherReading || []).filter((fr) => fr && fr.url);

    const candidateLesson = {
      id: id || '',
      phaseId,
      position: Number(position || 1),
      title: cleanTitle,
      introduction: String(introduction || '').trim(),
      objectives: cleanObjectives,
      estMinutes: Math.max(1, Number(estMinutes || 25)),
      blocks: Array.isArray(blocks) ? blocks : [],
      videos: cleanVideos,
      summary: String(summary || '').trim(),
      takeaways: cleanTakeaways,
      furtherReading: cleanResources,
      completionCriteria: String(completionCriteria || '').trim(),
      publicationStatus: resolvedStatus,
      isRequired: Boolean(isRequired),
    };

    const instructionalCheck = validateLessonInstructionalContent(candidateLesson);
    const securityIssues = instructionalCheck.errors.filter(
      (err) => err.message.includes('Disallowed raw HTML') || err.message.includes('Unsafe') || err.message.includes('Null bytes')
    );
    if (securityIssues.length > 0) {
      throw new Error(securityIssues[0].message);
    }

    if (resolvedStatus === 'published') {
      const readiness = validateLessonPublishReadiness(candidateLesson);
      if (!readiness.valid) {
        throw new Error(readiness.errors.join(' '));
      }
      if (!instructionalCheck.valid) {
        throw new Error(instructionalCheck.errors.map((e) => e.message).join(' '));
      }
    }

    let resolvedPosition = position;
    if (!resolvedPosition && id) {
      const { data: ex } = await client.from('lessons').select('position').eq('id', id).single();
      resolvedPosition = ex?.position;
    }
    if (!resolvedPosition) {
      const { count } = await client
        .from('lessons')
        .select('id', { count: 'exact', head: true })
        .eq('phase_id', phaseId);
      resolvedPosition = Number(count || 0) + 1;
    }

    const { data, error } = await client
      .from('lessons')
      .upsert({
        id: id || undefined,
        phase_id: phaseId,
        position: Number(resolvedPosition),
        title: String(title || '').trim(),
        introduction: String(introduction || '').trim(),
        objectives: cleanObjectives,
        est_minutes: Number(estMinutes || 25),
        blocks,
        videos: cleanVideos,
        summary: String(summary || '').trim(),
        takeaways: cleanTakeaways,
        further_reading: cleanResources,
        completion_criteria: String(completionCriteria || '').trim(),
        publication_status: publicationStatus,
        is_required: Boolean(isRequired),
      })
      .select()
      .single();
    if (error) throw error;

    if (data?.id) {
      await client.from('lesson_resources').delete().eq('lesson_id', data.id);
      if (cleanResources.length > 0) {
        await client.from('lesson_resources').insert(
          cleanResources.map((fr, idx) => ({
            lesson_id: data.id,
            title: String(fr.title || fr.url).trim(),
            url: String(fr.url).trim(),
            resource_type: fr.resourceType || 'article',
            position: idx + 1,
          }))
        );
      }
    }
    return data;
  });
}

/**
 * @param {string} courseId
 * @param {string} phaseId
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function adminDeletePhase(courseId, phaseId, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const key = buildIdempotencyKey('admin-phase-del', courseId, phaseId, Date.now());
  return runIdempotent(key, async () => {
    const [{ data: phaseLessons }, { data: phaseActs }, { count: quizCount }] = await Promise.all([
      client.from('lessons').select('id').eq('phase_id', phaseId),
      client.from('activities').select('id').eq('phase_id', phaseId),
      client.from('quizzes').select('id', { count: 'exact', head: true }).eq('phase_id', phaseId),
    ]);
    if ((quizCount || 0) > 0) {
      throw new Error('Cannot delete a module that has linked assessments. Reassign or remove the assessment first.');
    }
    const lessonIds = (phaseLessons || []).map((l) => l.id);
    if (lessonIds.length > 0) {
      const { count: lpCount } = await client
        .from('lesson_progress')
        .select('id', { count: 'exact', head: true })
        .in('lesson_id', lessonIds);
      if ((lpCount || 0) > 0) {
        throw new Error('Cannot delete a module with existing learner lesson progress. Unpublish it instead.');
      }
    }
    const actIds = (phaseActs || []).map((a) => a.id);
    if (actIds.length > 0) {
      const { count: apCount } = await client
        .from('activity_progress')
        .select('id', { count: 'exact', head: true })
        .in('activity_id', actIds);
      if ((apCount || 0) > 0) {
        throw new Error('Cannot delete a module with existing learner activity progress. Unpublish it instead.');
      }
    }
    const { error } = await client.from('phases').delete().eq('id', phaseId).eq('course_id', courseId);
    if (error) throw error;
  });
}

/**
 * @param {string} _courseId
 * @param {string} phaseId
 * @param {string[]} orderedLessonIds
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function adminReorderLessons(
  _courseId,
  phaseId,
  orderedLessonIds,
  clientOverride = supabase
) {
  const client = requireSupabaseClient(clientOverride);
  const key = buildIdempotencyKey(
    'admin-lesson-reorder',
    _courseId,
    phaseId,
    orderedLessonIds.join(','),
    Date.now()
  );
  return runIdempotent(key, async () => {
    const { error } = await client.rpc('admin_reorder_lessons', {
      p_phase_id: phaseId,
      p_lesson_ids: orderedLessonIds,
    });
    if (error) throw new Error(error.message);
  });
}

/**
 * @param {string} _courseId
 * @param {string} _phaseId
 * @param {string} lessonId
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function adminDeleteLesson(
  _courseId,
  _phaseId,
  lessonId,
  clientOverride = supabase
) {
  const client = requireSupabaseClient(clientOverride);
  const key = buildIdempotencyKey('admin-lesson-del', _courseId, _phaseId, lessonId);
  return runIdempotent(key, async () => {
    const { error } = await client.from('lessons').delete().eq('id', lessonId);
    if (error) throw error;
  });
}

/**
 * @param {Omit<Partial<import('../../types/kord.d.ts').Challenge>, 'expectedDeliverables'> & { skillId: string; expectedDeliverables?: string[] | string }} payload
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function adminUpsertChallenge(payload, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const cleanTitle = String(payload.title || '').trim();
  if (cleanTitle.length < 3) {
    throw new Error('Challenge title must be at least 3 characters.');
  }
  const cleanBrief = String(payload.brief || '').trim();
  if (cleanBrief.length < 15) {
    throw new Error('Challenge brief must be at least 15 characters.');
  }

  const normalizedRubric = (payload.rubric || []).map((r, idx) => ({
    id: r.id || `crit-${idx + 1}`,
    label: String(r.label || '').trim(),
    description: String(r.description || '').trim(),
    maxPoints: Math.max(1, Number(r.maxPoints || 5)),
    weightPercent: Number(r.weightPercent ?? r.weight ?? 0),
  }));

  const rubricValidation = validateRubricWeights(normalizedRubric);
  if (!rubricValidation.valid) {
    throw new Error(rubricValidation.error);
  }

  const maxScore = rubricValidation.totalPoints;
  const passingScore = Math.min(
    maxScore,
    Math.max(1, Number(payload.passingScore || Math.round(maxScore * 0.72)))
  );
  const expectedDeliverables = Array.isArray(payload.expectedDeliverables)
    ? payload.expectedDeliverables.map((/** @type {unknown} */ x) => String(x || '').trim()).filter(Boolean)
    : String(payload.expectedDeliverables || '')
        .split('\n')
        .map((x) => x.trim())
        .filter(Boolean);

  const key = buildIdempotencyKey('admin-challenge', payload.id || payload.courseId || payload.skillId, cleanTitle, Date.now());
  return runIdempotent(key, async () => {
    const { data, error } = await client
      .from('challenges')
      .upsert({
        id: payload.id || undefined,
        skill_id: payload.skillId,
        course_id: payload.courseId || null,
        phase_id: payload.phaseId || null,
        title: cleanTitle,
        brief: cleanBrief,
        instructions: String(payload.instructions || cleanBrief).trim(),
        expected_deliverables: expectedDeliverables,
        submission_format: String(payload.submissionFormat || 'Project URL, file upload, or written brief').trim(),
        deliverable_hint: String(payload.deliverableHint || '').trim(),
        max_score: maxScore,
        passing_score: passingScore,
        allowed_evidence_types: payload.allowedEvidenceTypes || ['written', 'file', 'project_url', 'screenshot'],
        allowed_mime_types: payload.allowedMimeTypes || DEFAULT_ALLOWED_MIME_TYPES.slice(0, 6),
        max_file_size_mb: Number(payload.maxFileSizeMb || 25),
        is_required: payload.isRequired !== false,
        publication_status: payload.publicationStatus || 'published',
        rubric: normalizedRubric,
      })
      .select()
      .single();
    if (error) throw error;
    return mapChallenge(data);
  });
}

/**
 * Maps a Supabase `content_imports` row into a typed ContentImportRecord.
 *
 * @param {Record<string, any>} row
 * @returns {import('../../types/kord.d.ts').ContentImportRecord}
 */
function mapContentImportRecord(row) {
  return {
    id: row.id,
    courseId: row.course_id,
    actorId: row.actor_id || null,
    actorEmail: row.actor_email || null,
    operationType: row.operation_type || 'import',
    packageVersion: row.package_version || CONTENT_PACKAGE_SCHEMA_VERSION,
    status: row.status,
    processedCount: Number(row.processed_count || 0),
    createdCount: Number(row.created_count || 0),
    updatedCount: Number(row.updated_count || 0),
    unchangedCount: Number(row.unchanged_count || 0),
    rejectedCount: Number(row.rejected_count || 0),
    snapshotVersionId: row.snapshot_version_id || null,
    idempotencyKey: row.idempotency_key || null,
    changeNotes: row.change_notes || '',
    errorSummary: row.error_summary || null,
    details: row.details || {},
    createdAt: row.created_at,
  };
}

/**
 * Exports the full curriculum (modules, lessons, resources) for a course as a
 * versioned JSON package without learner PII or assessment keys.
 *
 * @param {string} courseId
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @returns {Promise<{ packageData: import('../../types/kord.d.ts').ContentPackage; jsonString: string; filename: string }>}
 */
export async function adminExportCourseContent(courseId, clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const course = await getCourseById(courseId, { includeDrafts: true, client });
  if (!course) {
    throw new Error('Course not found.');
  }
  const packageData = buildCourseExportPackage(course);
  const jsonString = JSON.stringify(packageData, null, 2);
  const safeSlug = slugify(course.slug || course.title || course.id);
  const filename = `course-${safeSlug}-v${Number(course.version || 1)}.json`;
  return { packageData, jsonString, filename };
}

/**
 * Records a rejected or failed bulk import attempt cleanly for audit history.
 *
 * @param {{
 *   courseId: string;
 *   status: 'rejected' | 'failed';
 *   packageVersion?: string;
 *   processedCount?: number;
 *   rejectedCount?: number;
 *   errorSummary: string;
 *   details?: Record<string, unknown>;
 * }} params
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
async function recordImportFailureEvent(
  {
    courseId,
    status,
    packageVersion = CONTENT_PACKAGE_SCHEMA_VERSION,
    processedCount = 0,
    rejectedCount = 0,
    errorSummary,
    details = {},
  },
  clientOverride = supabase
) {
  const client = requireSupabaseClient(clientOverride);
  const cleanSummary = String(errorSummary || 'Import validation failed').slice(0, 1000);
  try {
    await client.rpc('admin_log_content_import_event', {
      p_course_id: courseId,
      p_status: status,
      p_package_version: packageVersion,
      p_processed_count: processedCount,
      p_rejected_count: rejectedCount,
      p_error_summary: cleanSummary,
      p_details: details,
    });
  } catch {
    // Never mask the primary import error if event logging also fails
  }
}

/**
 * Performs a read-only dry-run validation & diff preview of a JSON content package
 * against the target course. Writes nothing to curriculum tables.
 *
 * @param {{
 *   courseId: string;
 *   rawJsonText: string;
 *   logRejection?: boolean;
 *   client?: import('../../types/kord.d.ts').AppSupabaseClient | null;
 * }} params
 * @returns {Promise<{ parsed: boolean; parseErrors: import('../../types/kord.d.ts').DryRunValidationIssue[]; plan: import('../../types/kord.d.ts').DryRunImportPlan | null }>}
 */
export async function adminPreviewCourseContentImport({
  courseId,
  rawJsonText,
  logRejection = false,
  client: clientOverride = supabase,
}) {
  const client = requireSupabaseClient(clientOverride);
  const course = await getCourseById(courseId, { includeDrafts: true, client });
  if (!course) {
    throw new Error('Target course not found.');
  }

  const parsedResult = parseContentPackageJson(rawJsonText);
  if (!parsedResult.valid) {
    if (logRejection) {
      await recordImportFailureEvent(
        {
          courseId: course.id,
          status: 'rejected',
          processedCount: 0,
          rejectedCount: parsedResult.errors.length,
          errorSummary: parsedResult.errors.map((e) => e.message).join(' | '),
          details: { parseErrors: parsedResult.errors },
        },
        client
      );
    }
    return {
      parsed: false,
      parseErrors: parsedResult.errors,
      plan: null,
    };
  }

  const plan = buildDryRunImportPlan({
    packageData: parsedResult.packageData,
    targetCourse: course,
  });

  if (logRejection && !plan.valid) {
    await recordImportFailureEvent(
      {
        courseId: course.id,
        status: 'rejected',
        packageVersion: plan.schemaVersion,
        processedCount: plan.totalProcessed,
        rejectedCount: plan.counts.rejected + plan.packageErrors.length,
        errorSummary:
          plan.packageErrors[0]?.message ||
          plan.lessons.find((l) => l.errors.length > 0)?.errors[0]?.message ||
          'Package rejected during dry-run validation.',
        details: {
          counts: plan.counts,
          packageErrors: plan.packageErrors,
        },
      },
      client
    );
  }

  return {
    parsed: true,
    parseErrors: [],
    plan,
  };
}

/**
 * Atomically commits validated New & Updated lessons from a bulk JSON import package.
 * Automatically captures a pre_import curriculum snapshot before applying changes,
 * preserves existing lesson IDs, never auto-publishes new/draft lessons, and never
 * touches learner progress, enrollments, completions, or quiz attempts.
 *
 * @param {{
 *   courseId: string;
 *   rawJsonText: string;
 *   changeNotes?: string;
 *   idempotencyKey?: string;
 *   client?: import('../../types/kord.d.ts').AppSupabaseClient | null;
 * }} params
 * @returns {Promise<import('../../types/kord.d.ts').BulkImportCommitResult>}
 */
export async function adminCommitCourseContentImport({
  courseId,
  rawJsonText,
  changeNotes = '',
  idempotencyKey,
  client: clientOverride = supabase,
}) {
  const client = requireSupabaseClient(clientOverride);
  const cleanNotes = String(changeNotes || '').trim();
  if (cleanNotes.length > 2000) {
    throw new Error('Change notes cannot exceed 2,000 characters.');
  }

  const preview = await adminPreviewCourseContentImport({
    courseId,
    rawJsonText,
    logRejection: true,
    client,
  });

  if (!preview.parsed || !preview.plan) {
    const firstErr = preview.parseErrors[0]?.message || 'Malformed JSON content package.';
    throw new Error(firstErr);
  }

  const plan = preview.plan;
  if (!plan.valid) {
    const firstErr =
      plan.packageErrors[0]?.message ||
      plan.lessons.find((l) => l.errors.length > 0)?.errors[0]?.message ||
      'Import package failed validation and was rejected.';
    throw new Error(firstErr);
  }

  const actionableResults = plan.lessons.filter(
    (l) => (l.classification === 'new' || l.classification === 'updated') && l.normalizedLesson !== null
  );
  if (actionableResults.length === 0) {
    throw new Error('No new or modified lessons detected in this package.');
  }

  const resolvedIdempotencyKey =
    String(idempotencyKey || '').trim() ||
    buildIdempotencyKey('bulk-import', courseId, Date.now(), Math.random().toString(36).slice(2, 8));

  const payloadLessons = actionableResults.map((item) => {
    const les = /** @type {import('../../types/kord.d.ts').Lesson} */ (item.normalizedLesson);
    return {
      ...(item.classification === 'updated' && item.lessonId ? { id: item.lessonId } : { isNew: true }),
      phaseId: item.phaseId,
      position: les.position,
      title: les.title,
      introduction: les.introduction || '',
      objectives: les.objectives || [],
      estMinutes: Number(les.estMinutes || 25),
      blocks: les.blocks || [],
      videos: les.videos || [],
      summary: les.summary || '',
      takeaways: les.takeaways || [],
      furtherReading: les.furtherReading || [],
      completionCriteria: les.completionCriteria || '',
      isRequired: les.isRequired !== false,
    };
  });

  const { data, error } = await client.rpc('admin_bulk_import_course_content', {
    p_course_id: courseId,
    p_package_version: plan.schemaVersion,
    p_lessons: payloadLessons,
    p_change_notes: cleanNotes,
    p_idempotency_key: resolvedIdempotencyKey,
    p_unchanged_count: plan.counts.unchanged,
    p_rejected_count: plan.counts.rejected,
  });
  if (error) {
    await recordImportFailureEvent(
      {
        courseId,
        status: 'failed',
        packageVersion: plan.schemaVersion,
        processedCount: plan.totalProcessed,
        rejectedCount: plan.counts.rejected,
        errorSummary: error.message || 'Database rejected bulk import commit.',
        details: { code: error.code || null },
      },
      client
    );
    throw new Error(error.message || 'Bulk import failed in database.');
  }
  return /** @type {import('../../types/kord.d.ts').BulkImportCommitResult} */ (data);
}

/**
 * Lists recent content import and snapshot recovery audit records.
 *
 * @param {{
 *   courseId?: string | null;
 *   limit?: number;
 *   client?: import('../../types/kord.d.ts').AppSupabaseClient | null;
 * }} [opts]
 * @returns {Promise<import('../../types/kord.d.ts').ContentImportRecord[]>}
 */
export async function adminListCourseImportHistory({
  courseId = null,
  limit = 30,
  client: clientOverride = supabase,
} = {}) {
  const client = requireSupabaseClient(clientOverride);
  let query = client
    .from('content_imports')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (courseId) {
    query = query.eq('course_id', courseId);
  }
  const { data, error } = await query;
  if (error) throw error;
  return (data || []).map(mapContentImportRecord);
}

/**
 * Restores a course's phases and lessons from a saved curriculum snapshot,
 * automatically saving a pre_restore safety backup first while preserving all
 * learner progress, enrollments, completions, and quiz attempts.
 *
 * @param {{
 *   courseId: string;
 *   versionId: string;
 *   restoreNotes?: string;
 *   client?: import('../../types/kord.d.ts').AppSupabaseClient | null;
 * }} params
 * @returns {Promise<import('../../types/kord.d.ts').RestoreSnapshotResult>}
 */
export async function adminRestoreCourseSnapshot({
  courseId,
  versionId,
  restoreNotes = '',
  client: clientOverride = supabase,
}) {
  const cleanNotes = String(restoreNotes || '').trim();
  if (cleanNotes.length > 2000) {
    throw new Error('Restore notes cannot exceed 2,000 characters.');
  }
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client.rpc('admin_restore_course_snapshot', {
    p_course_id: courseId,
    p_version_id: versionId,
    p_restore_notes: cleanNotes,
  });
  if (error) throw new Error(error.message || 'Unable to restore course snapshot.');
  return /** @type {import('../../types/kord.d.ts').RestoreSnapshotResult} */ (data);
}

/**
 * @param {Record<string, any>} c
 * @returns {import('../../types/kord.d.ts').Course}
 */
function mapCourseSummary(c) {
  const linked = (c.course_skills || []).map((/** @type {any} */ cs) => cs.skill_id).filter(Boolean);
  return {
    id: c.id,
    skillId: c.skill_id,
    associatedSkillIds: Array.from(new Set([c.skill_id, ...linked].filter(Boolean))),
    slug: c.slug,
    title: c.title,
    description: c.description || '',
    difficulty: c.difficulty,
    estimatedDurationWeeks: c.estimated_duration_weeks,
    thumbnailUrl: c.thumbnail_url || '',
    authorName: c.author_name || 'Kord Curriculum Studio',
    version: Number(c.version || 1),
    publicationStatus: c.publication_status,
    position: c.position,
  };
}

/**
 * @param {Record<string, any>} c
 * @param {{ includeDrafts?: boolean; includeArchived?: boolean }} [opts]
 * @returns {import('../../types/kord.d.ts').Course}
 */
function mapFullCourse(c, { includeDrafts = false, includeArchived = false } = {}) {
  const allowPhaseStatus = (/** @type {string} */ status) =>
    status === 'published' ||
    (includeDrafts && status === 'draft') ||
    (includeArchived && status === 'archived');
  const linked = (c.course_skills || []).map((/** @type {any} */ cs) => cs.skill_id).filter(Boolean);
  return {
    id: c.id,
    skillId: c.skill_id,
    associatedSkillIds: Array.from(new Set([c.skill_id, ...linked].filter(Boolean))),
    slug: c.slug,
    title: c.title,
    description: c.description || '',
    targetAudience: c.target_audience || '',
    outcomes: c.outcomes || [],
    difficulty: c.difficulty || 'Beginner',
    estimatedDurationWeeks: Number(c.estimated_duration_weeks || 4),
    recommendedWeeklyHours: Number(c.recommended_weekly_hours || 4),
    recommendedSchedule: c.recommended_schedule || '',
    prerequisites: c.prerequisites || [],
    thumbnailUrl: c.thumbnail_url || '',
    authorName: c.author_name || 'Kord Curriculum Studio',
    version: Number(c.version || 1),
    createdAt: c.created_at,
    updatedAt: c.updated_at,
    completionRules: c.completion_rules || {
      requireAllRequiredLessons: true,
      requireAllActivities: true,
      requireAllAssessments: true,
      requireChallengeSubmission: true,
      requireChallengeApproval: true,
    },
    publicationStatus: c.publication_status || 'published',
    position: Number(c.position || 1),
    contentCounts: c.contentCounts || null,
    phases: (c.phases || [])
      .filter((/** @type {any} */ p) => allowPhaseStatus(p.publication_status || 'published'))
      .slice()
      .sort((/** @type {any} */ a, /** @type {any} */ b) => a.position - b.position)
      .map((/** @type {any} */ p) => ({
        id: p.id,
        position: p.position,
        title: p.title,
        summary: p.summary || '',
        objectives: p.objectives || [],
        difficulty: p.difficulty || 'Beginner',
        estHours: Number(p.est_hours || 2),
        publicationStatus: p.publication_status || 'published',
        contentCounts: p.contentCounts || null,
        activities: (p.activities || [])
          .slice()
          .sort((/** @type {any} */ a, /** @type {any} */ b) => Number(a.position || 0) - Number(b.position || 0))
          .map((/** @type {any} */ a) => ({
            id: a.id,
            phaseId: a.phase_id,
            lessonId: a.lesson_id || null,
            position: a.position,
            title: a.title,
            description: a.description || '',
            instructions: a.instructions || '',
            expectedOutput: a.expected_output || '',
            estMinutes: Number(a.est_minutes || 20),
            isRequired: a.is_required !== false,
            resources: a.resources || [],
          })),
        lessons: (p.lessons || [])
          .filter((/** @type {any} */ l) => allowPhaseStatus(l.publication_status || 'published'))
          .slice()
          .sort((/** @type {any} */ a, /** @type {any} */ b) => a.position - b.position)
          .map((/** @type {any} */ l) => ({
            id: l.id,
            position: l.position,
            title: l.title,
            introduction: l.introduction || '',
            objectives: l.objectives || [],
            estMinutes: Number(l.est_minutes || 25),
            blocks: l.blocks || [],
            videos: l.videos || [],
            summary: l.summary || '',
            takeaways: l.takeaways || [],
            furtherReading: l.further_reading || [],
            completionCriteria: l.completion_criteria || '',
            publicationStatus: l.publication_status || 'published',
            isRequired: l.is_required !== false,
          })),
      })),
  };
}

/**
 * @param {Record<string, any>} c
 * @returns {import('../../types/kord.d.ts').Challenge}
 */
function mapChallenge(c) {
  return {
    id: c.id,
    skillId: c.skill_id,
    courseId: c.course_id || null,
    phaseId: c.phase_id || null,
    title: c.title,
    brief: c.brief,
    instructions: c.instructions || c.brief,
    expectedDeliverables: c.expected_deliverables || [],
    submissionFormat: c.submission_format || 'URL, file upload, or structured written response',
    deliverableHint: c.deliverable_hint || '',
    maxScore: Number(c.max_score || 20),
    passingScore: Number(c.passing_score || 14),
    allowedEvidenceTypes: c.allowed_evidence_types || [
      'written',
      'file',
      'project_url',
      'repo_url',
      'screenshot',
      'audio',
      'video',
    ],
    allowedMimeTypes: c.allowed_mime_types || [],
    maxFileSizeMb: Number(c.max_file_size_mb || 25),
    isRequired: c.is_required !== false,
    publicationStatus: c.publication_status || 'published',
    rubric: c.rubric || [],
  };
}
