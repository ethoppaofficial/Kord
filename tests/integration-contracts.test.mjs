import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import { createCurriculumTestDatabase } from './helpers/mockSupabase.mjs';
import { createAuthService } from '../src/lib/repositories/authRepository.js';
import {
  enrollInCourse,
  getCourseEnrollments,
  toggleLessonComplete,
} from '../src/lib/repositories/progressRepository.js';
import {
  submitQuiz,
  adminGradeAttempt,
  adminDeleteQuestion,
  adminUpsertQuestion,
  adminListPendingAssessmentAttempts,
} from '../src/lib/repositories/quizRepository.js';
import {
  submitChallengeEvidence,
  adminReviewSubmission,
} from '../src/lib/repositories/submissionRepository.js';
import { getUserSkills } from '../src/lib/repositories/skillsRepository.js';
import { getCourseBySlug, adminUpsertCourse } from '../src/lib/repositories/contentRepository.js';
import { listRankedOpportunities } from '../src/lib/repositories/opportunityRepository.js';
import { getDashboardData, normalizeDashboardPayload } from '../src/dashboard/dashboardData.js';
import { gradeAssessmentAttempt } from '../src/lib/assessmentEngine.js';
import { computeOverallSkillCourseProgress } from '../src/lib/progressionEngine.js';
import { validateSubmissionForm } from '../src/lib/validators.js';
import { createCatalogSkills } from '../src/lib/curriculum/catalogSkillsSeed.js';
import { resolveSkillCover, resolveSkillCoverSpec } from '../src/lib/skillCovers.js';
import { renderSkillCard } from '../src/components/Common.js';
import { requireSupabaseClient } from '../src/lib/supabase.js';

/** @typedef {import('../src/types/kord.d.ts').AppSupabaseClient} AppSupabaseClient */
/** @typedef {import('../src/types/kord.d.ts').Course} Course */
/** @typedef {import('../src/types/kord.d.ts').CourseProgressSummary} CourseProgressSummary */
/** @typedef {import('../src/types/kord.d.ts').Quiz} Quiz */
/** @typedef {import('../src/types/kord.d.ts').QuizQuestion} QuizQuestion */

/** @type {ReturnType<typeof createCurriculumTestDatabase>} */
let db;

beforeEach(() => {
  globalThis.localStorage.clear();
  globalThis.sessionStorage.clear();
  db = createCurriculumTestDatabase({ seedCurriculum: true });
});

test('authRepository fails closed when profile row is missing, query fails, or role is unexpected; signUp never grants admin', async () => {
  assert.throws(() => requireSupabaseClient(null), /Supabase configuration is required/i);

  const fakeUser = { id: 'u-1', email: 'ethoppaofficial@gmail.com', user_metadata: { full_name: 'Admin' } };

  /**
   * @param {{ data: Record<string, unknown> | null; error: { code?: string; status?: number; message: string } | null }} profileResult
   * @returns {AppSupabaseClient}
   */
  const makeMockSupabase = (profileResult) =>
    /** @type {AppSupabaseClient} */ (/** @type {unknown} */ ({
      auth: {
        async getSession() {
          return { data: { session: { user: fakeUser } }, error: null };
        },
        onAuthStateChange() {
          return { data: { subscription: { unsubscribe() {} } } };
        },
      },
      from() {
        return {
          select() {
            return {
              eq() {
                return {
                  async single() {
                    return profileResult;
                  },
                };
              },
            };
          },
        };
      },
    }));

  const missingAuth = createAuthService({
    supabaseClient: makeMockSupabase({ data: null, error: { code: 'PGRST116', message: 'No rows' } }),
  });
  assert.equal(await missingAuth.getCurrentSession(), null);

  const errAuth = createAuthService({
    supabaseClient: makeMockSupabase({ data: null, error: { status: 500, message: 'Internal Error' } }),
  });
  assert.equal(await errAuth.getCurrentSession(), null);

  const badRoleAuth = createAuthService({
    supabaseClient: makeMockSupabase({
      data: { id: 'u-1', email: 'x@y.com', first_name: 'X', full_name: 'X Y', role: 'superadmin' },
      error: null,
    }),
  });
  assert.equal(await badRoleAuth.getCurrentSession(), null);

  const okAuth = createAuthService({
    supabaseClient: makeMockSupabase({
      data: { id: 'u-1', email: 'x@y.com', first_name: 'X', full_name: 'X Y', role: 'learner' },
      error: null,
    }),
  });
  const okSession = await okAuth.getCurrentSession();
  assert.ok(okSession);
  assert.equal(okSession.user.role, 'learner');

  const client = db.createClient();
  const auth = createAuthService({ supabaseClient: client });
  const signedUp = await auth.signUp({
    firstName: 'Test',
    lastName: 'User',
    email: 'ethoppaofficial.alias@gmail.com',
    password: 'password123',
  });
  assert.ok(signedUp);
  assert.equal(signedUp.user.role, 'learner');
});

test('validateSubmissionForm and submitChallengeEvidence enforce allowedEvidenceTypes and block cross-challenge idempotency reuse', async () => {
  const screenshotChallenge = {
    id: 'ch-screen',
    allowedEvidenceTypes: ['screenshot', 'project_url'],
    allowedMimeTypes: ['image/png'],
    maxFileSizeMb: 5,
  };

  const repoErrs = validateSubmissionForm({
    repoUrl: 'https://github.com/u/repo',
    explanation: 'Submitted GitHub repo on a screenshot-only assignment.',
    challenge: screenshotChallenge,
  });
  assert.match(repoErrs.repoUrl, /Repository links are not listed/i);

  const textErrs = validateSubmissionForm({
    evidenceUrl: 'https://example.com/live',
    submissionText: 'Attempted written text deliverable on a screenshot challenge.',
    explanation: 'Valid explanation longer than twenty characters.',
    challenge: screenshotChallenge,
  });
  assert.match(textErrs.submissionText, /Written text deliverables are not accepted/i);

  const pdfErrs = validateSubmissionForm({
    file: { name: 'doc.pdf', type: 'application/pdf', size: 1024 },
    explanation: 'Valid explanation longer than twenty characters.',
    challenge: { ...screenshotChallenge, allowedMimeTypes: ['image/png', 'application/pdf'] },
  });
  assert.match(pdfErrs.file, /category is not accepted/i);

  const client = db.createClient();
  const auth = createAuthService({ supabaseClient: client });
  const learner = await auth.signUp({
    firstName: 'Idem',
    lastName: 'Tester',
    email: 'idem.tester@example.com',
    password: 'password123',
  });
  assert.ok(learner);

  const cA = db.tables.challenges[0];
  const cB = db.tables.challenges[1];
  assert.ok(cA && cB);

  const firstSub = await submitChallengeEvidence(
    {
      userId: learner.user.id,
      challengeId: cA.id,
      evidenceUrl: 'https://example.com/a',
      explanation: 'Submitting first deliverable with unique idempotency key.',
      idempotencyKey: 'shared-sub-key',
    },
    client
  );
  await assert.rejects(
    () =>
      adminReviewSubmission(
        {
          submissionId: firstSub.id,
          reviewerId: learner.user.id,
          status: 'approved',
          rubricScores: {},
          rubricTotal: 20,
          rubricMax: 20,
          feedback: 'Unauthorized learner review attempt',
        },
        client
      ),
    /Administrator authorization required/i
  );
  await assert.rejects(
    () =>
      submitChallengeEvidence(
        {
          userId: learner.user.id,
          challengeId: cB.id,
          evidenceUrl: 'https://example.com/b',
          explanation: 'Submitting second deliverable reusing same idempotency key.',
          idempotencyKey: 'shared-sub-key',
        },
        client
      ),
    /different challenge/i
  );
});

test('assessmentEngine strictly validates ordering & multiple_select indices without silent array filtering', () => {
  const quiz = /** @type {Quiz} */ (/** @type {unknown} */ ({ passPercent: 70, requiresManualReview: false }));
  const questions = /** @type {QuizQuestion[]} */ (/** @type {unknown} */ ([
    { id: 'q-ms', questionType: 'multiple_select', marks: 1, options: ['A', 'B', 'C'] },
    { id: 'q-ord', questionType: 'ordering', marks: 1, options: ['First', 'Second', 'Third'] },
  ]));
  const answerKeysByQuestionId = {
    'q-ms': { correctIndices: [0, 2] },
    'q-ord': { correctOrder: [2, 0, 1] },
  };

  const badRes = gradeAssessmentAttempt({
    quiz,
    questions,
    answerKeysByQuestionId,
    answersMap: {
      'q-ms': [0, 99, 2],
      'q-ord': [2, 99, 0, 1],
    },
  });
  assert.equal(badRes.score, 0);
  assert.equal(badRes.passed, false);

  const okRes = gradeAssessmentAttempt({
    quiz,
    questions,
    answerKeysByQuestionId,
    answersMap: {
      'q-ms': [2, 0],
      'q-ord': [2, 0, 1],
    },
  });
  assert.equal(okRes.score, 2);
  assert.equal(okRes.passed, true);
});

test('Course progression prevents false demonstrated on 0-challenge courses and recalculates downward cleanly', async () => {
  const skillId = db.tables.skills[0].id;
  const theoryCourse = /** @type {Course} */ (/** @type {unknown} */ ({
    id: 'course-theory-only',
    skillId,
    associatedSkillIds: [skillId],
    slug: 'course-theory-only',
    title: 'Theory Course',
    publicationStatus: 'published',
    completionRules: {
      requireAllRequiredLessons: true,
      requireAllActivities: false,
      requireAllAssessments: false,
      requireChallengeSubmission: false,
      requireChallengeApproval: false,
    },
    phases: [
      {
        id: 'ph-td-1',
        position: 1,
        publicationStatus: 'published',
        lessons: [{ id: 'les-td-1', position: 1, isRequired: true, publicationStatus: 'published', estMinutes: 10 }],
        activities: [],
      },
    ],
  }));

  const overall = computeOverallSkillCourseProgress({
    publishedCourses: [theoryCourse],
    courseProgressById: {
      'course-theory-only': /** @type {CourseProgressSummary} */ (/** @type {unknown} */ ({
        progressPercent: 100,
        isCompleted: true,
        completionState: 'completed',
        practicalApproved: false,
      })),
    },
  });
  assert.equal(overall.verifiedCoursesCount, 0);
  assert.equal(overall.allCoursesVerified, false);

  const adminSpec = db.seedUser({
    id: 'admin-int-1',
    email: 'admin@test.local',
    password: 'admin-password',
    firstName: 'Admin',
    lastName: 'Reviewer',
    fullName: 'Admin Reviewer',
    role: 'admin',
  });

  const client = db.createClient();
  const auth = createAuthService({ supabaseClient: client });
  const learner = await auth.signUp({
    firstName: 'Down',
    lastName: 'Grade',
    email: 'downgrade@example.com',
    password: 'password123',
  });
  const course = await getCourseBySlug('frontend-development-foundations', { client });
  assert.ok(learner && course);

  await enrollInCourse(learner.user.id, course.id, client);
  const enrollments = await getCourseEnrollments(learner.user.id, client);
  assert.equal(enrollments.length, 1);
  assert.equal(enrollments[0].courseId, course.id);
  assert.equal(enrollments[0].status, 'active');

  const firstLesson = course.phases?.[0]?.lessons?.[0];
  assert.ok(firstLesson);

  await toggleLessonComplete(learner.user.id, course.id, firstLesson.id, firstLesson.estMinutes ?? 0, true, client);
  let skillRec = (await getUserSkills(learner.user.id, client)).find((s) => s.skillId === course.skillId);
  assert.ok(skillRec);
  assert.equal(skillRec.level, 'practising');

  // Uncompleting the sole completed lesson recalculates skill back to 'declared'
  await toggleLessonComplete(learner.user.id, course.id, firstLesson.id, firstLesson.estMinutes ?? 0, false, client);
  skillRec = (await getUserSkills(learner.user.id, client)).find((s) => s.skillId === course.skillId);
  assert.ok(skillRec);
  assert.equal(skillRec.level, 'declared');

  // Manual quiz downgrade recalculates skill downward
  const manualQuizId = 'quiz-manual-downgrade';
  const manualQId = 'q-manual-1';
  db.tables.quizzes.push({
    id: manualQuizId,
    skill_id: course.skillId,
    course_id: null,
    quiz_type: 'skill_check',
    title: 'Manual Written Quiz',
    pass_percent: 70,
    requires_manual_review: true,
  });
  db.tables.questions.push({
    id: manualQId,
    quiz_id: manualQuizId,
    position: 1,
    question_type: 'short_answer',
    marks: 10,
    prompt: 'Explain CSS Grid',
    options: [],
    correct_index: 0,
    answer_config: {},
    explanation: 'Manual',
  });

  const subRes = await submitQuiz(learner.user.id, manualQuizId, { [manualQId]: 'Grid answer' }, 'mq-1', client);
  await auth.signIn({ email: adminSpec.authUser.email, password: adminSpec.authUser.password });

  await adminGradeAttempt(
    {
      attemptId: subRes.attemptId,
      reviewerId: adminSpec.authUser.id,
      manualScores: { [manualQId]: 9 },
      feedback: 'Initial pass',
    },
    client
  );
  skillRec = (await getUserSkills(learner.user.id, client)).find((s) => s.skillId === course.skillId);
  assert.ok(skillRec);
  assert.equal(skillRec.level, 'practising');

  await adminGradeAttempt(
    {
      attemptId: subRes.attemptId,
      reviewerId: adminSpec.authUser.id,
      manualScores: { [manualQId]: 2 },
      feedback: 'Revised downward after rubric audit',
    },
    client
  );
  skillRec = (await getUserSkills(learner.user.id, client)).find((s) => s.skillId === course.skillId);
  assert.ok(skillRec);
  assert.equal(skillRec.level, 'declared');
});

test('dashboardData loads live get_dashboard payloads and normalizes sparse payloads cleanly', async () => {
  const normalized = normalizeDashboardPayload({
    learning: { activeCourses: 2, completedLessons: 3, minutesLearned: 75 },
    understanding: {},
    demonstrating: {},
    weeklyMinutes: [],
    hourlyDistribution: [],
  });
  assert.equal(normalized.learning.activeCourses, 2);
  assert.equal(normalized.learning.pausedCourses, 0);
  assert.equal(normalized.understanding.averageScore, 0);
  assert.equal(normalized.demonstrating.totalSubmissions, 0);
  assert.equal(normalized.weeklyMinutes.length, 9);
  assert.equal(normalized.hourlyDistribution.length, 6);
  assert.deepEqual(normalized.enrolledCourses, []);

  const client = db.createClient();
  const auth = createAuthService({ supabaseClient: client });
  const learner = await auth.signUp({
    firstName: 'Dash',
    lastName: 'User',
    email: 'dash@test.local',
    password: 'password123',
  });
  assert.ok(learner);

  const dash = await getDashboardData(learner.user.id, { supabaseClient: client });
  assert.equal(dash.learning.activeCourses, 0);
  assert.deepEqual(dash.recommendations, []);
});

test('Live Supabase repository contract checks: opportunityRepository, quizRepository, and contentRepository publish guard', async () => {
  const client = db.createClient();

  await assert.rejects(
    () =>
      adminUpsertCourse(
        {
          skillId: 'skill-1',
          title: 'Premature Published Course',
          description: 'This description is plenty long enough.',
          outcomes: ['Outcome 1'],
          publicationStatus: 'published',
        },
        client
      ),
    /saved as draft first/i
  );

  await assert.rejects(() => adminUpsertCourse({ skillId: 'skill-1', title: 'X' }, null), /Supabase configuration is required/i);

  assert.equal(typeof listRankedOpportunities, 'function');
  assert.equal(typeof adminDeleteQuestion, 'function');
  assert.equal(typeof adminUpsertQuestion, 'function');
  assert.equal(typeof adminListPendingAssessmentAttempts, 'function');
});

test('Skill Cover System: every catalog skill across all categories and custom skills renders a valid visual cover', () => {
  const catalogSkills = createCatalogSkills();
  assert.equal(catalogSkills.length, 99);

  const seenScenes = new Set();
  for (const skill of catalogSkills) {
    const spec = resolveSkillCoverSpec(skill);
    assert.ok(spec.scene, `Missing visual scene for skill ${skill.slug}`);
    assert.equal(spec.catId, skill.categoryId, `Category palette mismatch for ${skill.slug}`);
    seenScenes.add(spec.scene);

    const coverUri = resolveSkillCover(skill);
    assert.ok(coverUri.startsWith('data:image/svg+xml;charset=utf-8,'), `Expected inline SVG cover URI for ${skill.slug}`);

    const cardHtml = renderSkillCard(skill, { totalCoursesCount: 0 });
    assert.match(cardHtml, /class="skill-cover-frame"/);
    assert.match(cardHtml, /class="skill-cover-fallback"/);
    assert.match(cardHtml, /<img\s/);
    assert.match(cardHtml, /referrerpolicy="no-referrer"/);
  }

  assert.equal(seenScenes.size, catalogSkills.length);

  const customHtml = renderSkillCard(
    {
      id: 'skill-custom',
      slug: 'quantum-product-strategy',
      title: 'Quantum Product Strategy',
      categoryId: 'cat-business',
      category: 'Entrepreneurship & Business',
      level: 'Advanced',
      summary: 'Custom competency created in admin catalog.',
    },
    { totalCoursesCount: 1, completedCoursesCount: 0, averageCoursePct: 25 }
  );
  assert.match(customHtml, /class="skill-cover-frame"/);
  assert.match(customHtml, /data:image\/svg\+xml;charset=utf-8,/);
});
