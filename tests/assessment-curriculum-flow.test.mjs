import test from 'node:test';
import assert from 'node:assert/strict';

import { createFlagshipCurriculumSeed } from '../src/lib/curriculum/flagshipCoursesSeed.js';
import {
  computeAssessmentDurationSeconds,
  formatTimerSeconds,
  gradeAssessmentAttempt,
  resolveAssessmentBankReadiness,
  selectAttemptQuestions,
  shuffleQuestionOptions,
} from '../src/lib/assessmentEngine.js';
import {
  adminUpsertAssessment,
  adminUpsertQuestion,
  getQuizForLearner,
  saveQuizDraftAnswers,
  startQuizSession,
  submitQuiz,
} from '../src/lib/repositories/quizRepository.js';
import { enrollInCourse } from '../src/lib/repositories/progressRepository.js';
import { renderCourseDetailsPage } from '../src/pages/learner/CourseDetailsPage.js';
import { renderCoursePhasePage } from '../src/pages/learner/CoursePhasePage.js';
import { renderCourseLessonPage } from '../src/pages/learner/CourseLessonPage.js';
import { renderQuizPage } from '../src/pages/learner/QuizPage.js';
import { createCurriculumTestDatabase } from './helpers/mockSupabase.mjs';

/** @param {string | undefined | null} text */
function normalizePrompt(text) {
  return String(text || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

test('Seeded curriculum gives every lesson a varied 20-40q Lesson Assessment and every course a distinct 50q Final Course Assessment', () => {
  const seed = createFlagshipCurriculumSeed();
  assert.ok(seed.courses.length > 0, 'Seed must contain courses');

  const distinctLessonCounts = new Set();

  for (const course of seed.courses) {
    const courseQuizzes = seed.quizzes.filter((q) => q.courseId === course.id);
    const courseLessons = (course.phases || []).flatMap((p) => p.lessons || []);
    assert.ok(courseLessons.length > 0, `Course ${course.slug} must have lessons`);

    /** @type {Set<string>} */
    const lessonPromptSet = new Set();

    for (const lesson of courseLessons) {
      const lessonQuiz = courseQuizzes.find(
        (q) => q.quizType === 'knowledge_check' && q.lessonId === lesson.id
      );
      assert.ok(
        lessonQuiz,
        `Lesson "${lesson.title}" in "${course.slug}" must have a knowledge_check Lesson Assessment`
      );
      const qCount = Number(lessonQuiz.questionCount || 0);
      assert.ok(
        qCount >= 20 && qCount <= 40,
        `Lesson "${lesson.title}" questionCount (${qCount}) must be between 20 and 40`
      );
      distinctLessonCounts.add(qCount);
      assert.equal(lessonQuiz.secondsPerQuestion, 20);

      const publishedBank = (lessonQuiz.questions || []).filter(
        (q) => (q.publicationStatus || 'published') === 'published'
      );
      assert.ok(
        publishedBank.length >= qCount + 8,
        `Lesson "${lesson.title}" bank (${publishedBank.length}) must include at least +8 buffer over ${qCount}`
      );

      for (const q of publishedBank) {
        lessonPromptSet.add(normalizePrompt(q.prompt));
      }
    }

    const finalExam = courseQuizzes.find(
      (q) => q.quizType === 'course_exam' && q.phaseId === null && q.lessonId === null
    );
    assert.ok(
      finalExam,
      `Course "${course.slug}" must have a Final Course Assessment with phaseId=null and lessonId=null`
    );
    assert.equal(finalExam.questionCount, 50);
    assert.equal(finalExam.secondsPerQuestion, 20);

    const finalBank = (finalExam.questions || []).filter(
      (q) => (q.publicationStatus || 'published') === 'published'
    );
    assert.ok(
      finalBank.length >= 64,
      `Course "${course.slug}" Final Course Assessment bank (${finalBank.length}) must have >= 64 published questions`
    );

    const finalPrompts = new Set();
    for (const fq of finalBank) {
      const norm = normalizePrompt(fq.prompt);
      assert.ok(norm.length > 0);
      assert.ok(!finalPrompts.has(norm), `Duplicate prompt found inside final exam for ${course.slug}`);
      finalPrompts.add(norm);
      assert.ok(
        !lessonPromptSet.has(norm),
        `Final exam for "${course.slug}" must not copy lesson question "${fq.prompt}"`
      );
    }
  }

  assert.ok(
    distinctLessonCounts.size >= 3,
    `Lesson Assessment counts should scale dynamically across lessons, got ${Array.from(distinctLessonCounts).join(', ')}`
  );
});

test('Random repeat-minimizing draw, option shuffling canonical unmapping, grading breakdown, and publish guard', () => {
  const bank = Array.from({ length: 12 }, (_, idx) => ({
    id: `q-${idx + 1}`,
    position: idx + 1,
    questionType: 'multiple_choice',
    difficulty: 'medium',
    marks: 2,
    prompt: `Question prompt ${idx + 1}`,
    options: ['Alpha', 'Beta', 'Gamma', 'Delta'],
    publicationStatus: 'published',
  }));

  const priorSeen = new Set(['q-1', 'q-2', 'q-3', 'q-4', 'q-5', 'q-6']);
  const selected = selectAttemptQuestions({
    publishedQuestions: bank,
    targetCount: 6,
    priorAttemptQuestionIds: priorSeen,
  });
  assert.equal(selected.length, 6);
  const selectedIds = new Set(selected.map((q) => q.id));
  assert.equal(selectedIds.size, 6);
  for (const id of selectedIds) {
    assert.ok(!priorSeen.has(id), 'Unseen buffer questions should be prioritized before repeating seen IDs');
  }

  assert.throws(
    () => selectAttemptQuestions({ publishedQuestions: bank.slice(0, 4), targetCount: 6 }),
    /fewer than the required 6/
  );

  const shuffled = shuffleQuestionOptions(bank[0]);
  assert.equal(shuffled.optionOrder.length, 4);
  const canonicalCorrectIndex = 2; // 'Gamma'
  const displayIndexForCanonical2 = shuffled.optionOrder.indexOf(canonicalCorrectIndex);
  assert.equal(shuffled.options[displayIndexForCanonical2], 'Gamma');

  // Practice assessment with passPercent: null -> passed remains null while tracking counts
  const graded = gradeAssessmentAttempt({
    quiz: {
      id: 'quiz-opt',
      skillId: 'skill-1',
      title: 'Practice Check',
      passPercent: null,
      requiresManualReview: false,
    },
    questions: [bank[0], bank[1], bank[2]],
    answerKeysByQuestionId: {
      'q-1': { correctIndex: 2, explanation: 'Gamma is correct.' },
      'q-2': { correctIndex: 1, explanation: 'Beta is correct.' },
      'q-3': { correctIndex: 0, explanation: 'Alpha is correct.' },
    },
    answersMap: {
      'q-1': displayIndexForCanonical2,
      'q-2': 0, // wrong answer
      // q-3 left unanswered
    },
    optionOrders: {
      'q-1': shuffled.optionOrder,
    },
  });

  assert.equal(graded.correctCount, 1);
  assert.equal(graded.incorrectCount, 1);
  assert.equal(graded.unansweredCount, 1);
  assert.equal(graded.score, 2);
  assert.equal(graded.total, 6);
  assert.equal(graded.percentage, 33);
  assert.equal(graded.passed, null);

  const readinessBlocked = resolveAssessmentBankReadiness(
    {
      id: 'ex-1',
      skillId: 's1',
      title: 'Final Exam',
      quizType: 'course_exam',
      questionCount: 50,
    },
    bank
  );
  assert.equal(readinessBlocked.canPublish, false);
  assert.equal(readinessBlocked.shortfall, 38);
  assert.equal(readinessBlocked.meetsPolicyCount, true);
});

test('Dedicated assessment navigation, answer isolation, publish readiness guard, draft save, timeout auto-submit, and session lock work end-to-end', async () => {
  const db = createCurriculumTestDatabase();
  const adminSeed = db.seedUser({
    email: 'assess.admin@example.com',
    firstName: 'Ada',
    fullName: 'Ada Admin',
    role: 'admin',
  });
  const learnerSeed = db.seedUser({
    email: 'assess.learner@example.com',
    firstName: 'Kofi',
    fullName: 'Kofi Learner',
    role: 'learner',
  });

  const adminClient = db.createClient({ initialUserEmail: adminSeed.profile.email });
  const learnerClient = db.createClient({ initialUserEmail: learnerSeed.profile.email });

  const sampleCourse = db.tables.courses.find((c) => c.slug === 'frontend-development-foundations');
  assert.ok(sampleCourse);
  const samplePhase = db.tables.phases
    .filter((p) => p.course_id === sampleCourse.id)
    .sort((a, b) => a.position - b.position)[0];
  assert.ok(samplePhase);
  const sampleLesson = db.tables.lessons
    .filter((l) => l.phase_id === samplePhase.id)
    .sort((a, b) => a.position - b.position)[0];
  assert.ok(sampleLesson);
  const lessonQuizRow = db.tables.quizzes.find(
    (q) => q.course_id === sampleCourse.id && q.lesson_id === sampleLesson.id && q.quiz_type === 'knowledge_check'
  );
  const finalQuizRow = db.tables.quizzes.find(
    (q) => q.course_id === sampleCourse.id && q.quiz_type === 'course_exam' && !q.phase_id && !q.lesson_id
  );
  assert.ok(lessonQuizRow && finalQuizRow);

  await enrollInCourse(learnerSeed.authUser.id, sampleCourse.id, learnerClient);

  /** @param {Record<string, unknown>} opts @returns {import('../src/types/kord.d.ts').RouteContext} */
  const makeCtx = (opts) => ({
    params: {},
    currentPath: '/',
    session: {
      user: /** @type {any} */ ({
        id: learnerSeed.authUser.id,
        email: learnerSeed.profile.email,
        firstName: 'Kofi',
        fullName: 'Kofi Learner',
        role: 'learner',
      }),
    },
    auth: /** @type {any} */ ({}),
    recoveryState: null,
    oauthCallbackState: null,
    signOut: async () => {},
    navigate: async () => {},
    rerender: async () => {},
    supabaseClient: learnerClient,
    ...opts,
  });

  // 1. Course page displays 50q Final Course Assessment with 16:40 timer CTA
  const courseView = await renderCourseDetailsPage(
    makeCtx({
      params: { slug: sampleCourse.slug },
      currentPath: `/courses/${sampleCourse.slug}`,
    })
  );
  assert.match(courseView.html, /50 questions/);
  assert.match(courseView.html, /16:40 timer/);
  assert.match(
    courseView.html,
    new RegExp(`/courses/${sampleCourse.slug}/assessments/${finalQuizRow.id}`)
  );

  // 2. Phase page shows Lesson Assessment links and exact MM:SS timer
  const expectedLessonTimer = formatTimerSeconds(
    computeAssessmentDurationSeconds(lessonQuizRow.question_count, lessonQuizRow.seconds_per_question)
  );
  const phaseView = await renderCoursePhasePage(
    makeCtx({
      params: { slug: sampleCourse.slug, phaseId: samplePhase.id },
      currentPath: `/courses/${sampleCourse.slug}/phases/${samplePhase.id}`,
    })
  );
  assert.match(phaseView.html, new RegExp(`${lessonQuizRow.question_count}q assessment \\(${expectedLessonTimer}\\)`));
  assert.match(
    phaseView.html,
    new RegExp(`/courses/${sampleCourse.slug}/assessments/${lessonQuizRow.id}`)
  );

  // 3. Lesson page links cleanly to dedicated assessment page with NO inline quiz form
  const lessonView = await renderCourseLessonPage(
    makeCtx({
      params: { slug: sampleCourse.slug, phaseId: samplePhase.id, lessonId: sampleLesson.id },
      currentPath: `/courses/${sampleCourse.slug}/phases/${samplePhase.id}/lessons/${sampleLesson.id}`,
    })
  );
  assert.match(lessonView.html, /Begin Lesson Assessment/);
  assert.match(
    lessonView.html,
    new RegExp(`/courses/${sampleCourse.slug}/assessments/${lessonQuizRow.id}`)
  );
  assert.ok(!lessonView.html.includes('lesson-assessment-form'));

  // 4. Dedicated QuizPage renders timer, question count, and navigator chips without leaking explanations
  const quizView = await renderQuizPage(
    makeCtx({
      params: { slug: sampleCourse.slug, assessmentId: lessonQuizRow.id },
      currentPath: `/courses/${sampleCourse.slug}/assessments/${lessonQuizRow.id}`,
    })
  );
  assert.match(quizView.html, /Time remaining:/);
  assert.match(quizView.html, new RegExp(`${lessonQuizRow.question_count} questions`));
  assert.match(quizView.html, /data-q-nav="/);
  assert.match(quizView.html, /Submit assessment/);
  assert.ok(!quizView.html.includes('Answer key withheld'));

  // 5. Admin publish guard refuses publishing when bank < questionCount, succeeds as draft
  const draftQuiz = await adminUpsertAssessment(
    {
      skillId: sampleCourse.skill_id,
      courseId: sampleCourse.id,
      quizType: 'knowledge_check',
      title: 'Publish Guard Test Quiz',
      questionCount: 3,
      secondsPerQuestion: 20,
      publicationStatus: 'draft',
    },
    adminClient
  );
  await adminUpsertQuestion(
    {
      quizId: draftQuiz.id,
      prompt: 'Guard Question 1',
      options: ['Correct A', 'Wrong B'],
      correctIndex: 0,
      explanation: 'Expl 1',
      publicationStatus: 'published',
    },
    adminClient
  );
  await assert.rejects(
    () =>
      adminUpsertAssessment(
        {
          id: draftQuiz.id,
          skillId: sampleCourse.skill_id,
          courseId: sampleCourse.id,
          quizType: 'knowledge_check',
          title: 'Publish Guard Test Quiz',
          questionCount: 3,
          publicationStatus: 'published',
        },
        adminClient
      ),
    /Cannot publish assessment: 1 published question\(s\) in bank, but 3 required/
  );

  // Add remaining 3 questions (bank = 4 > target 3) -> publishing succeeds
  for (let i = 2; i <= 4; i++) {
    await adminUpsertQuestion(
      {
        quizId: draftQuiz.id,
        prompt: `Guard Question ${i}`,
        options: ['Correct A', 'Wrong B', 'Wrong C'],
        correctIndex: 0,
        explanation: `Expl ${i}`,
        publicationStatus: 'published',
      },
      adminClient
    );
  }
  const publishedQuiz = await adminUpsertAssessment(
    {
      id: draftQuiz.id,
      skillId: sampleCourse.skill_id,
      courseId: sampleCourse.id,
      quizType: 'knowledge_check',
      title: 'Publish Guard Test Quiz',
      questionCount: 3,
      passPercent: null,
      publicationStatus: 'published',
      shuffleQuestions: true,
    },
    adminClient
  );
  assert.equal(publishedQuiz.publication_status, 'published');

  // 6. Full learner timed session lifecycle: start -> save draft -> resume preserves drafts -> auto_timeout submit -> lock -> forceNew repeat-minimization
  const safeLearnerQuiz = await getQuizForLearner(publishedQuiz.id, { client: learnerClient });
  assert.ok(safeLearnerQuiz);
  assert.equal(/** @type {Record<string, unknown>} */ (safeLearnerQuiz.questions[0]).correctIndex, undefined);

  const session1 = await startQuizSession(learnerSeed.authUser.id, publishedQuiz.id, {
    client: learnerClient,
  });
  assert.ok(session1?.sessionId && Array.isArray(session1.questions));
  assert.equal(session1.questions.length, 3);
  assert.equal(session1.durationSeconds, 60);

  // Pick correct display indices for first 2 questions, leave 3rd unanswered
  /** @type {Record<string, unknown>} */
  const partialDraft = {};
  for (const sq of session1.questions.slice(0, 2)) {
    const optOrder = session1.optionOrders?.[sq.id];
    partialDraft[sq.id] = Array.isArray(optOrder) ? optOrder.indexOf(0) : 0;
  }
  await saveQuizDraftAnswers(session1.sessionId, partialDraft, learnerClient);

  const resumed = await startQuizSession(learnerSeed.authUser.id, publishedQuiz.id, {
    client: learnerClient,
  });
  assert.equal(resumed?.sessionId, session1.sessionId);
  assert.deepEqual(resumed?.draftAnswers, partialDraft);

  const submitted = await submitQuiz(
    learnerSeed.authUser.id,
    publishedQuiz.id,
    partialDraft,
    'flow-timeout-1',
    learnerClient,
    { sessionId: session1.sessionId, submissionMode: 'auto_timeout' }
  );
  assert.equal(submitted.correctCount, 2);
  assert.equal(submitted.incorrectCount, 0);
  assert.equal(submitted.unansweredCount, 1);
  assert.equal(submitted.submissionMode, 'auto_timeout');
  assert.equal(submitted.passed, null);

  // Double-submission on completed session with new idempotency key is rejected
  await assert.rejects(
    () =>
      submitQuiz(
        learnerSeed.authUser.id,
        publishedQuiz.id,
        partialDraft,
        'flow-double-submit-2',
        learnerClient,
        { sessionId: session1.sessionId, submissionMode: 'manual' }
      ),
    /Active assessment session required/i
  );

  // Starting a fresh randomized attempt prioritizes unseen question(s)
  const session2 = await startQuizSession(learnerSeed.authUser.id, publishedQuiz.id, {
    forceNew: true,
    client: learnerClient,
  });
  assert.ok(session2?.sessionId && session2.sessionId !== session1.sessionId);
  const drawnInAttempt2 = new Set(session2.questionOrder || []);
  const unseenFromAttempt1 = safeLearnerQuiz.questions
    .map((q) => q.id)
    .filter((id) => !Object.prototype.hasOwnProperty.call(partialDraft, id));
  for (const unseenId of unseenFromAttempt1) {
    assert.ok(
      drawnInAttempt2.has(unseenId),
      `Unseen question ${unseenId} must be included before repeating prior questions`
    );
  }
});
