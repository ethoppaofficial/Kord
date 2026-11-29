import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import { createCurriculumTestDatabase } from './helpers/mockSupabase.mjs';
import { createAuthService } from '../src/lib/repositories/authRepository.js';
import {
  enrollInCourse,
  getCourseEnrollments,
  toggleLessonComplete,
  togglePhaseActivityComplete,
  getLessonProgress,
} from '../src/lib/repositories/progressRepository.js';
import {
  getQuizForLearner,
  getUserAllQuizAttempts,
  startQuizSession,
  submitQuiz,
  adminGradeAttempt,
} from '../src/lib/repositories/quizRepository.js';
import {
  submitChallengeEvidence,
  getUserSubmissions,
  adminReviewSubmission,
} from '../src/lib/repositories/submissionRepository.js';
import { getUserSkills } from '../src/lib/repositories/skillsRepository.js';
import { getCourseBySlug } from '../src/lib/repositories/contentRepository.js';
import { computeCourseProgress } from '../src/lib/progressionEngine.js';
import {
  sanitizeEvidenceFilename,
  validateEvidenceFileContent,
} from '../src/lib/validators.js';

/** @typedef {import('../src/types/kord.d.ts').ActivityProgressEntry} ActivityProgressEntry */
/** @typedef {import('../src/types/kord.d.ts').Challenge} Challenge */
/** @typedef {import('../src/types/kord.d.ts').Course} Course */
/** @typedef {import('../src/types/kord.d.ts').LessonProgressEntry} LessonProgressEntry */
/** @typedef {import('../src/types/kord.d.ts').Submission} Submission */

/** @type {ReturnType<typeof createCurriculumTestDatabase>} */
let db;

/**
 * @param {string} name
 * @param {string} type
 * @param {string | Uint8Array | ArrayBuffer} bytesOrString
 */
function makeMockFile(name, type, bytesOrString) {
  const uint8 =
    typeof bytesOrString === 'string'
      ? new TextEncoder().encode(bytesOrString)
      : bytesOrString instanceof Uint8Array
        ? bytesOrString
        : new Uint8Array(bytesOrString);
  return {
    name,
    type,
    size: uint8.byteLength,
    slice(start = 0, end = uint8.byteLength) {
      const sub = uint8.slice(start, end);
      return {
        async arrayBuffer() {
          return sub.buffer.slice(sub.byteOffset, sub.byteOffset + sub.byteLength);
        },
      };
    },
    async arrayBuffer() {
      return uint8.buffer.slice(uint8.byteOffset, uint8.byteOffset + uint8.byteLength);
    },
  };
}

beforeEach(() => {
  globalThis.localStorage.clear();
  globalThis.sessionStorage.clear();
  db = createCurriculumTestDatabase({ seedCurriculum: true });
});

test('Scenario 1: Learner cannot change their own role to admin', async () => {
  const client = db.createClient();
  const auth = createAuthService({ supabaseClient: client });
  const session = await auth.signUp({
    firstName: 'Ada',
    lastName: 'Lovelace',
    email: 'ada.learner@example.com',
    password: 'password123',
  });
  assert.ok(session);
  assert.equal(session.user.role, 'learner');

  await assert.rejects(
    () => auth.updateOwnProfile({ firstName: 'Ada', fullName: 'Ada Lovelace', role: 'admin' }),
    /roles cannot be modified/i
  );

  const updated = await auth.updateOwnProfile({ firstName: 'Ada', fullName: 'Ada Byron' });
  assert.ok(updated);
  assert.equal(updated.role, 'learner');
  assert.equal(updated.fullName, 'Ada Byron');
  const current = await auth.getCurrentSession();
  assert.ok(current);
  assert.equal(current.user.role, 'learner');
});

test('Scenario 2: Learner private queries filter strictly by userId and block unconfigured clients', async () => {
  const client1 = db.createClient();
  const auth1 = createAuthService({ supabaseClient: client1 });
  const s1 = await auth1.signUp({
    firstName: 'Learner',
    lastName: 'One',
    email: 'learner1@example.com',
    password: 'password123',
  });
  assert.ok(s1);
  const learner1Id = s1.user.id;
  const course = await getCourseBySlug('frontend-development-foundations', { client: client1 });
  assert.ok(course);
  await enrollInCourse(learner1Id, course.id, client1);
  const firstLesson = course.phases?.[0]?.lessons?.[0];
  assert.ok(firstLesson);
  await toggleLessonComplete(learner1Id, course.id, firstLesson.id, firstLesson.estMinutes ?? 0, true, client1);

  const client2 = db.createClient();
  const auth2 = createAuthService({ supabaseClient: client2 });
  const s2 = await auth2.signUp({
    firstName: 'Learner',
    lastName: 'Two',
    email: 'learner2@example.com',
    password: 'password123',
  });
  assert.ok(s2);
  const learner2Id = s2.user.id;

  // Private record getters isolate strictly by userId
  assert.equal((await getCourseEnrollments(learner2Id, client2)).length, 0);
  assert.equal((await getLessonProgress(learner2Id, null, client2)).length, 0);
  assert.equal((await getUserAllQuizAttempts(learner2Id, client2)).length, 0);
  assert.equal((await getUserSubmissions(learner2Id, null, client2)).length, 0);
  assert.equal((await getUserSkills(learner2Id, client2)).length, 0);

  // Repositories fail closed when unconfigured (null client)
  await assert.rejects(() => enrollInCourse(learner1Id, course.id, null), /Supabase configuration is required/i);
  await assert.rejects(() => toggleLessonComplete(learner1Id, course.id, firstLesson.id, 25, false, null), /Supabase configuration is required/i);
  await assert.rejects(() => getUserSkills(learner1Id, null), /Supabase configuration is required/i);
});

test('Scenario 3: Learner cannot award themselves invalid or unenrolled skill progression', async () => {
  const client = db.createClient();
  const auth = createAuthService({ supabaseClient: client });
  const session = await auth.signUp({
    firstName: 'Nia',
    lastName: 'Mensah',
    email: 'nia@example.com',
    password: 'password123',
  });
  assert.ok(session);
  const userId = session.user.id;
  const course = await getCourseBySlug('frontend-development-foundations', { client });
  assert.ok(course);
  const firstLesson = course.phases?.[0]?.lessons?.[0];
  assert.ok(firstLesson);

  await assert.rejects(
    () => toggleLessonComplete(userId, course.id, firstLesson.id, 25, true, client),
    /Active course enrollment required/i
  );

  db.tables.courses.push({
    id: 'course-draft-secret',
    skill_id: course.skillId,
    slug: 'draft-secret-course',
    title: 'Draft Course',
    publication_status: 'draft',
  });
  await assert.rejects(
    () => enrollInCourse(userId, 'course-draft-secret', client),
    /not available for enrollment/i
  );

  assert.equal((await getUserSkills(userId, client)).length, 0);
});

test('Scenario 4: Learner cannot approve their own or any practical submission', async () => {
  const client = db.createClient();
  const auth = createAuthService({ supabaseClient: client });
  const learnerSession = await auth.signUp({
    firstName: 'Sam',
    lastName: 'Okafor',
    email: 'sam@example.com',
    password: 'password123',
  });
  const course = await getCourseBySlug('frontend-development-foundations', { client });
  assert.ok(learnerSession && course);
  await enrollInCourse(learnerSession.user.id, course.id, client);
  const challenge = course.challenges?.[0];
  assert.ok(challenge);

  const sub = await submitChallengeEvidence(
    {
      userId: learnerSession.user.id,
      challengeId: challenge.id,
      courseId: course.id,
      evidenceUrl: 'https://example.com/portfolio',
      explanation: 'Deployed a semantic responsive business website with keyboard navigation.',
      rubricMax: challenge.maxScore,
      challenge,
    },
    client
  );

  const maxRubricScores = Object.fromEntries((challenge.rubric || []).map((r) => [r.id, r.maxPoints]));
  await assert.rejects(
    () =>
      adminReviewSubmission(
        {
          submissionId: sub.id,
          reviewerId: learnerSession.user.id,
          status: 'approved',
          rubricScores: maxRubricScores,
          rubricTotal: challenge.maxScore,
          rubricMax: challenge.maxScore,
          feedback: 'Self-approval attempt',
        },
        client
      ),
    /Administrator authorization required/i
  );
});

test('Scenario 5 & 6: Learner cannot access answer keys early or manipulate quiz scores', async () => {
  const client = db.createClient();
  const auth = createAuthService({ supabaseClient: client });
  const learner = await auth.signUp({
    firstName: 'Tunde',
    lastName: 'Bakare',
    email: 'tunde@example.com',
    password: 'password123',
  });
  const course = await getCourseBySlug('frontend-development-foundations', { client });
  assert.ok(learner && course);
  const quizMeta = db.tables.quizzes.find((q) => q.course_id === course.id);
  assert.ok(quizMeta);

  // Unpublished course quiz is hidden from learners
  db.tables.courses.push({
    id: 'course-draft-quiz-parent',
    skill_id: course.skillId,
    slug: 'draft-quiz-parent',
    title: 'Draft Quiz Parent',
    publication_status: 'draft',
  });
  db.tables.quizzes.push({
    id: 'quiz-draft-hidden',
    skill_id: course.skillId,
    course_id: 'course-draft-quiz-parent',
    quiz_type: 'phase',
    title: 'Hidden Draft Quiz',
    pass_percent: 70,
  });
  assert.equal(await getQuizForLearner('quiz-draft-hidden', { client }), null);

  // Un-enrolled learner cannot submit course quiz
  await assert.rejects(
    () => submitQuiz(learner.user.id, quizMeta.id, {}, 'unenrolled-attempt', client),
    { message: /Active course enrollment required/i }
  );

  // Enrolled learner receives sanitized questions WITHOUT answer keys or explanations
  await enrollInCourse(learner.user.id, course.id, client);
  const enrolledView = await getQuizForLearner(quizMeta.id, { userId: learner.user.id, client });
  assert.ok(enrolledView);
  assert.ok(enrolledView.questions.length > 0);
  for (const q of enrolledView.questions) {
    const qRec = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (q));
    assert.equal(qRec.correctIndex, undefined);
    assert.equal(qRec.answerConfig, undefined);
    assert.equal(qRec.explanation, undefined);
    assert.equal(qRec.correct_index, undefined);
    assert.equal(qRec.answer_config, undefined);
  }

  // Tampering extra client-supplied score fields does NOT override server grading
  /** @type {Record<string, unknown>} */
  const wrongAnswers = {};
  for (const q of enrolledView.questions) {
    const keyRow = db.tables.questions.find((x) => x.id === q.id);
    const wrongIdx = keyRow?.correct_index === 0 ? 1 : 0;
    wrongAnswers[q.id] = wrongIdx;
  }
  wrongAnswers.__overrideScore = 999;
  wrongAnswers.__passed = true;

  quizMeta.max_attempts = 3;
  await startQuizSession(learner.user.id, quizMeta.id, { client });
  const failedRes = await submitQuiz(learner.user.id, quizMeta.id, wrongAnswers, 'attempt-fail-1', client);
  assert.equal(failedRes.passed, false);
  assert.equal(failedRes.solutionsReleased, false);
  for (const r of failedRes.results) {
    assert.equal(r.correctIndex, null);
    assert.equal(r.explanation, null);
    assert.deepEqual(r.answerConfig, {});
  }
  await assert.rejects(
    () =>
      adminGradeAttempt(
        {
          attemptId: failedRes.attemptId,
          reviewerId: learner.user.id,
          manualScores: {},
          feedback: 'Unauthorized learner self-grading attempt',
        },
        client
      ),
    /Administrator authorization required/i
  );

  // Pass attempt: unlocks solutions & awards at most 'practising'
  /** @type {Record<string, unknown>} */
  const rightAnswers = {};
  for (const q of enrolledView.questions) {
    const keyRow = db.tables.questions.find((x) => x.id === q.id);
    assert.ok(keyRow);
    const cfg = keyRow.answer_config || {};
    if (q.questionType === 'multiple_select') rightAnswers[q.id] = cfg.correctIndices;
    else if (q.questionType === 'fill_blank') rightAnswers[q.id] = cfg.acceptedAnswers?.[0];
    else if (q.questionType === 'ordering') rightAnswers[q.id] = cfg.correctOrder;
    else rightAnswers[q.id] = keyRow.correct_index;
  }
  await startQuizSession(learner.user.id, quizMeta.id, { client });
  const passedRes = await submitQuiz(learner.user.id, quizMeta.id, rightAnswers, 'attempt-pass-2', client);
  assert.equal(passedRes.passed, true);
  assert.equal(passedRes.solutionsReleased, true);
  assert.ok(passedRes.results.some((/** @type {{ explanation: string | null }} */ r) => r.explanation !== null));

  const skillsAfterQuiz = await getUserSkills(learner.user.id, client);
  const courseSkillRecord = skillsAfterQuiz.find((us) => us.skillId === course.skillId);
  assert.equal(courseSkillRecord?.level, 'practising');
});

test('Scenario 7 & 8: Course remains awaiting practical assessment until admin approves capstone, unlocking verified status', async () => {
  const adminSpec = db.seedUser({
    id: 'admin-sec-1',
    email: 'admin@test.local',
    password: 'admin-password',
    firstName: 'Admin',
    lastName: 'User',
    fullName: 'Admin User',
    role: 'admin',
  });

  const client = db.createClient();
  const auth = createAuthService({ supabaseClient: client });
  const learner = await auth.signUp({
    firstName: 'Kofi',
    lastName: 'Annan',
    email: 'kofi@example.com',
    password: 'password123',
  });
  const course = await getCourseBySlug('frontend-development-foundations', { client });
  assert.ok(learner && course);
  await enrollInCourse(learner.user.id, course.id, client);

  for (const phase of course.phases || []) {
    for (const lesson of phase.lessons || []) {
      await toggleLessonComplete(learner.user.id, course.id, lesson.id, lesson.estMinutes ?? 0, true, client);
    }
    for (const act of phase.activities || []) {
      await togglePhaseActivityComplete(learner.user.id, course.id, act.id, act.estMinutes ?? 0, true, undefined, client);
    }
  }

  const courseQuizzes = db.tables.quizzes.filter((q) => q.course_id === course.id);
  for (const qz of courseQuizzes) {
    /** @type {Record<string, unknown>} */
    const ans = {};
    const qList = db.tables.questions.filter((q) => q.quiz_id === qz.id);
    for (const q of qList) {
      const cfg = q.answer_config || {};
      if (q.question_type === 'multiple_select') ans[q.id] = cfg.correctIndices;
      else if (q.question_type === 'fill_blank') ans[q.id] = cfg.acceptedAnswers?.[0];
      else if (q.question_type === 'ordering') ans[q.id] = cfg.correctOrder;
      else ans[q.id] = q.correct_index;
    }
    await startQuizSession(learner.user.id, qz.id, { client });
    await submitQuiz(learner.user.id, qz.id, ans, `pass-${qz.id}`, client);
  }

  let enrollment = (await getCourseEnrollments(learner.user.id, client)).find((e) => e.courseId === course.id);
  assert.ok(enrollment);
  assert.equal(enrollment.completionState, 'awaiting_practical_assessment');
  assert.equal(enrollment.status, 'active');

  let skillState = (await getUserSkills(learner.user.id, client)).find((us) => us.skillId === course.skillId);
  assert.ok(skillState);
  assert.equal(skillState.level, 'practising');

  const challenge = course.challenges?.[0];
  assert.ok(challenge);
  const sub = await submitChallengeEvidence(
    {
      userId: learner.user.id,
      challengeId: challenge.id,
      courseId: course.id,
      evidenceUrl: 'https://kofi-frontend.example.com',
      repoUrl: 'https://github.com/kofi/frontend-capstone',
      explanation: 'Built accessible responsive portfolio site using semantic HTML5, Flexbox, Grid, and vanilla JS.',
      rubricMax: challenge.maxScore,
      challenge,
    },
    client
  );

  // Switch to admin account and verify passing-score rule + full approval flow
  await auth.signIn({ email: adminSpec.authUser.email, password: adminSpec.authUser.password });

  const zeroScores = Object.fromEntries((challenge.rubric || []).map((r) => [r.id, 0]));
  await assert.rejects(
    () =>
      adminReviewSubmission(
        {
          submissionId: sub.id,
          reviewerId: adminSpec.authUser.id,
          status: 'approved',
          rubricScores: zeroScores,
          rubricTotal: 0,
          rubricMax: challenge.maxScore,
          feedback: 'Needs work',
        },
        client
      ),
    /meet or exceed the passing score/i
  );

  const fullScores = Object.fromEntries((challenge.rubric || []).map((r) => [r.id, r.maxPoints]));
  const totalPts = Object.values(fullScores).reduce((a, b) => a + b, 0);
  await adminReviewSubmission(
    {
      submissionId: sub.id,
      reviewerId: adminSpec.authUser.id,
      status: 'approved',
      rubricScores: fullScores,
      rubricTotal: totalPts,
      rubricMax: totalPts,
      feedback: 'Excellent responsive implementation and accessibility contrast checks.',
    },
    client
  );

  enrollment = (await getCourseEnrollments(learner.user.id, client)).find((e) => e.courseId === course.id);
  assert.ok(enrollment);
  assert.equal(enrollment.completionState, 'completed_verified');
  assert.equal(enrollment.status, 'completed');

  skillState = (await getUserSkills(learner.user.id, client)).find((us) => us.skillId === course.skillId);
  assert.ok(skillState);
  assert.equal(skillState.level, 'verified');
});

test('Scenario 9: Required vs optional lessons, activities, and challenges handling', () => {
  const mockCourse = /** @type {Course} */ (/** @type {unknown} */ ({
    id: 'c-opt-test',
    phases: [
      {
        id: 'p1',
        position: 1,
        publicationStatus: 'published',
        lessons: [
          { id: 'l-req', position: 1, isRequired: true, publicationStatus: 'published', estMinutes: 20 },
          { id: 'l-opt', position: 2, isRequired: false, publicationStatus: 'published', estMinutes: 15 },
          { id: 'l-draft', position: 3, isRequired: true, publicationStatus: 'draft', estMinutes: 30 },
        ],
        activities: [
          { id: 'a-req', position: 1, isRequired: true, estMinutes: 20 },
          { id: 'a-opt', position: 2, isRequired: false, estMinutes: 10 },
        ],
      },
    ],
    completionRules: {
      requireAllRequiredLessons: true,
      requireAllActivities: true,
      requireAllAssessments: true,
      requireChallengeSubmission: true,
      requireChallengeApproval: true,
    },
  }));

  const mockChallenges = /** @type {Challenge[]} */ (/** @type {unknown} */ ([
    { id: 'ch-req', courseId: 'c-opt-test', phaseId: 'p1', isRequired: true },
    { id: 'ch-opt', courseId: 'c-opt-test', phaseId: 'p1', isRequired: false },
  ]));

  const completeRequiredOnly = computeCourseProgress({
    course: mockCourse,
    lessonProgress: [/** @type {LessonProgressEntry} */ ({ lessonId: 'l-req', completed: true, minutesSpent: 20 })],
    activityProgress: [/** @type {ActivityProgressEntry} */ ({ activityId: 'a-req', completed: true })],
    assessments: [],
    quizAttempts: [],
    challenges: mockChallenges,
    submissions: [/** @type {Submission} */ ({ challengeId: 'ch-req', status: 'approved' })],
  });
  assert.equal(completeRequiredOnly.completionState, 'completed_verified');
  assert.equal(completeRequiredOnly.isCompleted, true);
  assert.equal(completeRequiredOnly.requiredLessonsCount, 1);

  const incompleteRequired = computeCourseProgress({
    course: mockCourse,
    lessonProgress: [/** @type {LessonProgressEntry} */ ({ lessonId: 'l-opt', completed: true, minutesSpent: 15 })],
    activityProgress: [/** @type {ActivityProgressEntry} */ ({ activityId: 'a-opt', completed: true })],
    assessments: [],
    quizAttempts: [],
    challenges: mockChallenges,
    submissions: [/** @type {Submission} */ ({ challengeId: 'ch-opt', status: 'approved' })],
  });
  assert.equal(incompleteRequired.completionState, 'in_progress');
  assert.equal(incompleteRequired.isCompleted, false);
});

test('Scenario 10: Storage filename sanitization and magic-byte content inspection', async () => {
  assert.equal(sanitizeEvidenceFilename('../../evil/My Report (v2).PDF'), 'my-report-v2.pdf');

  const validPdf = makeMockFile('project.pdf', 'application/pdf', '%PDF-1.7\n%...');
  assert.equal(await validateEvidenceFileContent(validPdf), null);

  const spoofedPdf = makeMockFile('payload.pdf', 'application/pdf', 'MZ\x90\x00<html><script>alert(1)</script>');
  const pdfErr = await validateEvidenceFileContent(spoofedPdf);
  assert.ok(pdfErr);
  assert.match(pdfErr, /PDF/i);

  const svgFile = makeMockFile('badge.svg', 'image/svg+xml', '<svg onload="alert(1)"></svg>');
  const svgErr = await validateEvidenceFileContent(svgFile);
  assert.ok(svgErr);
  assert.match(svgErr, /not allowed/i);

  const scriptTxt = makeMockFile('notes.txt', 'text/plain', 'Hello <script>fetch("http://evil")</script>');
  const txtErr = await validateEvidenceFileContent(scriptTxt);
  assert.ok(txtErr);
  assert.match(txtErr, /script/i);

  const bigChallenge = { maxFileSizeMb: 1 };
  const twoMbMock = {
    name: 'archive.zip',
    type: 'application/zip',
    size: 2 * 1024 * 1024,
    slice() {
      return { async arrayBuffer() { return new Uint8Array([0x50, 0x4b, 0x03, 0x04]).buffer; } };
    },
  };
  const bigErr = await validateEvidenceFileContent(twoMbMock, bigChallenge);
  assert.ok(bigErr);
  assert.match(bigErr, /exceeds the 1 MB/i);
});
