import { DEFAULT_CATEGORIES } from '../../src/lib/constants.js';
import { createCatalogSkills } from '../../src/lib/curriculum/catalogSkillsSeed.js';
import { createFlagshipCurriculumSeed } from '../../src/lib/curriculum/flagshipCoursesSeed.js';
import { gradeAssessmentAttempt } from '../../src/lib/assessmentEngine.js';
import { computeCourseProgress } from '../../src/lib/progressionEngine.js';

/** @typedef {import('../../src/types/kord.d.ts').AppSupabaseClient} AppSupabaseClient */
/** @typedef {import('../../src/types/kord.d.ts').SupabaseAuthUserLike} SupabaseAuthUserLike */
/** @typedef {import('../../src/types/kord.d.ts').SupabaseAuthSessionLike} SupabaseAuthSessionLike */

/**
 * Mirrors SQL `recompute_user_skill_level` precedence.
 * @param {{
 *   hasPassedQuiz?: boolean;
 *   hasApprovedSubmission?: boolean;
 *   hasCourseActivity?: boolean;
 *   hasPracticalCourse?: boolean;
 *   allSkillCoursesVerified?: boolean;
 *   publishedCourseCount?: number;
 * }} evidence
 * @returns {'declared' | 'practising' | 'demonstrated' | 'verified'}
 */
function computeSkillLevelFromEvidence({
  hasPassedQuiz = false,
  hasApprovedSubmission = false,
  hasCourseActivity = false,
  hasPracticalCourse = false,
  allSkillCoursesVerified = false,
  publishedCourseCount = 0,
}) {
  if (allSkillCoursesVerified || (publishedCourseCount === 0 && hasApprovedSubmission)) {
    return 'verified';
  }
  if (hasPracticalCourse || hasApprovedSubmission) {
    return 'demonstrated';
  }
  if (hasPassedQuiz || hasCourseActivity) {
    return 'practising';
  }
  return 'declared';
}

/**
 * Creates a stateful in-memory Postgres/Supabase database seeded ONLY with
 * Kord's static curriculum taxonomy (categories, skills, courses, phases,
 * lessons, quizzes, challenges) and zero demo user accounts or learner activity.
 */
export function createCurriculumTestDatabase({ seedCurriculum = true } = {}) {
  const categories = DEFAULT_CATEGORIES.map((c) => ({ ...c }));
  /** @type {Record<string, any>[]} */
  const skills = [];
  /** @type {Record<string, any>[]} */
  const courses = [];
  /** @type {Record<string, any>[]} */
  const course_skills = [];
  /** @type {Record<string, any>[]} */
  const phases = [];
  /** @type {Record<string, any>[]} */
  const lessons = [];
  /** @type {Record<string, any>[]} */
  const lesson_resources = [];
  /** @type {Record<string, any>[]} */
  const activities = [];
  /** @type {Record<string, any>[]} */
  const quizzes = [];
  /** @type {Record<string, any>[]} */
  const questions = [];
  /** @type {Record<string, any>[]} */
  const challenges = [];
  /** @type {Record<string, any>[]} */
  const course_versions = [];

  if (seedCurriculum) {
    for (const s of createCatalogSkills()) {
      skills.push({
        id: s.id,
        category_id: s.categoryId || null,
        slug: s.slug,
        title: s.title,
        category: s.category,
        level: s.level,
        summary: s.summary,
        competency_expectations: s.competencyExpectations || '',
        prerequisites: s.prerequisites || [],
        supported_by_course_slug: s.supportedByCourseSlug || null,
        publication_status: s.publicationStatus || 'published',
        roadmap_status: s.roadmapStatus || 'coming_soon',
        est_hours: s.estHours || 6,
        outcomes: s.outcomes || [],
      });
    }

    const seed = createFlagshipCurriculumSeed();
    for (const c of seed.courses) {
      courses.push({
        id: c.id,
        skill_id: c.skillId,
        slug: c.slug,
        title: c.title,
        description: c.description || '',
        target_audience: c.targetAudience || '',
        outcomes: c.outcomes || [],
        difficulty: c.difficulty || 'Beginner',
        estimated_duration_weeks: c.estimatedDurationWeeks || 4,
        recommended_weekly_hours: c.recommendedWeeklyHours || 4,
        recommended_schedule: c.recommendedSchedule || '',
        prerequisites: c.prerequisites || [],
        thumbnail_url: c.thumbnailUrl || '',
        author_name: c.authorName || 'Kord Curriculum Studio',
        completion_rules: c.completionRules || {},
        publication_status: c.publicationStatus || 'published',
        version: c.version || 1,
        position: c.position || 1,
        created_at: c.createdAt || new Date().toISOString(),
        updated_at: c.updatedAt || c.createdAt || new Date().toISOString(),
      });

      const linkedIds = Array.from(
        new Set([c.skillId, ...(c.associatedSkillIds || [])].filter(Boolean))
      );
      for (const sid of linkedIds) {
        course_skills.push({
          course_id: c.id,
          skill_id: sid,
          is_primary: sid === c.skillId,
        });
      }

      for (const p of c.phases || []) {
        phases.push({
          id: p.id,
          course_id: c.id,
          position: p.position,
          title: p.title,
          summary: p.summary || '',
          objectives: p.objectives || [],
          difficulty: p.difficulty || 'Beginner',
          est_hours: p.estHours || 3,
          publication_status: p.publicationStatus || 'published',
        });
        for (const a of p.activities || []) {
          activities.push({
            id: a.id,
            phase_id: p.id,
            lesson_id: a.lessonId || null,
            position: a.position,
            title: a.title,
            description: a.description || '',
            instructions: a.instructions || '',
            expected_output: a.expectedOutput || '',
            est_minutes: a.estMinutes || 25,
            is_required: a.isRequired !== false,
            resources: a.resources || [],
          });
        }
        for (const l of p.lessons || []) {
          lessons.push({
            id: l.id,
            phase_id: p.id,
            position: l.position,
            title: l.title,
            introduction: l.introduction || '',
            objectives: l.objectives || [],
            est_minutes: l.estMinutes || 25,
            blocks: l.blocks || [],
            videos: l.videos || [],
            summary: l.summary || '',
            takeaways: l.takeaways || [],
            further_reading: l.furtherReading || [],
            completion_criteria: l.completionCriteria || '',
            publication_status: l.publicationStatus || 'published',
            is_required: l.isRequired !== false,
          });
        }
      }
    }

    for (const q of seed.quizzes) {
      quizzes.push({
        id: q.id,
        skill_id: q.skillId,
        course_id: q.courseId || null,
        phase_id: q.phaseId || null,
        lesson_id: q.lessonId || null,
        quiz_type: q.quizType || 'phase',
        title: q.title,
        description: q.description || '',
        pass_percent: q.passPercent === null ? null : (q.passPercent ?? 70),
        question_count: q.questionCount ?? null,
        seconds_per_question: q.secondsPerQuestion ?? 20,
        publication_status: q.publicationStatus || 'published',
        time_limit_minutes: q.timeLimitMinutes ?? null,
        max_attempts: q.maxAttempts ?? null,
        shuffle_questions: Boolean(q.shuffleQuestions),
        requires_manual_review: Boolean(q.requiresManualReview),
      });
      for (const qs of q.questions || []) {
        const priv = seed.privateQuizAnswers[qs.id] || {};
        questions.push({
          id: qs.id,
          quiz_id: q.id,
          position: qs.position || 1,
          question_type: qs.questionType || 'multiple_choice',
          difficulty: qs.difficulty || 'medium',
          marks: qs.marks || 1,
          prompt: qs.prompt,
          context_text: qs.contextText || '',
          options: qs.options || [],
          correct_index: priv.correctIndex ?? 0,
          answer_config: {
            ...(Array.isArray(priv.correctIndices) ? { correctIndices: priv.correctIndices } : {}),
            ...(Array.isArray(priv.acceptedAnswers) ? { acceptedAnswers: priv.acceptedAnswers } : {}),
            ...(Array.isArray(priv.correctOrder) ? { correctOrder: priv.correctOrder } : {}),
          },
          explanation: priv.explanation || '',
          publication_status: qs.publicationStatus || 'published',
        });
      }
    }

    for (const ch of seed.challenges) {
      challenges.push({
        id: ch.id,
        skill_id: ch.skillId,
        course_id: ch.courseId || null,
        phase_id: ch.phaseId || null,
        title: ch.title,
        brief: ch.brief,
        instructions: ch.instructions || ch.brief,
        expected_deliverables: ch.expectedDeliverables || [],
        submission_format: ch.submissionFormat || '',
        deliverable_hint: ch.deliverableHint || '',
        max_score: ch.maxScore || 20,
        passing_score: ch.passingScore || 14,
        allowed_evidence_types: ch.allowedEvidenceTypes || [],
        allowed_mime_types: ch.allowedMimeTypes || [],
        max_file_size_mb: ch.maxFileSizeMb || 25,
        is_required: ch.isRequired !== false,
        rubric: ch.rubric || [],
      });
    }

    for (const cv of seed.courseVersions) {
      course_versions.push({
        id: cv.id,
        course_id: cv.courseId,
        version_number: cv.versionNumber,
        change_notes: cv.changeNotes,
        snapshot_type: 'manual',
        snapshot: cv.snapshot,
        snapshot_data: null,
        source_import_id: null,
        created_at: cv.createdAt,
      });
    }
  }

  let seq = 1;
  const nextId = (/** @type {string} */ prefix) => `${prefix}-${seq++}`;

  /** @type {Record<string, any[]>} */
  const tables = {
    auth_users: [],
    profiles: [],
    categories,
    skills,
    courses,
    course_skills,
    phases,
    lessons,
    lesson_resources,
    activities,
    quizzes,
    questions,
    challenges,
    course_versions,
    content_imports: [],
    opportunities: [],
    course_enrollments: [],
    lesson_progress: [],
    activity_progress: [],
    quiz_sessions: [],
    quiz_attempts: [],
    submissions: [],
    user_skills: [],
    admin_audit_logs: [],
  };

  /**
   * Seed a test user (never exposed as a hardcoded application account).
   * @param {{
   *   id?: string;
   *   email: string;
   *   password?: string;
   *   firstName?: string;
   *   lastName?: string;
   *   fullName?: string;
   *   role?: 'learner' | 'admin';
   *   accountStatus?: 'active' | 'suspended';
   * }} userSpec
   */
  function seedUser(userSpec) {
    const id = userSpec.id || nextId('user');
    const cleanEmail = String(userSpec.email).trim().toLowerCase();
    const firstName = userSpec.firstName || 'Test';
    const fullName =
      userSpec.fullName || `${firstName} ${userSpec.lastName || 'User'}`.trim();
    const authUser = {
      id,
      email: cleanEmail,
      password: userSpec.password || 'password123',
      user_metadata: { first_name: firstName, full_name: fullName },
    };
    const profile = {
      id,
      email: cleanEmail,
      first_name: firstName,
      full_name: fullName,
      role: userSpec.role === 'admin' ? 'admin' : 'learner',
      account_status: userSpec.accountStatus === 'suspended' ? 'suspended' : 'active',
      created_at: new Date().toISOString(),
    };
    tables.auth_users.push(authUser);
    tables.profiles.push(profile);
    return { authUser, profile };
  }

  /**
   * @param {{ storage?: { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void } | null; initialUserEmail?: string | null }} [opts]
   */
  function createClient({ storage = null, initialUserEmail = null } = {}) {
    /** @type {SupabaseAuthUserLike | null} */
    let activeUser = null;
    if (initialUserEmail) {
      const found = tables.auth_users.find(
        (u) => u.email === initialUserEmail.trim().toLowerCase()
      );
      if (found) activeUser = { id: found.id, email: found.email, user_metadata: found.user_metadata };
    }
    /** @type {Set<(event: string, session: SupabaseAuthSessionLike | null) => void>} */
    const listeners = new Set();
    /** @type {Map<string, unknown>} */
    const evidenceStorage = new Map();

    const STORAGE_KEY = 'kord-auth-user-id';

    function readActiveUser() {
      if (storage) {
        const uid = storage.getItem(STORAGE_KEY);
        if (!uid) return null;
        const found = tables.auth_users.find((u) => u.id === uid);
        return found ? { id: found.id, email: found.email, user_metadata: found.user_metadata } : null;
      }
      return activeUser;
    }

    /** @param {SupabaseAuthUserLike | null} user */
    function writeActiveUser(user) {
      activeUser = user;
      if (storage) {
        if (user) storage.setItem(STORAGE_KEY, user.id);
        else storage.removeItem(STORAGE_KEY);
      }
    }

    /**
     * @param {string} event
     * @param {SupabaseAuthUserLike | null} user
     */
    function emitAuthEvent(event, user) {
      const session = user ? { user } : null;
      for (const cb of listeners) {
        cb(event, session);
      }
    }

    function requireActiveUser() {
      const user = readActiveUser();
      if (!user) throw new Error('Authentication required.');
      return user;
    }

    function requireActiveAdmin() {
      const user = requireActiveUser();
      const profile = tables.profiles.find((p) => p.id === user.id);
      if (!profile || profile.role !== 'admin' || profile.account_status !== 'active') {
        throw new Error('Administrator authorization required.');
      }
      return { user, profile };
    }

    /** @param {string} courseId */
    function buildDomainCourse(courseId) {
      const c = tables.courses.find((x) => x.id === courseId);
      if (!c) return null;
      const cPhases = tables.phases
        .filter((p) => p.course_id === courseId)
        .sort((a, b) => Number(a.position) - Number(b.position))
        .map((p) => ({
          id: p.id,
          position: p.position,
          title: p.title,
          publicationStatus: p.publication_status || 'published',
          lessons: tables.lessons
            .filter((l) => l.phase_id === p.id)
            .map((l) => ({
              id: l.id,
              position: l.position,
              title: l.title,
              estMinutes: Number(l.est_minutes || 25),
              isRequired: l.is_required !== false,
              publicationStatus: l.publication_status || 'published',
            })),
          activities: tables.activities
            .filter((a) => a.phase_id === p.id)
            .map((a) => ({
              id: a.id,
              phaseId: p.id,
              position: a.position,
              title: a.title,
              estMinutes: Number(a.est_minutes || 25),
              isRequired: a.is_required !== false,
            })),
        }));
      return {
        id: c.id,
        skillId: c.skill_id,
        associatedSkillIds: tables.course_skills
          .filter((cs) => cs.course_id === c.id)
          .map((cs) => cs.skill_id),
        slug: c.slug,
        title: c.title,
        description: c.description,
        publicationStatus: c.publication_status || 'published',
        completionRules: c.completion_rules || {},
        phases: cPhases,
      };
    }

    /**
     * @param {string} userId
     * @param {string | null} courseId
     */
    function recomputeUserProgressForCourse(userId, courseId) {
      if (!courseId) return;
      const course = buildDomainCourse(courseId);
      if (!course) return;
      const enrollment = tables.course_enrollments.find(
        (e) => e.user_id === userId && e.course_id === courseId
      );
      if (!enrollment) return;

      const courseAssessments = tables.quizzes
        .filter((q) => q.course_id === courseId && (q.publication_status || 'published') === 'published')
        .map((q) => ({
          id: q.id,
          skillId: q.skill_id,
          title: q.title,
          courseId: q.course_id,
          passPercent: q.pass_percent ?? null,
          publicationStatus: q.publication_status || 'published',
        }));
      const courseChallenges = tables.challenges
        .filter((ch) => ch.course_id === courseId)
        .map((ch) => ({
          id: ch.id,
          skillId: ch.skill_id,
          courseId: ch.course_id,
          title: ch.title,
          brief: ch.brief,
          maxScore: ch.max_score,
          passingScore: ch.passing_score,
          isRequired: ch.is_required !== false,
        }));

      const summary = computeCourseProgress({
        course,
        lessonProgress: tables.lesson_progress
          .filter((lp) => lp.user_id === userId && lp.course_id === courseId)
          .map((lp) => ({
            userId: lp.user_id,
            courseId: lp.course_id,
            lessonId: lp.lesson_id,
            completed: Boolean(lp.completed),
            minutesSpent: lp.minutes_spent,
          })),
        activityProgress: tables.activity_progress
          .filter((ap) => ap.user_id === userId)
          .map((ap) => ({
            userId: ap.user_id,
            courseId,
            activityId: ap.activity_id,
            completed: Boolean(ap.completed),
          })),
        assessments: courseAssessments,
        quizAttempts: tables.quiz_attempts
          .filter((qa) => qa.user_id === userId)
          .map((qa) => ({
            id: qa.id,
            userId: qa.user_id,
            quizId: qa.quiz_id,
            score: qa.score,
            total: qa.total,
            percentage: qa.percentage,
            passed: qa.passed,
            reviewStatus: qa.review_status,
            createdAt: qa.created_at,
          })),
        challenges: courseChallenges,
        submissions: tables.submissions
          .filter((s) => s.user_id === userId)
          .map((s) => ({
            id: s.id,
            userId: s.user_id,
            challengeId: s.challenge_id,
            status: s.status,
            createdAt: s.created_at,
          })),
        enrollment: {
          id: enrollment.id,
          userId: enrollment.user_id,
          courseId: enrollment.course_id,
          status: enrollment.status,
          enrolledAt: enrollment.enrolled_at,
        },
      });

      enrollment.completion_state = summary.completionState;
      if (enrollment.status !== 'paused') {
        enrollment.status = summary.isCompleted ? 'completed' : 'active';
      }
      enrollment.completed_at = summary.isCompleted ? new Date().toISOString() : null;
      enrollment.updated_at = new Date().toISOString();

      // Recompute user skill level for linked skills
      for (const sid of course.associatedSkillIds || [course.skillId]) {
        if (!sid) continue;
        const skillCourses = tables.courses
          .filter((c) => c.publication_status === 'published')
          .filter(
            (c) =>
              c.skill_id === sid ||
              tables.course_skills.some((cs) => cs.course_id === c.id && cs.skill_id === sid)
          );
        const allCoursesCompleted =
          skillCourses.length > 0 &&
          skillCourses.every((sc) => {
            const scEnr = tables.course_enrollments.find(
              (e) => e.user_id === userId && e.course_id === sc.id
            );
            return scEnr?.completion_state === 'completed_verified';
          });
        const anyPracticalCourse = tables.course_enrollments.some(
          (e) =>
            e.user_id === userId &&
            (e.completion_state === 'completed_verified' ||
              (e.course_id === courseId && summary.practicalApproved)) &&
            skillCourses.some((sc) => sc.id === e.course_id)
        );
        const publishedSkillQuizzes = tables.quizzes.filter(
          (q) =>
            (q.publication_status || 'published') === 'published' &&
            (q.skill_id === sid || skillCourses.some((sc) => sc.id === q.course_id))
        );
        const skillQuizById = new Map(publishedSkillQuizzes.map((q) => [q.id, q]));
        const anyPassedQuiz = tables.quiz_attempts.some((qa) => {
          if (qa.user_id !== userId) return false;
          const qObj = skillQuizById.get(qa.quiz_id);
          if (!qObj) return false;
          if (!['auto_graded', 'reviewed', 'graded'].includes(qa.review_status || 'auto_graded')) {
            return false;
          }
          return qa.passed === true || (qObj.pass_percent == null && qa.passed === null);
        });
        const anyCompletedLesson = tables.lesson_progress.some(
          (lp) =>
            lp.user_id === userId &&
            lp.completed &&
            skillCourses.some((sc) => sc.id === lp.course_id)
        );
        const skillChalIds = new Set(
          tables.challenges.filter((ch) => ch.skill_id === sid).map((ch) => ch.id)
        );
        const anyApprovedSub = tables.submissions.some(
          (s) => s.user_id === userId && skillChalIds.has(s.challenge_id) && s.status === 'approved'
        );

        const level = computeSkillLevelFromEvidence({
          hasPassedQuiz: anyPassedQuiz,
          hasApprovedSubmission: anyApprovedSub,
          hasCourseActivity: anyCompletedLesson,
          hasPracticalCourse: anyPracticalCourse,
          allSkillCoursesVerified: allCoursesCompleted,
          publishedCourseCount: skillCourses.length,
        });

        let existing = tables.user_skills.find(
          (us) => us.user_id === userId && us.skill_id === sid
        );
        if (!existing) {
          existing = {
            id: nextId('us'),
            user_id: userId,
            skill_id: sid,
            level,
            updated_at: new Date().toISOString(),
          };
          tables.user_skills.push(existing);
        } else {
          existing.level = level;
          existing.updated_at = new Date().toISOString();
        }
      }
    }

    /**
     * @param {string} table
     * @param {Record<string, any>} row
     * @param {string} selectCols
     */
    function hydrateAndProject(table, row, selectCols) {
      const cloned = structuredClone(row);
      if (table === 'questions' && selectCols && selectCols !== '*') {
        const cols = selectCols
          .split(',')
          .map((c) => c.trim())
          .filter(Boolean);
        /** @type {Record<string, any>} */
        const projected = {};
        for (const col of cols) {
          if (Object.prototype.hasOwnProperty.call(cloned, col)) {
            projected[col] = cloned[col];
          }
        }
        return projected;
      }

      if (table === 'courses') {
        if (selectCols.includes('skills!courses_skill_id_fkey')) {
          cloned.skills = structuredClone(
            tables.skills.find((s) => s.id === cloned.skill_id) || null
          );
        }
        if (selectCols.includes('course_skills')) {
          cloned.course_skills = tables.course_skills
            .filter((cs) => cs.course_id === cloned.id)
            .map((cs) => ({
              ...cs,
              skills: structuredClone(tables.skills.find((s) => s.id === cs.skill_id) || null),
            }));
        }
        if (selectCols.includes('course_versions')) {
          cloned.course_versions = structuredClone(
            tables.course_versions.filter((cv) => cv.course_id === cloned.id)
          );
        }
        if (selectCols.includes('phases(')) {
          cloned.phases = tables.phases
            .filter((p) => p.course_id === cloned.id)
            .map((p) => ({
              ...structuredClone(p),
              lessons: structuredClone(tables.lessons.filter((l) => l.phase_id === p.id)),
              activities: structuredClone(tables.activities.filter((a) => a.phase_id === p.id)),
            }));
        }
      } else if (table === 'quizzes') {
        if (selectCols.includes('skills!quizzes_skill_id_fkey')) {
          cloned.skills = structuredClone(
            tables.skills.find((s) => s.id === cloned.skill_id) || null
          );
        }
        if (selectCols.includes('courses!quizzes_course_id_fkey')) {
          cloned.courses = structuredClone(
            tables.courses.find((c) => c.id === cloned.course_id) || null
          );
        }
        if (selectCols.includes('questions(')) {
          cloned.questions = tables.questions
            .filter((q) => q.quiz_id === cloned.id)
            .map((q) => ({ id: q.id, publication_status: q.publication_status || 'published' }));
        }
      } else if (table === 'quiz_attempts') {
        if (selectCols.includes('profiles!quiz_attempts_user_id_fkey')) {
          cloned.profiles = structuredClone(
            tables.profiles.find((p) => p.id === cloned.user_id) || null
          );
        }
        if (selectCols.includes('quizzes!quiz_attempts_quiz_id_fkey')) {
          cloned.quizzes = structuredClone(
            tables.quizzes.find((q) => q.id === cloned.quiz_id) || null
          );
        }
      } else if (table === 'challenges') {
        if (selectCols.includes('skills!challenges_skill_id_fkey')) {
          cloned.skills = structuredClone(
            tables.skills.find((s) => s.id === cloned.skill_id) || null
          );
        }
        if (selectCols.includes('courses!challenges_course_id_fkey')) {
          cloned.courses = structuredClone(
            tables.courses.find((c) => c.id === cloned.course_id) || null
          );
        }
      } else if (table === 'submissions') {
        if (selectCols.includes('profiles!submissions_user_id_fkey')) {
          cloned.profiles = structuredClone(
            tables.profiles.find((p) => p.id === cloned.user_id) || null
          );
        }
        if (selectCols.includes('challenges!submissions_challenge_id_fkey')) {
          cloned.challenges = structuredClone(
            tables.challenges.find((ch) => ch.id === cloned.challenge_id) || null
          );
        }
      } else if (table === 'activity_progress' && selectCols.includes('activities(')) {
        const act = tables.activities.find((a) => a.id === cloned.activity_id);
        const ph = act ? tables.phases.find((p) => p.id === act.phase_id) : null;
        cloned.activities = act
          ? { phase_id: act.phase_id, phases: ph ? { course_id: ph.course_id } : null }
          : null;
      }

      return cloned;
    }

    /** @param {string} table */
    function createFromBuilder(table) {
      const targetTable = tables[table] || (tables[table] = []);
      /** @type {'select' | 'insert' | 'upsert' | 'update' | 'delete'} */
      let op = 'select';
      /** @type {any} */
      let payload = null;
      /** @type {{ onConflict?: string }} */
      let upsertOpts = {};
      let selectCols = '*';
      /** @type {{ count?: string; head?: boolean } | null} */
      let selectOpts = null;
      /** @type {Array<(row: Record<string, any>) => boolean>} */
      const filters = [];
      /** @type {{ col: string; ascending: boolean } | null} */
      let orderBy = null;
      /** @type {number | null} */
      let limitN = null;

      function applyMutationAndQuery() {
        const matches = (/** @type {Record<string, any>} */ r) => filters.every((fn) => fn(r));

        if (op === 'insert') {
          const rows = Array.isArray(payload) ? payload : [payload];
          const inserted = rows.map((r) => {
            const copy = structuredClone(r);
            if (!copy.id) copy.id = nextId(table.slice(0, 4));
            if (!copy.created_at) copy.created_at = new Date().toISOString();
            targetTable.push(copy);
            return copy;
          });
          return {
            data: inserted.map((r) => hydrateAndProject(table, r, selectCols)),
            error: null,
          };
        }

        if (op === 'upsert') {
          const rows = Array.isArray(payload) ? payload : [payload];
          const conflictCol = upsertOpts?.onConflict || 'id';
          const upserted = rows.map((r) => {
            const copy = structuredClone(r);
            const existingIdx = targetTable.findIndex((existing) =>
              copy.id
                ? existing.id === copy.id
                : conflictCol && copy[conflictCol] !== undefined
                  ? existing[conflictCol] === copy[conflictCol]
                  : false
            );
            if (existingIdx >= 0) {
              const merged = { ...targetTable[existingIdx], ...copy };
              for (const k of Object.keys(merged)) {
                if (merged[k] === undefined) delete merged[k];
              }
              targetTable[existingIdx] = merged;
              return merged;
            }
            if (!copy.id) copy.id = nextId(table.slice(0, 4));
            if (!copy.created_at) copy.created_at = new Date().toISOString();
            for (const k of Object.keys(copy)) {
              if (copy[k] === undefined) delete copy[k];
            }
            targetTable.push(copy);
            return copy;
          });
          return {
            data: upserted.map((r) => hydrateAndProject(table, r, selectCols)),
            error: null,
          };
        }

        if (op === 'update') {
          const updated = [];
          for (let i = 0; i < targetTable.length; i++) {
            if (matches(targetTable[i])) {
              targetTable[i] = { ...targetTable[i], ...structuredClone(payload) };
              updated.push(targetTable[i]);
            }
          }
          return {
            data: updated.map((r) => hydrateAndProject(table, r, selectCols)),
            error: null,
          };
        }

        if (op === 'delete') {
          const removed = [];
          for (let i = targetTable.length - 1; i >= 0; i--) {
            if (matches(targetTable[i])) {
              removed.push(targetTable[i]);
              targetTable.splice(i, 1);
            }
          }
          return { data: removed, error: null };
        }

        // select
        let list = targetTable.filter(matches);
        if (orderBy) {
          const { col, ascending } = orderBy;
          list = list.slice().sort((a, b) => {
            const va = a[col];
            const vb = b[col];
            if (typeof va === 'number' && typeof vb === 'number') {
              return ascending ? va - vb : vb - va;
            }
            return ascending
              ? String(va ?? '').localeCompare(String(vb ?? ''))
              : String(vb ?? '').localeCompare(String(va ?? ''));
          });
        }
        const totalCount = list.length;
        if (limitN !== null) {
          list = list.slice(0, limitN);
        }
        if (selectOpts?.head) {
          return { data: null, count: totalCount, error: null };
        }
        return {
          data: list.map((r) => hydrateAndProject(table, r, selectCols)),
          count: totalCount,
          error: null,
        };
      }

      /** @type {any} */
      const builder = {
        /**
         * @param {string} [cols]
         * @param {{ count?: string; head?: boolean } | null} [opts]
         */
        select(cols = '*', opts = null) {
          selectCols = cols;
          selectOpts = opts;
          return builder;
        },
        /** @param {Record<string, any> | Record<string, any>[]} rows */
        insert(rows) {
          op = 'insert';
          payload = rows;
          return builder;
        },
        /**
         * @param {Record<string, any> | Record<string, any>[]} rows
         * @param {{ onConflict?: string }} [opts]
         */
        upsert(rows, opts = {}) {
          op = 'upsert';
          payload = rows;
          upsertOpts = opts;
          return builder;
        },
        /** @param {Record<string, any>} vals */
        update(vals) {
          op = 'update';
          payload = vals;
          return builder;
        },
        delete() {
          op = 'delete';
          return builder;
        },
        /**
         * @param {string} col
         * @param {unknown} val
         */
        eq(col, val) {
          filters.push((r) => r[col] === val);
          return builder;
        },
        /**
         * @param {string} col
         * @param {unknown[]} vals
         */
        in(col, vals) {
          const set = new Set(vals);
          filters.push((r) => set.has(r[col]));
          return builder;
        },
        /**
         * @param {string} col
         * @param {{ ascending?: boolean }} [opts]
         */
        order(col, { ascending = true } = {}) {
          orderBy = { col, ascending };
          return builder;
        },
        /** @param {number} n */
        limit(n) {
          limitN = n;
          return builder;
        },
        async single() {
          const res = applyMutationAndQuery();
          if (res.error) return { data: null, error: res.error };
          if (!res.data || res.data.length === 0) {
            return { data: null, error: { code: 'PGRST116', message: 'No rows found' } };
          }
          return { data: res.data[0], error: null };
        },
        async maybeSingle() {
          const res = applyMutationAndQuery();
          if (res.error) return { data: null, error: res.error };
          return { data: res.data?.[0] || null, error: null };
        },
        /**
         * @param {(val: any) => any} [resolve]
         * @param {(err: any) => any} [reject]
         */
        then(resolve, reject) {
          return Promise.resolve().then(() => applyMutationAndQuery()).then(resolve, reject);
        },
      };

      return builder;
    }

    /**
     * @param {string} fn
     * @param {Record<string, any>} [params]
     */
    async function handleRpc(fn, params = {}) {
      try {
        if (fn === 'get_dashboard') {
          const user = requireActiveUser();
          const enr = tables.course_enrollments.filter((e) => e.user_id === user.id);
          const lpDone = tables.lesson_progress.filter((l) => l.user_id === user.id && l.completed);
          const qPassed = tables.quiz_attempts.filter(
            (q) => q.user_id === user.id && q.passed && q.review_status !== 'pending_review'
          );
          const subs = tables.submissions.filter((s) => s.user_id === user.id);
          return {
            data: {
              learning: {
                activeCourses: enr.filter((e) => e.status === 'active').length,
                pausedCourses: enr.filter((e) => e.status === 'paused').length,
                completedCourses: enr.filter((e) => e.status === 'completed').length,
                completedLessons: lpDone.length,
                minutesLearned: lpDone.reduce((a, b) => a + Number(b.minutes_spent || 0), 0),
              },
              understanding: {
                passedQuizzes: qPassed.length,
                totalAttempts: tables.quiz_attempts.filter((q) => q.user_id === user.id).length,
                averageScore: 0,
              },
              demonstrating: {
                approvedSubmissions: subs.filter((s) => s.status === 'approved').length,
                pendingSubmissions: subs.filter((s) => s.status === 'pending').length,
                needsRevisionSubmissions: subs.filter((s) => s.status === 'needs_revision').length,
                totalSubmissions: subs.length,
              },
              enrolledCourses: enr.map((e) => {
                const c = tables.courses.find((x) => x.id === e.course_id);
                return {
                  id: c?.id || e.course_id,
                  slug: c?.slug || '',
                  title: c?.title || 'Course',
                  skillTitle: tables.skills.find((s) => s.id === c?.skill_id)?.title || '',
                  skillSlug: tables.skills.find((s) => s.id === c?.skill_id)?.slug || '',
                  difficulty: c?.difficulty || 'Beginner',
                  status: e.status,
                  completionState: e.completion_state || 'in_progress',
                  progress: { progressPercent: 0, isCompleted: e.status === 'completed' },
                };
              }),
              skillLevels: tables.user_skills
                .filter((us) => us.user_id === user.id)
                .map((us) => {
                  const sk = tables.skills.find((s) => s.id === us.skill_id);
                  return {
                    skillId: us.skill_id,
                    slug: sk?.slug || '',
                    title: sk?.title || '',
                    category: sk?.category || '',
                    level: us.level,
                  };
                }),
            },
            error: null,
          };
        }

        if (fn === 'enroll_in_course') {
          const user = requireActiveUser();
          const course = tables.courses.find((c) => c.id === params.p_course_id);
          if (!course || course.publication_status !== 'published') {
            return { data: null, error: { message: 'This course is not available for enrollment.' } };
          }
          let existing = tables.course_enrollments.find(
            (e) => e.user_id === user.id && e.course_id === course.id
          );
          if (!existing) {
            existing = {
              id: nextId('enr'),
              user_id: user.id,
              course_id: course.id,
              status: 'active',
              completion_state: 'in_progress',
              enrolled_at: new Date().toISOString(),
              completed_at: null,
              updated_at: new Date().toISOString(),
            };
            tables.course_enrollments.push(existing);
            recomputeUserProgressForCourse(user.id, course.id);
          }
          return { data: existing, error: null };
        }

        if (fn === 'set_course_enrollment_status') {
          const user = requireActiveUser();
          const existing = tables.course_enrollments.find(
            (e) => e.user_id === user.id && e.course_id === params.p_course_id
          );
          if (!existing) return { data: null, error: { message: 'Enrollment not found.' } };
          existing.status = params.p_status;
          return { data: existing, error: null };
        }

        if (fn === 'set_lesson_completion') {
          const user = requireActiveUser();
          const les = tables.lessons.find((l) => l.id === params.p_lesson_id);
          if (!les) return { data: null, error: { message: 'Lesson not found.' } };
          const ph = tables.phases.find((p) => p.id === les.phase_id);
          const courseId = ph?.course_id;
          const enr = tables.course_enrollments.find(
            (e) => e.user_id === user.id && e.course_id === courseId
          );
          if (!enr) {
            return {
              data: null,
              error: { message: 'Active course enrollment required before recording lesson progress.' },
            };
          }
          let entry = tables.lesson_progress.find(
            (lp) => lp.user_id === user.id && lp.lesson_id === les.id
          );
          if (!entry) {
            entry = {
              id: nextId('lp'),
              user_id: user.id,
              course_id: courseId,
              lesson_id: les.id,
              notes: '',
              completed: Boolean(params.p_completed),
              minutes_spent: params.p_completed ? Number(les.est_minutes || 25) : 0,
              completed_at: params.p_completed ? new Date().toISOString() : null,
              updated_at: new Date().toISOString(),
            };
            tables.lesson_progress.push(entry);
          } else {
            entry.completed = Boolean(params.p_completed);
            entry.minutes_spent = params.p_completed ? Number(les.est_minutes || 25) : 0;
            entry.completed_at = params.p_completed ? new Date().toISOString() : null;
            entry.updated_at = new Date().toISOString();
          }
          recomputeUserProgressForCourse(user.id, courseId);
          return { data: entry, error: null };
        }

        if (fn === 'set_activity_completion') {
          const user = requireActiveUser();
          const act = tables.activities.find((a) => a.id === params.p_activity_id);
          if (!act) return { data: null, error: { message: 'Activity not found.' } };
          const ph = tables.phases.find((p) => p.id === act.phase_id);
          const courseId = ph?.course_id;
          const enr = tables.course_enrollments.find(
            (e) => e.user_id === user.id && e.course_id === courseId
          );
          if (!enr) {
            return { data: null, error: { message: 'Active course enrollment required.' } };
          }
          let entry = tables.activity_progress.find(
            (ap) => ap.user_id === user.id && ap.activity_id === act.id
          );
          if (!entry) {
            entry = {
              id: nextId('ap'),
              user_id: user.id,
              activity_id: act.id,
              completed: Boolean(params.p_completed),
              notes: params.p_notes ?? '',
              minutes_spent: params.p_completed ? Number(act.est_minutes || 20) : 0,
              completed_at: params.p_completed ? new Date().toISOString() : null,
              updated_at: new Date().toISOString(),
            };
            tables.activity_progress.push(entry);
          } else {
            entry.completed = Boolean(params.p_completed);
            if (params.p_notes !== null && params.p_notes !== undefined) entry.notes = params.p_notes;
          }
          recomputeUserProgressForCourse(user.id, courseId);
          return { data: entry, error: null };
        }

        if (fn === 'save_lesson_notes') {
          const user = requireActiveUser();
          const les = tables.lessons.find((l) => l.id === params.p_lesson_id);
          const ph = les ? tables.phases.find((p) => p.id === les.phase_id) : null;
          let entry = tables.lesson_progress.find(
            (lp) => lp.user_id === user.id && lp.lesson_id === params.p_lesson_id
          );
          if (!entry) {
            entry = {
              id: nextId('lp'),
              user_id: user.id,
              course_id: ph?.course_id || '',
              lesson_id: params.p_lesson_id,
              notes: params.p_notes || '',
              completed: false,
              minutes_spent: 0,
              updated_at: new Date().toISOString(),
            };
            tables.lesson_progress.push(entry);
          } else {
            entry.notes = params.p_notes || '';
          }
          return { data: entry, error: null };
        }

        if (fn === 'save_quiz_draft_answers') {
          const user = requireActiveUser();
          const session = tables.quiz_sessions.find(
            (s) =>
              s.id === params.p_session_id &&
              s.user_id === user.id &&
              s.status === 'active' &&
              !s.completed_attempt_id
          );
          if (!session) return { data: null, error: { message: 'Active quiz session not found.' } };
          session.draft_answers = params.p_answers || {};
          return {
            data: { sessionId: session.id, savedAt: new Date().toISOString() },
            error: null,
          };
        }

        if (fn === 'start_quiz_session') {
          const user = requireActiveUser();
          const quiz = tables.quizzes.find((q) => q.id === params.p_quiz_id);
          if (!quiz || (quiz.publication_status || 'published') !== 'published') {
            return { data: null, error: { message: 'Assessment not found.' } };
          }

          if (params.p_force_new) {
            tables.quiz_sessions.forEach((s) => {
              if (s.user_id === user.id && s.quiz_id === quiz.id && s.status === 'active' && !s.completed_attempt_id) {
                s.status = 'expired';
              }
            });
          } else {
            const existing = tables.quiz_sessions
              .filter((s) => s.user_id === user.id && s.quiz_id === quiz.id && s.status === 'active' && !s.completed_attempt_id)
              .sort((a, b) => String(b.started_at).localeCompare(String(a.started_at)))[0];
            if (existing) {
              const isExpired = Boolean(existing.expires_at && new Date(existing.expires_at).getTime() < Date.now());
              if (!isExpired || !params.p_restart_expired) {
                const orderedQs = (existing.question_order || [])
                  .map((/** @type {string} */ qid, /** @type {number} */ idx) => {
                    const qRow = tables.questions.find(
                      (q) => q.id === qid && q.quiz_id === quiz.id && (q.publication_status || 'published') === 'published'
                    );
                    if (!qRow) return null;
                    const perm = existing.option_orders?.[qRow.id];
                    const opts = Array.isArray(perm) && perm.length === (qRow.options || []).length
                      ? perm.map((origIdx) => qRow.options[origIdx])
                      : (qRow.options || []);
                    return {
                      id: qRow.id,
                      position: idx + 1,
                      questionType: qRow.question_type || 'multiple_choice',
                      difficulty: qRow.difficulty || 'medium',
                      marks: Number(qRow.marks || 1),
                      prompt: qRow.prompt,
                      contextText: qRow.context_text || '',
                      options: opts,
                    };
                  })
                  .filter(Boolean);
                return {
                  data: {
                    sessionId: existing.id,
                    quizId: quiz.id,
                    startedAt: existing.started_at,
                    expiresAt: existing.expires_at,
                    durationSeconds: existing.duration_seconds,
                    questionOrder: existing.question_order || [],
                    optionOrders: existing.option_orders || {},
                    draftAnswers: existing.draft_answers || {},
                    questions: orderedQs,
                    serverNow: new Date().toISOString(),
                    expired: isExpired,
                  },
                  error: null,
                };
              }
              existing.status = 'expired';
            }
          }

          const pubQuestions = tables.questions
            .filter((q) => q.quiz_id === quiz.id && (q.publication_status || 'published') === 'published')
            .sort((a, b) => Number(a.position) - Number(b.position));
          const targetCount =
            quiz.question_count && Number(quiz.question_count) > 0
              ? Math.min(pubQuestions.length, Number(quiz.question_count))
              : pubQuestions.length;
          const selected = pubQuestions.slice(0, targetCount);
          const questionOrder = selected.map((q) => q.id);
          /** @type {Record<string, number[]>} */
          const optionOrders = {};
          const questionsPayload = selected.map((q, idx) => {
            const opts = Array.isArray(q.options) ? q.options.slice() : [];
            if (opts.length > 1 && quiz.shuffle_questions && ['multiple_choice', 'multiple_select', 'scenario', 'case_study', 'ordering'].includes(q.question_type || 'multiple_choice')) {
              optionOrders[q.id] = opts.map((/** @type {unknown} */ _, /** @type {number} */ i) => i);
            }
            return {
              id: q.id,
              position: idx + 1,
              questionType: q.question_type || 'multiple_choice',
              difficulty: q.difficulty || 'medium',
              marks: Number(q.marks || 1),
              prompt: q.prompt,
              contextText: q.context_text || '',
              options: opts,
            };
          });
          const durationSeconds =
            quiz.time_limit_minutes && Number(quiz.time_limit_minutes) > 0
              ? Number(quiz.time_limit_minutes) * 60
              : Math.max(5, Number(quiz.seconds_per_question || 20)) * Math.max(1, selected.length);
          const nowIso = new Date().toISOString();
          const session = {
            id: nextId('qs'),
            user_id: user.id,
            quiz_id: quiz.id,
            started_at: nowIso,
            expires_at: new Date(Date.now() + durationSeconds * 1000).toISOString(),
            duration_seconds: durationSeconds,
            question_order: questionOrder,
            option_orders: optionOrders,
            draft_answers: {},
            completed_attempt_id: null,
            status: 'active',
          };
          tables.quiz_sessions.push(session);
          return {
            data: {
              sessionId: session.id,
              quizId: quiz.id,
              startedAt: session.started_at,
              expiresAt: session.expires_at,
              durationSeconds: session.duration_seconds,
              questionOrder: session.question_order,
              optionOrders: session.option_orders,
              draftAnswers: session.draft_answers,
              questions: questionsPayload,
              serverNow: nowIso,
              expired: false,
            },
            error: null,
          };
        }

        if (fn === 'submit_quiz') {
          const user = requireActiveUser();
          const quiz = tables.quizzes.find((q) => q.id === params.p_quiz_id);
          if (!quiz || (quiz.publication_status || 'published') !== 'published') {
            return { data: null, error: { message: 'Assessment not found.' } };
          }
          if (quiz.course_id) {
            const enr = tables.course_enrollments.find(
              (e) => e.user_id === user.id && e.course_id === quiz.course_id
            );
            if (!enr) {
              return { data: null, error: { message: 'Active course enrollment required.' } };
            }
          }

          const existingIdem = tables.quiz_attempts.find(
            (a) => a.user_id === user.id && a.idempotency_key === params.p_idempotency_key
          );
          if (existingIdem) {
            return { data: existingIdem.payload_cache, error: null };
          }

          const activeSession = params.p_session_id
            ? tables.quiz_sessions.find(
                (s) =>
                  s.id === params.p_session_id &&
                  s.user_id === user.id &&
                  s.quiz_id === quiz.id &&
                  s.status === 'active' &&
                  !s.completed_attempt_id
              )
            : null;
          if (params.p_session_id && !activeSession) {
            return { data: null, error: { message: 'Active assessment session required before submitting.' } };
          }

          const sessionQids =
            activeSession && Array.isArray(activeSession.question_order) && activeSession.question_order.length > 0
              ? activeSession.question_order
              : null;

          let qList = tables.questions
            .filter(
              (q) =>
                q.quiz_id === quiz.id &&
                (q.publication_status || 'published') === 'published' &&
                (!sessionQids || sessionQids.includes(q.id))
            );
          if (sessionQids) {
            const posMap = new Map(sessionQids.map((/** @type {string} */ id, /** @type {number} */ idx) => [id, idx]));
            qList = qList.sort((a, b) => (posMap.get(a.id) ?? 0) - (posMap.get(b.id) ?? 0));
          } else {
            qList = qList.sort((a, b) => Number(a.position) - Number(b.position));
          }

          /** @type {Record<string, any>} */
          const answerKeys = {};
          const domainQuestions = qList.map((q) => {
            answerKeys[q.id] = {
              correctIndex: q.correct_index,
              correctIndices: q.answer_config?.correctIndices || null,
              acceptedAnswers: q.answer_config?.acceptedAnswers || null,
              correctOrder: q.answer_config?.correctOrder || null,
              explanation: q.explanation || '',
            };
            return {
              id: q.id,
              questionType: q.question_type || 'multiple_choice',
              marks: Number(q.marks || 1),
              prompt: q.prompt,
              options: q.options || [],
            };
          });

          const graded = gradeAssessmentAttempt({
            quiz: {
              id: quiz.id,
              skillId: quiz.skill_id,
              title: quiz.title,
              passPercent: quiz.pass_percent ?? null,
              requiresManualReview: quiz.requires_manual_review,
            },
            questions: domainQuestions,
            answerKeysByQuestionId: answerKeys,
            answersMap: params.p_answers || {},
            optionOrders: activeSession?.option_orders || null,
          });

          const prevCount = tables.quiz_attempts.filter(
            (a) => a.user_id === user.id && a.quiz_id === quiz.id
          ).length;
          const attemptNumber = prevCount + 1;
          const maxAttempts = quiz.max_attempts ? Number(quiz.max_attempts) : null;
          const exhausted = Boolean(maxAttempts && attemptNumber >= maxAttempts);
          const solutionsReleased =
            !graded.hasManualItems &&
            (graded.passed === true || quiz.pass_percent == null || exhausted);

          const safeResults = graded.results.map((r) =>
            solutionsReleased
              ? r
              : {
                  ...r,
                  correctIndex: null,
                  answerConfig: {},
                  explanation: null,
                }
          );

          const submittedAt = new Date().toISOString();
          const startedAt = activeSession?.started_at || submittedAt;
          const submissionMode = params.p_submission_mode === 'auto_timeout' ? 'auto_timeout' : 'manual';
          const attemptId = nextId('qa');
          const attemptRow = {
            id: attemptId,
            user_id: user.id,
            quiz_id: quiz.id,
            course_id: quiz.course_id || null,
            attempt_number: attemptNumber,
            answers: params.p_answers || {},
            score: graded.score,
            total: graded.total,
            percentage: graded.percentage,
            passed: graded.passed,
            correct_count: graded.correctCount,
            incorrect_count: graded.incorrectCount,
            unanswered_count: graded.unansweredCount,
            submission_mode: submissionMode,
            started_at: startedAt,
            submitted_at: submittedAt,
            review_status: graded.hasManualItems ? 'pending_review' : 'auto_graded',
            manual_scores: {},
            manual_feedback: '',
            idempotency_key: params.p_idempotency_key,
            created_at: submittedAt,
            payload_cache: /** @type {any} */ (null),
          };
          const responsePayload = {
            attemptId,
            quizId: quiz.id,
            attemptNumber,
            score: graded.score,
            total: graded.total,
            percentage: graded.percentage,
            passed: graded.passed,
            correctCount: graded.correctCount,
            incorrectCount: graded.incorrectCount,
            unansweredCount: graded.unansweredCount,
            submissionMode,
            startedAt,
            submittedAt,
            hasManualItems: graded.hasManualItems,
            reviewStatus: attemptRow.review_status,
            solutionsReleased,
            results: safeResults,
          };
          attemptRow.payload_cache = responsePayload;
          tables.quiz_attempts.push(attemptRow);

          if (activeSession) {
            activeSession.status = 'completed';
            activeSession.completed_attempt_id = attemptId;
          }

          if (quiz.course_id) {
            recomputeUserProgressForCourse(user.id, quiz.course_id);
          }

          return { data: responsePayload, error: null };
        }

        if (fn === 'admin_get_quiz_questions') {
          requireActiveAdmin();
          const list = tables.questions
            .filter((q) => q.quiz_id === params.p_quiz_id)
            .sort((a, b) => Number(a.position) - Number(b.position));
          return { data: structuredClone(list), error: null };
        }

        if (fn === 'admin_upsert_question') {
          requireActiveAdmin();
          let row = params.p_id ? tables.questions.find((q) => q.id === params.p_id) : null;
          if (!row) {
            const count = tables.questions.filter((q) => q.quiz_id === params.p_quiz_id).length;
            row = {
              id: params.p_id || nextId('q'),
              quiz_id: params.p_quiz_id,
              position: params.p_position ?? count + 1,
              prompt: params.p_prompt,
              options: params.p_options || [],
              correct_index: params.p_correct_index ?? 0,
              explanation: params.p_explanation || '',
              question_type: params.p_question_type || 'multiple_choice',
              difficulty: params.p_difficulty || 'medium',
              marks: Number(params.p_marks || 1),
              context_text: params.p_context_text || '',
              answer_config: params.p_answer_config || {},
              publication_status: params.p_publication_status || 'published',
            };
            tables.questions.push(row);
          } else {
            Object.assign(row, {
              position: params.p_position ?? row.position,
              prompt: params.p_prompt,
              options: params.p_options || [],
              correct_index: params.p_correct_index ?? 0,
              explanation: params.p_explanation || '',
              question_type: params.p_question_type || row.question_type,
              difficulty: params.p_difficulty || row.difficulty,
              marks: Number(params.p_marks || row.marks),
              context_text: params.p_context_text || '',
              answer_config: params.p_answer_config || {},
              publication_status: params.p_publication_status || row.publication_status || 'published',
            });
          }
          return { data: structuredClone(row), error: null };
        }

        if (fn === 'admin_delete_question') {
          requireActiveAdmin();
          const idx = tables.questions.findIndex(
            (q) => q.id === params.p_question_id && q.quiz_id === params.p_quiz_id
          );
          if (idx >= 0) tables.questions.splice(idx, 1);
          return { data: null, error: null };
        }

        if (fn === 'admin_grade_attempt') {
          const { user } = requireActiveAdmin();
          const attempt = tables.quiz_attempts.find((a) => a.id === params.p_attempt_id);
          if (!attempt) return { data: null, error: { message: 'Attempt not found.' } };
          const quiz = tables.quizzes.find((q) => q.id === attempt.quiz_id);
          const linkedSession = tables.quiz_sessions.find((s) => s.completed_attempt_id === attempt.id);
          const sessionQids =
            linkedSession && Array.isArray(linkedSession.question_order) && linkedSession.question_order.length > 0
              ? new Set(linkedSession.question_order)
              : null;
          const qList = tables.questions.filter(
            (q) => q.quiz_id === attempt.quiz_id && (!sessionQids || sessionQids.has(q.id))
          );
          const manualScores = params.p_manual_scores || {};
          const total = qList.reduce((acc, q) => acc + Number(q.marks || 1), 0) || 10;
          const score = Object.values(manualScores).reduce(
            (acc, v) => acc + Number(v || 0),
            0
          );
          const pct = Math.round((score / total) * 100);
          attempt.manual_scores = manualScores;
          attempt.manual_feedback = params.p_feedback;
          attempt.score = score;
          attempt.total = total;
          attempt.percentage = pct;
          attempt.passed = quiz?.pass_percent == null ? null : pct >= Number(quiz.pass_percent);
          attempt.review_status = 'reviewed';
          attempt.reviewed_by = user.id;
          attempt.reviewed_at = new Date().toISOString();

          if (quiz?.course_id) {
            recomputeUserProgressForCourse(attempt.user_id, quiz.course_id);
          } else if (quiz?.skill_id) {
            // Skill check quiz without courseId
            const skEnr = tables.user_skills.find(
              (us) => us.user_id === attempt.user_id && us.skill_id === quiz.skill_id
            );
            const hasApprovedSub = tables.submissions.some(
              (s) =>
                s.user_id === attempt.user_id &&
                s.status === 'approved' &&
                tables.challenges.some(
                  (ch) => ch.id === s.challenge_id && ch.skill_id === quiz.skill_id
                )
            );
            const newLevel = computeSkillLevelFromEvidence({
              hasPassedQuiz: attempt.passed === true || (quiz?.pass_percent == null && attempt.passed === null),
              hasApprovedSubmission: hasApprovedSub,
              hasCourseActivity: false,
              publishedCourseCount: tables.courses.filter(
                (c) =>
                  c.publication_status === 'published' &&
                  (c.skill_id === quiz.skill_id ||
                    tables.course_skills.some(
                      (cs) => cs.course_id === c.id && cs.skill_id === quiz.skill_id
                    ))
              ).length,
            });
            if (skEnr) skEnr.level = newLevel;
            else {
              tables.user_skills.push({
                id: nextId('us'),
                user_id: attempt.user_id,
                skill_id: quiz.skill_id,
                level: newLevel,
                updated_at: new Date().toISOString(),
              });
            }
          }
          return { data: structuredClone(attempt), error: null };
        }

        if (fn === 'submit_challenge_evidence') {
          const user = requireActiveUser();
          const sameKey = tables.submissions.find(
            (s) => s.user_id === user.id && s.idempotency_key === params.p_idempotency_key
          );
          if (sameKey) {
            if (sameKey.challenge_id !== params.p_challenge_id) {
              return {
                data: null,
                error: { message: 'Idempotency key was already used for a different challenge.' },
              };
            }
            return { data: structuredClone(sameKey), error: null };
          }
          const ch = tables.challenges.find((c) => c.id === params.p_challenge_id);
          const sub = {
            id: nextId('sub'),
            user_id: user.id,
            challenge_id: params.p_challenge_id,
            course_id: ch?.course_id || null,
            evidence_url: params.p_evidence_url || null,
            repo_url: params.p_repo_url || null,
            file_path: params.p_file_path || null,
            file_name: params.p_file_name || null,
            submission_text: params.p_submission_text || '',
            explanation: params.p_explanation || '',
            status: 'pending',
            rubric_scores: {},
            rubric_total: null,
            rubric_max: ch?.max_score || 20,
            feedback: '',
            idempotency_key: params.p_idempotency_key,
            created_at: new Date().toISOString(),
          };
          tables.submissions.push(sub);
          return { data: structuredClone(sub), error: null };
        }

        if (fn === 'review_submission') {
          const { user } = requireActiveAdmin();
          const sub = tables.submissions.find((s) => s.id === params.p_submission_id);
          if (!sub) return { data: null, error: { message: 'Submission not found.' } };
          const ch = tables.challenges.find((c) => c.id === sub.challenge_id);
          if (
            params.p_status === 'approved' &&
            ch &&
            Number(params.p_rubric_total || 0) < Number(ch.passing_score || 1)
          ) {
            return {
              data: null,
              error: {
                message: `Approved rubric score must meet or exceed the passing score (${ch.passing_score}).`,
              },
            };
          }
          sub.status = params.p_status;
          sub.rubric_scores = params.p_rubric_scores || {};
          sub.rubric_total = params.p_rubric_total;
          sub.rubric_max = params.p_rubric_max;
          sub.feedback = params.p_feedback;
          sub.reviewed_by = user.id;
          sub.reviewed_at = new Date().toISOString();
          if (sub.course_id) {
            recomputeUserProgressForCourse(sub.user_id, sub.course_id);
          }
          return { data: structuredClone(sub), error: null };
        }

        if (fn === 'admin_reorder_phases') {
          requireActiveAdmin();
          const orderedIds = /** @type {string[]} */ (params.p_phase_ids || []);
          orderedIds.forEach((pid, idx) => {
            const ph = tables.phases.find((p) => p.id === pid && p.course_id === params.p_course_id);
            if (ph) ph.position = idx + 1;
          });
          return { data: null, error: null };
        }

        if (fn === 'admin_reorder_lessons') {
          requireActiveAdmin();
          const orderedIds = /** @type {string[]} */ (params.p_lesson_ids || []);
          orderedIds.forEach((lid, idx) => {
            const les = tables.lessons.find((l) => l.id === lid && l.phase_id === params.p_phase_id);
            if (les) les.position = idx + 1;
          });
          return { data: null, error: null };
        }

        if (fn === 'admin_create_course_version') {
          requireActiveAdmin();
          const course = tables.courses.find((c) => c.id === params.p_course_id);
          if (!course) return { data: null, error: { message: 'Course not found.' } };
          const existingVersions = tables.course_versions.filter((v) => v.course_id === course.id);
          const nextNum =
            existingVersions.reduce((max, v) => Math.max(max, Number(v.version_number || 0)), 0) + 1;
          const coursePhases = tables.phases
            .filter((p) => p.course_id === course.id)
            .sort((a, b) => Number(a.position) - Number(b.position))
            .map((p) => ({
              ...structuredClone(p),
              lessons: structuredClone(
                tables.lessons
                  .filter((l) => l.phase_id === p.id)
                  .sort((a, b) => Number(a.position) - Number(b.position))
              ),
            }));
          const ver = {
            id: nextId('cv'),
            course_id: course.id,
            version_number: nextNum,
            change_notes: params.p_change_notes || 'Manual checkpoint',
            snapshot_type: 'manual',
            snapshot: { title: course.title },
            snapshot_data: {
              course: structuredClone(course),
              phases: coursePhases,
            },
            created_at: new Date().toISOString(),
          };
          tables.course_versions.push(ver);
          return { data: ver, error: null };
        }

        if (fn === 'admin_bulk_import_course_content') {
          const { user } = requireActiveAdmin();
          const replay = tables.content_imports.find(
            (ci) => ci.course_id === params.p_course_id && ci.idempotency_key === params.p_idempotency_key
          );
          if (replay) {
            return {
              data: {
                importId: replay.id,
                snapshotVersionId: replay.snapshot_version_id,
                snapshotVersionNumber: 2,
                processedCount: replay.processed_count,
                createdCount: replay.created_count,
                updatedCount: replay.updated_count,
                unchangedCount: replay.unchanged_count,
                rejectedCount: replay.rejected_count,
                idempotentReplay: true,
              },
              error: null,
            };
          }

          const course = tables.courses.find((c) => c.id === params.p_course_id);
          if (!course) return { data: null, error: { message: 'Course not found.' } };

          const snapshotPhases = tables.phases
            .filter((p) => p.course_id === course.id)
            .sort((a, b) => Number(a.position) - Number(b.position))
            .map((p) => ({
              ...structuredClone(p),
              lessons: structuredClone(
                tables.lessons
                  .filter((l) => l.phase_id === p.id)
                  .sort((a, b) => Number(a.position) - Number(b.position))
              ),
            }));
          const existingVersions = tables.course_versions.filter((v) => v.course_id === course.id);
          const nextNum =
            existingVersions.reduce((max, v) => Math.max(max, Number(v.version_number || 0)), 0) + 1;
          const snapId = nextId('cv');
          tables.course_versions.push({
            id: snapId,
            course_id: course.id,
            version_number: nextNum,
            change_notes: `Pre-import safety backup: ${params.p_change_notes || ''}`,
            snapshot_type: 'pre_import',
            snapshot: { title: course.title },
            snapshot_data: { course: structuredClone(course), phases: snapshotPhases },
            created_at: new Date().toISOString(),
          });

          let createdCount = 0;
          let updatedCount = 0;
          for (const item of params.p_lessons || []) {
            if (item.id && !item.isNew) {
              const ex = tables.lessons.find((l) => l.id === item.id);
              if (ex) {
                Object.assign(ex, {
                  phase_id: item.phaseId,
                  position: item.position,
                  title: item.title,
                  introduction: item.introduction,
                  objectives: item.objectives,
                  est_minutes: item.estMinutes,
                  blocks: item.blocks,
                  videos: item.videos,
                  summary: item.summary,
                  takeaways: item.takeaways,
                  further_reading: item.furtherReading,
                  completion_criteria: item.completionCriteria,
                  is_required: item.isRequired !== false,
                });
                updatedCount += 1;
              }
            } else {
              tables.lessons.push({
                id: nextId('les'),
                phase_id: item.phaseId,
                position: item.position || 99,
                title: item.title,
                introduction: item.introduction || '',
                objectives: item.objectives || [],
                est_minutes: item.estMinutes || 25,
                blocks: item.blocks || [],
                videos: item.videos || [],
                summary: item.summary || '',
                takeaways: item.takeaways || [],
                further_reading: item.furtherReading || [],
                completion_criteria: item.completionCriteria || '',
                publication_status: 'draft', // New imported lessons ALWAYS stage as draft
                is_required: item.isRequired !== false,
              });
              createdCount += 1;
            }
          }

          const importId = nextId('imp');
          tables.content_imports.push({
            id: importId,
            course_id: course.id,
            actor_id: user.id,
            operation_type: 'import',
            package_version: params.p_package_version,
            status: 'committed',
            processed_count: createdCount + updatedCount + Number(params.p_unchanged_count || 0),
            created_count: createdCount,
            updated_count: updatedCount,
            unchanged_count: Number(params.p_unchanged_count || 0),
            rejected_count: Number(params.p_rejected_count || 0),
            snapshot_version_id: snapId,
            idempotency_key: params.p_idempotency_key,
            change_notes: params.p_change_notes || '',
            created_at: new Date().toISOString(),
          });

          return {
            data: {
              importId,
              snapshotVersionId: snapId,
              snapshotVersionNumber: nextNum,
              processedCount: createdCount + updatedCount + Number(params.p_unchanged_count || 0),
              createdCount,
              updatedCount,
              unchangedCount: Number(params.p_unchanged_count || 0),
              rejectedCount: Number(params.p_rejected_count || 0),
              idempotentReplay: false,
            },
            error: null,
          };
        }

        if (fn === 'admin_restore_course_snapshot') {
          const { user } = requireActiveAdmin();
          const ver = tables.course_versions.find(
            (v) => v.id === params.p_version_id && v.course_id === params.p_course_id
          );
          if (!ver || !ver.snapshot_data) {
            return { data: null, error: { message: 'Snapshot not found.' } };
          }
          const snapPhases = ver.snapshot_data.phases || [];
          let restoredCount = 0;
          for (const sp of snapPhases) {
            for (const sl of sp.lessons || []) {
              const ex = tables.lessons.find((l) => l.id === sl.id);
              if (ex) {
                Object.assign(ex, structuredClone(sl));
              } else {
                tables.lessons.push(structuredClone(sl));
              }
              restoredCount += 1;
            }
          }
          const restoreId = nextId('imp');
          tables.content_imports.push({
            id: restoreId,
            course_id: params.p_course_id,
            actor_id: user.id,
            operation_type: 'restore',
            package_version: '1.0',
            status: 'restored',
            processed_count: restoredCount,
            created_count: 0,
            updated_count: restoredCount,
            unchanged_count: 0,
            rejected_count: 0,
            snapshot_version_id: ver.id,
            change_notes: params.p_restore_notes || '',
            created_at: new Date().toISOString(),
          });
          return {
            data: {
              restoreImportId: restoreId,
              restoredFromVersionId: ver.id,
              restoredVersionNumber: ver.version_number,
              safetySnapshotVersionId: nextId('cv'),
              safetySnapshotVersionNumber: ver.version_number + 1,
              restoredLessonsCount: restoredCount,
              archivedExtraLessonsCount: 0,
              deletedExtraLessonsCount: 0,
            },
            error: null,
          };
        }

        if (fn === 'admin_log_content_import_event') {
          const { user } = requireActiveAdmin();
          tables.content_imports.push({
            id: nextId('imp'),
            course_id: params.p_course_id,
            actor_id: user.id,
            operation_type: 'import',
            package_version: params.p_package_version || '1.0',
            status: params.p_status,
            processed_count: Number(params.p_processed_count || 0),
            created_count: 0,
            updated_count: 0,
            unchanged_count: 0,
            rejected_count: Number(params.p_rejected_count || 0),
            error_summary: params.p_error_summary || null,
            details: params.p_details || {},
            created_at: new Date().toISOString(),
          });
          return { data: null, error: null };
        }

        if (fn === 'declare_user_skill') {
          const user = requireActiveUser();
          let us = tables.user_skills.find(
            (x) => x.user_id === user.id && x.skill_id === params.p_skill_id
          );
          if (!us) {
            us = {
              id: nextId('us'),
              user_id: user.id,
              skill_id: params.p_skill_id,
              level: 'declared',
              updated_at: new Date().toISOString(),
            };
            tables.user_skills.push(us);
          }
          return { data: us, error: null };
        }

        if (fn === 'admin_list_users') {
          requireActiveAdmin();
          return { data: structuredClone(tables.profiles), error: null };
        }

        if (fn === 'admin_set_account_status') {
          requireActiveAdmin();
          const target = tables.profiles.find((p) => p.id === params.p_target_user_id);
          if (!target) return { data: null, error: { message: 'User not found.' } };
          target.account_status = params.p_new_status;
          return { data: target, error: null };
        }

        return { data: null, error: { message: `Unhandled RPC: ${fn}` } };
      } catch (err) {
        return {
          data: null,
          error: { message: err instanceof Error ? err.message : 'RPC error' },
        };
      }
    }

    const rawClient = {
      auth: {
        async getSession() {
          const u = readActiveUser();
          return { data: { session: u ? { user: u } : null }, error: null };
        },
        /** @param {{ email: string; password: string }} creds */
        async signInWithPassword({ email, password }) {
          const clean = String(email || '').trim().toLowerCase();
          const u = tables.auth_users.find((x) => x.email === clean);
          if (!u || u.password !== password) {
            return {
              data: { user: null, session: null },
              error: { message: 'Invalid login credentials' },
            };
          }
          const authUser = { id: u.id, email: u.email, user_metadata: u.user_metadata };
          writeActiveUser(authUser);
          emitAuthEvent('SIGNED_IN', authUser);
          return { data: { user: authUser, session: { user: authUser } }, error: null };
        },
        /** @param {{ email: string; password: string; options?: { data?: Record<string, unknown> } }} creds */
        async signUp({ email, password, options }) {
          const clean = String(email || '').trim().toLowerCase();
          if (tables.auth_users.some((x) => x.email === clean)) {
            return {
              data: { user: null, session: null },
              error: { message: 'User already registered' },
            };
          }
          const meta = options?.data || {};
          const { authUser } = seedUser({
            email: clean,
            password,
            firstName: String(meta.first_name || clean.split('@')[0]),
            lastName: String(meta.last_name || ''),
            fullName: String(meta.full_name || clean.split('@')[0]),
            role: 'learner',
          });
          const publicUser = {
            id: authUser.id,
            email: authUser.email,
            user_metadata: authUser.user_metadata,
          };
          writeActiveUser(publicUser);
          emitAuthEvent('SIGNED_IN', publicUser);
          return { data: { user: publicUser, session: { user: publicUser } }, error: null };
        },
        async resetPasswordForEmail() {
          return { data: {}, error: null };
        },
        /** @param {{ password?: string; data?: Record<string, unknown> }} attrs */
        async updateUser({ password, data } = {}) {
          const u = readActiveUser();
          if (!u) return { data: { user: null }, error: { message: 'Auth session missing' } };
          const dbUser = tables.auth_users.find((x) => x.id === u.id);
          if (password && dbUser) {
            dbUser.password = password;
          }
          if (data && typeof data === 'object') {
            const nextMeta = { ...(u.user_metadata || {}), ...data };
            u.user_metadata = nextMeta;
            if (dbUser) {
              dbUser.user_metadata = { ...(dbUser.user_metadata || {}), ...data };
            }
          }
          return { data: { user: u }, error: null };
        },
        async signOut() {
          writeActiveUser(null);
          emitAuthEvent('SIGNED_OUT', null);
          return { error: null };
        },
        /** @param {(event: string, session: SupabaseAuthSessionLike | null) => void} cb */
        onAuthStateChange(cb) {
          listeners.add(cb);
          return {
            data: {
              subscription: {
                unsubscribe() {
                  listeners.delete(cb);
                },
              },
            },
          };
        },
      },
      /** @param {string} table */
      from(table) {
        return createFromBuilder(table);
      },
      rpc: handleRpc,
      storage: {
        from() {
          return {
            /** @param {string} path @param {unknown} file */
            async upload(path, file) {
              evidenceStorage.set(path, file);
              return { data: { path }, error: null };
            },
            /** @param {string[]} paths */
            async remove(paths) {
              paths.forEach((p) => evidenceStorage.delete(p));
              return { data: [], error: null };
            },
            /** @param {string} path @param {number} ttl */
            async createSignedUrl(path, ttl) {
              return {
                data: { signedUrl: `https://storage.test.local/signed/${encodeURIComponent(path)}?ttl=${ttl}` },
                error: null,
              };
            },
          };
        },
      },
      /** @param {string} event @param {SupabaseAuthUserLike | null} user */
      __emitAuthEvent(event, user) {
        if (user) writeActiveUser(user);
        emitAuthEvent(event, user);
      },
    };

    return /** @type {AppSupabaseClient & typeof rawClient} */ (
      /** @type {unknown} */ (rawClient)
    );
  }

  return { tables, seedUser, createClient };
}
