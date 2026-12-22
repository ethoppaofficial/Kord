import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { normalizeCourseContentCounts } from '../src/lib/repositories/contentRepository.js';
import { computeCourseProgress, computePhaseProgress } from '../src/lib/progressionEngine.js';

const read = (/** @type {string} */ rel) =>
  readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

// SEC-03: counts-only RPC shape tolerance (object, row array, per-phase).
test('SEC-03 normalizeCourseContentCounts accepts contract shapes', () => {
  assert.deepEqual(
    normalizeCourseContentCounts({
      phases: 7,
      lessons: 14,
      assignments: 14,
      quizzes: 22,
      challenges: 8,
    }),
    {
      phases: 7,
      lessons: 14,
      assignments: 14,
      quizzes: 22,
      challenges: 8,
      activities: null,
      perPhase: {},
    }
  );

  const snake = normalizeCourseContentCounts([
    { phase_count: 2, lesson_count: 4, assignment_count: 4, quiz_count: 6, challenge_count: 2 },
  ]);
  assert.equal(snake?.lessons, 4);
  assert.equal(snake?.quizzes, 6);

  const perPhase = normalizeCourseContentCounts({
    phases: 2,
    lessons: 4,
    assignments: 4,
    quizzes: 6,
    challenges: 2,
    phase_counts: [
      { phase_id: 'p1', lessons: 2, assignments: 2, quizzes: 3, challenges: 1 },
      { phase_id: 'p2', lessons: 2, assignments: 2, quizzes: 3, challenges: 1 },
    ],
  });
  assert.equal(perPhase?.perPhase?.p1.lessons, 2);
  assert.equal(perPhase?.perPhase?.p2.challenges, 1);

  const rowsOnly = normalizeCourseContentCounts([
    { phase_id: 'p1', lessons: 2, assignments: 2, quizzes: 3, challenges: 1 },
    { phase_id: 'p2', lessons: 3, assignments: 3, quizzes: 4, challenges: 1 },
  ]);
  assert.equal(rowsOnly?.lessons, 5);
  assert.equal(rowsOnly?.phases, 2);

  assert.equal(normalizeCourseContentCounts(null), null);
  assert.equal(normalizeCourseContentCounts([]), null);
  assert.equal(normalizeCourseContentCounts({}), null);
});

// SEC-03: unlocked subset must never read as complete; denominators are counts.
test('SEC-03 computeCourseProgress uses counts denominators', () => {
  const course = /** @type {any} */ ({
    id: 'c1',
    slug: 'c1',
    title: 'Course',
    skillId: 's1',
    description: 'desc',
    phases: [
      {
        id: 'p1',
        position: 1,
        title: 'Phase 1',
        publicationStatus: 'published',
        lessons: [
          { id: 'l1', position: 1, title: 'Lesson 1', publicationStatus: 'published', isRequired: true },
        ],
        activities: [],
      },
    ],
    contentCounts: {
      phases: 7,
      lessons: 14,
      assignments: 14,
      quizzes: 22,
      challenges: 8,
      activities: null,
      perPhase: { p1: { phaseId: 'p1', lessons: 2, assignments: 2, quizzes: 3, challenges: 1 } },
    },
  });

  const progress = computeCourseProgress({
    course,
    lessonProgress: /** @type {any} */ ([{ userId: 'u1', courseId: 'c1', lessonId: 'l1', completed: true }]),
    assessments: [],
    quizAttempts: /** @type {any} */ ([{ userId: 'u1', quizId: 'q1', courseId: 'c1', passed: true }]),
    challenges: [],
    submissions: [],
    lessonAssignments: [],
    lessonAssignmentSubmissions: /** @type {any} */ ([
      { assignmentId: 'a1', status: 'approved' },
    ]),
  });

  assert.equal(progress.totalLessons, 14);
  assert.equal(progress.requiredLessonsCount, 14);
  assert.equal(progress.completedLessonsCount, 1);
  assert.equal(progress.assessmentsCount, 22);
  assert.equal(progress.passedAssessmentsCount, 1);
  assert.equal(progress.requiredLessonAssignmentsCount, 14);
  assert.equal(progress.approvedLessonAssignmentsCount, 1);
  assert.equal(progress.challengesCount, 8);
  assert.equal(progress.totalPhasesCount, 7);
  assert.equal(progress.isCompleted, false);
  assert.ok(progress.progressPercent < 20);
  // Per-phase denominator also comes from counts, not the one visible lesson.
  assert.equal(progress.phaseProgressById.p1.totalLessons, 2);
  assert.equal(progress.phaseProgressById.p1.isCompleted, false);
});

test('SEC-03 computePhaseProgress locked phase is not complete or empty', () => {
  const phase = /** @type {any} */ ({
    id: 'p9',
    position: 9,
    title: 'Later phase',
    publicationStatus: 'published',
    lessons: [],
    activities: [],
    contentCounts: { phaseId: 'p9', lessons: 2, assignments: 2, quizzes: 3, challenges: 1 },
  });
  const pp = computePhaseProgress({ phase });
  assert.equal(pp.totalLessons, 2);
  assert.equal(pp.requiredLessonsCount, 2);
  assert.equal(pp.assessmentsCount, 3);
  assert.equal(pp.challengesCount, 1);
  assert.equal(pp.isCompleted, false);
  assert.equal(pp.progressPercent, 0);
});

// SEC-03 static guards: catalogue metadata-only, no gated scans, no learner
// course_versions, enrolment/paused + canAccess ordering, locked prompts.
test('SEC-03 frontend gating invariants in source', () => {
  const contentRepo = read('src/lib/repositories/contentRepository.js');
  assert.ok(!contentRepo.includes('course_versions(*)'), 'no course_versions embed');
  assert.ok(contentRepo.includes("client.rpc('course_content_counts'"));
  assert.ok(contentRepo.includes('phases(id, course_id, position, title'));

  for (const page of [
    'src/pages/learner/ExplorePage.js',
    'src/pages/learner/MySkillsPage.js',
    'src/pages/learner/SkillDetailPage.js',
  ]) {
    const src = read(page);
    assert.ok(!src.includes('listAllQuizzes'), `${page} must not scan all quizzes`);
    assert.ok(!src.includes('listAllChallenges'), `${page} must not scan all challenges`);
  }

  const opportunities = read('src/lib/repositories/opportunityRepository.js');
  assert.ok(!opportunities.includes("from('quizzes')"));
  assert.ok(!opportunities.includes("from('challenges')"));

  const navigation = read('src/lib/courseNavigation.js');
  assert.ok(navigation.includes('enrollment_paused'));
  const canAccessIdx = navigation.indexOf('canAccessLesson(lessonId');
  const invalidIdx = navigation.indexOf("'invalid_lesson'", canAccessIdx);
  assert.ok(canAccessIdx > -1 && invalidIdx > canAccessIdx, 'canAccess before invalid_lesson');
  const pausedIdx = navigation.indexOf("enrollment?.status === 'paused'");
  const assignmentsIdx = navigation.indexOf('getCourseLessonAssignments(allLessonIds');
  assert.ok(pausedIdx > -1 && pausedIdx < assignmentsIdx, 'paused guard before content fetch');

  const quizPage = read('src/pages/learner/QuizPage.js');
  assert.ok(quizPage.includes('Enroll to unlock this assessment'));
  assert.ok(quizPage.includes('Assessment locked'));
  const challengePage = read('src/pages/learner/ChallengePage.js');
  assert.ok(challengePage.includes('Enroll to unlock this challenge'));
  assert.ok(challengePage.includes('Challenge locked'));

  const drawer = read('src/components/CourseOutlineDrawer.js');
  assert.ok(drawer.includes('lockedLessonCount'));
  const phasePage = read('src/pages/learner/CoursePhasePage.js');
  assert.ok(phasePage.includes('lockedLessonCount'));
  const common = read('src/components/Common.js');
  assert.ok(common.includes('Lessons unlock on enrolment'));
});
