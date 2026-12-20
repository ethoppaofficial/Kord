import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createSupabasePglite,
  applyAllMigrations,
  asActor,
  createAuthUser,
} from './helpers/pgliteDb.mjs';
import { createCurriculumTestDatabase } from './helpers/mockSupabase.mjs';
import { installDomHarness, flushMicrotasks } from './helpers/domHarness.mjs';
import { createAuthService } from '../src/lib/repositories/authRepository.js';
import { enrollInCourse, toggleLessonComplete } from '../src/lib/repositories/progressRepository.js';
import {
  adminUpsertLessonAssignment,
  adminDeleteOrArchiveLessonAssignment,
  getLessonAssignments,
  saveLessonAssignmentDraft,
  uploadLessonAssignmentFile,
  removeLessonAssignmentDraftFile,
  submitLessonAssignment,
  canAccessLesson,
  adminListLessonAssignmentSubmissions,
  adminGetLessonAssignmentSubmissionDetail,
  adminReviewLessonAssignment,
  getSignedLessonAssignmentFileUrl,
} from '../src/lib/repositories/lessonAssignmentRepository.js';
import {
  validateLessonAssignmentConfig,
  validateLessonAssignmentFileContent,
  validateLessonAssignmentSubmission,
} from '../src/lib/validators.js';
import { submitChallengeEvidence, adminReviewSubmission } from '../src/lib/repositories/submissionRepository.js';
import { renderCourseLessonPage } from '../src/pages/learner/CourseLessonPage.js';
import { renderCoursePhasePage } from '../src/pages/learner/CoursePhasePage.js';
import { renderCourseDetailsPage } from '../src/pages/learner/CourseDetailsPage.js';
import { renderQuizPage } from '../src/pages/learner/QuizPage.js';
import { renderAdminSubmissionsPage } from '../src/pages/admin/AdminSubmissionsPage.js';
import { renderAdminContentPage } from '../src/pages/admin/AdminContentPage.js';
import { clearSessionCleanupCallbacks, runSessionCleanup } from '../src/lib/sessionLifecycle.js';

/**
 * Helper to create a realistic File-like object with magic-byte contents for Node tests.
 * @param {string} name
 * @param {string} type
 * @param {number[]} bytes
 * @param {number} [declaredSize]
 */
function makeMockFile(name, type, bytes, declaredSize) {
  const buf = Uint8Array.from(bytes).buffer;
  return {
    name,
    type,
    size: declaredSize ?? bytes.length,
    slice(start = 0, end = bytes.length) {
      const sliced = buf.slice(start, end);
      return {
        async arrayBuffer() {
          return sliced;
        },
      };
    },
    async arrayBuffer() {
      return buf;
    },
  };
}

const PDF_BYTES = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]; // %PDF-1.4
const PNG_BYTES = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00];
const ZIP_BYTES = [0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]; // PK\x03\x04 (ZIP/DOCX)

/**
 * Seeds a deterministic 1-course, 1-phase, 3-lesson curriculum in PGlite for clean progression tests.
 * @param {import('./helpers/pgliteDb.mjs').PGliteInstance} db
 */
async function setupCourseWithLessonsInPglite(db) {
  const admin = await createAuthUser(db, {
    email: 'la.admin@example.com',
    confirmed: true,
    firstName: 'Admin',
    fullName: 'Assignment Admin',
    role: 'admin',
  });
  const learnerA = await createAuthUser(db, {
    email: 'la.learner.a@example.com',
    confirmed: true,
    firstName: 'Alice',
    fullName: 'Alice Learner',
  });
  const learnerB = await createAuthUser(db, {
    email: 'la.learner.b@example.com',
    confirmed: true,
    firstName: 'Bob',
    fullName: 'Bob Learner',
  });

  const catRes = await db.query(
    `insert into public.categories (name, slug) values ('Test Cat', 'test-cat-la') returning id`
  );
  const skillRes = await db.query(
    `insert into public.skills (category_id, category, slug, title, level, summary, publication_status)
     values ($1::uuid, 'Test Cat', 'test-skill-la', 'Test Skill LA', 'Beginner', 'Skill description', 'published')
     returning id`,
    [catRes.rows[0].id]
  );
  const courseRes = await db.query(
    `insert into public.courses (skill_id, slug, title, description, difficulty, publication_status, outcomes, completion_rules)
     values ($1::uuid, 'test-course-la', 'Test Course LA', 'Course description', 'Beginner', 'draft', '["Master Lesson 1"]'::jsonb,
       '{"requireAllRequiredLessons":true,"requireAllActivities":false,"requireAllAssessments":true,"requireChallengeSubmission":false,"requireChallengeApproval":false}'::jsonb)
     returning id`,
    [skillRes.rows[0].id]
  );
  const courseId = courseRes.rows[0].id;
  await db.query(
    `insert into public.course_skills (course_id, skill_id, is_primary) values ($1::uuid, $2::uuid, true)`,
    [courseId, skillRes.rows[0].id]
  );
  const phaseRes = await db.query(
    `insert into public.phases (course_id, position, title, summary, publication_status)
     values ($1::uuid, 1, 'Phase 1', 'Foundations', 'published') returning id`,
    [courseId]
  );
  const phaseId = phaseRes.rows[0].id;

  const l1Res = await db.query(
    `insert into public.lessons (phase_id, position, title, introduction, summary, publication_status, is_required, blocks)
     values ($1::uuid, 1, 'Lesson 1', 'Intro 1', 'Summary 1', 'published', true, '[{"id":"la1","type":"paragraph","text":"Lesson 1 instructional material."}]'::jsonb) returning id`,
    [phaseId]
  );
  const l2Res = await db.query(
    `insert into public.lessons (phase_id, position, title, introduction, summary, publication_status, is_required, blocks)
     values ($1::uuid, 2, 'Lesson 2', 'Intro 2', 'Summary 2', 'published', true, '[{"id":"la2","type":"paragraph","text":"Lesson 2 instructional material."}]'::jsonb) returning id`,
    [phaseId]
  );
  const l3Res = await db.query(
    `insert into public.lessons (phase_id, position, title, introduction, summary, publication_status, is_required, blocks)
     values ($1::uuid, 3, 'Lesson 3', 'Intro 3', 'Summary 3', 'published', true, '[{"id":"la3","type":"paragraph","text":"Lesson 3 instructional material."}]'::jsonb) returning id`,
    [phaseId]
  );

  // Attach a lesson quiz on L2 to verify direct quiz session gating
  const q2Res = await db.query(
    `insert into public.quizzes (course_id, phase_id, lesson_id, skill_id, title, description, quiz_type, publication_status, pass_percent)
     values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'L2 Quiz', 'Quiz on L2', 'knowledge_check', 'published', 60)
     returning id`,
    [courseId, phaseId, l2Res.rows[0].id, skillRes.rows[0].id]
  );
  await db.query(
    `insert into public.questions (quiz_id, position, prompt, options, correct_index, marks, publication_status)
     values ($1::uuid, 1, 'Sample L2 question?', '["A","B"]'::jsonb, 0, 1, 'published')`,
    [q2Res.rows[0].id]
  );
  await db.query(`update public.courses set publication_status = 'published' where id = $1::uuid`, [courseId]);

  return {
    admin,
    learnerA,
    learnerB,
    skillId: skillRes.rows[0].id,
    courseId,
    phaseId,
    lesson1Id: l1Res.rows[0].id,
    lesson2Id: l2Res.rows[0].id,
    lesson3Id: l3Res.rows[0].id,
    quiz2Id: q2Res.rows[0].id,
  };
}

test('PostgreSQL T01-T20: Lesson assignment lifecycle, RLS, storage, versioned revisions, progression gate, multi-assignment, and grandfathering', async () => {
  const db = await createSupabasePglite();
  await applyAllMigrations(db);
  const { admin, learnerA, learnerB, skillId, courseId, lesson1Id, lesson2Id, lesson3Id, quiz2Id } =
    await setupCourseWithLessonsInPglite(db);

  // T14 baseline: before any required assignment exists, L2 is accessible after enrollment
  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    await tx.query(`select public.enroll_in_course($1::uuid)`, [courseId]);
    const access = await tx.query(`select public.can_access_lesson($1::uuid) as res`, [lesson2Id]);
    assert.equal(access.rows[0].res.allowed, true);
  });

  // Admin creates a required published assignment A1 on Lesson 1
  let a1Id = '';
  await asActor(db, { role: 'authenticated', userId: admin.id }, async (tx) => {
    const res = await tx.query(
      `select id, max_score from public.admin_upsert_lesson_assignment($1::jsonb)`,
      [
        JSON.stringify({
          lessonId: lesson1Id,
          title: 'L1 Practical Assignment',
          instructions: 'Write an implementation plan and attach a PDF or PNG.',
          expectedDeliverables: ['Written plan', 'Supporting diagram'],
          required: true,
          publicationStatus: 'published',
          allowText: true,
          allowFiles: true,
          allowLinks: false,
          requireExplanation: true,
          allowedMimeTypes: ['application/pdf', 'image/png', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
          allowedExtensions: ['pdf', 'png', 'docx'],
          maxFileSizeBytes: 5 * 1024 * 1024,
          maxAttachments: 2,
          minTextLength: 20,
          maxTextLength: 5000,
          rubric: [
            { id: 'c1', label: 'Clarity', description: 'Clear plan', maxPoints: 10 },
            { id: 'c2', label: 'Execution', description: 'Solid diagram', maxPoints: 10 },
          ],
        }),
      ]
    );
    a1Id = res.rows[0].id;
    assert.equal(res.rows[0].max_score, 20);
  });

  // T01 & T13: Required assignment absent -> L1 opens, L2 & L3 denied, set_lesson_completion(L1, true) rejected, L2 quiz denied
  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    const l1Access = await tx.query(`select public.can_access_lesson($1::uuid) as res`, [lesson1Id]);
    assert.equal(l1Access.rows[0].res.allowed, true);

    const l2Access = await tx.query(`select public.can_access_lesson($1::uuid) as res`, [lesson2Id]);
    assert.equal(l2Access.rows[0].res.allowed, false);
    assert.equal(l2Access.rows[0].res.reason, 'prior_assignment_unapproved');
    assert.equal(l2Access.rows[0].res.blockingLessonId, lesson1Id);

    const l3Access = await tx.query(`select public.can_access_lesson($1::uuid) as res`, [lesson3Id]);
    assert.equal(l3Access.rows[0].res.allowed, false);
  });

  await assert.rejects(
    () => asActor(db, { role: 'authenticated', userId: learnerA.id }, (tx) => tx.query(`select public.set_lesson_completion($1::uuid, true)`, [lesson1Id])),
    /approv/i
  );
  await assert.rejects(
    () => asActor(db, { role: 'authenticated', userId: learnerA.id }, (tx) => tx.query(`select public.set_lesson_completion($1::uuid, true)`, [lesson2Id])),
    /locked|approv/i
  );
  await assert.rejects(
    () => asActor(db, { role: 'authenticated', userId: learnerA.id }, (tx) => tx.query(`select public.save_lesson_notes($1::uuid, 'bypass')`, [lesson2Id])),
    /locked|approv/i
  );
  await assert.rejects(
    () => asActor(db, { role: 'authenticated', userId: learnerA.id }, (tx) => tx.query(`select public.start_quiz_session($1::uuid, false, false)`, [quiz2Id])),
    /locked|approv/i
  );

  // T02 & T03 & T04: Draft save, permitted PDF upload, disallowed/oversized/count-exceeded rejection
  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    const draftRes = await tx.query(
      `select public.save_lesson_assignment_draft($1::jsonb) as res`,
      [
        JSON.stringify({
          assignmentId: a1Id,
          responseText: 'Initial draft writing over twenty characters long.',
          externalLinks: [],
          explanation: 'Draft explanation exceeding twenty characters.',
        }),
      ]
    );
    assert.equal(draftRes.rows[0].res.submission.status, 'draft');
    assert.equal(draftRes.rows[0].res.submission.version_number, 0);

    // L2 still denied after draft save
    const l2Access = await tx.query(`select public.can_access_lesson($1::uuid) as res`, [lesson2Id]);
    assert.equal(l2Access.rows[0].res.allowed, false);
  });

  // T04: disallowed extension (.txt not in A1 allowlist) & oversized (>5 MiB) & path traversal rejected
  const badPath = `${learnerA.id}/lesson-assignments/${a1Id}/bad.txt`;
  await db.query(
    `insert into storage.objects (bucket_id, name, owner, metadata) values ('evidence', $1, $2::uuid, '{"size":128,"mimetype":"text/plain"}'::jsonb)`,
    [badPath, learnerA.id]
  );
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: learnerA.id }, (tx) =>
        tx.query(`select public.attach_lesson_assignment_file($1::jsonb)`, [
          JSON.stringify({
            assignmentId: a1Id,
            storagePath: badPath,
            originalFilename: 'bad.txt',
            safeFilename: 'bad.txt',
            mimeType: 'text/plain',
            fileSizeBytes: 128,
          }),
        ])
      ),
    /not allowed|not permitted/i
  );
  const hugePath = `${learnerA.id}/lesson-assignments/${a1Id}/huge.pdf`;
  await db.query(
    `insert into storage.objects (bucket_id, name, owner, metadata) values ('evidence', $1, $2::uuid, $3::jsonb)`,
    [hugePath, learnerA.id, JSON.stringify({ size: 10 * 1024 * 1024, mimetype: 'application/pdf' })]
  );
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: learnerA.id }, (tx) =>
        tx.query(`select public.attach_lesson_assignment_file($1::jsonb)`, [
          JSON.stringify({
            assignmentId: a1Id,
            storagePath: hugePath,
            originalFilename: 'huge.pdf',
            safeFilename: 'huge.pdf',
            mimeType: 'application/pdf',
            fileSizeBytes: 10 * 1024 * 1024,
          }),
        ])
      ),
    /maximum/i
  );
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: learnerA.id }, (tx) =>
        tx.query(`select public.attach_lesson_assignment_file($1::jsonb)`, [
          JSON.stringify({
            assignmentId: a1Id,
            storagePath: `${learnerB.id}/lesson-assignments/${a1Id}/stolen.pdf`,
            originalFilename: 'stolen.pdf',
            safeFilename: 'stolen.pdf',
            mimeType: 'application/pdf',
            fileSizeBytes: 512,
          }),
        ])
      ),
    /Invalid learner-scoped|not owned/i
  );

  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    // T03: upload 2 permitted files (PDF + PNG)
    const storagePath1 = `${learnerA.id}/lesson-assignments/${a1Id}/plan.pdf`;
    await tx.query(
      `insert into storage.objects (bucket_id, name, owner, metadata) values ('evidence', $1, $2::uuid, '{"size":1024,"mimetype":"application/pdf"}'::jsonb)`,
      [storagePath1, learnerA.id]
    );
    await tx.query(`select public.attach_lesson_assignment_file($1::jsonb)`, [
      JSON.stringify({
        assignmentId: a1Id,
        storagePath: storagePath1,
        originalFilename: 'plan.pdf',
        safeFilename: 'plan.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: 1024,
      }),
    ]);

    const storagePath2 = `${learnerA.id}/lesson-assignments/${a1Id}/diagram.png`;
    await tx.query(
      `insert into storage.objects (bucket_id, name, owner, metadata) values ('evidence', $1, $2::uuid, '{"size":2048,"mimetype":"image/png"}'::jsonb)`,
      [storagePath2, learnerA.id]
    );
    await tx.query(`select public.attach_lesson_assignment_file($1::jsonb)`, [
      JSON.stringify({
        assignmentId: a1Id,
        storagePath: storagePath2,
        originalFilename: 'diagram.png',
        safeFilename: 'diagram.png',
        mimeType: 'image/png',
        fileSizeBytes: 2048,
      }),
    ]);
  });

  // 3rd attachment exceeds maxAttachments = 2
  const thirdPath = `${learnerA.id}/lesson-assignments/${a1Id}/third.pdf`;
  await db.query(
    `insert into storage.objects (bucket_id, name, owner, metadata) values ('evidence', $1, $2::uuid, '{"size":512,"mimetype":"application/pdf"}'::jsonb)`,
    [thirdPath, learnerA.id]
  );
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: learnerA.id }, (tx) =>
        tx.query(`select public.attach_lesson_assignment_file($1::jsonb)`, [
          JSON.stringify({
            assignmentId: a1Id,
            storagePath: thirdPath,
            originalFilename: 'third.pdf',
            safeFilename: 'third.pdf',
            mimeType: 'application/pdf',
            fileSizeBytes: 512,
          }),
        ])
      ),
    /maximum/i
  );

  // T06 & T07 & T18: Disallowed link rejected (allowLinks=false); valid final submit creates v1; idempotency prevents duplicate
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: learnerA.id }, (tx) =>
        tx.query(`select public.submit_lesson_assignment($1::jsonb)`, [
          JSON.stringify({
            assignmentId: a1Id,
            responseText: 'Valid response text longer than twenty chars.',
            externalLinks: ['https://example.com/disallowed'],
            explanation: 'Explanation longer than twenty characters.',
            idempotencyKey: 'idem-bad-link',
          }),
        ])
      ),
    /links are not enabled/i
  );

  let v1Id = '';
  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    const sub1 = await tx.query(`select public.submit_lesson_assignment($1::jsonb) as res`, [
      JSON.stringify({
        assignmentId: a1Id,
        responseText: 'Version 1 response text covering the full plan.',
        externalLinks: [],
        explanation: 'Version 1 explanation longer than twenty characters.',
        idempotencyKey: 'idem-v1-key',
      }),
    ]);
    v1Id = sub1.rows[0].res.submission.id;
    assert.equal(sub1.rows[0].res.submission.version_number, 1);
    assert.equal(sub1.rows[0].res.submission.status, 'submitted');
    assert.equal(sub1.rows[0].res.files.length, 2);

    // T18: Re-submitting with identical idempotencyKey returns v1 without creating v2
    const sub1Dup = await tx.query(`select public.submit_lesson_assignment($1::jsonb) as res`, [
      JSON.stringify({
        assignmentId: a1Id,
        responseText: 'Version 1 response text covering the full plan.',
        externalLinks: [],
        explanation: 'Version 1 explanation longer than twenty characters.',
        idempotencyKey: 'idem-v1-key',
      }),
    ]);
    assert.equal(sub1Dup.rows[0].res.submission.id, v1Id);
    assert.equal(sub1Dup.rows[0].res.submission.version_number, 1);

    // Pending review STILL denies L2
    const l2Access = await tx.query(`select public.can_access_lesson($1::uuid) as res`, [lesson2Id]);
    assert.equal(l2Access.rows[0].res.allowed, false);
  });

  // T11 & T12: Learner A cannot forge approval/score; Learner B cannot read Learner A's submissions/files or call admin RPCs
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: learnerA.id }, (tx) =>
        tx.query(
          `update public.lesson_assignment_submissions set status = 'approved', score_total = 20 where id = $1::uuid`,
          [v1Id]
        )
      ),
    /permission denied|row-level security/i
  );
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: learnerA.id }, (tx) =>
        tx.query(`select public.admin_review_lesson_assignment($1::uuid, 'approved', '{}'::jsonb, 'cheat')`, [
          v1Id,
        ])
      ),
    /administrator/i
  );

  await asActor(db, { role: 'authenticated', userId: learnerB.id }, async (tx) => {
    const otherSubs = await tx.query(
      `select * from public.lesson_assignment_submissions where user_id = $1::uuid`,
      [learnerA.id]
    );
    assert.equal(otherSubs.rows.length, 0);
    const otherFiles = await tx.query(
      `select * from public.lesson_assignment_submission_files where submission_id = $1::uuid`,
      [v1Id]
    );
    assert.equal(otherFiles.rows.length, 0);
  });
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: learnerB.id }, (tx) =>
        tx.query(`select public.admin_list_lesson_assignment_submissions('{}'::jsonb)`)
      ),
    /administrator/i
  );

  // T19 & T20: Admin edits assignment instructions after v1 submit (snapshot preserves original), and invalid review rolls back
  await asActor(db, { role: 'authenticated', userId: admin.id }, async (tx) => {
    await tx.query(`select public.admin_upsert_lesson_assignment($1::jsonb)`, [
      JSON.stringify({
        id: a1Id,
        lessonId: lesson1Id,
        title: 'L1 Practical Assignment (Updated)',
        instructions: 'Updated instructions after v1 was submitted.',
        required: true,
        publicationStatus: 'published',
        allowText: true,
        allowFiles: true,
        allowLinks: false,
        requireExplanation: true,
        allowedMimeTypes: ['application/pdf', 'image/png', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
        allowedExtensions: ['pdf', 'png', 'docx'],
        maxFileSizeBytes: 5 * 1024 * 1024,
        maxAttachments: 2,
        minTextLength: 20,
        maxTextLength: 5000,
        rubric: [
          { id: 'c1', label: 'Clarity', description: 'Clear plan', maxPoints: 10 },
          { id: 'c2', label: 'Execution', description: 'Solid diagram', maxPoints: 10 },
        ],
      }),
    ]);

    const detail = await tx.query(
      `select public.admin_get_lesson_assignment_submission_detail($1::uuid) as res`,
      [v1Id]
    );
    assert.equal(
      detail.rows[0].res.submission.assignmentSnapshot.instructions,
      'Write an implementation plan and attach a PDF or PNG.'
    );
  });

  // T20: Out-of-bounds score (c1 = 99 > max 10) & short revision feedback fail cleanly without premature unlock
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: admin.id }, (tx) =>
        tx.query(`select public.admin_review_lesson_assignment($1::uuid, 'approved', $2::jsonb, 'Looks good')`, [
          v1Id,
          JSON.stringify({ c1: 99, c2: 5 }),
        ])
      ),
    /between 0 and 10/i
  );
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: admin.id }, (tx) =>
        tx.query(`select public.admin_review_lesson_assignment($1::uuid, 'needs_revision', $2::jsonb, 'Short')`, [
          v1Id,
          JSON.stringify({ c1: 5, c2: 5 }),
        ])
      ),
    /at least 10 characters/i
  );

  // T08 & T09: Admin requests revision on v1; Learner submits v2, gets revision again, submits v3
  await asActor(db, { role: 'authenticated', userId: admin.id }, async (tx) => {
    const rev1 = await tx.query(
      `select public.admin_review_lesson_assignment($1::uuid, 'needs_revision', $2::jsonb, 'Please add baseline metrics to your plan.') as res`,
      [v1Id, JSON.stringify({ c1: 6, c2: 5 })]
    );
    assert.equal(rev1.rows[0].res.submission.status, 'needs_revision');
    assert.equal(rev1.rows[0].res.submission.score_total, 11);
  });

  let v2Id = '';
  let v3Id = '';
  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    // Still locked on L2
    const l2Access = await tx.query(`select public.can_access_lesson($1::uuid) as res`, [lesson2Id]);
    assert.equal(l2Access.rows[0].res.allowed, false);

    const sub2 = await tx.query(`select public.submit_lesson_assignment($1::jsonb) as res`, [
      JSON.stringify({
        assignmentId: a1Id,
        responseText: 'Version 2 includes baseline metrics and timelines.',
        externalLinks: [],
        explanation: 'Added baseline metrics as requested by reviewer.',
        idempotencyKey: 'idem-v2-key',
      }),
    ]);
    v2Id = sub2.rows[0].res.submission.id;
    assert.equal(sub2.rows[0].res.submission.version_number, 2);
  });

  await asActor(db, { role: 'authenticated', userId: admin.id }, async (tx) => {
    await tx.query(
      `select public.admin_review_lesson_assignment($1::uuid, 'needs_revision', $2::jsonb, 'Almost there—add rollback verification step.')`,
      [v2Id, JSON.stringify({ c1: 8, c2: 7 })]
    );
  });

  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    const sub3 = await tx.query(`select public.submit_lesson_assignment($1::jsonb) as res`, [
      JSON.stringify({
        assignmentId: a1Id,
        responseText: 'Version 3 adds complete rollback verification steps.',
        externalLinks: [],
        explanation: 'Added rollback verification step as requested.',
        idempotencyKey: 'idem-v3-key',
      }),
    ]);
    v3Id = sub3.rows[0].res.submission.id;
    assert.equal(sub3.rows[0].res.submission.version_number, 3);
  });

  // T16: Add a SECOND required published assignment A2 + an OPTIONAL published assignment A3 on Lesson 1
  let a2Id = '';
  let a3Id = '';
  await asActor(db, { role: 'authenticated', userId: admin.id }, async (tx) => {
    const r2 = await tx.query(`select id from public.admin_upsert_lesson_assignment($1::jsonb)`, [
      JSON.stringify({
        lessonId: lesson1Id,
        title: 'L1 Text-Only Reflection',
        instructions: 'Write a 30+ char reflection without files.',
        required: true,
        publicationStatus: 'published',
        allowText: true,
        allowFiles: false,
        allowLinks: false,
        requireExplanation: false,
        minTextLength: 20,
        maxTextLength: 2000,
        rubric: [],
        maxScore: 10,
      }),
    ]);
    a2Id = r2.rows[0].id;

    const r3 = await tx.query(`select id from public.admin_upsert_lesson_assignment($1::jsonb)`, [
      JSON.stringify({
        lessonId: lesson1Id,
        title: 'L1 Optional Bonus Link',
        instructions: 'Optional external link.',
        required: false,
        publicationStatus: 'published',
        allowText: false,
        allowFiles: false,
        allowLinks: true,
        requireExplanation: false,
        rubric: [],
        maxScore: 5,
      }),
    ]);
    a3Id = r3.rows[0].id;
  });

  // T10 & T16: Approve A1 v3 -> L2 STILL locked because A2 is required and unapproved!
  await asActor(db, { role: 'authenticated', userId: admin.id }, async (tx) => {
    const app1 = await tx.query(
      `select public.admin_review_lesson_assignment($1::uuid, 'approved', $2::jsonb, 'Excellent revision!') as res`,
      [v3Id, JSON.stringify({ c1: 10, c2: 9 })]
    );
    assert.equal(app1.rows[0].res.submission.status, 'approved');
    assert.equal(app1.rows[0].res.submission.score_total, 19);

    const detail = await tx.query(
      `select public.admin_get_lesson_assignment_submission_detail($1::uuid) as res`,
      [v3Id]
    );
    assert.equal(detail.rows[0].res.versions.length, 3);
  });

  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    const l2AccessStillLocked = await tx.query(`select public.can_access_lesson($1::uuid) as res`, [lesson2Id]);
    assert.equal(l2AccessStillLocked.rows[0].res.allowed, false);

    // T05: Submit text-only A2 without files
    const a2Sub = await tx.query(`select public.submit_lesson_assignment($1::jsonb) as res`, [
      JSON.stringify({
        assignmentId: a2Id,
        responseText: 'This is a pure text reflection exceeding twenty characters.',
        externalLinks: [],
        explanation: '',
        idempotencyKey: 'idem-a2-v1',
      }),
    ]);
    const a2SubId = a2Sub.rows[0].res.submission.id;

    // Admin approves A2 (note: optional A3 has zero submissions and must NOT block!)
    await tx.query(`select 1`); // keep block clean
    return a2SubId;
  }).then(async (a2SubId) => {
    await asActor(db, { role: 'authenticated', userId: admin.id }, async (tx) => {
      await tx.query(
        `select public.admin_review_lesson_assignment($1::uuid, 'approved', $2::jsonb, 'Approved text reflection.')`,
        [a2SubId, JSON.stringify({ _total: 9 })]
      );
    });
  });

  // T10 & T15: Now L1 is auto-marked completed, L2 AND L2 Quiz AND L3 are unlocked (since L2 has no required assignment)!
  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    const lp1 = await tx.query(
      `select completed from public.lesson_progress where user_id = $1::uuid and lesson_id = $2::uuid`,
      [learnerA.id, lesson1Id]
    );
    assert.equal(lp1.rows[0].completed, true);

    const l2Access = await tx.query(`select public.can_access_lesson($1::uuid) as res`, [lesson2Id]);
    assert.equal(l2Access.rows[0].res.allowed, true);

    const l3Access = await tx.query(`select public.can_access_lesson($1::uuid) as res`, [lesson3Id]);
    assert.equal(l3Access.rows[0].res.allowed, true);

    // L2 quiz can now start!
    const quizSess = await tx.query(`select public.start_quiz_session($1::uuid, false, false) as res`, [quiz2Id]);
    assert.ok(quizSess.rows[0].res.sessionId);

    // Optional A3 can still be submitted using link-only config
    const a3Sub = await tx.query(`select public.submit_lesson_assignment($1::jsonb) as res`, [
      JSON.stringify({
        assignmentId: a3Id,
        responseText: '',
        externalLinks: ['https://github.com/example/optional-bonus'],
        explanation: '',
        idempotencyKey: 'idem-a3-v1',
      }),
    ]);
    assert.equal(a3Sub.rows[0].res.submission.status, 'submitted');
  });

  // Grandfathering check: Learner B has a completed course timestamp earlier than assignment creation
  await db.query(
    `insert into public.course_enrollments (user_id, course_id, skill_id, status, completion_state, completed_at)
     values ($1::uuid, $2::uuid, $3::uuid, 'active', 'completed', now() - interval '10 days')`,
    [learnerB.id, courseId, skillId]
  );
  await asActor(db, { role: 'authenticated', userId: learnerB.id }, async (tx) => {
    const l2Grandfathered = await tx.query(`select public.can_access_lesson($1::uuid) as res`, [lesson2Id]);
    assert.equal(l2Grandfathered.rows[0].res.allowed, true);
  });
});

test('Frontend + MockSupabase T03-T20: validators, UI progression gates, LessonAssignmentWorkspace, AdminContentPage, AdminSubmissionsPage, and Capstone regression', async () => {
  globalThis.localStorage.clear();
  globalThis.sessionStorage.clear();
  clearSessionCleanupCallbacks();
  const dom = installDomHarness();

  try {
    const db = createCurriculumTestDatabase({ seedCurriculum: true });
    const client = db.createClient();
    const auth = createAuthService({ supabaseClient: client });

    // Create Admin and Learner users
    const learnerSpec = db.seedUser({
      id: 'la-learner-1',
      firstName: 'Maya',
      lastName: 'Learner',
      fullName: 'Maya Learner',
      email: 'maya.la@example.com',
      password: 'password123',
      role: 'learner',
    });
    const adminSpec = db.seedUser({
      id: 'la-admin-1',
      firstName: 'Admin',
      lastName: 'Reviewer',
      fullName: 'Admin Reviewer',
      email: 'admin.la@example.com',
      password: 'password123',
      role: 'admin',
    });
    const learnerSession = await auth.signIn({ email: learnerSpec.authUser.email, password: 'password123' });
    const adminSession = await auth.signIn({ email: adminSpec.authUser.email, password: 'password123' });
    assert.ok(learnerSession && adminSession);

    // T03/T04 Validator unit assertions (PDF/PNG/DOCX vs forged MIME/blocked/oversized)
    const testAssignmentConfig = {
      allowText: true,
      allowFiles: true,
      allowLinks: false,
      allowedMimeTypes: ['application/pdf', 'image/png', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
      allowedExtensions: ['pdf', 'png', 'docx'],
      maxFileSizeBytes: 5 * 1024 * 1024,
      maxAttachments: 3,
      minTextLength: 20,
      maxTextLength: 5000,
    };
    assert.equal(
      await validateLessonAssignmentFileContent(
        makeMockFile('brief.pdf', 'application/pdf', PDF_BYTES),
        testAssignmentConfig
      ),
      null
    );
    assert.equal(
      await validateLessonAssignmentFileContent(
        makeMockFile('diagram.png', 'image/png', PNG_BYTES),
        testAssignmentConfig
      ),
      null
    );
    assert.equal(
      await validateLessonAssignmentFileContent(
        makeMockFile('report.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ZIP_BYTES),
        testAssignmentConfig
      ),
      null
    );
    assert.match(
      String(
        await validateLessonAssignmentFileContent(
          makeMockFile('forged.png', 'image/png', [0x3c, 0x73, 0x63, 0x72, 0x69, 0x70, 0x74]), // <script
          testAssignmentConfig
        )
      ),
      /PNG image signature/i
    );
    assert.match(
      String(
        await validateLessonAssignmentFileContent(
          makeMockFile('evil.svg', 'image/svg+xml', [0x3c, 0x73, 0x76, 0x67]),
          testAssignmentConfig
        )
      ),
      /not allowed/i
    );
    assert.match(
      String(
        await validateLessonAssignmentFileContent(
          makeMockFile('big.pdf', 'application/pdf', PDF_BYTES, 12 * 1024 * 1024),
          testAssignmentConfig
        )
      ),
      /maximum upload size/i
    );

    const cfgCheck = validateLessonAssignmentConfig({
      title: 'Valid Assignment',
      instructions: 'Complete the task carefully.',
      publicationStatus: 'published',
      allowText: false,
      allowFiles: false,
      allowLinks: false,
    });
    assert.equal(cfgCheck.valid, false);
    assert.ok(cfgCheck.errors.methods);

    const subCheck = validateLessonAssignmentSubmission({
      assignment: { allowText: true, allowFiles: false, allowLinks: false, minTextLength: 20, maxTextLength: 1000, requireExplanation: true },
      responseText: 'Valid text deliverable exceeding 20 characters.',
      explanation: 'Short',
    });
    assert.equal(subCheck.valid, false);
    assert.ok(subCheck.errors.explanation);

    // Pick first seeded course, phase, lesson 1 & lesson 2
    const course = db.tables.courses[0];
    const phase1 = db.tables.phases
      .filter((p) => p.course_id === course.id)
      .sort((a, b) => a.position - b.position)[0];
    const phase1Lessons = db.tables.lessons
      .filter((l) => l.phase_id === phase1.id)
      .sort((a, b) => a.position - b.position);
    const lesson1 = phase1Lessons[0];
    const lesson2 = phase1Lessons[1];
    assert.ok(lesson1 && lesson2, 'Seeded phase must have at least 2 lessons');

    // Admin signs in and creates a required assignment on Lesson 1 via repository
    await auth.signIn({ email: adminSpec.authUser.email, password: 'password123' });
    const createdAsg = await adminUpsertLessonAssignment(
      {
        lessonId: lesson1.id,
        title: 'Lesson 1 Applied Deliverable',
        instructions: 'Submit written analysis and a supporting PDF.',
        expectedDeliverables: ['Analysis', 'PDF brief'],
        learnerGuidance: 'Keep sections concise.',
        required: true,
        publicationStatus: 'published',
        allowText: true,
        allowFiles: true,
        allowLinks: false,
        requireExplanation: true,
        allowedMimeTypes: ['application/pdf', 'image/png'],
        allowedExtensions: ['pdf', 'png'],
        maxFileSizeBytes: 5 * 1024 * 1024,
        maxAttachments: 3,
        minTextLength: 20,
        maxTextLength: 5000,
        maxScore: 20,
        rubric: [
          { id: 'r1', label: 'Analysis Depth', description: 'Thorough analysis', maxPoints: 10 },
          { id: 'r2', label: 'Clarity', description: 'Readable brief', maxPoints: 10 },
        ],
      },
      client
    );
    assert.ok(createdAsg.id);

    const baseRouteFields = {
      auth,
      recoveryState: null,
      oauthCallbackState: null,
      signOut: async () => {},
      supabaseClient: client,
    };

    // Verify AdminContentPage renders Lesson Assignments panel after opening lesson editor
    const contentRoot = dom.createRoot();
    const renderContentEditor = async () => {
      const view = await renderAdminContentPage({
        ...baseRouteFields,
        currentPath: '/admin/content',
        params: {},
        session: adminSession,
        navigate: async () => {},
        rerender: () => renderContentEditor(),
      });
      contentRoot.innerHTML = view.html;
      view.bind?.(/** @type {any} */ (contentRoot));
    };
    await renderContentEditor();
    const editLessonBtn =
      contentRoot.querySelector(`[data-edit-lesson-btn="${lesson1.id}"]`) ||
      contentRoot.querySelector('[data-edit-lesson-btn]');
    assert.ok(editLessonBtn, 'Expected Edit Lesson button in AdminContentPage');
    await editLessonBtn.click();
    await flushMicrotasks();
    assert.match(contentRoot.innerHTML, /Lesson Assignments/i);

    // Learner signs in and enrolls
    await auth.signIn({ email: learnerSpec.authUser.email, password: 'password123' });
    await enrollInCourse(learnerSession.user.id, course.id, client);

    // T01: CourseLessonPage(L1) opens and renders assignment workspace, disabled completion button, and locked next button
    const l1View = await renderCourseLessonPage({
      ...baseRouteFields,
      params: { slug: course.slug, phaseId: phase1.id, lessonId: lesson1.id },
      currentPath: `/courses/${course.slug}/phases/${phase1.id}/lessons/${lesson1.id}`,
      session: learnerSession,
      navigate: async () => {},
      rerender: async () => {},
    });
    assert.match(l1View.html, /Lesson 1 Applied Deliverable/);
    assert.match(l1View.html, /id="lesson-complete-gate-notice"/);
    assert.match(l1View.html, /id="next-lesson-locked-btn"/);
    // Adaptive UI: allowLinks=false so no link input rendered
    assert.doesNotMatch(l1View.html, /data-la-link-input/);

    // Direct attempt to toggleLessonComplete fails
    await assert.rejects(
      () => toggleLessonComplete(learnerSession.user.id, course.id, lesson1.id, 20, true, client),
      /approv/i
    );

    // T01/T13: CourseLessonPage(L2) direct route load returns locked guard
    const l2LockedView = await renderCourseLessonPage({
      ...baseRouteFields,
      params: { slug: course.slug, phaseId: phase1.id, lessonId: lesson2.id },
      currentPath: `/courses/${course.slug}/phases/${phase1.id}/lessons/${lesson2.id}`,
      session: learnerSession,
      navigate: async () => {},
      rerender: async () => {},
    });
    assert.match(l2LockedView.html, /Locked progression gate/);
    assert.match(l2LockedView.html, new RegExp(lesson1.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));

    // CoursePhasePage shows Locked badge for L2
    const phaseView = await renderCoursePhasePage({
      ...baseRouteFields,
      params: { slug: course.slug, phaseId: phase1.id },
      currentPath: `/courses/${course.slug}/phases/${phase1.id}`,
      session: learnerSession,
      navigate: async () => {},
      rerender: async () => {},
    });
    assert.match(phaseView.html, /Locked/);

    // CourseDetailsPage picks unlocked L1 as resumeEntry
    const detailsView = await renderCourseDetailsPage({
      ...baseRouteFields,
      params: { slug: course.slug },
      currentPath: `/courses/${course.slug}`,
      session: learnerSession,
      navigate: async () => {},
      rerender: async () => {},
    });
    assert.match(detailsView.html, /Checks, assignments &amp; capstone/);

    // QuizPage on a lesson-2-linked quiz is also blocked!
    const l2Quiz = {
      id: 'q-l2-gated',
      course_id: course.id,
      phase_id: phase1.id,
      lesson_id: lesson2.id,
      skill_id: course.skill_id,
      title: 'Gated L2 Quiz',
      description: 'Should be locked until L1 assignment is approved',
      quiz_type: 'knowledge_check',
      publication_status: 'published',
      pass_percent: 70,
      max_attempts: 3,
      seconds_per_question: 20,
      created_at: new Date().toISOString(),
    };
    db.tables.quizzes.push(l2Quiz);
    db.tables.questions.push({
      id: 'ql2-1',
      quiz_id: l2Quiz.id,
      position: 1,
      prompt: 'Test?',
      options: ['Yes', 'No'],
      correct_index: 0,
      marks: 1,
      question_type: 'multiple_choice',
      difficulty: 'Beginner',
      answer_config: {},
      explanation: 'Yes',
    });

    const quizLockedView = await renderQuizPage({
      ...baseRouteFields,
      params: { slug: course.slug, assessmentId: l2Quiz.id },
      currentPath: `/courses/${course.slug}/assessments/${l2Quiz.id}`,
      session: learnerSession,
      navigate: async () => {},
      rerender: async () => {},
    });
    assert.match(quizLockedView.html, /Locked progression gate/);

    // T02 & T03 & T07: Learner saves draft, uploads PDF, removes & re-uploads, submits v1
    await saveLessonAssignmentDraft(
      {
        assignmentId: createdAsg.id,
        responseText: 'Learner draft analysis text over 20 chars.',
        externalLinks: [],
        explanation: 'Learner draft explanation over 20 chars.',
      },
      client
    );
    const uploaded1 = await uploadLessonAssignmentFile(
      {
        userId: learnerSession.user.id,
        assignment: createdAsg,
        file: makeMockFile('draft-1.pdf', 'application/pdf', PDF_BYTES),
      },
      client
    );
    await removeLessonAssignmentDraftFile({ fileId: uploaded1.id, storagePath: uploaded1.storagePath }, client);
    const uploaded2 = await uploadLessonAssignmentFile(
      {
        userId: learnerSession.user.id,
        assignment: createdAsg,
        file: makeMockFile('final-brief.pdf', 'application/pdf', PDF_BYTES),
      },
      client
    );
    assert.equal(uploaded2.originalFilename, 'final-brief.pdf');

    const v1Sub = await submitLessonAssignment(
      {
        userId: learnerSession.user.id,
        assignmentId: createdAsg.id,
        responseText: 'Final written analysis meeting all deliverables.',
        externalLinks: [],
        explanation: 'Completed analysis and attached final PDF.',
      },
      client
    );
    assert.equal(v1Sub.versionNumber, 1);
    assert.equal(v1Sub.status, 'submitted');

    // Confirm L1 view now renders locked awaiting-review state and L2 still denied
    const l1PendingView = await renderCourseLessonPage({
      ...baseRouteFields,
      params: { slug: course.slug, phaseId: phase1.id, lessonId: lesson1.id },
      currentPath: `/courses/${course.slug}/phases/${phase1.id}/lessons/${lesson1.id}`,
      session: learnerSession,
      navigate: async () => {},
      rerender: async () => {},
    });
    assert.match(l1PendingView.html, /submitted &amp; locked for grading/i);
    assert.equal((await canAccessLesson(lesson2.id, client)).allowed, false);

    // T08-T10: Admin opens AdminSubmissionsPage Lesson Assignments tab, inspects, requests revision, learner submits v2, admin approves
    await auth.signIn({ email: adminSpec.authUser.email, password: 'password123' });
    const queue = await adminListLessonAssignmentSubmissions({ status: 'submitted' }, client);
    assert.equal(queue.items.length, 1);
    const detail = await adminGetLessonAssignmentSubmissionDetail(v1Sub.id, client);
    const files = detail.submission.files || [];
    assert.equal(files.length, 1);
    const signedUrl = await getSignedLessonAssignmentFileUrl(files[0].storagePath, client);
    assert.match(String(signedUrl), /signed/i);

    await adminReviewLessonAssignment(
      {
        submissionId: v1Sub.id,
        status: 'needs_revision',
        rubricScores: { r1: 6, r2: 6 },
        feedback: 'Please expand your risk mitigation section.',
      },
      client
    );

    // Render AdminSubmissionsPage on 'assignments' tab via DOM click
    const root = dom.createRoot();
    let adminRenderCount = 0;
    const renderAdminPage = async () => {
      adminRenderCount += 1;
      const view = await renderAdminSubmissionsPage({
        ...baseRouteFields,
        currentPath: '/admin/submissions',
        params: {},
        session: adminSession,
        navigate: async () => {},
        rerender: () => renderAdminPage(),
      });
      root.innerHTML = view.html;
      view.bind?.(/** @type {any} */ (root));
    };
    await renderAdminPage();
    const assignmentsTabBtn = root.querySelector('[data-queue-tab="assignments"]');
    assert.ok(assignmentsTabBtn);
    await assignmentsTabBtn.click();
    await flushMicrotasks();
    assert.ok(adminRenderCount >= 2);
    assert.match(root.innerHTML, /la-filter-status/);

    // Learner submits v2
    await auth.signIn({ email: learnerSpec.authUser.email, password: 'password123' });
    const v2Sub = await submitLessonAssignment(
      {
        userId: learnerSession.user.id,
        assignmentId: createdAsg.id,
        responseText: 'Revised written analysis including risk mitigation section.',
        externalLinks: [],
        explanation: 'Updated analysis with detailed risk mitigation.',
      },
      client
    );
    assert.equal(v2Sub.versionNumber, 2);

    // Admin approves v2 -> L2 unlocks and L1 marked complete
    await auth.signIn({ email: adminSpec.authUser.email, password: 'password123' });
    const approvedV2 = await adminReviewLessonAssignment(
      {
        submissionId: v2Sub.id,
        status: 'approved',
        rubricScores: { r1: 10, r2: 9 },
        feedback: 'Great revision and clear mitigation steps.',
      },
      client
    );
    assert.equal(approvedV2.status, 'approved');
    assert.equal(approvedV2.scoreTotal, 19);

    await auth.signIn({ email: learnerSpec.authUser.email, password: 'password123' });
    assert.equal((await canAccessLesson(lesson2.id, client)).allowed, true);

    const l2UnlockedView = await renderCourseLessonPage({
      ...baseRouteFields,
      params: { slug: course.slug, phaseId: phase1.id, lessonId: lesson2.id },
      currentPath: `/courses/${course.slug}/phases/${phase1.id}/lessons/${lesson2.id}`,
      session: learnerSession,
      navigate: async () => {},
      rerender: async () => {},
    });
    assert.doesNotMatch(l2UnlockedView.html, /Locked progression gate/);

    // Quiz on L2 also unlocks!
    const quizUnlockedView = await renderQuizPage({
      ...baseRouteFields,
      params: { slug: course.slug, assessmentId: l2Quiz.id },
      currentPath: `/courses/${course.slug}/assessments/${l2Quiz.id}`,
      session: learnerSession,
      navigate: async () => {},
      rerender: async () => {},
    });
    assert.doesNotMatch(quizUnlockedView.html, /Locked progression gate/);

    // Admin delete/archive preserves existing submission history
    await auth.signIn({ email: adminSpec.authUser.email, password: 'password123' });
    const archiveRes = await adminDeleteOrArchiveLessonAssignment(createdAsg.id, client);
    assert.equal(archiveRes.action, 'archived');
    const afterArchiveList = await getLessonAssignments(lesson1.id, { includeDrafts: true, client });
    assert.equal(afterArchiveList.find((a) => a.id === createdAsg.id)?.publicationStatus, 'archived');

    // T17 Capstone regression: existing challenge submit + review still works cleanly
    const challenge = db.tables.challenges.find((c) => c.course_id === course.id) || db.tables.challenges[0];
    if (challenge) {
      await auth.signIn({ email: learnerSpec.authUser.email, password: 'password123' });
      const capstoneSub = await submitChallengeEvidence(
        {
          userId: learnerSession.user.id,
          courseId: course.id,
          challengeId: challenge.id,
          evidenceUrl: 'https://example.com/capstone-demo',
          explanation: 'Capstone deliverable submitted after lesson assignments.',
        },
        client
      );
      assert.equal(capstoneSub.status, 'pending');

      const capRubric = Array.isArray(challenge.rubric) ? challenge.rubric : [];
      const capRubricScores = Object.fromEntries(
        capRubric.map((/** @type {any} */ r) => [r.id, r.maxPoints ?? r.max_points ?? 5])
      );
      const capRubricMax =
        challenge.max_score ??
        (capRubric.reduce(
          (/** @type {number} */ sum, /** @type {any} */ r) => sum + Number(r.maxPoints ?? r.max_points ?? 0),
          0
        ) ||
          10);

      await auth.signIn({ email: adminSpec.authUser.email, password: 'password123' });
      const reviewedCap = await adminReviewSubmission(
        {
          submissionId: capstoneSub.id,
          reviewerId: adminSession.user.id,
          status: 'approved',
          rubricScores: capRubricScores,
          rubricTotal: capRubricMax,
          rubricMax: capRubricMax,
          feedback: 'Capstone approved.',
        },
        client
      );
      assert.equal(reviewedCap.status, 'approved');
    }
  } finally {
    runSessionCleanup();
    dom.cleanup();
  }
});
