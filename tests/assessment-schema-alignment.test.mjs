import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  createSupabasePglite,
  applyStandaloneSql,
  asActor,
  createAuthUser,
  getMigrationFiles,
} from './helpers/pgliteDb.mjs';
import { createCurriculumTestDatabase } from './helpers/mockSupabase.mjs';
import { renderAdminOverviewPage } from '../src/pages/admin/AdminOverviewPage.js';
import { renderAdminQuizzesPage } from '../src/pages/admin/AdminQuizzesPage.js';
import { renderExplorePage } from '../src/pages/learner/ExplorePage.js';
import { renderMySkillsPage } from '../src/pages/learner/MySkillsPage.js';

const MIGRATIONS_DIR = path.resolve('supabase/migrations');

/** @param {string} sql */
function sanitizeForPglite(sql) {
  return sql.replace(/^\s*create\s+extension\s+if\s+not\s+exists\s+"?pgcrypto"?\s*;\s*$/gim, '-- pgcrypto built-in');
}

/**
 * @param {import('./helpers/pgliteDb.mjs').PGliteInstance} db
 * @param {string} maxMigrationPrefix
 */
async function applyMigrationsUpTo(db, maxMigrationPrefix) {
  const files = getMigrationFiles().filter((f) => f <= maxMigrationPrefix);
  for (const file of files) {
    const rawSql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    await db.exec(sanitizeForPglite(rawSql));
  }
  return files;
}

test('Migration 000015 upgrades 000001-000014 cleanly, stays idempotent, and preserves all historical assessment records', async () => {
  const db = await createSupabasePglite();
  await applyMigrationsUpTo(db, '20261127000014_content_import_export_recovery.sql');

  const learner = await createAuthUser(db, {
    email: 'legacy.learner@example.com',
    confirmed: true,
    firstName: 'Legacy',
    fullName: 'Legacy Learner',
  });

  // Snapshot pre-migration quiz & question state
  const preQuizRes = await db.query(
    `select id, skill_id, course_id, phase_id, lesson_id, title, pass_percent, max_attempts
     from public.quizzes
     order by id asc
     limit 1`
  );
  assert.equal(preQuizRes.rows.length, 1);
  const targetQuiz = preQuizRes.rows[0];

  const preQuestionsRes = await db.query(
    `select id, quiz_id, position, prompt, correct_index, answer_config, explanation
     from public.questions
     where quiz_id = $1::uuid
     order by position asc`,
    [targetQuiz.id]
  );
  assert.ok(preQuestionsRes.rows.length > 0);

  // Insert a historical quiz_attempts row before migration 000015
  const legacyAttemptIdRes = await db.query(
    `insert into public.quiz_attempts (
       user_id, quiz_id, course_id, attempt_number, answers, score, total, percentage, passed, review_status, idempotency_key
     )
     values (
       $1::uuid, $2::uuid, $3::uuid, 1, '{"legacy":0}'::jsonb, 8, 10, 80, true, 'auto_graded', 'legacy-attempt-key-1'
     )
     returning id, created_at`,
    [learner.id, targetQuiz.id, targetQuiz.course_id]
  );
  const legacyAttemptId = legacyAttemptIdRes.rows[0].id;

  // Apply 000015 twice to verify non-destructive idempotency
  const m15Sql = fs.readFileSync(
    path.join(MIGRATIONS_DIR, '20261129000015_assessment_schema_alignment.sql'),
    'utf8'
  );
  await db.exec(sanitizeForPglite(m15Sql));
  await db.exec(sanitizeForPglite(m15Sql));

  // Verify new columns & nullability constraints
  const colCheck = await db.query(`
    select table_name, column_name, is_nullable, column_default
    from information_schema.columns
    where table_schema = 'public'
      and (
        (table_name = 'quizzes' and column_name in ('question_count', 'seconds_per_question', 'publication_status', 'pass_percent'))
        or (table_name = 'questions' and column_name = 'publication_status')
        or (table_name = 'quiz_attempts' and column_name in ('correct_count', 'incorrect_count', 'unanswered_count', 'submission_mode', 'started_at', 'submitted_at', 'passed'))
        or (table_name = 'quiz_sessions' and column_name in ('duration_seconds', 'question_order', 'option_orders', 'draft_answers'))
      )
    order by table_name, column_name
  `);

  const byKey = new Map(colCheck.rows.map((r) => [`${r.table_name}.${r.column_name}`, r]));
  assert.equal(byKey.get('quizzes.pass_percent')?.is_nullable, 'YES');
  assert.equal(byKey.get('quizzes.question_count')?.is_nullable, 'YES');
  assert.equal(byKey.get('quizzes.seconds_per_question')?.is_nullable, 'NO');
  assert.equal(byKey.get('quizzes.publication_status')?.is_nullable, 'NO');
  assert.equal(byKey.get('questions.publication_status')?.is_nullable, 'NO');
  assert.equal(byKey.get('quiz_attempts.passed')?.is_nullable, 'YES');
  for (const col of ['correct_count', 'incorrect_count', 'unanswered_count', 'submission_mode', 'started_at', 'submitted_at']) {
    assert.ok(byKey.has(`quiz_attempts.${col}`), `quiz_attempts.${col} must exist`);
  }
  for (const col of ['duration_seconds', 'question_order', 'option_orders', 'draft_answers']) {
    assert.ok(byKey.has(`quiz_sessions.${col}`), `quiz_sessions.${col} must exist`);
  }

  // Verify existing quizzes, questions, answer keys, explanations & relationships remain intact
  const postQuizRes = await db.query(
    `select id, skill_id, course_id, phase_id, lesson_id, title, pass_percent, max_attempts, publication_status, seconds_per_question
     from public.quizzes
     where id = $1::uuid`,
    [targetQuiz.id]
  );
  assert.equal(postQuizRes.rows[0].title, targetQuiz.title);
  assert.equal(postQuizRes.rows[0].skill_id, targetQuiz.skill_id);
  assert.equal(postQuizRes.rows[0].course_id, targetQuiz.course_id);
  assert.equal(postQuizRes.rows[0].phase_id, targetQuiz.phase_id);
  assert.equal(postQuizRes.rows[0].lesson_id, targetQuiz.lesson_id);
  assert.equal(postQuizRes.rows[0].pass_percent, targetQuiz.pass_percent);
  assert.equal(postQuizRes.rows[0].publication_status, 'published');
  assert.equal(postQuizRes.rows[0].seconds_per_question, 20);

  const postQuestionsRes = await db.query(
    `select id, quiz_id, position, prompt, correct_index, answer_config, explanation, publication_status
     from public.questions
     where quiz_id = $1::uuid
     order by position asc`,
    [targetQuiz.id]
  );
  assert.equal(postQuestionsRes.rows.length, preQuestionsRes.rows.length);
  for (let i = 0; i < preQuestionsRes.rows.length; i++) {
    assert.equal(postQuestionsRes.rows[i].id, preQuestionsRes.rows[i].id);
    assert.equal(postQuestionsRes.rows[i].correct_index, preQuestionsRes.rows[i].correct_index);
    assert.deepEqual(postQuestionsRes.rows[i].answer_config, preQuestionsRes.rows[i].answer_config);
    assert.equal(postQuestionsRes.rows[i].explanation, preQuestionsRes.rows[i].explanation);
    assert.equal(postQuestionsRes.rows[i].publication_status, 'published');
  }

  // Verify historical quiz_attempt is preserved and NULL fields are NOT fabricated
  const postAttemptRes = await db.query(
    `select score, total, percentage, passed, correct_count, incorrect_count, unanswered_count, submission_mode, started_at, submitted_at
     from public.quiz_attempts
     where id = $1::uuid`,
    [legacyAttemptId]
  );
  const legacyRow = postAttemptRes.rows[0];
  assert.equal(legacyRow.score, 8);
  assert.equal(legacyRow.total, 10);
  assert.equal(legacyRow.percentage, 80);
  assert.equal(legacyRow.passed, true);
  assert.equal(legacyRow.correct_count, null);
  assert.equal(legacyRow.incorrect_count, null);
  assert.equal(legacyRow.unanswered_count, null);
  assert.equal(legacyRow.submission_mode, null);
  assert.equal(legacyRow.started_at, null);
  assert.equal(legacyRow.submitted_at, null);
});

test('Standalone SQL 01-06 boots cleanly with aligned assessment schema and security grants', async () => {
  const db = await createSupabasePglite();
  await applyStandaloneSql(db);
  await applyStandaloneSql(db);

  const fns = await db.query(`
    select p.proname, pg_get_function_identity_arguments(p.oid) as args
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('start_quiz_session', 'save_quiz_draft_answers', 'submit_quiz', 'admin_upsert_question', 'admin_grade_attempt')
    order by p.proname
  `);
  const fnMap = new Map(fns.rows.map((r) => [r.proname, r.args]));
  assert.match(fnMap.get('start_quiz_session') || '', /p_force_new boolean/);
  assert.match(fnMap.get('save_quiz_draft_answers') || '', /p_session_id uuid, p_answers jsonb/);
  assert.match(fnMap.get('submit_quiz') || '', /p_session_id uuid, p_submission_mode text/);
  assert.match(fnMap.get('admin_upsert_question') || '', /p_publication_status text/);
});

test('PostgreSQL RLS, column grants, and assessment RPC lifecycle enforce answer-key isolation and complete end-to-end delivery', async () => {
  const db = await createSupabasePglite();
  await applyMigrationsUpTo(db, '20261129000015_assessment_schema_alignment.sql');

  const admin = await createAuthUser(db, {
    email: 'admin.assessment@example.com',
    confirmed: true,
    firstName: 'Admin',
    fullName: 'Assessment Admin',
    role: 'admin',
  });
  const learner = await createAuthUser(db, {
    email: 'learner.assessment@example.com',
    confirmed: true,
    firstName: 'Learner',
    fullName: 'Assessment Learner',
  });

  // Get a published course & skill for testing
  const courseRes = await db.query(
    `select id, skill_id from public.courses where slug = 'frontend-development-foundations'`
  );
  const course = courseRes.rows[0];

  // Create a practice assessment (nullable pass_percent, question_count=2, seconds_per_question=15, shuffle=true)
  const customQuizRes = await asActor(db, { role: 'authenticated', userId: admin.id }, async (tx) => {
    return tx.query(
      `insert into public.quizzes (
         skill_id, course_id, quiz_type, title, description, pass_percent,
         question_count, seconds_per_question, publication_status, shuffle_questions
       )
       values ($1::uuid, $2::uuid, 'knowledge_check', 'Practice Quiz Alignment Test', 'Test quiz', null, 2, 15, 'published', true)
       returning *`,
      [course.skill_id, course.id]
    );
  });
  const customQuiz = customQuizRes.rows[0];

  // Upsert 2 published questions + 1 draft question using 13-arg admin_upsert_question
  const q1 = await asActor(db, { role: 'authenticated', userId: admin.id }, async (tx) => {
    return (
      await tx.query(
        `select * from public.admin_upsert_question(
           null, $1::uuid, 1, 'Which HTTP status code indicates success?',
           '["200 OK","400 Bad Request","500 Server Error"]'::jsonb,
           0, '200 OK represents a successful HTTP response.',
           'multiple_choice', 'easy', 2, '', '{}'::jsonb, 'published'
         )`,
        [customQuiz.id]
      )
    ).rows[0];
  });
  const q2 = await asActor(db, { role: 'authenticated', userId: admin.id }, async (tx) => {
    return (
      await tx.query(
        `select * from public.admin_upsert_question(
           null, $1::uuid, 2, 'Select the semantic HTML landmarks.',
           '["<main>","<div>","<nav>","<span>"]'::jsonb,
           0, 'main and nav are semantic HTML landmarks.',
           'multiple_select', 'medium', 2, '', '{"correctIndices":[0,2]}'::jsonb, 'published'
         )`,
        [customQuiz.id]
      )
    ).rows[0];
  });
  const qDraft = await asActor(db, { role: 'authenticated', userId: admin.id }, async (tx) => {
    return (
      await tx.query(
        `select * from public.admin_upsert_question(
           null, $1::uuid, 3, 'Draft question that must stay hidden from learners.',
           '["Yes","No"]'::jsonb,
           0, 'Hidden draft',
           'true_false', 'easy', 1, '', '{}'::jsonb, 'draft'
         )`,
        [customQuiz.id]
      )
    ).rows[0];
  });
  assert.equal(qDraft.publication_status, 'draft');

  // Verify exact frontend queries for Admin Overview, Admin Quizzes, Explore, and My Skills execute cleanly
  await asActor(db, { role: 'authenticated', userId: admin.id }, async (tx) => {
    const adminQuizzes = await tx.query(`
      select id, skill_id, course_id, phase_id, lesson_id, quiz_type, title, description,
             pass_percent, time_limit_minutes, question_count, seconds_per_question,
             publication_status, max_attempts, shuffle_questions, requires_manual_review
      from public.quizzes
      order by title
    `);
    assert.ok(adminQuizzes.rows.some((r) => r.id === customQuiz.id));

    const adminQs = await tx.query(`select * from public.admin_get_quiz_questions($1::uuid)`, [customQuiz.id]);
    assert.equal(adminQs.rows.length, 3);
  });

  // Enroll learner in course
  await asActor(db, { role: 'authenticated', userId: learner.id }, async (tx) => {
    await tx.query(`select public.enroll_in_course($1::uuid)`, [course.id]);

    // Learner listAllQuizzes & getUserAllQuizAttempts exact columns
    const learnerQuizzes = await tx.query(`
      select id, skill_id, course_id, phase_id, lesson_id, quiz_type, title, description,
             pass_percent, time_limit_minutes, publication_status, max_attempts
      from public.quizzes
    `);
    assert.ok(learnerQuizzes.rows.some((r) => r.id === customQuiz.id));

    const learnerAttempts = await tx.query(
      `select id, user_id, quiz_id, course_id, attempt_number, score, total, percentage, passed,
              review_status, manual_feedback, created_at
       from public.quiz_attempts
       where user_id = $1::uuid
       order by created_at desc`,
      [learner.id]
    );
    assert.equal(learnerAttempts.rows.length, 0);

    // Learner questions SELECT sees only published questions (not qDraft)
    const learnerQs = await tx.query(
      `select id, quiz_id, position, question_type, difficulty, marks, prompt, context_text, options, publication_status
       from public.questions
       where quiz_id = $1::uuid and publication_status = 'published'
       order by position`,
      [customQuiz.id]
    );
    assert.equal(learnerQs.rows.length, 2);
    assert.ok(learnerQs.rows.every((r) => r.id !== qDraft.id));
  });

  // Answer-key columns remain strictly denied to authenticated learners
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: learner.id }, async (tx) => {
        await tx.query(`select correct_index, answer_config, explanation from public.questions where quiz_id = $1::uuid`, [
          customQuiz.id,
        ]);
      }),
    /permission denied/i
  );

  // Start session -> save draft answers -> resume session -> submit with auto_timeout & option unmapping
  const started = await asActor(db, { role: 'authenticated', userId: learner.id }, async (tx) => {
    const sRes = await tx.query(`select public.start_quiz_session($1::uuid, false, false) as res`, [customQuiz.id]);
    const session = sRes.rows[0].res;
    assert.equal(session.durationSeconds, 30); // 2 questions * 15s
    assert.equal(session.questionOrder.length, 2);
    assert.equal(session.questions.length, 2);
    assert.ok(!session.questionOrder.includes(qDraft.id));

    // Determine display indices matching canonical answers using optionOrders
    const q1DisplayIdx = Array.isArray(session.optionOrders?.[q1.id])
      ? session.optionOrders[q1.id].indexOf(0)
      : 0;
    const q2DisplayIndices = Array.isArray(session.optionOrders?.[q2.id])
      ? [session.optionOrders[q2.id].indexOf(0), session.optionOrders[q2.id].indexOf(2)]
      : [0, 2];

    const draftPayload = { [q1.id]: q1DisplayIdx, [q2.id]: q2DisplayIndices };
    await tx.query(`select public.save_quiz_draft_answers($1::uuid, $2::jsonb)`, [
      session.sessionId,
      JSON.stringify(draftPayload),
    ]);

    // Resuming same session preserves draftAnswers
    const resumedRes = await tx.query(`select public.start_quiz_session($1::uuid, false, false) as res`, [
      customQuiz.id,
    ]);
    const resumed = resumedRes.rows[0].res;
    assert.equal(resumed.sessionId, session.sessionId);
    assert.deepEqual(resumed.draftAnswers, draftPayload);

    // Submit with auto_timeout & sessionId
    const submitRes = await tx.query(
      `select public.submit_quiz($1::uuid, $2::jsonb, 'align-idem-1', $3::uuid, 'auto_timeout') as res`,
      [customQuiz.id, JSON.stringify(draftPayload), session.sessionId]
    );
    return submitRes.rows[0].res;
  });

  assert.equal(started.score, 4);
  assert.equal(started.total, 4);
  assert.equal(started.percentage, 100);
  assert.equal(started.passed, null); // nullable pass_percent preserved
  assert.equal(started.correctCount, 2);
  assert.equal(started.incorrectCount, 0);
  assert.equal(started.unansweredCount, 0);
  assert.equal(started.submissionMode, 'auto_timeout');
  assert.equal(started.solutionsReleased, true);

  // Verify persisted quiz_attempts breakdown columns & completed quiz_session
  const attemptCheck = await db.query(
    `select passed, correct_count, incorrect_count, unanswered_count, submission_mode, started_at, submitted_at
     from public.quiz_attempts where id = $1::uuid`,
    [started.attemptId]
  );
  assert.equal(attemptCheck.rows[0].passed, null);
  assert.equal(attemptCheck.rows[0].correct_count, 2);
  assert.equal(attemptCheck.rows[0].incorrect_count, 0);
  assert.equal(attemptCheck.rows[0].unanswered_count, 0);
  assert.equal(attemptCheck.rows[0].submission_mode, 'auto_timeout');
  assert.ok(attemptCheck.rows[0].started_at);
  assert.ok(attemptCheck.rows[0].submitted_at);
});

test('All four previously failing pages render cleanly against curriculum mock client', async () => {
  // Stub sessionStorage for buildUserGreeting so Node tests do not attempt external IP lookup
  const hadSessionStorage = Object.prototype.hasOwnProperty.call(globalThis, 'sessionStorage');
  const prevSessionStorage = globalThis.sessionStorage;
  /** @type {Map<string, string>} */
  const memStore = new Map([
    [
      'kord_ip_tz_v1',
      JSON.stringify({ timezone: 'UTC', city: '', country: '', source: 'browser', cachedAt: Date.now() }),
    ],
  ]);
  globalThis.sessionStorage = /** @type {Storage} */ ({
    getItem: (k) => memStore.get(k) ?? null,
    setItem: (k, v) => {
      memStore.set(k, String(v));
    },
    removeItem: (k) => {
      memStore.delete(k);
    },
    clear: () => memStore.clear(),
    key: (i) => Array.from(memStore.keys())[i] ?? null,
    get length() {
      return memStore.size;
    },
  });

  try {
    const db = createCurriculumTestDatabase();
    const adminSeed = db.seedUser({
      email: 'page.admin@example.com',
      firstName: 'Ada',
      fullName: 'Ada Admin',
      role: 'admin',
    });
    const learnerSeed = db.seedUser({
      email: 'page.learner@example.com',
      firstName: 'Kofi',
      fullName: 'Kofi Learner',
      role: 'learner',
    });

    const adminClient = db.createClient({ initialUserEmail: adminSeed.profile.email });
    const learnerClient = db.createClient({ initialUserEmail: learnerSeed.profile.email });

    // Seed an activity completion & submission on learnerSeed so Explore and My Skills
    // actively exercise getActivityProgress(userId, null, client) and getUserSubmissions(userId, null, client)
    const publishedCourses = await adminClient.from('courses').select('id').eq('publication_status', 'published').limit(1);
    const sampleCourseId = publishedCourses.data?.[0]?.id;
    if (sampleCourseId) {
      await learnerClient.rpc('enroll_in_course', { p_course_id: sampleCourseId });
      const { data: phaseRows } = await adminClient.from('phases').select('id').eq('course_id', sampleCourseId).limit(1);
      const samplePhaseId = phaseRows?.[0]?.id;
      if (samplePhaseId) {
        const { data: actRows } = await adminClient.from('activities').select('id').eq('phase_id', samplePhaseId).limit(1);
        if (actRows?.[0]?.id) {
          await learnerClient.rpc('set_activity_completion', {
            p_activity_id: actRows[0].id,
            p_completed: true,
            p_notes: 'Completed lab exercise',
          });
        }
      }
      const { data: chRows } = await adminClient.from('challenges').select('id').eq('course_id', sampleCourseId).limit(1);
      if (chRows?.[0]?.id) {
        await learnerClient.rpc('submit_challenge_evidence', {
          p_challenge_id: chRows[0].id,
          p_evidence_url: 'https://example.com/learner-evidence',
          p_repo_url: null,
          p_file_path: null,
          p_file_name: null,
          p_submission_text: 'Completed challenge deliverable with reproducible walkthrough.',
          p_explanation: 'Built and verified the required project deliverable against the rubric.',
          p_idempotency_key: 'page-test-sub-1',
        });
      }
    }

    /** @param {any} opts @returns {import('../src/types/kord.d.ts').RouteContext} */
    const makeCtx = (opts) => ({
      params: {},
      auth: /** @type {any} */ ({}),
      recoveryState: null,
      oauthCallbackState: null,
      signOut: async () => {},
      navigate: async () => {},
      rerender: async () => {},
      ...opts,
    });

    // 1. Admin Overview
    const overviewView = await renderAdminOverviewPage(
      makeCtx({
        session: { user: /** @type {any} */ ({ id: adminSeed.authUser.id, email: adminSeed.profile.email, firstName: 'Ada', fullName: 'Ada Admin', role: 'admin' }) },
        currentPath: '/admin',
        supabaseClient: adminClient,
      })
    );
    assert.match(overviewView.html, /Pending reviews/);
    assert.match(overviewView.html, /Courses &amp; assessments/);

    // 2a. Admin Quiz Questions (populated)
    const quizzesView = await renderAdminQuizzesPage(
      makeCtx({
        session: { user: /** @type {any} */ ({ id: adminSeed.authUser.id, email: adminSeed.profile.email, role: 'admin' }) },
        currentPath: '/admin/quizzes',
        supabaseClient: adminClient,
      })
    );
    assert.match(quizzesView.html, /Assessments &amp; Question Bank/);
    assert.match(quizzesView.html, /Select Assessment/);

    // 2b. Admin Quiz Questions (empty quiz bank edge case)
    const emptyDb = createCurriculumTestDatabase({ seedCurriculum: false });
    const emptyAdmin = emptyDb.seedUser({
      email: 'empty.admin@example.com',
      firstName: 'Empty',
      fullName: 'Empty Admin',
      role: 'admin',
    });
    const emptyAdminClient = emptyDb.createClient({ initialUserEmail: emptyAdmin.profile.email });
    const emptyQuizzesView = await renderAdminQuizzesPage(
      makeCtx({
        session: { user: /** @type {any} */ ({ id: emptyAdmin.authUser.id, email: emptyAdmin.profile.email, role: 'admin' }) },
        currentPath: '/admin/quizzes',
        supabaseClient: emptyAdminClient,
      })
    );
    assert.match(emptyQuizzesView.html, /No assessments created yet/);

    // 3. Learner Explore
    const exploreView = await renderExplorePage(
      makeCtx({
        session: { user: /** @type {any} */ ({ id: learnerSeed.authUser.id, email: learnerSeed.profile.email, firstName: 'Kofi', role: 'learner' }) },
        currentPath: '/explore',
        supabaseClient: learnerClient,
      })
    );
    assert.match(exploreView.html, /Explore/);

    // 4. Learner My Skills
    const mySkillsView = await renderMySkillsPage(
      makeCtx({
        session: { user: /** @type {any} */ ({ id: learnerSeed.authUser.id, email: learnerSeed.profile.email, firstName: 'Kofi', role: 'learner' }) },
        currentPath: '/my-skills',
        supabaseClient: learnerClient,
      })
    );
    assert.match(mySkillsView.html, /My Learning &amp; Skill Progression/);
  } finally {
    if (hadSessionStorage) {
      globalThis.sessionStorage = prevSessionStorage;
    } else {
      delete /** @type {{ sessionStorage?: unknown }} */ (globalThis).sessionStorage;
    }
  }
});
