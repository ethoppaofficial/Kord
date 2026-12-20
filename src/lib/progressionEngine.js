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
}) {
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

  const totalUnits =
    requiredLessons.length +
    requiredActivities.length +
    phaseAssessments.length +
    phaseRequiredAssignments.length +
    phaseChallenges.length;
  const doneUnits =
    completedLessonsCount +
    completedActivitiesCount +
    passedAssessmentsCount +
    approvedLessonAssignmentsCount +
    approvedChallengesCount;
  const progressPercent = totalUnits > 0 ? Math.min(100, Math.round((doneUnits / totalUnits) * 100)) : 0;

  const isCompleted =
    totalUnits > 0 &&
    completedLessonsCount >= requiredLessons.length &&
    completedActivitiesCount >= requiredActivities.length &&
    passedAssessmentsCount >= phaseAssessments.length &&
    approvedLessonAssignmentsCount >= phaseRequiredAssignments.length &&
    approvedChallengesCount >= phaseChallenges.length;

  return {
    phaseId: phase?.id || null,
    totalLessons: orderedLessons.length,
    requiredLessonsCount: requiredLessons.length,
    completedLessonsCount,
    totalActivities: orderedActivities.length,
    requiredActivitiesCount: requiredActivities.length,
    completedActivitiesCount,
    assessmentsCount: phaseAssessments.length,
    passedAssessmentsCount,
    requiredLessonAssignmentsCount: phaseRequiredAssignments.length,
    approvedLessonAssignmentsCount,
    challengesCount: phaseChallenges.length,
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
}) {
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
    });
    phaseProgressById[p.id] = pp;
    if (pp.isCompleted) completedPhasesCount += 1;
  });

  const requiredLessons = allLessons.filter((l) => l.isRequired !== false);
  const completedSet = new Set(
    lessonProgress.filter((lp) => lp.completed).map((lp) => lp.lessonId || lp.activityId)
  );
  const doneLessonsCount = requiredLessons.filter((l) => completedSet.has(l.id)).length;

  const allActivities = phases.flatMap((p) =>
    (p.activities || []).slice().sort((a, b) => Number(a.position || 0) - Number(b.position || 0))
  );
  const requiredActivities = allActivities.filter((a) => a.isRequired !== false);
  const completedActSet = new Set(
    activityProgress.filter((ap) => ap.completed).map((ap) => ap.activityId)
  );
  const doneActivitiesCount = requiredActivities.filter((a) => completedActSet.has(a.id)).length;

  const totalLessonMinutes = allLessons.reduce((sum, l) => sum + Number(l.estMinutes || 20), 0);
  const completedLessonMinutes = allLessons
    .filter((l) => completedSet.has(l.id))
    .reduce((sum, l) => {
      const lp = lessonProgress.find((x) => (x.lessonId || x.activityId) === l.id);
      return sum + Number(lp?.minutesSpent || l.estMinutes || 20);
    }, 0);
  const remainingMinutes = Math.max(0, totalLessonMinutes - completedLessonMinutes);

  const passedAssessmentsCount = courseAssessments.filter((q) => {
    const hasPassThreshold =
      q.passPercent !== null && q.passPercent !== undefined && String(q.passPercent).trim() !== '';
    return quizAttempts.some(
      (a) =>
        a.quizId === q.id &&
        a.reviewStatus !== 'pending_review' &&
        (hasPassThreshold ? Boolean(a.passed) : a.passed === true || a.passed === null)
    );
  }).length;

  const submittedChallengesCount = requiredCourseChallenges.filter((c) =>
    submissions.some((s) => s.challengeId === c.id)
  ).length;
  const approvedChallengesCount = requiredCourseChallenges.filter((c) =>
    submissions.some((s) => s.challengeId === c.id && s.status === 'approved')
  ).length;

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
  const approvedLessonAssignmentsCount = requiredCourseAssignments.filter((a) =>
    approvedAssignmentIds.has(a.id)
  ).length;

  const lessonsOk = !rules.requireAllRequiredLessons || doneLessonsCount >= requiredLessons.length;
  const activitiesOk = rules.requireAllActivities === false || doneActivitiesCount >= requiredActivities.length;
  const assessmentsOk = !rules.requireAllAssessments || passedAssessmentsCount >= courseAssessments.length;
  const assignmentsOk = approvedLessonAssignmentsCount >= requiredCourseAssignments.length;
  const challengesSubmittedOk =
    rules.requireChallengeSubmission === false || submittedChallengesCount >= requiredCourseChallenges.length;
  const challengesApprovedOk =
    !rules.requireChallengeApproval || approvedChallengesCount >= requiredCourseChallenges.length;

  const hasContent =
    requiredLessons.length > 0 ||
    requiredActivities.length > 0 ||
    courseAssessments.length > 0 ||
    requiredCourseAssignments.length > 0 ||
    requiredCourseChallenges.length > 0;

  const totalUnits =
    requiredLessons.length +
    requiredActivities.length +
    courseAssessments.length +
    requiredCourseAssignments.length +
    requiredCourseChallenges.length;
  const doneUnits =
    doneLessonsCount +
    doneActivitiesCount +
    passedAssessmentsCount +
    approvedLessonAssignmentsCount +
    approvedChallengesCount;
  const progressPercent = totalUnits > 0 ? Math.min(100, Math.round((doneUnits / totalUnits) * 100)) : 0;

  const instructionalDone = hasContent && lessonsOk && activitiesOk && assessmentsOk && assignmentsOk;
  const practicalApproved =
    requiredCourseChallenges.length > 0 && approvedChallengesCount >= requiredCourseChallenges.length;

  /** @type {import('../types/kord.d.ts').CourseCompletionState} */
  let completionState = 'in_progress';
  if (instructionalDone) {
    if (rules.requireChallengeApproval && requiredCourseChallenges.length > 0) {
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
    totalLessons: allLessons.length,
    requiredLessonsCount: requiredLessons.length,
    completedLessonsCount: doneLessonsCount,
    totalActivities: allActivities.length,
    requiredActivitiesCount: requiredActivities.length,
    completedActivitiesCount: doneActivitiesCount,
    totalPhasesCount: phases.length,
    completedPhasesCount,
    phaseProgressById,
    assessmentsCount: courseAssessments.length,
    passedAssessmentsCount,
    requiredLessonAssignmentsCount: requiredCourseAssignments.length,
    approvedLessonAssignmentsCount,
    challengesCount: requiredCourseChallenges.length,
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
