/**
 * Core library module: progressionEngine.js. Exports: computeProjectedCompletionDate, isGrandfatheredLessonAssignment, computeLessonLockState, computePhaseProgress, computeCourseProgress, computeOverallSkillCourseProgress.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
/**
 * Pure Phase, Course & Skill Progression Evaluator.
 *
 * Rules:
 * - Viewing a phase or lesson page NEVER marks it complete automatically.
 * - Phase completion evaluates completed required lessons, required practical activities,
 *   passed phase assessments, and approved phase challenges.
 * - Course completion evaluates configured completionRules and distinguishes cleanly between:
 *   'in_progress', 'awaiting_practical_assessment', 'completed', and 'completed_verified'.
 * - Quizzes NEVER independently award practical competence or verified status.
 * - Parent Skill becomes 'verified' ONLY when ALL published courses associated with that skill
 *   are completed with practical approval (0-course skills never auto-complete or auto-verify).
 */

/**
 * @param {{
 *   enrolledAt?: string | null;
 *   remainingMinutes: number;
 *   recommendedWeeklyHours?: number;
 * }} input
 */
export function computeProjectedCompletionDate({ enrolledAt, remainingMinutes, recommendedWeeklyHours }) {
  const start = enrolledAt ? new Date(enrolledAt) : new Date();
  const baseTime = Number.isNaN(start.getTime()) ? Date.now() : Date.now();
  const weeklyMins = Math.max(60, Number(recommendedWeeklyHours || 4) * 60);
  const weeksLeft = remainingMinutes > 0 ? remainingMinutes / weeklyMins : 0;
  const projected = new Date(baseTime + Math.ceil(weeksLeft * 7) * 86400000);
  return projected.toISOString();
}

/**
 * Checks whether a completed enrollment predates a newly published required assignment.
 * @param {{ createdAt?: string | null }} assignment
 * @param {{ completionState?: string | null; completedAt?: string | null } | null | undefined} enrollment
 * @returns {boolean}
 */
export function isGrandfatheredLessonAssignment(assignment, enrollment) {
  if (!enrollment || !assignment?.createdAt) return false;
  const state = String(enrollment.completionState || '');
  if (state !== 'completed' && state !== 'completed_verified') return false;
  if (!enrollment.completedAt) return false;
  const completedMs = new Date(enrollment.completedAt).getTime();
  const createdMs = new Date(assignment.createdAt).getTime();
  return !Number.isNaN(completedMs) && !Number.isNaN(createdMs) && completedMs < createdMs;
}

/**
 * Computes sequential lock status across canonical published phases/lessons order.
 * @param {{
 *   orderedPhases?: import('../types/kord.d.ts').Phase[];
 *   lessonAssignments?: import('../types/kord.d.ts').LessonAssignment[];
 *   lessonAssignmentSubmissions?: import('../types/kord.d.ts').LessonAssignmentSubmission[];
 *   enrollment?: import('../types/kord.d.ts').CourseEnrollment | null;
 * }} params
 */
export function computeLessonLockState({
  orderedPhases = [],
  lessonAssignments = [],
  lessonAssignmentSubmissions = [],
  enrollment = null,
}) {
  const approvedAssignmentIds = new Set(
    (lessonAssignmentSubmissions || [])
      .filter((s) => s.status === 'approved')
      .map((s) => s.assignmentId)
  );

  /** @type {Map<string, import('../types/kord.d.ts').LessonAssignment[]>} */
  const assignmentsByLessonId = new Map();
  (lessonAssignments || [])
    .filter((a) => a.publicationStatus === 'published')
    .slice()
    .sort((a, b) => Number(a.position || 1) - Number(b.position || 1))
    .forEach((a) => {
      const list = assignmentsByLessonId.get(a.lessonId) || [];
      list.push(a);
      assignmentsByLessonId.set(a.lessonId, list);
    });

  /** @type {Record<string, { locked: boolean; blockingLessonId: string | null; blockingLessonTitle: string | null; blockingPhaseId: string | null; blockingAssignmentIds: string[] }>} */
  const lessonLockById = {};
  /** @type {Record<string, import('../types/kord.d.ts').LessonAssignment[]>} */
  const unapprovedAssignmentsByLessonId = {};

  /** @type {{ lessonId: string; lessonTitle: string; phaseId: string; assignmentIds: string[] } | null} */
  let firstBlocker = null;

  const sortedPhases = (orderedPhases || [])
    .filter((p) => p.publicationStatus !== 'draft' && p.publicationStatus !== 'archived')
    .slice()
    .sort((a, b) => Number(a.position || 0) - Number(b.position || 0) || String(a.id).localeCompare(String(b.id)));

  for (const phase of sortedPhases) {
    const sortedLessons = (phase.lessons || [])
      .filter((l) => l.publicationStatus !== 'draft' && l.publicationStatus !== 'archived')
      .slice()
      .sort((a, b) => Number(a.position || 0) - Number(b.position || 0) || String(a.id).localeCompare(String(b.id)));

    for (const lesson of sortedLessons) {
      lessonLockById[lesson.id] = firstBlocker
        ? {
            locked: true,
            blockingLessonId: firstBlocker.lessonId,
            blockingLessonTitle: firstBlocker.lessonTitle,
            blockingPhaseId: firstBlocker.phaseId,
            blockingAssignmentIds: firstBlocker.assignmentIds.slice(),
          }
        : {
            locked: false,
            blockingLessonId: null,
            blockingLessonTitle: null,
            blockingPhaseId: null,
            blockingAssignmentIds: [],
          };

      const reqAssignments = (assignmentsByLessonId.get(lesson.id) || []).filter(
        (a) => a.required !== false && !isGrandfatheredLessonAssignment(a, enrollment)
      );
      const unapproved = reqAssignments.filter((a) => !approvedAssignmentIds.has(a.id));
      unapprovedAssignmentsByLessonId[lesson.id] = unapproved;

      if (!firstBlocker && unapproved.length > 0) {
        firstBlocker = {
          lessonId: lesson.id,
          lessonTitle: lesson.title,
          phaseId: phase.id,
          assignmentIds: unapproved.map((a) => a.id),
        };
      }
    }
  }

  return {
    lessonLockById,
    unapprovedAssignmentsByLessonId,
    assignmentsByLessonId,
    approvedAssignmentIds,
  };
}

/**
 * @param {{
 *   phase: import('../types/kord.d.ts').Phase | null | undefined;
 *   lessonProgress?: import('../types/kord.d.ts').LessonProgressEntry[];
 *   activityProgress?: import('../types/kord.d.ts').ActivityProgressEntry[];
 *   assessments?: import('../types/kord.d.ts').Quiz[];
 *   quizAttempts?: import('../types/kord.d.ts').QuizAttempt[];
 *   challenges?: import('../types/kord.d.ts').Challenge[];
 *   submissions?: import('../types/kord.d.ts').Submission[];
 *   lessonAssignments?: import('../types/kord.d.ts').LessonAssignment[];
 *   lessonAssignmentSubmissions?: import('../types/kord.d.ts').LessonAssignmentSubmission[];
 *   enrollment?: import('../types/kord.d.ts').CourseEnrollment | null;
 *   contentCounts?: import('../types/kord.d.ts').PhaseContentCounts | null;
 * }} params
 * @returns {import('../types/kord.d.ts').PhaseProgressSummary}
 */
export function computePhaseProgress({
  phase,
  lessonProgress = [],
  activityProgress = [],
  assessments = [],
  quizAttempts = [],
  challenges = [],
  submissions = [],
  lessonAssignments = [],
  lessonAssignmentSubmissions = [],
  enrollment = null,
  contentCounts = null,
}) {
  // SEC-03: gated rows are absent, so visible rows are only the unlocked
  // subset. Counts-only totals (when provided) are the real denominators;
  // without them we fall back to visible rows exactly as before.
  const counts = contentCounts || phase?.contentCounts || null;
  const countOr = (/** @type {number | null | undefined} */ value, /** @type {number} */ visible) =>
    value === null || value === undefined ? visible : Math.max(visible, Number(value) || 0);
  const orderedLessons = (phase?.lessons || [])
    .filter((l) => l.publicationStatus !== 'draft' && l.publicationStatus !== 'archived')
    .slice()
    .sort((a, b) => Number(a.position || 0) - Number(b.position || 0));
  const requiredLessons = orderedLessons.filter((l) => l.isRequired !== false);
  const completedSet = new Set(
    lessonProgress.filter((lp) => lp.completed).map((lp) => lp.lessonId || lp.activityId)
  );

  const completedLessonsCount = requiredLessons.filter((l) => completedSet.has(l.id)).length;
  const totalLessonsMinutes = orderedLessons.reduce((sum, l) => sum + Number(l.estMinutes || 25), 0);
  const completedLessonsMinutes = orderedLessons
    .filter((l) => completedSet.has(l.id))
    .reduce((sum, l) => {
      const lp = lessonProgress.find((x) => (x.lessonId || x.activityId) === l.id);
      return sum + Number(lp?.minutesSpent || l.estMinutes || 25);
    }, 0);

  const orderedActivities = (phase?.activities || [])
    .slice()
    .sort((a, b) => Number(a.position || 0) - Number(b.position || 0));
  const requiredActivities = orderedActivities.filter((a) => a.isRequired !== false);
  const completedActivitySet = new Set(
    activityProgress.filter((ap) => ap.completed).map((ap) => ap.activityId)
  );
  const completedActivitiesCount = requiredActivities.filter((a) => completedActivitySet.has(a.id)).length;

  const visibleLessonIds = new Set(orderedLessons.map((l) => l.id));
  const phaseAssessments = assessments.filter(
    (q) =>
      q.publicationStatus !== 'draft' &&
      q.publicationStatus !== 'archived' &&
      q.phaseId === phase?.id &&
      (!q.lessonId || visibleLessonIds.has(q.lessonId))
  );
  const passedAssessmentsCount = phaseAssessments.filter((q) => {
    const hasPassThreshold =
      q.passPercent !== null && q.passPercent !== undefined && String(q.passPercent).trim() !== '';
    return quizAttempts.some(
      (a) =>
        a.quizId === q.id &&
        a.reviewStatus !== 'pending_review' &&
        (hasPassThreshold ? Boolean(a.passed) : a.passed === true || a.passed === null)
    );
  }).length;

  const phaseChallenges = challenges.filter(
    (c) =>
      c.publicationStatus !== 'draft' &&
      c.publicationStatus !== 'archived' &&
      c.phaseId === phase?.id &&
      c.isRequired !== false
  );
  const approvedChallengesCount = phaseChallenges.filter((c) =>
    submissions.some((s) => s.challengeId === c.id && s.status === 'approved')
  ).length;

  const phaseRequiredAssignments = (lessonAssignments || []).filter(
    (a) =>
      a.publicationStatus === 'published' &&
      a.required !== false &&
      visibleLessonIds.has(a.lessonId) &&
      !isGrandfatheredLessonAssignment(a, enrollment)
  );
  const approvedAssignmentIds = new Set(
    (lessonAssignmentSubmissions || [])
      .filter((s) => s.status === 'approved')
      .map((s) => s.assignmentId)
  );
  const approvedLessonAssignmentsCount = phaseRequiredAssignments.filter((a) =>
    approvedAssignmentIds.has(a.id)
  ).length;

  const totalLessonsCount = countOr(counts?.lessons, orderedLessons.length);
  const requiredLessonsCount = countOr(counts?.lessons, requiredLessons.length);
  const totalActivitiesCount = countOr(counts?.activities, orderedActivities.length);
  const requiredActivitiesCount = countOr(counts?.activities, requiredActivities.length);
  const assessmentsCount = countOr(counts?.quizzes, phaseAssessments.length);
  const requiredAssignmentsCount = countOr(counts?.assignments, phaseRequiredAssignments.length);
  const challengesCount = countOr(counts?.challenges, phaseChallenges.length);

  const totalUnits =
    requiredLessonsCount +
    requiredActivitiesCount +
    assessmentsCount +
    requiredAssignmentsCount +
    challengesCount;
  const doneUnits =
    completedLessonsCount +
    completedActivitiesCount +
    passedAssessmentsCount +
    approvedLessonAssignmentsCount +
    approvedChallengesCount;
  const progressPercent = totalUnits > 0 ? Math.min(100, Math.round((doneUnits / totalUnits) * 100)) : 0;

  const isCompleted =
    totalUnits > 0 &&
    completedLessonsCount >= requiredLessonsCount &&
    completedActivitiesCount >= requiredActivitiesCount &&
    passedAssessmentsCount >= assessmentsCount &&
    approvedLessonAssignmentsCount >= requiredAssignmentsCount &&
    approvedChallengesCount >= challengesCount;

  return {
    phaseId: phase?.id || null,
    totalLessons: totalLessonsCount,
    requiredLessonsCount,
    completedLessonsCount,
    totalActivities: totalActivitiesCount,
    requiredActivitiesCount,
    completedActivitiesCount,
    assessmentsCount,
    passedAssessmentsCount,
    requiredLessonAssignmentsCount: requiredAssignmentsCount,
    approvedLessonAssignmentsCount,
    challengesCount,
    approvedChallengesCount,
    totalLessonsMinutes,
    completedLessonsMinutes,
    progressPercent,
    isCompleted,
    status: isCompleted ? 'completed' : doneUnits > 0 ? 'in_progress' : 'not_started',
  };
}

/**
 * @param {{
 *   course: import('../types/kord.d.ts').Course;
 *   lessonProgress?: import('../types/kord.d.ts').LessonProgressEntry[];
 *   activityProgress?: import('../types/kord.d.ts').ActivityProgressEntry[];
 *   assessments?: import('../types/kord.d.ts').Quiz[];
 *   quizAttempts?: import('../types/kord.d.ts').QuizAttempt[];
 *   challenges?: import('../types/kord.d.ts').Challenge[];
 *   submissions?: import('../types/kord.d.ts').Submission[];
 *   lessonAssignments?: import('../types/kord.d.ts').LessonAssignment[];
 *   lessonAssignmentSubmissions?: import('../types/kord.d.ts').LessonAssignmentSubmission[];
 *   enrollment?: import('../types/kord.d.ts').CourseEnrollment | null;
 *   contentCounts?: import('../types/kord.d.ts').CourseContentCounts | null;
 * }} params
 * @returns {import('../types/kord.d.ts').CourseProgressSummary}
 */
export function computeCourseProgress({
  course,
  lessonProgress = [],
  activityProgress = [],
  assessments = [],
  quizAttempts = [],
  challenges = [],
  submissions = [],
  lessonAssignments = [],
  lessonAssignmentSubmissions = [],
  enrollment = null,
  contentCounts = null,
}) {
  // SEC-03: denominators come from counts-only totals when available, so an
  // enrolled learner's unlocked subset can never read as 100%/completed and a
  // non-enrolled learner sees real totals instead of 0/0.
  const counts = contentCounts || course?.contentCounts || null;
  const countOr = (/** @type {number | null | undefined} */ value, /** @type {number} */ visible) =>
    value === null || value === undefined ? visible : Math.max(visible, Number(value) || 0);
  const phases = (course?.phases || [])
    .filter((p) => p.publicationStatus !== 'draft' && p.publicationStatus !== 'archived')
    .slice()
    .sort((a, b) => Number(a.position || 0) - Number(b.position || 0));

  const publishedPhaseIds = new Set(phases.map((p) => p.id));
  const allLessons = phases.flatMap((p) =>
    (p.lessons || [])
      .filter((l) => l.publicationStatus !== 'draft' && l.publicationStatus !== 'archived')
      .slice()
      .sort((a, b) => Number(a.position || 0) - Number(b.position || 0))
  );
  const publishedLessonIds = new Set(allLessons.map((l) => l.id));

  const courseAssessments = assessments.filter(
    (q) =>
      q.publicationStatus !== 'draft' &&
      q.publicationStatus !== 'archived' &&
      q.courseId === course.id &&
      (!q.phaseId || publishedPhaseIds.has(q.phaseId)) &&
      (!q.lessonId || publishedLessonIds.has(q.lessonId))
  );
  const requiredCourseChallenges = challenges.filter(
    (c) =>
      c.publicationStatus !== 'draft' &&
      c.publicationStatus !== 'archived' &&
      c.courseId === course.id &&
      c.isRequired !== false &&
      (!c.phaseId || publishedPhaseIds.has(c.phaseId))
  );

  /** @type {Record<string, import('../types/kord.d.ts').PhaseProgressSummary>} */
  const phaseProgressById = {};
  let completedPhasesCount = 0;
  phases.forEach((p) => {
    const pp = computePhaseProgress({
      phase: p,
      lessonProgress,
      activityProgress,
      assessments: courseAssessments,
      quizAttempts,
      challenges: requiredCourseChallenges,
      submissions,
      lessonAssignments,
      lessonAssignmentSubmissions,
      enrollment,
      contentCounts: counts?.perPhase?.[p.id] || p.contentCounts || null,
    });
    phaseProgressById[p.id] = pp;
    if (pp.isCompleted) completedPhasesCount += 1;
  });

  const requiredLessons = allLessons.filter((l) => l.isRequired !== false);
  const completedSet = new Set(
    lessonProgress.filter((lp) => lp.completed).map((lp) => lp.lessonId || lp.activityId)
  );
  // Own progress rows remain readable even when the lesson row is gated
  // (paused/archived history), so count them as evidence too.
  const evidenceDoneLessons = new Set(
    lessonProgress
      .filter((lp) => lp.completed && (!lp.courseId || lp.courseId === course.id) && lp.lessonId)
      .map((lp) => lp.lessonId)
  ).size;
  const rawDoneLessonsCount = Math.max(
    requiredLessons.filter((l) => completedSet.has(l.id)).length,
    counts ? evidenceDoneLessons : 0
  );

  const allActivities = phases.flatMap((p) =>
    (p.activities || []).slice().sort((a, b) => Number(a.position || 0) - Number(b.position || 0))
  );
  const requiredActivities = allActivities.filter((a) => a.isRequired !== false);
  const completedActSet = new Set(
    activityProgress.filter((ap) => ap.completed).map((ap) => ap.activityId)
  );
  const evidenceDoneActivities = new Set(
    activityProgress
      .filter((ap) => ap.completed && (!ap.courseId || ap.courseId === course.id) && ap.activityId)
      .map((ap) => ap.activityId)
  ).size;
  const rawDoneActivitiesCount = Math.max(
    requiredActivities.filter((a) => completedActSet.has(a.id)).length,
    counts ? evidenceDoneActivities : 0
  );

  const visibleLessonMinutes = allLessons.reduce((sum, l) => sum + Number(l.estMinutes || 20), 0);
  const totalLessonsForMinutes = countOr(counts?.lessons, allLessons.length);
  const totalLessonMinutes =
    totalLessonsForMinutes > allLessons.length && allLessons.length > 0
      ? Math.round((visibleLessonMinutes / allLessons.length) * totalLessonsForMinutes)
      : visibleLessonMinutes;
  const completedLessonMinutes = allLessons
    .filter((l) => completedSet.has(l.id))
    .reduce((sum, l) => {
      const lp = lessonProgress.find((x) => (x.lessonId || x.activityId) === l.id);
      return sum + Number(lp?.minutesSpent || l.estMinutes || 20);
    }, 0);
  const remainingMinutes = Math.max(0, totalLessonMinutes - completedLessonMinutes);

  const visiblePassedAssessmentsCount = courseAssessments.filter((q) => {
    const hasPassThreshold =
      q.passPercent !== null && q.passPercent !== undefined && String(q.passPercent).trim() !== '';
    return quizAttempts.some(
      (a) =>
        a.quizId === q.id &&
        a.reviewStatus !== 'pending_review' &&
        (hasPassThreshold ? Boolean(a.passed) : a.passed === true || a.passed === null)
    );
  }).length;
  const evidencePassedAssessments = new Set(
    quizAttempts
      .filter(
        (a) =>
          a.passed === true &&
          a.reviewStatus !== 'pending_review' &&
          (!a.courseId || a.courseId === course.id)
      )
      .map((a) => a.quizId)
  ).size;
  const rawPassedAssessmentsCount = Math.max(
    visiblePassedAssessmentsCount,
    counts ? evidencePassedAssessments : 0
  );

  const courseSubmissions = submissions.filter((s) => !s.courseId || s.courseId === course.id);
  const rawSubmittedChallengesCount = Math.max(
    requiredCourseChallenges.filter((c) => submissions.some((s) => s.challengeId === c.id)).length,
    counts ? new Set(courseSubmissions.map((s) => s.challengeId)).size : 0
  );
  const rawApprovedChallengesCount = Math.max(
    requiredCourseChallenges.filter((c) =>
      submissions.some((s) => s.challengeId === c.id && s.status === 'approved')
    ).length,
    counts
      ? new Set(courseSubmissions.filter((s) => s.status === 'approved').map((s) => s.challengeId)).size
      : 0
  );

  const rules = course?.completionRules || {
    requireAllRequiredLessons: true,
    requireAllActivities: true,
    requireAllAssessments: true,
    requireChallengeSubmission: true,
    requireChallengeApproval: true,
  };

  const requiredCourseAssignments = (lessonAssignments || []).filter(
    (a) =>
      a.publicationStatus === 'published' &&
      a.required !== false &&
      publishedLessonIds.has(a.lessonId) &&
      !isGrandfatheredLessonAssignment(a, enrollment)
  );
  const approvedAssignmentIds = new Set(
    (lessonAssignmentSubmissions || [])
      .filter((s) => s.status === 'approved')
      .map((s) => s.assignmentId)
  );
  const rawApprovedLessonAssignmentsCount = Math.max(
    requiredCourseAssignments.filter((a) => approvedAssignmentIds.has(a.id)).length,
    counts ? approvedAssignmentIds.size : 0
  );

  const totalLessonsCount = countOr(counts?.lessons, allLessons.length);
  const requiredLessonsCount = countOr(counts?.lessons, requiredLessons.length);
  const totalActivitiesCount = countOr(counts?.activities, allActivities.length);
  const requiredActivitiesCount = countOr(counts?.activities, requiredActivities.length);
  const assessmentsCount = countOr(counts?.quizzes, courseAssessments.length);
  const requiredAssignmentsCount = countOr(counts?.assignments, requiredCourseAssignments.length);
  const challengesCount = countOr(counts?.challenges, requiredCourseChallenges.length);
  const totalPhasesCount = countOr(counts?.phases, phases.length);

  const doneLessonsCount = Math.min(rawDoneLessonsCount, requiredLessonsCount || rawDoneLessonsCount);
  const doneActivitiesCount = Math.min(rawDoneActivitiesCount, requiredActivitiesCount || rawDoneActivitiesCount);
  const passedAssessmentsCount = Math.min(rawPassedAssessmentsCount, assessmentsCount || rawPassedAssessmentsCount);
  const submittedChallengesCount = Math.min(rawSubmittedChallengesCount, challengesCount || rawSubmittedChallengesCount);
  const approvedChallengesCount = Math.min(rawApprovedChallengesCount, challengesCount || rawApprovedChallengesCount);
  const approvedLessonAssignmentsCount = Math.min(
    rawApprovedLessonAssignmentsCount,
    requiredAssignmentsCount || rawApprovedLessonAssignmentsCount
  );

  const lessonsOk = !rules.requireAllRequiredLessons || doneLessonsCount >= requiredLessonsCount;
  const activitiesOk = rules.requireAllActivities === false || doneActivitiesCount >= requiredActivitiesCount;
  const assessmentsOk = !rules.requireAllAssessments || passedAssessmentsCount >= assessmentsCount;
  const assignmentsOk = approvedLessonAssignmentsCount >= requiredAssignmentsCount;
  const challengesSubmittedOk =
    rules.requireChallengeSubmission === false || submittedChallengesCount >= challengesCount;
  const challengesApprovedOk =
    !rules.requireChallengeApproval || approvedChallengesCount >= challengesCount;

  const hasContent =
    requiredLessonsCount > 0 ||
    requiredActivitiesCount > 0 ||
    assessmentsCount > 0 ||
    requiredAssignmentsCount > 0 ||
    challengesCount > 0;

  const totalUnits =
    requiredLessonsCount +
    requiredActivitiesCount +
    assessmentsCount +
    requiredAssignmentsCount +
    challengesCount;
  const doneUnits =
    doneLessonsCount +
    doneActivitiesCount +
    passedAssessmentsCount +
    approvedLessonAssignmentsCount +
    approvedChallengesCount;
  const progressPercent = totalUnits > 0 ? Math.min(100, Math.round((doneUnits / totalUnits) * 100)) : 0;

  const instructionalDone = hasContent && lessonsOk && activitiesOk && assessmentsOk && assignmentsOk;
  const practicalApproved = challengesCount > 0 && approvedChallengesCount >= challengesCount;

  /** @type {import('../types/kord.d.ts').CourseCompletionState} */
  let completionState = 'in_progress';
  if (instructionalDone) {
    if (rules.requireChallengeApproval && challengesCount > 0) {
      completionState = practicalApproved ? 'completed_verified' : 'awaiting_practical_assessment';
    } else if (challengesSubmittedOk) {
      completionState = practicalApproved ? 'completed_verified' : 'completed';
    }
  }

  const isCompleted =
    completionState === 'completed' || completionState === 'completed_verified';

  const projectedCompletionAt = computeProjectedCompletionDate({
    enrolledAt: enrollment?.enrolledAt,
    remainingMinutes,
    recommendedWeeklyHours: course?.recommendedWeeklyHours || 4,
  });

  return {
    totalLessons: totalLessonsCount,
    requiredLessonsCount,
    completedLessonsCount: doneLessonsCount,
    totalActivities: totalActivitiesCount,
    requiredActivitiesCount,
    completedActivitiesCount: doneActivitiesCount,
    totalPhasesCount,
    completedPhasesCount,
    phaseProgressById,
    assessmentsCount,
    passedAssessmentsCount,
    requiredLessonAssignmentsCount: requiredAssignmentsCount,
    approvedLessonAssignmentsCount,
    challengesCount,
    submittedChallengesCount,
    approvedChallengesCount,
    progressPercent,
    actualMinutesSpent: completedLessonMinutes,
    estimatedTotalMinutes: totalLessonMinutes,
    remainingMinutes,
    projectedCompletionAt,
    lessonsOk,
    activitiesOk,
    assessmentsOk,
    assignmentsOk,
    challengesOk: challengesApprovedOk,
    practicalApproved,
    completionState,
    isCompleted,
  };
}

/**
 * @param {{
 *   publishedCourses?: import('../types/kord.d.ts').Course[];
 *   courseProgressById?: Record<string, import('../types/kord.d.ts').CourseProgressSummary>;
 * }} [params]
 */
export function computeOverallSkillCourseProgress({
  publishedCourses = [],
  courseProgressById = {},
} = {}) {
  if (publishedCourses.length === 0) {
    return {
      totalPublishedCourses: 0,
      completedCoursesCount: 0,
      verifiedCoursesCount: 0,
      averagePercent: 0,
      allCoursesCompleted: false,
      allCoursesVerified: false,
    };
  }

  let sumPct = 0;
  let completedCoursesCount = 0;
  let verifiedCoursesCount = 0;
  publishedCourses.forEach((c) => {
    const p = courseProgressById[c.id];
    sumPct += p?.progressPercent || 0;
    if (p?.isCompleted) completedCoursesCount += 1;
    if (p?.completionState === 'completed_verified' && p?.practicalApproved) {
      verifiedCoursesCount += 1;
    }
  });

  return {
    totalPublishedCourses: publishedCourses.length,
    completedCoursesCount,
    verifiedCoursesCount,
    averagePercent: Math.round(sumPct / publishedCourses.length),
    allCoursesCompleted: completedCoursesCount === publishedCourses.length,
    allCoursesVerified: verifiedCoursesCount === publishedCourses.length,
  };
}
