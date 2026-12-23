import { DEFAULT_CATEGORIES } from '../../src/lib/constants.js';
import { createCatalogSkills } from '../../src/lib/curriculum/catalogSkillsSeed.js';
import { createFlagshipCurriculumSeed } from '../../src/lib/curriculum/flagshipCoursesSeed.js';
import {
  gradeAssessmentAttempt,
  selectAttemptQuestions,
  shuffleQuestionOptions,
} from '../../src/lib/assessmentEngine.js';
import { computeCourseProgress, isGrandfatheredLessonAssignment } from '../../src/lib/progressionEngine.js';
import {
  EVIDENCE_ALLOWED_EXTENSIONS,
  EVIDENCE_ALLOWED_MIME_TYPES,
  validateLessonAssignmentConfig,
} from '../../src/lib/validators.js';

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
        publication_status: ch.publicationStatus || 'published',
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
    public_opportunities: [],
    organisations: [],
    organisation_members: [],
    course_enrollments: [],
    lesson_progress: [],
    activity_progress: [],
    quiz_sessions: [],
    quiz_attempts: [],
    submissions: [],
    lesson_assignments: [],
    lesson_assignment_submissions: [],
    lesson_assignment_submission_files: [],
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
    /** @type {Map<string, { owner?: string; size?: number; type?: string; data?: any; file?: any }>} */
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
      if (!course || course.publicationStatus === 'archived') return;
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
        .filter((ch) => ch.course_id === courseId && (ch.publication_status || 'published') === 'published')
        .map((ch) => ({
          id: ch.id,
          skillId: ch.skill_id,
          courseId: ch.course_id,
          title: ch.title,
          brief: ch.brief,
          maxScore: ch.max_score,
          passingScore: ch.passing_score,
          isRequired: ch.is_required !== false,
          publicationStatus: ch.publication_status || 'published',
        }));

      /** @type {any[]} */
      const lessonAssignments = tables.lesson_assignments.map((a) => ({
        id: a.id,
        lessonId: a.lesson_id,
        position: Number(a.position || 1),
        title: a.title,
        required: a.required !== false,
        publicationStatus: a.publication_status || 'draft',
        createdAt: a.created_at,
      }));
      /** @type {any[]} */
      const lessonAssignmentSubmissions = tables.lesson_assignment_submissions
        .filter((s) => s.user_id === userId && s.course_id === courseId)
        .map((s) => ({
          id: s.id,
          assignmentId: s.assignment_id,
          userId: s.user_id,
          courseId: s.course_id,
          lessonId: s.lesson_id,
          versionNumber: Number(s.version_number || 0),
          status: s.status,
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
        lessonAssignments,
        lessonAssignmentSubmissions,
        enrollment: {
          id: enrollment.id,
          userId: enrollment.user_id,
          courseId: enrollment.course_id,
          status: enrollment.status,
          completionState: enrollment.completion_state || 'in_progress',
          enrolledAt: enrollment.enrolled_at,
          completedAt: enrollment.completed_at || null,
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
        const skillRow = tables.skills.find((s) => s.id === sid);
        if (!skillRow || skillRow.publication_status === 'archived') continue;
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
      } else if (table === 'course_enrollments' && selectCols.includes('courses!course_enrollments_course_id_fkey')) {
        const c = tables.courses.find((x) => x.id === cloned.course_id) || null;
        const sk = c ? tables.skills.find((s) => s.id === c.skill_id) || null : null;
        cloned.courses = c ? { ...structuredClone(c), skills: sk ? structuredClone(sk) : null } : null;
      } else if (table === 'user_skills' && selectCols.includes('skills!user_skills_skill_id_fkey')) {
        cloned.skills = structuredClone(
          tables.skills.find((s) => s.id === cloned.skill_id) || null
        );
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
        if (
          op !== 'select' &&
          (table === 'lesson_assignment_submissions' ||
            table === 'lesson_assignment_submission_files' ||
            table === 'lesson_assignments')
        ) {
          return {
            data: null,
            error: {
              message: `Direct mutations on ${table} are forbidden; use hardened RPCs`,
            },
          };
        }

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
        if (
          table === 'skills' ||
          table === 'courses' ||
          table === 'phases' ||
          table === 'lessons' ||
          table === 'quizzes' ||
          table === 'challenges'
        ) {
          const active = readActiveUser();
          const profile = active ? tables.profiles.find((p) => p.id === active.id) : null;
          if (!profile || profile.role !== 'admin') {
            if (table === 'skills') {
              list = list.filter(
                (s) =>
                  (s.publication_status || 'published') === 'published' ||
                  (s.publication_status === 'archived' &&
                    active &&
                    (tables.user_skills.some((us) => us.skill_id === s.id && us.user_id === active.id) ||
                      tables.enrollments.some((e) => e.skill_id === s.id && e.user_id === active.id) ||
                      tables.course_enrollments.some((ce) => ce.skill_id === s.id && ce.user_id === active.id)))
              );
            } else if (table === 'courses') {
              list = list.filter(
                (c) =>
                  (c.publication_status || 'published') === 'published' ||
                  (c.publication_status === 'archived' &&
                    active &&
                    (tables.course_enrollments.some((ce) => ce.course_id === c.id && ce.user_id === active.id) ||
                      tables.course_completions.some((cc) => cc.course_id === c.id && cc.user_id === active.id) ||
                      tables.lesson_progress.some((lp) => lp.course_id === c.id && lp.user_id === active.id)))
              );
            } else if (table === 'phases') {
              list = list.filter((p) => {
                const c = tables.courses.find((x) => x.id === p.course_id);
                if ((p.publication_status || 'published') === 'published' && (c?.publication_status || 'published') === 'published') {
                  return true;
                }
                return (
                  p.publication_status === 'archived' &&
                  active &&
                  (tables.course_enrollments.some((ce) => ce.course_id === p.course_id && ce.user_id === active.id) ||
                    tables.lesson_progress.some((lp) => lp.course_id === p.course_id && lp.user_id === active.id))
                );
              });
            } else if (table === 'lessons') {
              list = list.filter((l) => {
                const p = tables.phases.find((x) => x.id === l.phase_id);
                const c = p ? tables.courses.find((x) => x.id === p.course_id) : null;
                if (
                  (l.publication_status || 'published') === 'published' &&
                  (p?.publication_status || 'published') === 'published' &&
                  (c?.publication_status || 'published') === 'published'
                ) {
                  return true;
                }
                return (
                  l.publication_status === 'archived' &&
                  active &&
                  (tables.lesson_progress.some((lp) => lp.lesson_id === l.id && lp.user_id === active.id) ||
                    tables.lesson_assignment_submissions.some((las) => las.lesson_id === l.id && las.user_id === active.id))
                );
              });
            } else if (table === 'quizzes') {
              if (!active) {
                list = [];
              } else {
                list = list.filter(
                  (q) =>
                    (q.publication_status || 'published') === 'published' ||
                    (q.publication_status === 'archived' &&
                      tables.quiz_attempts.some((qa) => qa.quiz_id === q.id && qa.user_id === active.id))
                );
              }
            } else if (table === 'challenges') {
              if (!active) {
                list = [];
              } else {
                list = list.filter(
                  (ch) =>
                    (ch.publication_status || 'published') === 'published' ||
                    (ch.publication_status === 'archived' &&
                      tables.submissions.some((s) => s.challenge_id === ch.id && s.user_id === active.id))
                );
              }
            }
          }
        } else if (table === 'lesson_assignments') {
          const active = readActiveUser();
          const profile = active ? tables.profiles.find((p) => p.id === active.id) : null;
          if (!profile || profile.role !== 'admin') {
            list = list.filter(
              (a) =>
                a.publication_status === 'published' ||
                (active &&
                  tables.lesson_assignment_submissions.some(
                    (s) => s.assignment_id === a.id && s.user_id === active.id
                  ))
            );
          }
        } else if (
          table === 'lesson_assignment_submissions' ||
          table === 'lesson_assignment_submission_files'
        ) {
          const active = readActiveUser();
          const profile = active ? tables.profiles.find((p) => p.id === active.id) : null;
          if (!active) {
            list = [];
          } else if (!profile || profile.role !== 'admin') {
            list = list.filter((r) => r.user_id === active.id);
          }
        }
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
     * @returns {Promise<{ data: any; error: any }>}
     */
    async function handleRpc(fn, params = {}) {
      try {
        if (fn === 'get_dashboard') {
          const user = requireActiveUser();
          const allEnr = tables.course_enrollments.filter((e) => e.user_id === user.id);
          const enr = allEnr.filter((e) => {
            const c = tables.courses.find((x) => x.id === e.course_id);
            return (c?.publication_status || 'published') === 'published';
          });
          const archivedEnr = allEnr.filter((e) => {
            const c = tables.courses.find((x) => x.id === e.course_id);
            return c?.publication_status === 'archived';
          });
          const lpDone = tables.lesson_progress.filter((l) => {
            if (l.user_id !== user.id || !l.completed) return false;
            const c = tables.courses.find((x) => x.id === l.course_id);
            return (c?.publication_status || 'published') === 'published';
          });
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
                const cPhases = tables.phases.filter(
                  (p) => p.course_id === e.course_id && (p.publication_status || 'published') === 'published'
                );
                const cPhaseIds = new Set(cPhases.map((p) => p.id));
                const cLessons = tables.lessons.filter(
                  (l) => cPhaseIds.has(l.phase_id) && (l.publication_status || 'published') === 'published'
                );
                const cLessonIds = new Set(cLessons.map((l) => l.id));
                const reqLessons = cLessons.filter((l) => l.is_required !== false);
                const doneLessons = reqLessons.filter((l) =>
                  tables.lesson_progress.some((lp) => lp.user_id === user.id && lp.lesson_id === l.id && lp.completed)
                );
                const reqAssignments = tables.lesson_assignments.filter(
                  (la) =>
                    cLessonIds.has(la.lesson_id) &&
                    la.publication_status === 'published' &&
                    la.required !== false &&
                    !isGrandfatheredLessonAssignment(
                      { createdAt: la.created_at },
                      { completionState: e.completion_state, completedAt: e.completed_at }
                    )
                );
                const approvedAssignments = reqAssignments.filter((la) =>
                  tables.lesson_assignment_submissions.some(
                    (s) => s.assignment_id === la.id && s.user_id === user.id && s.status === 'approved'
                  )
                );
                return {
                  id: c?.id || e.course_id,
                  slug: c?.slug || '',
                  title: c?.title || 'Course',
                  skillTitle: tables.skills.find((s) => s.id === c?.skill_id)?.title || '',
                  skillSlug: tables.skills.find((s) => s.id === c?.skill_id)?.slug || '',
                  difficulty: c?.difficulty || 'Beginner',
                  status: e.status,
                  completionState: e.completion_state || 'in_progress',
                  progress: {
                    requiredLessonsCount: reqLessons.length,
                    completedLessonsCount: doneLessons.length,
                    requiredLessonAssignmentsCount: reqAssignments.length,
                    approvedLessonAssignmentsCount: approvedAssignments.length,
                    progressPercent:
                      reqLessons.length + reqAssignments.length > 0
                        ? Math.min(
                            100,
                            Math.round(
                              ((doneLessons.length + approvedAssignments.length) /
                                (reqLessons.length + reqAssignments.length)) *
                                100
                            )
                          )
                        : 0,
                    isCompleted: e.status === 'completed',
                  },
                };
              }),
              archivedCourses: archivedEnr.map((e) => {
                const c = tables.courses.find((x) => x.id === e.course_id);
                const sk = tables.skills.find((s) => s.id === c?.skill_id);
                const comp = tables.course_completions.find(
                  (cc) => cc.user_id === user.id && cc.course_id === e.course_id
                );
                return {
                  id: c?.id || e.course_id,
                  slug: c?.slug || '',
                  title: c?.title || 'Course',
                  skillTitle: sk?.title || '',
                  skillSlug: sk?.slug || '',
                  difficulty: c?.difficulty || 'Beginner',
                  status: e.status,
                  completionState: comp?.completion_state || e.completion_state || 'in_progress',
                  practicalApproved: Boolean(comp?.practical_approved),
                  completedAt: comp?.completed_at || e.completed_at || null,
                  updatedAt: e.updated_at,
                  publicationStatus: c?.publication_status || 'archived',
                };
              }),
              skillLevels: tables.user_skills
                .filter((us) => {
                  if (us.user_id !== user.id) return false;
                  const sk = tables.skills.find((s) => s.id === us.skill_id);
                  return (sk?.publication_status || 'published') === 'published';
                })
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
              archivedSkillLevels: tables.user_skills
                .filter((us) => {
                  if (us.user_id !== user.id) return false;
                  const sk = tables.skills.find((s) => s.id === us.skill_id);
                  return sk?.publication_status === 'archived';
                })
                .map((us) => {
                  const sk = tables.skills.find((s) => s.id === us.skill_id);
                  return {
                    skillId: us.skill_id,
                    slug: sk?.slug || '',
                    title: sk?.title || '',
                    category: sk?.category || '',
                    level: us.level,
                    updatedAt: us.updated_at,
                    publicationStatus: sk?.publication_status || 'archived',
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

        if (fn === 'can_access_lesson') {
          const user = readActiveUser();
          if (!user) {
            return {
              data: {
                allowed: false,
                reason: 'authentication_required',
                courseId: null,
                blockingLessonId: null,
                blockingLessonTitle: null,
                blockingPhaseId: null,
                blockingAssignmentIds: [],
                unapprovedCurrentAssignmentIds: [],
              },
              error: null,
            };
          }
          const profile = tables.profiles.find((p) => p.id === user.id);
          if (!profile || profile.account_status !== 'active') {
            return {
              data: {
                allowed: false,
                reason: 'account_inactive',
                courseId: null,
                blockingLessonId: null,
                blockingLessonTitle: null,
                blockingPhaseId: null,
                blockingAssignmentIds: [],
                unapprovedCurrentAssignmentIds: [],
              },
              error: null,
            };
          }
          const les = tables.lessons.find((l) => l.id === params.p_lesson_id);
          if (!les) {
            return {
              data: {
                allowed: false,
                reason: 'lesson_not_found',
                courseId: null,
                blockingLessonId: null,
                blockingLessonTitle: null,
                blockingPhaseId: null,
                blockingAssignmentIds: [],
                unapprovedCurrentAssignmentIds: [],
              },
              error: null,
            };
          }
          const ph = tables.phases.find((p) => p.id === les.phase_id);
          const course = ph ? tables.courses.find((c) => c.id === ph.course_id) : null;
          if (profile.role === 'admin') {
            return {
              data: {
                allowed: true,
                reason: 'admin',
                courseId: course?.id || null,
                blockingLessonId: null,
                blockingLessonTitle: null,
                blockingPhaseId: null,
                blockingAssignmentIds: [],
                unapprovedCurrentAssignmentIds: [],
              },
              error: null,
            };
          }
          if (
            (les.publication_status || 'published') !== 'published' ||
            (ph?.publication_status || 'published') !== 'published' ||
            (course?.publication_status || 'published') !== 'published'
          ) {
            return {
              data: {
                allowed: false,
                reason: 'lesson_unpublished',
                courseId: course?.id || null,
                blockingLessonId: null,
                blockingLessonTitle: null,
                blockingPhaseId: null,
                blockingAssignmentIds: [],
                unapprovedCurrentAssignmentIds: [],
              },
              error: null,
            };
          }
          const enr = tables.course_enrollments.find(
            (e) =>
              e.user_id === user.id &&
              e.course_id === course?.id &&
              ['active', 'completed'].includes(e.status)
          );
          if (!enr) {
            return {
              data: {
                allowed: false,
                reason: 'enrollment_required',
                courseId: course?.id || null,
                blockingLessonId: null,
                blockingLessonTitle: null,
                blockingPhaseId: null,
                blockingAssignmentIds: [],
                unapprovedCurrentAssignmentIds: [],
              },
              error: null,
            };
          }
          const orderedPhases = tables.phases
            .filter((p) => p.course_id === course?.id && (p.publication_status || 'published') === 'published')
            .slice()
            .sort((a, b) => Number(a.position || 0) - Number(b.position || 0) || String(a.id).localeCompare(String(b.id)));
          const orderedLessons = orderedPhases.flatMap((p) =>
            tables.lessons
              .filter((l) => l.phase_id === p.id && (l.publication_status || 'published') === 'published')
              .slice()
              .sort((a, b) => Number(a.position || 0) - Number(b.position || 0) || String(a.id).localeCompare(String(b.id)))
              .map((l) => ({ lesson: l, phase: p }))
          );
          const targetIdx = orderedLessons.findIndex((x) => x.lesson.id === les.id);
          for (let i = 0; i < targetIdx; i += 1) {
            const prior = orderedLessons[i];
            const unapproved = tables.lesson_assignments
              .filter(
                (a) =>
                  a.lesson_id === prior.lesson.id &&
                  a.publication_status === 'published' &&
                  a.required !== false &&
                  !isGrandfatheredLessonAssignment(
                    { createdAt: a.created_at },
                    { completionState: enr.completion_state, completedAt: enr.completed_at }
                  ) &&
                  !tables.lesson_assignment_submissions.some(
                    (s) => s.assignment_id === a.id && s.user_id === user.id && s.status === 'approved'
                  )
              )
              .map((a) => a.id);
            if (unapproved.length > 0) {
              return {
                data: {
                  allowed: false,
                  reason: 'prior_assignment_unapproved',
                  courseId: course?.id || null,
                  blockingLessonId: prior.lesson.id,
                  blockingLessonTitle: prior.lesson.title,
                  blockingPhaseId: prior.phase.id,
                  blockingAssignmentIds: unapproved,
                  unapprovedCurrentAssignmentIds: [],
                },
                error: null,
              };
            }
          }
          const currentUnapproved = tables.lesson_assignments
            .filter(
              (a) =>
                a.lesson_id === les.id &&
                a.publication_status === 'published' &&
                a.required !== false &&
                !isGrandfatheredLessonAssignment(
                  { createdAt: a.created_at },
                  { completionState: enr.completion_state, completedAt: enr.completed_at }
                ) &&
                !tables.lesson_assignment_submissions.some(
                  (s) => s.assignment_id === a.id && s.user_id === user.id && s.status === 'approved'
                )
            )
            .map((a) => a.id);
          return {
            data: {
              allowed: true,
              reason: 'ok',
              courseId: course?.id || null,
              blockingLessonId: null,
              blockingLessonTitle: null,
              blockingPhaseId: null,
              blockingAssignmentIds: [],
              unapprovedCurrentAssignmentIds: currentUnapproved,
            },
            error: null,
          };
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
          const accessRes = await handleRpc('can_access_lesson', { p_lesson_id: les.id });
          if (!accessRes.data?.allowed) {
            return {
              data: null,
              error: {
                message: 'Access to this lesson is locked until prerequisite required lesson assignments are approved',
              },
            };
          }
          if (params.p_completed) {
            const hasUnapprovedRequired = tables.lesson_assignments.some(
              (a) =>
                a.lesson_id === les.id &&
                a.publication_status === 'published' &&
                a.required !== false &&
                !tables.lesson_assignment_submissions.some(
                  (s) => s.assignment_id === a.id && s.user_id === user.id && s.status === 'approved'
                )
            );
            if (hasUnapprovedRequired) {
              return {
                data: null,
                error: {
                  message:
                    'Complete and earn approval for all required lesson assignments before marking this lesson complete',
                },
              };
            }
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
          if (!les) return { data: null, error: { message: 'Published lesson not found' } };
          const accessRes = await handleRpc('can_access_lesson', { p_lesson_id: les.id });
          if (!accessRes.data?.allowed) {
            return {
              data: null,
              error: {
                message: 'Access to this lesson is locked until prerequisite required lesson assignments are approved',
              },
            };
          }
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
          const quiz = tables.quizzes.find((q) => q.id === session.quiz_id);
          if (quiz?.lesson_id) {
            const accessRes = await handleRpc('can_access_lesson', { p_lesson_id: quiz.lesson_id });
            if (!accessRes.data?.allowed) {
              return {
                data: null,
                error: {
                  message:
                    'Access to this lesson assessment is locked until prerequisite required lesson assignments are approved',
                },
              };
            }
          }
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
          if (quiz.lesson_id) {
            const accessRes = await handleRpc('can_access_lesson', { p_lesson_id: quiz.lesson_id });
            if (!accessRes.data?.allowed) {
              return {
                data: null,
                error: {
                  message:
                    'Access to this lesson assessment is locked until prerequisite required lesson assignments are approved',
                },
              };
            }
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
          const priorIds = new Set(
            tables.quiz_attempts
              .filter((a) => a.user_id === user.id && a.quiz_id === quiz.id)
              .flatMap((a) => Object.keys(a.answers || {}))
          );
          const rowById = new Map(pubQuestions.map((q) => [String(q.id), q]));
          const selected =
            quiz.shuffle_questions || (quiz.question_count != null && Number(quiz.question_count) > 0)
              ? selectAttemptQuestions({
                  publishedQuestions: pubQuestions.map((q) => ({
                    id: q.id,
                    position: q.position,
                    questionType: q.question_type || 'multiple_choice',
                    difficulty: q.difficulty || 'medium',
                    marks: Number(q.marks || 1),
                    prompt: q.prompt,
                    contextText: q.context_text || '',
                    options: Array.isArray(q.options) ? q.options : [],
                    publicationStatus: q.publication_status || 'published',
                  })),
                  targetCount,
                  priorAttemptQuestionIds: priorIds,
                }).map((sq) => rowById.get(String(sq.id))).filter(Boolean)
              : pubQuestions.slice(0, targetCount);
          const questionOrder = selected.map((q) => /** @type {Record<string, any>} */ (q).id);
          /** @type {Record<string, number[]>} */
          const optionOrders = {};
          const questionsPayload = selected.map((rawQ, idx) => {
            const q = /** @type {Record<string, any>} */ (rawQ);
            const rawOpts = Array.isArray(q.options) ? q.options.slice() : [];
            const qType = q.question_type || 'multiple_choice';
            let presentedOpts = rawOpts;
            if (
              rawOpts.length > 1 &&
              quiz.shuffle_questions &&
              ['multiple_choice', 'multiple_select', 'scenario', 'case_study', 'ordering'].includes(qType)
            ) {
              const shuffled = shuffleQuestionOptions({
                id: q.id,
                prompt: q.prompt,
                questionType: qType,
                options: rawOpts,
              });
              optionOrders[q.id] = shuffled.optionOrder;
              presentedOpts = shuffled.options;
            }
            return {
              id: q.id,
              position: idx + 1,
              questionType: qType,
              difficulty: q.difficulty || 'medium',
              marks: Number(q.marks || 1),
              prompt: q.prompt,
              contextText: q.context_text || '',
              options: presentedOpts,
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
          if (quiz.lesson_id) {
            const accessRes = await handleRpc('can_access_lesson', { p_lesson_id: quiz.lesson_id });
            if (!accessRes.data?.allowed) {
              return {
                data: null,
                error: {
                  message:
                    'Access to this lesson assessment is locked until prerequisite required lesson assignments are approved',
                },
              };
            }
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
          if (!ch || (ch.publication_status || 'published') !== 'published') {
            return { data: null, error: { message: 'Challenge is not currently published' } };
          }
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

        if (fn === 'admin_upsert_lesson_assignment') {
          const { user } = requireActiveAdmin();
          const p = params.p_payload || {};
          const lessonId = p.lessonId || p.lesson_id || '';
          const lesson = tables.lessons.find((l) => l.id === lessonId);
          if (!lesson) return { data: null, error: { message: 'Target lesson not found' } };
          const cfgCheck = validateLessonAssignmentConfig(p);
          if (!cfgCheck.valid) {
            return {
              data: null,
              error: { message: Object.values(cfgCheck.errors || {}).join('; ') || 'Invalid lesson assignment config' },
            };
          }
          const rubric = Array.isArray(p.rubric) ? structuredClone(p.rubric) : [];
          const maxScore =
            rubric.length > 0
              ? rubric.reduce((/** @type {number} */ sum, /** @type {any} */ r) => sum + Number(r.maxPoints || 5), 0)
              : Number(p.maxScore ?? p.max_score ?? 20);
          const nowIso = new Date().toISOString();

          if (p.id) {
            const existing = tables.lesson_assignments.find((a) => a.id === p.id);
            if (!existing) return { data: null, error: { message: 'Lesson assignment not found' } };
            if (existing.lesson_id !== lessonId) {
              return { data: null, error: { message: 'Cannot move an existing lesson assignment to another lesson' } };
            }
            Object.assign(existing, {
              position: Math.max(1, Number(p.position ?? existing.position ?? 1)),
              title: String(p.title || '').trim(),
              instructions: String(p.instructions || '').trim(),
              expected_deliverables: Array.isArray(p.expectedDeliverables ?? p.expected_deliverables)
                ? (p.expectedDeliverables ?? p.expected_deliverables).map(String)
                : [],
              learner_guidance: String(p.learnerGuidance ?? p.learner_guidance ?? '').trim(),
              required: p.required !== false,
              publication_status: String(p.publicationStatus ?? p.publication_status ?? 'draft'),
              allow_text: p.allowText !== undefined ? Boolean(p.allowText) : Boolean(p.allow_text ?? true),
              allow_files: p.allowFiles !== undefined ? Boolean(p.allowFiles) : Boolean(p.allow_files ?? false),
              allow_links: p.allowLinks !== undefined ? Boolean(p.allowLinks) : Boolean(p.allow_links ?? false),
              require_explanation:
                p.requireExplanation !== undefined
                  ? Boolean(p.requireExplanation)
                  : Boolean(p.require_explanation ?? false),
              allowed_mime_types: Array.isArray(p.allowedMimeTypes ?? p.allowed_mime_types)
                ? (p.allowedMimeTypes ?? p.allowed_mime_types).map(String)
                : [],
              allowed_extensions: Array.isArray(p.allowedExtensions ?? p.allowed_extensions)
                ? (p.allowedExtensions ?? p.allowed_extensions).map(String)
                : [],
              max_file_size_bytes: Number(p.maxFileSizeBytes ?? p.max_file_size_bytes ?? 26214400),
              max_attachments: Number(p.maxAttachments ?? p.max_attachments ?? 5),
              min_text_length: Math.max(0, Number(p.minTextLength ?? p.min_text_length ?? 20)),
              max_text_length: Number(p.maxTextLength ?? p.max_text_length ?? 20000),
              max_score: maxScore,
              rubric,
              due_at: p.dueAt || p.due_at || null,
              version_number: Number(existing.version_number || 1) + 1,
              updated_by: user.id,
              updated_at: nowIso,
            });
            return { data: structuredClone(existing), error: null };
          }

          const existingForLesson = tables.lesson_assignments.filter((a) => a.lesson_id === lessonId);
          const nextPos = existingForLesson.reduce((m, a) => Math.max(m, Number(a.position || 0)), 0) + 1;
          const row = {
            id: nextId('la'),
            lesson_id: lessonId,
            position: nextPos,
            title: String(p.title || '').trim(),
            instructions: String(p.instructions || '').trim(),
            expected_deliverables: Array.isArray(p.expectedDeliverables ?? p.expected_deliverables)
              ? (p.expectedDeliverables ?? p.expected_deliverables).map(String)
              : [],
            learner_guidance: String(p.learnerGuidance ?? p.learner_guidance ?? '').trim(),
            required: p.required !== false,
            publication_status: String(p.publicationStatus ?? p.publication_status ?? 'draft'),
            allow_text: p.allowText !== undefined ? Boolean(p.allowText) : Boolean(p.allow_text ?? true),
            allow_files: p.allowFiles !== undefined ? Boolean(p.allowFiles) : Boolean(p.allow_files ?? false),
            allow_links: p.allowLinks !== undefined ? Boolean(p.allowLinks) : Boolean(p.allow_links ?? false),
            require_explanation:
              p.requireExplanation !== undefined
                ? Boolean(p.requireExplanation)
                : Boolean(p.require_explanation ?? false),
            allowed_mime_types: Array.isArray(p.allowedMimeTypes ?? p.allowed_mime_types)
              ? (p.allowedMimeTypes ?? p.allowed_mime_types).map(String)
              : [],
            allowed_extensions: Array.isArray(p.allowedExtensions ?? p.allowed_extensions)
              ? (p.allowedExtensions ?? p.allowed_extensions).map(String)
              : [],
            max_file_size_bytes: Number(p.maxFileSizeBytes ?? p.max_file_size_bytes ?? 26214400),
            max_attachments: Number(p.maxAttachments ?? p.max_attachments ?? 5),
            min_text_length: Math.max(0, Number(p.minTextLength ?? p.min_text_length ?? 20)),
            max_text_length: Number(p.maxTextLength ?? p.max_text_length ?? 20000),
            max_score: maxScore,
            rubric,
            due_at: p.dueAt || p.due_at || null,
            version_number: 1,
            created_by: user.id,
            updated_by: user.id,
            created_at: nowIso,
            updated_at: nowIso,
          };
          tables.lesson_assignments.push(row);
          return { data: structuredClone(row), error: null };
        }

        if (fn === 'admin_delete_or_archive_lesson_assignment') {
          const { user } = requireActiveAdmin();
          const idx = tables.lesson_assignments.findIndex((a) => a.id === params.p_assignment_id);
          if (idx < 0) return { data: null, error: { message: 'Lesson assignment not found' } };
          const hasSubs = tables.lesson_assignment_submissions.some(
            (s) => s.assignment_id === params.p_assignment_id
          );
          if (hasSubs) {
            tables.lesson_assignments[idx].publication_status = 'archived';
            tables.lesson_assignments[idx].updated_by = user.id;
            tables.lesson_assignments[idx].updated_at = new Date().toISOString();
            return { data: { action: 'archived', id: params.p_assignment_id }, error: null };
          }
          tables.lesson_assignments.splice(idx, 1);
          return { data: { action: 'deleted', id: params.p_assignment_id }, error: null };
        }

        if (fn === 'save_lesson_assignment_draft') {
          const user = requireActiveUser();
          const profile = tables.profiles.find((p) => p.id === user.id);
          if (!profile || profile.account_status !== 'active' || profile.role === 'admin') {
            return { data: null, error: { message: 'Active learner authentication required' } };
          }
          const p = params.p_payload || {};
          const assignmentId = p.assignmentId || p.assignment_id || '';
          const a = tables.lesson_assignments.find(
            (x) => x.id === assignmentId && x.publication_status === 'published'
          );
          if (!a) return { data: null, error: { message: 'Published lesson assignment not found' } };
          const les = tables.lessons.find((l) => l.id === a.lesson_id);
          const ph = les ? tables.phases.find((x) => x.id === les.phase_id) : null;
          const accessRes = await handleRpc('can_access_lesson', { p_lesson_id: a.lesson_id });
          if (!accessRes.data?.allowed) {
            return {
              data: null,
              error: {
                message: 'Access to this lesson is locked until prerequisite required lesson assignments are approved',
              },
            };
          }
          const responseText = String(p.responseText ?? p.response_text ?? '');
          const links = Array.isArray(p.externalLinks ?? p.external_links)
            ? (p.externalLinks ?? p.external_links).map((/** @type {any} */ l) => String(l).trim()).filter(Boolean)
            : [];
          const explanation = String(p.explanation ?? '').trim();
          if (responseText.length > 0 && !a.allow_text) {
            return { data: null, error: { message: 'Written text responses are not enabled for this assignment' } };
          }
          if (responseText.length > Number(a.max_text_length || 20000)) {
            return { data: null, error: { message: 'Written response exceeds maximum length' } };
          }
          if (links.length > 0 && !a.allow_links) {
            return { data: null, error: { message: 'External links are not enabled for this assignment' } };
          }
          for (const lk of links) {
            if (!/^https?:\/\//i.test(lk)) {
              return { data: null, error: { message: 'Every external link must begin with https:// or http://' } };
            }
          }
          let draft = tables.lesson_assignment_submissions.find(
            (s) => s.assignment_id === a.id && s.user_id === user.id && s.status === 'draft'
          );
          const nowIso = new Date().toISOString();
          if (!draft) {
            draft = {
              id: nextId('las'),
              assignment_id: a.id,
              user_id: user.id,
              course_id: ph?.course_id || '',
              lesson_id: a.lesson_id,
              version_number: 0,
              status: 'draft',
              response_text: responseText,
              external_links: links,
              explanation,
              assignment_snapshot: {},
              rubric_scores: {},
              score_total: null,
              score_max: null,
              feedback: '',
              reviewed_by: null,
              reviewed_at: null,
              decision_at: null,
              submitted_at: null,
              idempotency_key: null,
              created_at: nowIso,
              updated_at: nowIso,
            };
            tables.lesson_assignment_submissions.push(draft);
          } else {
            draft.response_text = responseText;
            draft.external_links = links;
            draft.explanation = explanation;
            draft.updated_at = nowIso;
          }
          const files = tables.lesson_assignment_submission_files.filter((f) => f.submission_id === draft.id);
          return { data: { submission: structuredClone(draft), files: structuredClone(files) }, error: null };
        }

        if (fn === 'attach_lesson_assignment_file') {
          const user = requireActiveUser();
          const profile = tables.profiles.find((p) => p.id === user.id);
          if (!profile || profile.account_status !== 'active' || profile.role === 'admin') {
            return { data: null, error: { message: 'Active learner authentication required' } };
          }
          const p = params.p_payload || {};
          const assignmentId = p.assignmentId || p.assignment_id || '';
          const storagePath = String(p.storagePath || p.storage_path || '').trim();
          const a = tables.lesson_assignments.find(
            (x) => x.id === assignmentId && x.publication_status === 'published'
          );
          if (!a) return { data: null, error: { message: 'Published lesson assignment not found' } };
          if (!a.allow_files) {
            return { data: null, error: { message: 'File attachments are not enabled for this assignment' } };
          }
          const les = tables.lessons.find((l) => l.id === a.lesson_id);
          const ph = les ? tables.phases.find((x) => x.id === les.phase_id) : null;
          const accessRes = await handleRpc('can_access_lesson', { p_lesson_id: a.lesson_id });
          if (!accessRes.data?.allowed) {
            return {
              data: null,
              error: {
                message: 'Access to this lesson is locked until prerequisite required lesson assignments are approved',
              },
            };
          }
          const parts = storagePath.split('/');
          if (
            storagePath.includes('..') ||
            storagePath.startsWith('/') ||
            parts[0] !== user.id ||
            parts[1] !== 'lesson-assignments' ||
            parts.length < 4
          ) {
            return { data: null, error: { message: 'Invalid learner-scoped lesson assignment storage path' } };
          }
          const storedObj = evidenceStorage.get(storagePath);
          if (!storedObj) {
            return { data: null, error: { message: 'Uploaded file not found in private evidence storage' } };
          }
          if (storedObj.owner && storedObj.owner !== user.id) {
            return { data: null, error: { message: 'Uploaded file is not owned by the current learner' } };
          }
          const ext = storagePath.split('.').pop()?.toLowerCase() || '';
          if (!ext || !EVIDENCE_ALLOWED_EXTENSIONS.includes(ext)) {
            return { data: null, error: { message: `File extension ".${ext}" is not permitted by storage policy` } };
          }
          if (Array.isArray(a.allowed_extensions) && a.allowed_extensions.length > 0) {
            const allowedExts = a.allowed_extensions.map((/** @type {any} */ e) => String(e).toLowerCase());
            if (!allowedExts.includes(ext)) {
              return { data: null, error: { message: `File extension ".${ext}" is not permitted for this assignment` } };
            }
          }
          const sizeBytes = Number(storedObj.size || p.fileSizeBytes || p.file_size_bytes || 0);
          if (sizeBytes <= 0 || sizeBytes > Number(a.max_file_size_bytes || 26214400)) {
            return { data: null, error: { message: 'Uploaded file exceeds the maximum allowed size' } };
          }
          const mime = String(storedObj.type || p.mimeType || '').toLowerCase();
          if (mime && !EVIDENCE_ALLOWED_MIME_TYPES.includes(mime)) {
            return { data: null, error: { message: `File MIME type "${mime}" is not permitted` } };
          }
          if (Array.isArray(a.allowed_mime_types) && a.allowed_mime_types.length > 0) {
            const allowedMimes = a.allowed_mime_types.map((/** @type {any} */ m) => String(m).toLowerCase());
            if (!mime || !allowedMimes.includes(mime)) {
              return { data: null, error: { message: `File MIME type "${mime || 'unknown'}" is not permitted for this assignment` } };
            }
          }
          let draft = tables.lesson_assignment_submissions.find(
            (s) => s.assignment_id === a.id && s.user_id === user.id && s.status === 'draft'
          );
          const nowIso = new Date().toISOString();
          if (!draft) {
            draft = {
              id: nextId('las'),
              assignment_id: a.id,
              user_id: user.id,
              course_id: ph?.course_id || '',
              lesson_id: a.lesson_id,
              version_number: 0,
              status: 'draft',
              response_text: '',
              external_links: [],
              explanation: '',
              assignment_snapshot: {},
              rubric_scores: {},
              score_total: null,
              score_max: null,
              feedback: '',
              reviewed_by: null,
              reviewed_at: null,
              decision_at: null,
              submitted_at: null,
              idempotency_key: null,
              created_at: nowIso,
              updated_at: nowIso,
            };
            tables.lesson_assignment_submissions.push(draft);
          }
          const currentFiles = tables.lesson_assignment_submission_files.filter(
            (f) => f.submission_id === draft.id
          );
          if (currentFiles.length >= Number(a.max_attachments || 5)) {
            return {
              data: null,
              error: { message: `Maximum attachment count (${a.max_attachments}) reached for this assignment` },
            };
          }
          if (tables.lesson_assignment_submission_files.some((f) => f.storage_path === storagePath)) {
            return { data: null, error: { message: 'Uploaded file path is already attached to a submission' } };
          }
          const fRow = {
            id: nextId('laf'),
            submission_id: draft.id,
            assignment_id: a.id,
            user_id: user.id,
            storage_bucket: 'evidence',
            storage_path: storagePath,
            original_filename: String(p.originalFilename || parts[parts.length - 1]),
            safe_filename: String(p.safeFilename || parts[parts.length - 1]),
            detected_mime_type: mime,
            file_size_bytes: sizeBytes,
            checksum: String(p.checksum || ''),
            uploaded_at: nowIso,
          };
          tables.lesson_assignment_submission_files.push(fRow);
          return { data: structuredClone(fRow), error: null };
        }

        if (fn === 'remove_lesson_assignment_draft_file') {
          const user = requireActiveUser();
          const fIdx = tables.lesson_assignment_submission_files.findIndex(
            (f) => f.id === params.p_file_id && f.user_id === user.id
          );
          if (fIdx < 0) return { data: null, error: { message: 'Draft attachment not found' } };
          const fRow = tables.lesson_assignment_submission_files[fIdx];
          const sub = tables.lesson_assignment_submissions.find((s) => s.id === fRow.submission_id);
          if (!sub || sub.status !== 'draft') {
            return { data: null, error: { message: 'Submitted files cannot be removed' } };
          }
          tables.lesson_assignment_submission_files.splice(fIdx, 1);
          return { data: true, error: null };
        }

        if (fn === 'submit_lesson_assignment') {
          const user = requireActiveUser();
          const profile = tables.profiles.find((p) => p.id === user.id);
          if (!profile || profile.account_status !== 'active' || profile.role === 'admin') {
            return { data: null, error: { message: 'Active learner authentication required' } };
          }
          const p = params.p_payload || {};
          const assignmentId = p.assignmentId || p.assignment_id || '';
          const idem = String(p.idempotencyKey || p.idempotency_key || '').trim() || null;
          if (idem) {
            const existing = tables.lesson_assignment_submissions.find(
              (s) => s.user_id === user.id && s.idempotency_key === idem
            );
            if (existing) {
              if (existing.assignment_id !== assignmentId) {
                return {
                  data: null,
                  error: { message: 'Idempotency key already used for a different lesson assignment' },
                };
              }
              const files = tables.lesson_assignment_submission_files.filter((f) => f.submission_id === existing.id);
              return { data: { submission: structuredClone(existing), files: structuredClone(files) }, error: null };
            }
          }
          const a = tables.lesson_assignments.find(
            (x) => x.id === assignmentId && x.publication_status === 'published'
          );
          if (!a) return { data: null, error: { message: 'Published lesson assignment not found' } };
          const les = tables.lessons.find((l) => l.id === a.lesson_id);
          const ph = les ? tables.phases.find((x) => x.id === les.phase_id) : null;
          const accessRes = await handleRpc('can_access_lesson', { p_lesson_id: a.lesson_id });
          if (!accessRes.data?.allowed) {
            return {
              data: null,
              error: {
                message: 'Access to this lesson is locked until prerequisite required lesson assignments are approved',
              },
            };
          }
          const nonDrafts = tables.lesson_assignment_submissions
            .filter((s) => s.assignment_id === a.id && s.user_id === user.id && s.status !== 'draft')
            .sort((x, y) => Number(y.version_number) - Number(x.version_number));
          const latest = nonDrafts[0] || null;
          if (latest?.status === 'submitted') {
            return { data: null, error: { message: 'A submitted version is already awaiting administrator review' } };
          }
          if (latest?.status === 'approved') {
            return { data: null, error: { message: 'This assignment has already been approved' } };
          }
          const nextVer = latest ? Number(latest.version_number) + 1 : 1;
          const draft = tables.lesson_assignment_submissions.find(
            (s) => s.assignment_id === a.id && s.user_id === user.id && s.status === 'draft'
          );
          const responseText =
            p.responseText !== undefined || p.response_text !== undefined
              ? String(p.responseText ?? p.response_text ?? '')
              : String(draft?.response_text ?? '');
          const rawLinks =
            p.externalLinks !== undefined || p.external_links !== undefined
              ? p.externalLinks ?? p.external_links
              : draft?.external_links || [];
          const cleanLinks = Array.isArray(rawLinks)
            ? rawLinks.map((l) => String(l).trim()).filter(Boolean)
            : [];
          const explanation = String(
            p.explanation !== undefined ? p.explanation : draft?.explanation ?? ''
          ).trim();

          if (responseText.trim().length > 0 && !a.allow_text) {
            return { data: null, error: { message: 'Written text responses are not enabled for this assignment' } };
          }
          if (responseText.length > Number(a.max_text_length || 20000)) {
            return { data: null, error: { message: 'Written response exceeds maximum length' } };
          }
          if (cleanLinks.length > 0 && !a.allow_links) {
            return { data: null, error: { message: 'External links are not enabled for this assignment' } };
          }
          for (const lk of cleanLinks) {
            if (!/^https?:\/\//i.test(lk)) {
              return { data: null, error: { message: 'Every external link must begin with https:// or http://' } };
            }
          }
          const draftFiles = draft
            ? tables.lesson_assignment_submission_files.filter((f) => f.submission_id === draft.id)
            : [];
          if (draftFiles.length > 0 && !a.allow_files) {
            return { data: null, error: { message: 'File attachments are not enabled for this assignment' } };
          }
          const hasText = a.allow_text && responseText.trim().length > 0;
          if (hasText && responseText.trim().length < Number(a.min_text_length || 0)) {
            return {
              data: null,
              error: { message: `Written response must be at least ${a.min_text_length} characters` },
            };
          }
          const hasFiles = a.allow_files && draftFiles.length > 0;
          const hasLinks = a.allow_links && cleanLinks.length > 0;
          if (!hasText && !hasFiles && !hasLinks) {
            return { data: null, error: { message: 'Provide at least one enabled deliverable before submitting' } };
          }
          if (a.require_explanation && explanation.length < 20) {
            return {
              data: null,
              error: { message: 'Explanation note must be at least 20 characters for this assignment' },
            };
          }
          const nowIso = new Date().toISOString();
          const created = {
            id: nextId('las'),
            assignment_id: a.id,
            user_id: user.id,
            course_id: ph?.course_id || '',
            lesson_id: a.lesson_id,
            version_number: nextVer,
            status: 'submitted',
            response_text: responseText,
            external_links: cleanLinks,
            explanation,
            assignment_snapshot: {
              assignmentId: a.id,
              versionNumber: a.version_number,
              title: a.title,
              instructions: a.instructions,
              expectedDeliverables: structuredClone(a.expected_deliverables || []),
              learnerGuidance: a.learner_guidance,
              required: a.required,
              allowText: a.allow_text,
              allowFiles: a.allow_files,
              allowLinks: a.allow_links,
              requireExplanation: a.require_explanation,
              maxScore: a.max_score,
              rubric: structuredClone(a.rubric || []),
              dueAt: a.due_at || null,
            },
            rubric_scores: {},
            score_total: null,
            score_max: a.max_score,
            feedback: '',
            reviewed_by: null,
            reviewed_at: null,
            decision_at: null,
            submitted_at: nowIso,
            idempotency_key: idem,
            created_at: nowIso,
            updated_at: nowIso,
          };
          tables.lesson_assignment_submissions.push(created);
          if (draft) {
            draftFiles.forEach((f) => {
              f.submission_id = created.id;
            });
            const dIdx = tables.lesson_assignment_submissions.findIndex((s) => s.id === draft.id);
            if (dIdx >= 0) tables.lesson_assignment_submissions.splice(dIdx, 1);
          }
          return {
            data: { submission: structuredClone(created), files: structuredClone(draftFiles) },
            error: null,
          };
        }

        if (fn === 'admin_list_lesson_assignment_submissions') {
          requireActiveAdmin();
          const f = params.p_filters || {};
          const page = Math.max(1, Number(f.page || 1));
          const pageSize = Math.min(100, Math.max(1, Number(f.pageSize || 20)));
          const search = String(f.search || '').trim().toLowerCase();
          const rows = tables.lesson_assignment_submissions
            .filter((s) => s.status !== 'draft')
            .map((s) => {
              const a = tables.lesson_assignments.find((x) => x.id === s.assignment_id);
              const l = tables.lessons.find((x) => x.id === s.lesson_id);
              const ph = l ? tables.phases.find((x) => x.id === l.phase_id) : null;
              const c = ph ? tables.courses.find((x) => x.id === ph.course_id) : null;
              const pr = tables.profiles.find((x) => x.id === s.user_id);
              const rv = s.reviewed_by ? tables.profiles.find((x) => x.id === s.reviewed_by) : null;
              const files = tables.lesson_assignment_submission_files
                .filter((fl) => fl.submission_id === s.id)
                .map((fl) => ({
                  id: fl.id,
                  submissionId: fl.submission_id,
                  storageBucket: fl.storage_bucket,
                  storagePath: fl.storage_path,
                  originalFilename: fl.original_filename,
                  safeFilename: fl.safe_filename,
                  detectedMimeType: fl.detected_mime_type,
                  fileSizeBytes: fl.file_size_bytes,
                  checksum: fl.checksum,
                  uploadedAt: fl.uploaded_at,
                }));
              return {
                id: s.id,
                assignmentId: s.assignment_id,
                assignmentTitle: s.assignment_snapshot?.title || a?.title || 'Assignment',
                assignmentRequired: s.assignment_snapshot?.required ?? a?.required ?? true,
                userId: s.user_id,
                learnerName: pr?.full_name || pr?.email || 'Learner',
                learnerEmail: pr?.email || '',
                courseId: s.course_id,
                courseTitle: c?.title || '',
                courseSlug: c?.slug || '',
                phaseId: ph?.id || '',
                phaseTitle: ph?.title || '',
                phasePosition: ph?.position || 1,
                lessonId: s.lesson_id,
                lessonTitle: l?.title || '',
                lessonPosition: l?.position || 1,
                versionNumber: s.version_number,
                status: s.status,
                responseText: s.response_text,
                externalLinks: s.external_links || [],
                explanation: s.explanation || '',
                assignmentSnapshot: s.assignment_snapshot || {},
                rubricScores: s.rubric_scores || {},
                scoreTotal: s.score_total,
                scoreMax: s.score_max,
                feedback: s.feedback || '',
                reviewedBy: s.reviewed_by,
                reviewerName: rv?.full_name || null,
                reviewedAt: s.reviewed_at,
                decisionAt: s.decision_at,
                submittedAt: s.submitted_at,
                createdAt: s.created_at,
                files,
              };
            })
            .filter((item) => {
              if (f.courseId && item.courseId !== f.courseId) return false;
              if (f.phaseId && item.phaseId !== f.phaseId) return false;
              if (f.lessonId && item.lessonId !== f.lessonId) return false;
              if (f.assignmentId && item.assignmentId !== f.assignmentId) return false;
              if (f.status && item.status !== f.status) return false;
              if (f.dateFrom && String(item.submittedAt || '') < String(f.dateFrom)) return false;
              if (f.dateTo && String(item.submittedAt || '') > String(f.dateTo)) return false;
              if (search) {
                const hay = `${item.learnerName} ${item.learnerEmail} ${item.assignmentTitle} ${item.lessonTitle}`.toLowerCase();
                if (!hay.includes(search)) return false;
              }
              return true;
            })
            .sort((a, b) => {
              const rank = (/** @type {string} */ st) => (st === 'submitted' ? 0 : st === 'needs_revision' ? 1 : 2);
              const rDiff = rank(a.status) - rank(b.status);
              if (rDiff !== 0) return rDiff;
              return String(b.submittedAt || '').localeCompare(String(a.submittedAt || ''));
            });
          const start = (page - 1) * pageSize;
          return {
            data: {
              items: structuredClone(rows.slice(start, start + pageSize)),
              totalCount: rows.length,
              page,
              pageSize,
            },
            error: null,
          };
        }

        if (fn === 'admin_get_lesson_assignment_submission_detail') {
          requireActiveAdmin();
          const listRes = await handleRpc('admin_list_lesson_assignment_submissions', {
            p_filters: { page: 1, pageSize: 100 },
          });
          const items = listRes.data?.items || [];
          const sub = items.find((/** @type {any} */ i) => i.id === params.p_submission_id);
          if (!sub) return { data: null, error: { message: 'Lesson assignment submission not found' } };
          const versions = items
            .filter((/** @type {any} */ i) => i.assignmentId === sub.assignmentId && i.userId === sub.userId)
            .sort((/** @type {any} */ a, /** @type {any} */ b) => Number(b.versionNumber) - Number(a.versionNumber));
          return {
            data: {
              submission: structuredClone(sub),
              versions: structuredClone(versions),
            },
            error: null,
          };
        }

        if (fn === 'admin_review_lesson_assignment') {
          const { user } = requireActiveAdmin();
          const sub = tables.lesson_assignment_submissions.find(
            (s) => s.id === params.p_submission_id && s.status !== 'draft'
          );
          if (!sub) return { data: null, error: { message: 'Submitted lesson assignment not found' } };
          if (sub.user_id === user.id) {
            return { data: null, error: { message: 'Reviewers cannot review or approve their own submissions' } };
          }
          if (sub.status === 'approved' || sub.status === 'needs_revision') {
            return {
              data: null,
              error: {
                message: `Submission v${sub.version_number} has already been reviewed (${sub.status}). Learner must submit a new version for re-review.`,
              },
            };
          }
          const status = params.p_status;
          if (status !== 'approved' && status !== 'needs_revision') {
            return { data: null, error: { message: 'Decision status must be approved or needs_revision' } };
          }
          const cleanFeedback = String(params.p_feedback || '').trim();
          if (status === 'needs_revision' && cleanFeedback.length < 10) {
            return {
              data: null,
              error: {
                message: 'Actionable revision feedback (at least 10 characters) is required when requesting revision',
              },
            };
          }
          if (!cleanFeedback) return { data: null, error: { message: 'Reviewer feedback is required' } };
          const a = tables.lesson_assignments.find((x) => x.id === sub.assignment_id);
          const rubric = Array.isArray(sub.assignment_snapshot?.rubric)
            ? sub.assignment_snapshot.rubric
            : a?.rubric || [];
          const rawScores = params.p_rubric_scores || {};
          /** @type {Record<string, number>} */
          const cleanScores = {};
          let calcTotal = 0;
          let calcMax = 0;
          if (rubric.length > 0) {
            for (const crit of rubric) {
              const maxPts = Math.max(1, Number(crit.maxPoints || 5));
              if (!Object.prototype.hasOwnProperty.call(rawScores, crit.id)) {
                return { data: null, error: { message: `Rubric score missing for criterion ${crit.id}` } };
              }
              const val = Number(rawScores[crit.id]);
              if (!Number.isInteger(val) || val < 0 || val > maxPts) {
                return { data: null, error: { message: `Rubric score for ${crit.id} must be between 0 and ${maxPts}` } };
              }
              cleanScores[crit.id] = val;
              calcTotal += val;
              calcMax += maxPts;
            }
          } else {
            calcMax = Math.max(1, Number(sub.assignment_snapshot?.maxScore ?? a?.max_score ?? 20));
            if (Object.prototype.hasOwnProperty.call(rawScores, '_total')) {
              const val = Number(rawScores._total);
              if (!Number.isInteger(val) || val < 0 || val > calcMax) {
                return { data: null, error: { message: `Score (${val}) cannot exceed assignment maximum (${calcMax})` } };
              }
              calcTotal = val;
              cleanScores._total = val;
            } else {
              calcTotal = status === 'approved' ? calcMax : 0;
              if (status === 'approved') cleanScores._total = calcTotal;
            }
          }
          const nowIso = new Date().toISOString();
          sub.status = status;
          sub.rubric_scores = cleanScores;
          sub.score_total = calcTotal;
          sub.score_max = calcMax;
          sub.feedback = cleanFeedback;
          sub.reviewed_by = user.id;
          sub.reviewed_at = nowIso;
          sub.decision_at = nowIso;
          sub.updated_at = nowIso;

          if (status === 'approved') {
            const allReqApproved = !tables.lesson_assignments.some(
              (la) =>
                la.lesson_id === sub.lesson_id &&
                la.publication_status === 'published' &&
                la.required !== false &&
                !tables.lesson_assignment_submissions.some(
                  (s2) => s2.assignment_id === la.id && s2.user_id === sub.user_id && s2.status === 'approved'
                )
            );
            if (allReqApproved) {
              const les = tables.lessons.find((l) => l.id === sub.lesson_id);
              let lp = tables.lesson_progress.find(
                (x) => x.user_id === sub.user_id && x.lesson_id === sub.lesson_id
              );
              if (!lp) {
                tables.lesson_progress.push({
                  id: nextId('lp'),
                  user_id: sub.user_id,
                  course_id: sub.course_id,
                  lesson_id: sub.lesson_id,
                  notes: '',
                  completed: true,
                  minutes_spent: Number(les?.est_minutes || 25),
                  completed_at: nowIso,
                  updated_at: nowIso,
                });
              } else {
                lp.completed = true;
                lp.minutes_spent = lp.minutes_spent || Number(les?.est_minutes || 25);
                lp.completed_at = lp.completed_at || nowIso;
                lp.updated_at = nowIso;
              }
            }
          }

          recomputeUserProgressForCourse(sub.user_id, sub.course_id);
          const files = tables.lesson_assignment_submission_files.filter((f) => f.submission_id === sub.id);
          return {
            data: { submission: structuredClone(sub), files: structuredClone(files) },
            error: null,
          };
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
        /** @param {{ scope?: string }} [options] */
        async signOut(options) {
          // Real Supabase: scope 'others' revokes other sessions and
          // keeps this one signed in (no SIGNED_OUT event here).
          if (options?.scope === 'others') return { error: null };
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
            /** @param {string} path @param {any} file */
            async upload(path, file) {
              const active = readActiveUser();
              evidenceStorage.set(path, {
                file,
                size: Number(file?.size || file?.length || 128),
                type: String(file?.type || ''),
                owner: active?.id || null,
              });
              return { data: { path }, error: null };
            },
            /** @param {string[]} paths */
            async remove(paths) {
              const active = readActiveUser();
              const profile = active ? tables.profiles.find((p) => p.id === active.id) : null;
              const isAdmin = Boolean(profile && profile.role === 'admin');
              for (const p of paths) {
                if (!isAdmin) {
                  const lockedCapstone = tables.submissions.some((s) => s.file_path === p);
                  const lockedAssignment = tables.lesson_assignment_submission_files.some((f) => {
                    if (f.storage_path !== p) return false;
                    const sub = tables.lesson_assignment_submissions.find((s) => s.id === f.submission_id);
                    return Boolean(sub && sub.status !== 'draft');
                  });
                  if (lockedCapstone || lockedAssignment) {
                    return {
                      data: null,
                      error: { message: 'Cannot delete evidence attached to a submitted record' },
                    };
                  }
                }
                evidenceStorage.delete(p);
              }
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
