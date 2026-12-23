import test from 'node:test';
import assert from 'node:assert/strict';

import fs from 'node:fs';
import path from 'node:path';
import {
  createSupabasePglite,
  applyAllMigrations,
  applyMigrationsUpTo,
  applyStandaloneSql,
  asActor,
  createAuthUser,
} from './helpers/pgliteDb.mjs';

/** @typedef {import('./helpers/pgliteDb.mjs').PGliteInstance} PGliteInstance */

const SEEDED_FRONTEND_COURSE_SLUG = 'frontend-development-foundations';
const FIXTURE_FRONTEND_COURSE_SLUG = 'post-reset-frontend-foundations';
const FIXTURE_GRAPHICS_COURSE_SLUG = 'post-reset-graphics-foundations';

/**
 * Published quizzes shuffle options per session (000024), so answers
 * built from canonical answer keys must be expressed as display
 * indices for the session that will grade them.
 * @param {{ optionOrders?: Record<string, number[]> }} session
 * @param {Record<string, unknown>} canonicalAnswers
 * @returns {Record<string, unknown>}
 */
function toDisplayAnswers(session, canonicalAnswers) {
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const [qid, answer] of Object.entries(canonicalAnswers)) {
    const order = session?.optionOrders?.[qid];
    if (!Array.isArray(order)) { out[qid] = answer; continue; }
    out[qid] = Array.isArray(answer)
      ? answer.map((idx) => order.indexOf(Number(idx)))
      : typeof answer === 'number'
        ? order.indexOf(answer)
        : answer;
  }
  return out;
}

async function setupMigratedDb() {
  const db = await createSupabasePglite();
  await applyAllMigrations(db);
  return db;
}

/**
 * Seeds a clean published post-reset fixture catalog (2 skills, 2 courses, 2+ lessons, activity, quiz, capstone challenge)
 * so progression, RLS, quiz, challenge, dashboard, and bulk-import tests exercise the latest 000017 schema & functions.
 * @param {PGliteInstance} db
 */
async function seedPublishedCatalogForTests(db) {
  const cats = (await db.query(`select id, name from public.categories order by name asc limit 2`)).rows;
  const cat1 = cats[0];
  const cat2 = cats[1] || cats[0];

  const skill1 = (
    await db.query(
      `insert into public.skills (category_id, category, slug, title, level, summary, publication_status)
       values ($1::uuid, $2, 'post-reset-frontend-skill', 'Frontend Development', 'Beginner', 'Build accessible semantic interfaces.', 'published')
       returning id`,
      [cat1.id, cat1.name]
    )
  ).rows[0];
  const course1 = (
    await db.query(
      `insert into public.courses (
         skill_id, slug, title, description, difficulty, publication_status, outcomes, completion_rules
       )
       values (
         $1::uuid, $2, 'Post-Reset Frontend Foundations', 'Structured frontend course.', 'Beginner', 'draft',
         '["Build semantic HTML","Apply responsive layouts"]'::jsonb,
         '{"requireAllRequiredLessons":true,"requireAllActivities":true,"requireAllAssessments":true,"requireChallengeSubmission":true,"requireChallengeApproval":true}'::jsonb
       )
       returning id, skill_id, slug, title, version`,
      [skill1.id, FIXTURE_FRONTEND_COURSE_SLUG]
    )
  ).rows[0];
  await db.query(
    `insert into public.course_skills (course_id, skill_id, is_primary) values ($1::uuid, $2::uuid, true)`,
    [course1.id, skill1.id]
  );
  const phase1 = (
    await db.query(
      `insert into public.phases (course_id, position, title, summary, publication_status)
       values ($1::uuid, 1, 'Phase 1: Core Markup', 'Semantic structure and CSS layout', 'published')
       returning id, title, position`,
      [course1.id]
    )
  ).rows[0];
  const l1 = (
    await db.query(
      `insert into public.lessons (phase_id, position, title, introduction, summary, publication_status, is_required, est_minutes, blocks)
       values ($1::uuid, 1, 'Semantic HTML Landmarks', 'Intro 1', 'Summary 1', 'published', true, 20,
         '[{"id":"b1","type":"paragraph","text":"Semantic landmarks clarify document outline for assistive tools."}]'::jsonb)
       returning id, title, position, publication_status`,
      [phase1.id]
    )
  ).rows[0];
  const l2 = (
    await db.query(
      `insert into public.lessons (phase_id, position, title, introduction, summary, publication_status, is_required, est_minutes, blocks)
       values ($1::uuid, 2, 'Responsive CSS Grid', 'Intro 2', 'Summary 2', 'published', true, 25,
         '[{"id":"b2","type":"paragraph","text":"CSS Grid creates responsive multi-column tracks."}]'::jsonb)
       returning id, title, position, publication_status`,
      [phase1.id]
    )
  ).rows[0];
  await db.query(
    `insert into public.lesson_resources (lesson_id, title, url, resource_type)
     values ($1::uuid, 'HTML Reference', 'https://developer.mozilla.org/en-US/docs/Web/HTML', 'Documentation')`,
    [l1.id]
  );
  const act1 = (
    await db.query(
      `insert into public.activities (phase_id, position, title, description, instructions, expected_output, is_required)
       values ($1::uuid, 1, 'Audit Landmark Tree', 'Review document semantics.', 'Inspect landmark structure.', 'Summarize landmarks found.', true)
       returning id`,
      [phase1.id]
    )
  ).rows[0];
  const quiz1 = (
    await db.query(
      `insert into public.quizzes (course_id, phase_id, skill_id, quiz_type, title, description, publication_status, pass_percent, max_attempts)
       values ($1::uuid, $2::uuid, $3::uuid, 'phase', 'Phase 1 Check', 'Core markup quiz', 'published', 60, 3)
       returning id`,
      [course1.id, phase1.id, skill1.id]
    )
  ).rows[0];
  await db.query(
    `insert into public.questions (quiz_id, position, question_type, difficulty, marks, prompt, options, correct_index, answer_config, explanation, publication_status)
     values
       ($1::uuid, 1, 'multiple_choice', 'easy', 1, 'Which tag defines main content?', '["<div>","<main>","<span>"]'::jsonb, 1, '{}'::jsonb, '<main> marks primary content.', 'published'),
       ($1::uuid, 2, 'multiple_select', 'easy', 1, 'Select semantic landmarks.', '["<header>","<b>","<nav>"]'::jsonb, 0, '{"correctIndices":[0,2]}'::jsonb, 'Header and nav are landmarks.', 'published')`,
    [quiz1.id]
  );
  const challenge1 = (
    await db.query(
      `insert into public.challenges (
         course_id, phase_id, skill_id, title, brief, instructions, max_score, passing_score,
         allowed_evidence_types, allowed_mime_types, max_file_size_mb, rubric, publication_status
       )
       values (
         $1::uuid, $2::uuid, $3::uuid, 'Accessible Landing Build', 'Build a semantic responsive page.',
         'Submit live demo URL.', 20, 12,
         '["project_url","repo_url","screenshot"]'::jsonb, '["image/png","application/pdf"]'::jsonb, 5,
         '[{"id":"r1","label":"Semantic HTML","maxPoints":10,"weightPercent":50},{"id":"r2","label":"Responsive Grid","maxPoints":10,"weightPercent":50}]'::jsonb,
         'published'
       )
       returning id, rubric`,
      [course1.id, phase1.id, skill1.id]
    )
  ).rows[0];
  await db.query(`update public.courses set publication_status = 'published' where id = $1::uuid`, [course1.id]);

  const skill2 = (
    await db.query(
      `insert into public.skills (category_id, category, slug, title, level, summary, publication_status)
       values ($1::uuid, $2, 'post-reset-graphics-skill', 'Graphic Design', 'Beginner', 'Visual hierarchy and layout.', 'published')
       returning id`,
      [cat2.id, cat2.name]
    )
  ).rows[0];
  const course2 = (
    await db.query(
      `insert into public.courses (
         skill_id, slug, title, description, difficulty, publication_status, outcomes, completion_rules
       )
       values (
         $1::uuid, $2, 'Post-Reset Graphics Foundations', 'Design composition foundations.', 'Beginner', 'draft',
         '["Apply typographic hierarchy"]'::jsonb,
         '{"requireAllRequiredLessons":true,"requireAllActivities":false,"requireAllAssessments":false,"requireChallengeSubmission":false,"requireChallengeApproval":false}'::jsonb
       )
       returning id, skill_id, slug`,
      [skill2.id, FIXTURE_GRAPHICS_COURSE_SLUG]
    )
  ).rows[0];
  await db.query(
    `insert into public.course_skills (course_id, skill_id, is_primary) values ($1::uuid, $2::uuid, true)`,
    [course2.id, skill2.id]
  );
  const c2Phase = (
    await db.query(
      `insert into public.phases (course_id, position, title, publication_status)
       values ($1::uuid, 1, 'Visual Systems', 'published') returning id`,
      [course2.id]
    )
  ).rows[0];
  await db.query(
    `insert into public.lessons (phase_id, position, title, publication_status, is_required, est_minutes, blocks)
     values ($1::uuid, 1, 'Grid & Hierarchy', 'published', true, 15, '[{"id":"g1","type":"paragraph","text":"Visual hierarchy guides reader attention."}]'::jsonb)`,
    [c2Phase.id]
  );
  await db.query(`update public.courses set publication_status = 'published' where id = $1::uuid`, [course2.id]);

  return { skill1, course1, phase1, l1, l2, act1, quiz1, challenge1, skill2, course2 };
}

/** @param {PGliteInstance} db */
async function seedAdminAndLearners(db) {
  const admin = await createAuthUser(db, {
    email: 'admin.operator@example.com',
    confirmed: true,
    firstName: 'Admin',
    fullName: 'Kord Admin',
    role: 'admin',
  });
  const learnerA = await createAuthUser(db, {
    email: 'learner.a@example.com',
    confirmed: true,
    firstName: 'Learner',
    fullName: 'Learner Alpha',
  });
  const learnerB = await createAuthUser(db, {
    email: 'learner.b@example.com',
    confirmed: true,
    firstName: 'Learner',
    fullName: 'Learner Beta',
  });
  return { admin, learnerA, learnerB };
}

test('PostgreSQL Migrations 000001-000017 apply cleanly, stay idempotent on re-run, and match clean post-reset bootstrap', async () => {
  const db = await createSupabasePglite();
  await applyMigrationsUpTo(db, '20261130000016_lesson_assignments.sql');
  await applyMigrationsUpTo(db, '20261130000016_lesson_assignments.sql');
  const resetSql = fs.readFileSync(
    path.resolve('supabase/migrations/20261207000017_curriculum_reset_archive.sql'),
    'utf8'
  );
  await db.exec(resetSql);

  const initialCounts = await db.query(`
    select
      (select count(*)::int from public.categories) as cats,
      (select count(*)::int from public.opportunities) as opps,
      (select count(*)::int from public.skills) as total_skills,
      (select count(*)::int from public.skills where publication_status = 'published') as pub_skills,
      (select count(*)::int from public.skills where publication_status = 'archived') as arch_skills,
      (select count(*)::int from public.courses) as total_courses,
      (select count(*)::int from public.courses where publication_status = 'published') as pub_courses,
      (select count(*)::int from public.courses where publication_status = 'archived') as arch_courses,
      (select count(*)::int from public.quizzes where publication_status = 'published') as pub_quizzes,
      (select count(*)::int from public.challenges where publication_status = 'published') as pub_challenges
  `);
  assert.equal(initialCounts.rows[0].cats, 7);
  assert.ok(initialCounts.rows[0].opps >= 0);
  assert.ok(initialCounts.rows[0].arch_skills >= 4);
  assert.ok(initialCounts.rows[0].arch_courses >= 4);
  assert.equal(initialCounts.rows[0].pub_skills, 0);
  assert.equal(initialCounts.rows[0].pub_courses, 0);
  assert.equal(initialCounts.rows[0].pub_quizzes, 0);
  assert.equal(initialCounts.rows[0].pub_challenges, 0);

  // Re-applying curriculum reset migration 000017 must stay idempotent and produce zero duplicates
  await db.exec(resetSql);
  const secondCounts = await db.query(`
    select
      (select count(*)::int from public.categories) as cats,
      (select count(*)::int from public.opportunities) as opps,
      (select count(*)::int from public.skills) as total_skills,
      (select count(*)::int from public.skills where publication_status = 'published') as pub_skills,
      (select count(*)::int from public.skills where publication_status = 'archived') as arch_skills,
      (select count(*)::int from public.courses) as total_courses,
      (select count(*)::int from public.courses where publication_status = 'published') as pub_courses,
      (select count(*)::int from public.courses where publication_status = 'archived') as arch_courses,
      (select count(*)::int from public.quizzes where publication_status = 'published') as pub_quizzes,
      (select count(*)::int from public.challenges where publication_status = 'published') as pub_challenges
  `);
  assert.deepEqual(secondCounts.rows[0], initialCounts.rows[0]);

  // Standalone 01-06 bootstrap path produces clean zero-curriculum state with preserved categories & opportunities
  const standaloneDb = await createSupabasePglite();
  await applyStandaloneSql(standaloneDb);
  await applyStandaloneSql(standaloneDb);
  const standaloneCounts = await standaloneDb.query(`
    select
      (select count(*)::int from public.categories) as cats,
      (select count(*)::int from public.opportunities) as opps,
      (select count(*)::int from public.skills) as skills,
      (select count(*)::int from public.courses) as courses,
      (select count(*)::int from public.quizzes) as quizzes,
      (select count(*)::int from public.challenges) as challenges
  `);
  assert.equal(standaloneCounts.rows[0].cats, initialCounts.rows[0].cats);
  assert.equal(standaloneCounts.rows[0].opps, initialCounts.rows[0].opps);
  assert.equal(standaloneCounts.rows[0].skills, 0);
  assert.equal(standaloneCounts.rows[0].courses, 0);
  assert.equal(standaloneCounts.rows[0].quizzes, 0);
  assert.equal(standaloneCounts.rows[0].challenges, 0);
});

test('PostgreSQL Auth & Profiles: role escalation blocked, unconfirmed admin denied, service_role required for role assignment', async () => {
  const db = await setupMigratedDb();

  // Client metadata claiming role='admin' is ignored by handle_new_user
  const spoofedRes = await db.query(
    `insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
     values (gen_random_uuid(), 'spoofed@example.com', now(), '{"role":"admin","first_name":"Spoof"}'::jsonb)
     returning id`
  );
  const spoofedProfile = await db.query(
    `select role from public.profiles where id = $1::uuid`,
    [spoofedRes.rows[0].id]
  );
  assert.equal(spoofedProfile.rows[0].role, 'learner');

  // Unconfirmed designated admin email remains 'learner'
  const unconfirmedAdmin = await createAuthUser(db, {
    email: 'ethoppaofficial@gmail.com',
    confirmed: false,
    firstName: 'Pending',
  });
  assert.equal(unconfirmedAdmin.role, 'learner');

  // Confirmed signup also remains 'learner' unconditionally (no hardcoded email auto-promotion)
  await db.query(`delete from auth.users where id = $1::uuid`, [unconfirmedAdmin.id]);
  const confirmedAdmin = await createAuthUser(db, {
    email: 'ethoppaofficial@gmail.com',
    confirmed: true,
    firstName: 'Confirmed',
  });
  assert.equal(confirmedAdmin.role, 'learner');

  const learner = await createAuthUser(db, {
    email: 'normal.learner@example.com',
    confirmed: true,
    firstName: 'Normal',
  });

  // Learner can update first_name/full_name
  await asActor(db, { role: 'authenticated', userId: learner.id }, async (tx) => {
    const upd = await tx.query(
      `update public.profiles set first_name = 'Updated', full_name = 'Normal Updated' where id = $1::uuid returning first_name, role`,
      [learner.id]
    );
    assert.equal(upd.rows[0].first_name, 'Updated');
    assert.equal(upd.rows[0].role, 'learner');
  });

  // Learner cannot escalate role via direct UPDATE (column grant + RLS + trigger)
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: learner.id }, async (tx) => {
        await tx.query(`update public.profiles set role = 'admin' where id = $1::uuid`, [learner.id]);
      }),
    /permission denied|Privileged profile fields|row-level security/i
  );

  // Learner cannot invoke admin_assign_profile_role
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: learner.id }, async (tx) => {
        await tx.query(`select public.admin_assign_profile_role($1::uuid, 'admin')`, [learner.id]);
      }),
    /permission denied/i
  );

  // service_role CAN invoke admin_assign_profile_role
  await asActor(db, { role: 'service_role' }, async (tx) => {
    const promoted = await tx.query(
      `select role from public.admin_assign_profile_role($1::uuid, 'admin')`,
      [learner.id]
    );
    assert.equal(promoted.rows[0].role, 'admin');
  });
});

test('PostgreSQL RLS & Grants: strict anon blocks, column locks on questions, cross-learner isolation, and internal RPC locks', async () => {
  const db = await setupMigratedDb();
  const { admin, learnerA, learnerB } = await seedAdminAndLearners(db);
  const fixture = await seedPublishedCatalogForTests(db);

  const courseRow = fixture.course1;
  const quizRow = fixture.quiz1;
  const lessonRow = fixture.l1;

  // Learner A enrolls and completes 1 lesson
  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    await tx.query(`select public.enroll_in_course($1::uuid)`, [courseRow.id]);
    await tx.query(`select public.set_lesson_completion($1::uuid, true)`, [lessonRow.id]);
  });

  // Anon can read catalogue metadata, but SEC-03 gated content tables
  // (lessons, resources, activities, quizzes, challenges, questions,
  // assignments) are authenticated + enrollment/progression gated.
  await asActor(db, { role: 'anon' }, async (tx) => {
    for (const pubTable of ['categories', 'skills', 'courses', 'course_skills', 'phases', 'opportunities']) {
      const res = await tx.query(`select count(*)::int as n from public.${pubTable}`);
      assert.ok(res.rows[0].n >= 0, `anon should read ${pubTable}`);
    }
    const pubCourses = await tx.query(`select count(*)::int as n from public.courses`);
    assert.equal(pubCourses.rows[0].n, 2);
  });
  for (const gatedTable of ['lessons', 'lesson_resources', 'activities', 'lesson_assignments']) {
    await assert.rejects(
      () =>
        asActor(db, { role: 'anon' }, async (tx) => {
          await tx.query(`select * from public.${gatedTable} limit 1`);
        }),
      /permission denied/i,
      `anon must not select gated ${gatedTable}`
    );
  }

  // Learner cannot mutate catalog tables (blocked by catalog_admin_* RLS)
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: learnerA.id }, (tx) =>
        tx.query(`insert into public.opportunities (title, organization) values ('Fake', 'Hack')`)
      ),
    /row-level security|employer listings must belong to an organisation/i
  );

  for (const table of ['profiles', 'quizzes', 'questions', 'challenges', 'submissions', 'quiz_attempts', 'user_skills']) {
    await assert.rejects(
      () =>
        asActor(db, { role: 'anon' }, async (tx) => {
          await tx.query(`select * from public.${table} limit 1`);
        }),
      /permission denied/i,
      `anon must not select from ${table}`
    );
  }

  // Learner cannot select secret answer columns from public.questions
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
        await tx.query(`select id, correct_index from public.questions where quiz_id = $1::uuid`, [quizRow.id]);
      }),
    /permission denied/i
  );
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
        await tx.query(`select id, answer_config, explanation from public.questions where quiz_id = $1::uuid`, [quizRow.id]);
      }),
    /permission denied/i
  );

  // Learner CAN read safe question columns once enrolled
  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    const qs = await tx.query(
      `select id, quiz_id, position, question_type, difficulty, marks, prompt, context_text, options from public.questions where quiz_id = $1::uuid`,
      [quizRow.id]
    );
    assert.ok(qs.rows.length > 0);
  });

  // Learner cannot mutate user_skills, course_enrollments, quiz_attempts, submissions, or questions directly
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
        await tx.query(
          `insert into public.user_skills (user_id, skill_id, level) values ($1::uuid, $2::uuid, 'verified')`,
          [learnerA.id, courseRow.skill_id]
        );
      }),
    /permission denied/i
  );
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
        await tx.query(
          `update public.course_enrollments set status = 'completed', completion_state = 'completed_verified' where user_id = $1::uuid`,
          [learnerA.id]
        );
      }),
    /permission denied/i
  );
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
        await tx.query(`delete from public.questions where quiz_id = $1::uuid`, [quizRow.id]);
      }),
    /permission denied/i
  );

  // Learner B sees ZERO of Learner A's private records
  await asActor(db, { role: 'authenticated', userId: learnerB.id }, async (tx) => {
    for (const tbl of ['course_enrollments', 'course_completions', 'lesson_progress', 'user_skills']) {
      const r = await tx.query(`select count(*)::int as n from public.${tbl}`);
      assert.equal(r.rows[0].n, 0, `Learner B must see 0 rows in ${tbl}`);
    }
  });

  // Internal progression RPCs cannot be invoked by learners
  for (const fnCall of [
    `select public.evaluate_course_and_skill_progression('${learnerA.id}'::uuid, '${courseRow.id}'::uuid)`,
    `select public.upgrade_user_skill_level('${learnerA.id}'::uuid, '${courseRow.skill_id}'::uuid, 'verified')`,
    `select public.recompute_user_skill_level('${learnerA.id}'::uuid, '${courseRow.skill_id}'::uuid)`,
    `select public.recompute_course_progression_for_course('${courseRow.id}'::uuid)`,
  ]) {
    await assert.rejects(
      () => asActor(db, { role: 'authenticated', userId: learnerA.id }, (tx) => tx.query(fnCall)),
      /permission denied/i
    );
  }
  // Admin can insert and read draft courses; anon and learner see zero draft courses
  await asActor(db, { role: 'authenticated', userId: admin.id }, async (tx) => {
    const draft = await tx.query(
      `insert into public.courses (skill_id, slug, title, description, publication_status)
       values ($1::uuid, 'draft-only-course', 'Draft Course', 'Draft course invisible to learners', 'draft')
       returning id`,
      [courseRow.skill_id]
    );
    const adminSeen = await tx.query(`select count(*)::int as n from public.courses where id = $1::uuid`, [draft.rows[0].id]);
    assert.equal(adminSeen.rows[0].n, 1);
  });
  await asActor(db, { role: 'anon' }, async (tx) => {
    const anonDrafts = await tx.query(`select count(*)::int as n from public.courses where slug = 'draft-only-course'`);
    assert.equal(anonDrafts.rows[0].n, 0);
  });
  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    const learnerDrafts = await tx.query(`select count(*)::int as n from public.courses where slug = 'draft-only-course'`);
    assert.equal(learnerDrafts.rows[0].n, 0);
  });
});

test('PostgreSQL Progression: quizzes never grant demonstrated, 0-challenge courses stay practising, curriculum & revision trigger downward recomputation', async () => {
  const db = await setupMigratedDb();
  const { admin, learnerA } = await seedAdminAndLearners(db);
  const fixture = await seedPublishedCatalogForTests(db);

  // 1. Complete ALL lessons, activities, and quizzes on published Frontend fixture course (has capstone challenge)
  const course = fixture.course1;

  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    await tx.query(`select public.enroll_in_course($1::uuid)`, [course.id]);
  });

  const lessons = (
    await db.query(
      `select l.id from public.lessons l join public.phases p on p.id = l.phase_id where p.course_id = $1::uuid and l.publication_status = 'published' and l.is_required = true`,
      [course.id]
    )
  ).rows;
  const activities = (
    await db.query(
      `select a.id from public.activities a join public.phases p on p.id = a.phase_id where p.course_id = $1::uuid and a.is_required = true`,
      [course.id]
    )
  ).rows;

  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    for (const l of lessons) {
      await tx.query(`select public.set_lesson_completion($1::uuid, true)`, [l.id]);
    }
    for (const a of activities) {
      await tx.query(`select public.set_activity_completion($1::uuid, true, 'Done')`, [a.id]);
    }
  });

  // Pass every course quiz using trusted answer keys queried as postgres
  const quizzes = (await db.query(`select id from public.quizzes where course_id = $1::uuid`, [course.id])).rows;
  for (const qz of quizzes) {
    const questions = (
      await db.query(`select id, question_type, correct_index, answer_config from public.questions where quiz_id = $1::uuid`, [qz.id])
    ).rows;
    /** @type {Record<string, unknown>} */
    const answers = {};
    for (const q of questions) {
      if (q.question_type === 'multiple_select') answers[q.id] = q.answer_config.correctIndices;
      else if (q.question_type === 'fill_blank') answers[q.id] = q.answer_config.acceptedAnswers[0];
      else if (q.question_type === 'ordering') answers[q.id] = q.answer_config.correctOrder;
      else answers[q.id] = q.correct_index;
    }
    await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
      const session = (await tx.query(
        `select public.start_quiz_session($1::uuid) as s`, [qz.id]
      )).rows[0].s;
      const res = await tx.query(
        `select public.submit_quiz($1::uuid, $2::jsonb, $3, $4::uuid) as payload`,
        [qz.id, JSON.stringify(toDisplayAnswers(session, answers)), `pass-${qz.id}`, session.sessionId]
      );
      assert.equal(res.rows[0].payload.passed, true);
    });
  }

  // After quizzes & instructional items: awaiting_practical_assessment & skill = 'practising'
  let enr = (
    await db.query(`select status, completion_state from public.course_enrollments where user_id = $1::uuid and course_id = $2::uuid`, [learnerA.id, course.id])
  ).rows[0];
  let us = (
    await db.query(`select level from public.user_skills where user_id = $1::uuid and skill_id = $2::uuid`, [learnerA.id, course.skill_id])
  ).rows[0];
  assert.equal(enr.completion_state, 'awaiting_practical_assessment');
  assert.equal(enr.status, 'active');
  assert.equal(us.level, 'practising');

  // Submit capstone and approve as admin -> completed_verified & skill = 'verified'
  const ch = (await db.query(`select id, rubric from public.challenges where course_id = $1::uuid`, [course.id])).rows[0];
  /** @type {string} */
  let subId = '';
  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    const s = await tx.query(
      `select id from public.submit_challenge_evidence($1::uuid, 'https://example.com/app', null, null, null, '', 'Built accessible semantic UI with responsive layout checks.', 'cap-1')`,
      [ch.id]
    );
    subId = s.rows[0].id;
  });

  const maxRubric = Object.fromEntries(
    ch.rubric.map((/** @type {{ id: string; maxPoints: number }} */ r) => [r.id, r.maxPoints])
  );
  await asActor(db, { role: 'authenticated', userId: admin.id }, async (tx) => {
    await tx.query(
      `select public.review_submission($1::uuid, 'approved', $2::jsonb, 20, 20, 'Verified responsive UI deliverable')`,
      [subId, JSON.stringify(maxRubric)]
    );
  });

  enr = (
    await db.query(`select status, completion_state from public.course_enrollments where user_id = $1::uuid and course_id = $2::uuid`, [learnerA.id, course.id])
  ).rows[0];
  us = (
    await db.query(`select level from public.user_skills where user_id = $1::uuid and skill_id = $2::uuid`, [learnerA.id, course.skill_id])
  ).rows[0];
  assert.equal(enr.completion_state, 'completed_verified');
  assert.equal(enr.status, 'completed');
  assert.equal(us.level, 'verified');

  // Re-opening submission as needs_revision triggers DOWNWARD recalculation!
  const zeroRubric = Object.fromEntries(
    ch.rubric.map((/** @type {{ id: string }} */ r) => [r.id, 1])
  );
  await asActor(db, { role: 'authenticated', userId: admin.id }, async (tx) => {
    await tx.query(
      `select public.review_submission($1::uuid, 'needs_revision', $2::jsonb, 4, 20, 'Needs keyboard focus trap fix')`,
      [subId, JSON.stringify(zeroRubric)]
    );
  });
  enr = (
    await db.query(`select status, completion_state from public.course_enrollments where user_id = $1::uuid and course_id = $2::uuid`, [learnerA.id, course.id])
  ).rows[0];
  us = (
    await db.query(`select level from public.user_skills where user_id = $1::uuid and skill_id = $2::uuid`, [learnerA.id, course.skill_id])
  ).rows[0];
  assert.equal(enr.completion_state, 'awaiting_practical_assessment');
  assert.equal(enr.status, 'active');
  assert.equal(us.level, 'practising');

  // Re-approve and then test curriculum change trigger (adding a new required published lesson)
  await asActor(db, { role: 'authenticated', userId: admin.id }, async (tx) => {
    await tx.query(
      `select public.review_submission($1::uuid, 'approved', $2::jsonb, 20, 20, 'Focus trap fixed')`,
      [subId, JSON.stringify(maxRubric)]
    );
  });
  const firstPhaseId = (
    await db.query(`select id from public.phases where course_id = $1::uuid order by position asc limit 1`, [course.id])
  ).rows[0].id;
  await db.query(
    `insert into public.lessons (phase_id, position, title, publication_status, is_required, est_minutes)
     values ($1::uuid, 99, 'New Required Lesson', 'published', true, 15)`,
    [firstPhaseId]
  );
  enr = (
    await db.query(`select status, completion_state from public.course_enrollments where user_id = $1::uuid and course_id = $2::uuid`, [learnerA.id, course.id])
  ).rows[0];
  us = (
    await db.query(`select level from public.user_skills where user_id = $1::uuid and skill_id = $2::uuid`, [learnerA.id, course.skill_id])
  ).rows[0];
  assert.equal(enr.completion_state, 'in_progress');
  assert.equal(enr.status, 'active');
  assert.equal(us.level, 'demonstrated');

  // 2. Theory-only course (0 challenges) completes as 'completed' with practical_approved = false, skill capped at 'practising'
  const theorySkillId = (
    await db.query(
      `insert into public.skills (slug, title, category, level, summary, publication_status)
       values ('theory-only-skill', 'Theory Skill', 'Design', 'Beginner', 'Theory summary for test.', 'published')
       returning id`
    )
  ).rows[0].id;
  const theoryCourseId = (
    await db.query(
      `insert into public.courses (skill_id, slug, title, description, publication_status, outcomes, completion_rules)
       values ($1::uuid, 'theory-only-course', 'Theory Only Course', 'Theory course without challenges', 'draft',
         '["Understand theory foundations"]'::jsonb,
         '{"requireAllRequiredLessons":true,"requireAllActivities":false,"requireAllAssessments":false,"requireChallengeSubmission":false,"requireChallengeApproval":false}'::jsonb)
       returning id`,
      [theorySkillId]
    )
  ).rows[0].id;
  const theoryPhaseId = (
    await db.query(
      `insert into public.phases (course_id, position, title, publication_status) values ($1::uuid, 1, 'Phase 1', 'published') returning id`,
      [theoryCourseId]
    )
  ).rows[0].id;
  const theoryLessonId = (
    await db.query(
      `insert into public.lessons (phase_id, position, title, publication_status, is_required, est_minutes, blocks)
       values ($1::uuid, 1, 'Theory Lesson', 'published', true, 10, '[{"id":"blk-1","type":"paragraph","text":"Theory lesson material."}]'::jsonb) returning id`,
      [theoryPhaseId]
    )
  ).rows[0].id;
  await db.query(`update public.courses set publication_status = 'published' where id = $1::uuid`, [theoryCourseId]);

  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    await tx.query(`select public.enroll_in_course($1::uuid)`, [theoryCourseId]);
    await tx.query(`select public.set_lesson_completion($1::uuid, true)`, [theoryLessonId]);
  });

  const theoryCc = (
    await db.query(`select completion_state, practical_approved from public.course_completions where user_id = $1::uuid and course_id = $2::uuid`, [learnerA.id, theoryCourseId])
  ).rows[0];
  const theoryUs = (
    await db.query(`select level from public.user_skills where user_id = $1::uuid and skill_id = $2::uuid`, [learnerA.id, theorySkillId])
  ).rows[0];
  assert.equal(theoryCc.completion_state, 'completed');
  assert.equal(theoryCc.practical_approved, false);
  assert.equal(theoryUs.level, 'practising');
});

test('PostgreSQL Quizzes: all 10 question formats, validation, answer hiding, max_attempts, cross-quiz idempotency, and manual grading', async () => {
  const db = await setupMigratedDb();
  const { admin, learnerA } = await seedAdminAndLearners(db);
  const fixture = await seedPublishedCatalogForTests(db);

  const skillRow = fixture.skill1;

  const quizA = (
    await db.query(
      `insert into public.quizzes (skill_id, quiz_type, title, pass_percent, max_attempts)
       values ($1::uuid, 'skill_check', 'Comprehensive 10-Format Check', 70, 2)
       returning id`,
      [skillRow.id]
    )
  ).rows[0];
  const quizB = (
    await db.query(
      `insert into public.quizzes (skill_id, quiz_type, title, pass_percent, max_attempts)
       values ($1::uuid, 'skill_check', 'Secondary Quiz', 70, 2)
       returning id`,
      [skillRow.id]
    )
  ).rows[0];

  // Learner cannot call admin_upsert_question
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: learnerA.id }, (tx) =>
        tx.query(
          `select public.admin_upsert_question(null, $1::uuid, 1, 'Learner hack', '["A","B"]'::jsonb, 0, '')`,
          [quizA.id]
        )
      ),
    /Administrator access required/i
  );

  // Admin upsert rejects invalid multiple_select, ordering, fill_blank, true_false configs
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: admin.id }, (tx) =>
        tx.query(
          `select public.admin_upsert_question(null, $1::uuid, 1, 'Bad MS', '["A","B"]'::jsonb, 0, '', 'multiple_select', 'easy', 1, '', '{"correctIndices":[5]}'::jsonb)`,
          [quizA.id]
        )
      ),
    /out-of-range/i
  );
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: admin.id }, (tx) =>
        tx.query(
          `select public.admin_upsert_question(null, $1::uuid, 1, 'Bad Ord', '["A","B","C"]'::jsonb, 0, '', 'ordering', 'easy', 1, '', '{"correctOrder":[0,0,1]}'::jsonb)`,
          [quizA.id]
        )
      ),
    /distinct indices/i
  );
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: admin.id }, (tx) =>
        tx.query(
          `select public.admin_upsert_question(null, $1::uuid, 1, 'Bad FB', '[]'::jsonb, 0, '', 'fill_blank', 'easy', 1, '', '{"acceptedAnswers":[""]}'::jsonb)`,
          [quizA.id]
        )
      ),
    /non-empty acceptedAnswers/i
  );
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: admin.id }, (tx) =>
        tx.query(
          `select public.admin_upsert_question(null, $1::uuid, 1, 'Bad TF', '["True","False"]'::jsonb, 2, '', 'true_false', 'easy', 1, '', '{}'::jsonb)`,
          [quizA.id]
        )
      ),
    /out of bounds/i
  );

  // Insert all 7 auto-graded question formats onto quizA + verify delete works
  /** @type {Record<string, string>} */
  const createdIds = {};
  await asActor(db, { role: 'authenticated', userId: admin.id }, async (tx) => {
    const specs = [
      ['mc', 'multiple_choice', '["Red","Blue"]', 1, '{}'],
      ['ms', 'multiple_select', '["A","B","C"]', 0, '{"correctIndices":[0,2]}'],
      ['tf', 'true_false', '[]', 0, '{}'],
      ['fb', 'fill_blank', '[]', 0, '{"acceptedAnswers":["Semantic HTML"]}'],
      ['ord', 'ordering', '["Step 1","Step 2","Step 3"]', 0, '{"correctOrder":[2,0,1]}'],
      ['scen', 'scenario', '["Opt 0","Opt 1"]', 1, '{}'],
      ['case', 'case_study', '["Opt 0","Opt 1"]', 0, '{}'],
      ['del', 'multiple_choice', '["X","Y"]', 0, '{}'],
    ];
    for (const [k, qtype, opts, cidx, cfg] of specs) {
      const r = await tx.query(
        `select id from public.admin_upsert_question(null, $1::uuid, null, $2, $3::jsonb, $4, 'Explained rationale', $5, 'medium', 1, '', $6::jsonb)`,
        [quizA.id, `Question ${k}`, opts, cidx, qtype, cfg]
      );
      createdIds[k] = r.rows[0].id;
    }
    const delRes = await tx.query(`select public.admin_delete_question($1::uuid, $2::uuid) as deleted`, [quizA.id, createdIds.del]);
    assert.equal(delRes.rows[0].deleted, true);
  });

  // Attempt 1 (wrong ordering/multiple_select with invalid bounds must score 0 and withhold solutions)
  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    const failRes = await tx.query(
      `select public.submit_quiz($1::uuid, $2::jsonb, 'shared-key-1') as res`,
      [
        quizA.id,
        JSON.stringify({
          [createdIds.mc]: 0,
          [createdIds.ms]: [0, 99, 2],
          [createdIds.tf]: 1,
          [createdIds.fb]: 'wrong',
          [createdIds.ord]: [2, 99, 0, 1],
          __overrideScore: 999,
        }),
      ]
    );
    const payload = failRes.rows[0].res;
    assert.equal(payload.attemptNumber, 1);
    assert.equal(payload.score, 0);
    assert.equal(payload.passed, false);
    assert.equal(payload.solutionsReleased, false);
    for (const item of payload.results) {
      assert.equal(item.correctIndex, null);
      assert.equal(item.explanation, null);
      assert.deepEqual(item.answerConfig, {});
    }
  });

  // Reusing same idempotency key on quizB MUST fail
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: learnerA.id }, (tx) =>
        tx.query(`select public.submit_quiz($1::uuid, '{}'::jsonb, 'shared-key-1')`, [quizB.id])
      ),
    /different assessment/i
  );

  // Replaying same idempotency key on quizA returns identical attempt & full sanitized results
  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    const replayRes = await tx.query(
      `select public.submit_quiz($1::uuid, '{}'::jsonb, 'shared-key-1') as res`,
      [quizA.id]
    );
    assert.equal(replayRes.rows[0].res.attemptNumber, 1);
    assert.equal(replayRes.rows[0].res.results.length, 7);
    assert.equal(replayRes.rows[0].res.solutionsReleased, false);
  });

  // Attempt 2 (all 7 right -> passed = true, solutionsReleased = true)
  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    const passRes = await tx.query(
      `select public.submit_quiz($1::uuid, $2::jsonb, 'key-pass-2') as res`,
      [
        quizA.id,
        JSON.stringify({
          [createdIds.mc]: 1,
          [createdIds.ms]: [2, 0],
          [createdIds.tf]: 0,
          [createdIds.fb]: '  semantic   html ',
          [createdIds.ord]: [2, 0, 1],
          [createdIds.scen]: 1,
          [createdIds.case]: 0,
        }),
      ]
    );
    const payload = passRes.rows[0].res;
    assert.equal(payload.score, 7);
    assert.equal(payload.total, 7);
    assert.equal(payload.percentage, 100);
    assert.equal(payload.passed, true);
    assert.equal(payload.solutionsReleased, true);
    assert.ok(payload.results.every((/** @type {{ explanation: string | null }} */ r) => r.explanation === 'Explained rationale'));
  });

  // Attempt 3 exceeds max_attempts = 2
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: learnerA.id }, (tx) =>
        tx.query(`select public.submit_quiz($1::uuid, '{}'::jsonb, 'key-3')`, [quizA.id])
      ),
    /Maximum number of attempts/i
  );

  // Manual formats (short_answer, long_form, practical_submission) + admin_grade_attempt validation
  /** @type {Record<string, string>} */
  const manualIds = {};
  await asActor(db, { role: 'authenticated', userId: admin.id }, async (tx) => {
    for (const qtype of ['short_answer', 'long_form', 'practical_submission']) {
      const r = await tx.query(
        `select id from public.admin_upsert_question(null, $1::uuid, null, $2, '[]'::jsonb, 0, 'Manual check', $3, 'hard', 5, '', '{}'::jsonb)`,
        [quizB.id, `Written ${qtype}`, qtype]
      );
      manualIds[qtype] = r.rows[0].id;
    }
  });

  /** @type {string} */
  let manualAttemptId = '';
  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    const r = await tx.query(
      `select public.submit_quiz($1::uuid, $2::jsonb, 'manual-1') as res`,
      [
        quizB.id,
        JSON.stringify({
          [manualIds.short_answer]: 'Short response',
          [manualIds.long_form]: 'Detailed explanation',
          [manualIds.practical_submission]: 'Link to deliverable',
        }),
      ]
    );
    manualAttemptId = r.rows[0].res.attemptId;
    assert.equal(r.rows[0].res.reviewStatus, 'pending_review');
    assert.equal(r.rows[0].res.passed, false);
  });

  // Admin grade validation: rejects missing manual score, out-of-range score, empty feedback, and learner caller
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: learnerA.id }, (tx) =>
        tx.query(
          `select public.admin_grade_attempt($1::uuid, $2::jsonb, 'Attempted self-grade')`,
          [manualAttemptId, JSON.stringify({ [manualIds.short_answer]: 5, [manualIds.long_form]: 5, [manualIds.practical_submission]: 5 })]
        )
      ),
    /Administrator access required/i
  );
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: admin.id }, (tx) =>
        tx.query(
          `select public.admin_grade_attempt($1::uuid, $2::jsonb, 'Missing one')`,
          [manualAttemptId, JSON.stringify({ [manualIds.short_answer]: 5 })]
        )
      ),
    /Manual score missing/i
  );
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: admin.id }, (tx) =>
        tx.query(
          `select public.admin_grade_attempt($1::uuid, $2::jsonb, 'Too high')`,
          [manualAttemptId, JSON.stringify({ [manualIds.short_answer]: 9, [manualIds.long_form]: 5, [manualIds.practical_submission]: 5 })]
        )
      ),
    /must be between 0 and 5/i
  );

  // Valid admin grading passes attempt cleanly
  await asActor(db, { role: 'authenticated', userId: admin.id }, async (tx) => {
    const graded = await tx.query(
      `select score, total, percentage, passed, review_status from public.admin_grade_attempt($1::uuid, $2::jsonb, 'Solid written work')`,
      [
        manualAttemptId,
        JSON.stringify({
          [manualIds.short_answer]: 4,
          [manualIds.long_form]: 5,
          [manualIds.practical_submission]: 4,
        }),
      ]
    );
    assert.equal(graded.rows[0].score, 13);
    assert.equal(graded.rows[0].total, 15);
    assert.equal(graded.rows[0].percentage, 87);
    assert.equal(graded.rows[0].passed, true);
    assert.equal(graded.rows[0].review_status, 'reviewed');
  });
});

test('PostgreSQL Submissions & Storage: folder/extension/MIME/size/ownership checks, rubric enforcement, and orphan-only delete', async () => {
  const db = await setupMigratedDb();
  const { admin, learnerA, learnerB } = await seedAdminAndLearners(db);
  const fixture = await seedPublishedCatalogForTests(db);

  const skillId = fixture.skill1.id;
  const restrictedChallenge = (
    await db.query(
      `insert into public.challenges (
         skill_id, title, brief, instructions, max_score, passing_score,
         allowed_evidence_types, allowed_mime_types, max_file_size_mb, rubric
       )
       values (
         $1::uuid, 'Strict Image Challenge', 'Upload a verified screenshot PNG only under 2 MB.',
         'Screenshot PNG only', 10, 7,
         '["screenshot","project_url"]'::jsonb, '["image/png"]'::jsonb, 2,
         '[{"id":"c1","label":"Visual","maxPoints":5,"weightPercent":50},{"id":"c2","label":"Accuracy","maxPoints":5,"weightPercent":50}]'::jsonb
       )
       returning id`,
      [skillId]
    )
  ).rows[0];

  // Storage RLS: block traversal, leading slash, foreign folder, blocked extension
  for (const badPath of [
    `${learnerA.id}/../evil.png`,
    `/${learnerA.id}/shot.png`,
    `${learnerB.id}/shot.png`,
    `${learnerA.id}/sub/payload.svg`,
  ]) {
    await assert.rejects(
      () =>
        asActor(db, { role: 'authenticated', userId: learnerA.id }, (tx) =>
          tx.query(
            `insert into storage.objects (bucket_id, name, owner, owner_id, metadata) values ('evidence', $1, $2::uuid, $3, '{"size":1024,"mimetype":"image/png"}'::jsonb)`,
            [badPath, learnerA.id, learnerA.id]
          )
        ),
      /row-level security/i,
      `Storage upload should reject ${badPath}`
    );
  }

  // Upload valid, wrong-MIME, oversized, and cross-user objects for server-side validation checks
  const validPath = `${learnerA.id}/${restrictedChallenge.id}/valid-shot.png`;
  const wrongMimePath = `${learnerA.id}/${restrictedChallenge.id}/wrong-mime.pdf`;
  const oversizedPath = `${learnerA.id}/${restrictedChallenge.id}/too-big.png`;
  const learnerBPath = `${learnerB.id}/${restrictedChallenge.id}/b-shot.png`;

  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    await tx.query(
      `insert into storage.objects (bucket_id, name, owner, owner_id, metadata) values
       ('evidence', $1, $4::uuid, $5, '{"size":204800,"mimetype":"image/png"}'::jsonb),
       ('evidence', $2, $4::uuid, $5, '{"size":10240,"mimetype":"application/pdf"}'::jsonb),
       ('evidence', $3, $4::uuid, $5, '{"size":5242880,"mimetype":"image/png"}'::jsonb)`,
      [validPath, wrongMimePath, oversizedPath, learnerA.id, learnerA.id]
    );
  });
  await asActor(db, { role: 'authenticated', userId: learnerB.id }, async (tx) => {
    await tx.query(
      `insert into storage.objects (bucket_id, name, owner, owner_id, metadata) values
       ('evidence', $1, $2::uuid, $3, '{"size":204800,"mimetype":"image/png"}'::jsonb)`,
      [learnerBPath, learnerB.id, learnerB.id]
    );
  });

  // Cross-learner read on storage.objects is denied
  await asActor(db, { role: 'authenticated', userId: learnerB.id }, async (tx) => {
    const visible = await tx.query(`select name from storage.objects where name = $1`, [validPath]);
    assert.equal(visible.rows.length, 0);
  });

  // submit_challenge_evidence rejects disallowed repo_url, written, wrong MIME, oversized file, and foreign file
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: learnerA.id }, (tx) =>
        tx.query(
          `select public.submit_challenge_evidence($1::uuid, null, 'https://github.com/u/r', null, null, '', 'Submitted repository URL when disallowed.', 'bad-repo')`,
          [restrictedChallenge.id]
        )
      ),
    /Repository URL submissions are not permitted/i
  );
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: learnerA.id }, (tx) =>
        tx.query(
          `select public.submit_challenge_evidence($1::uuid, null, null, null, null, 'Long written text exceeding twenty characters', 'Submitted written text when disallowed.', 'bad-text')`,
          [restrictedChallenge.id]
        )
      ),
    /Written (?:text deliverables|narrative submissions) are not permitted/i
  );
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: learnerA.id }, (tx) =>
        tx.query(
          `select public.submit_challenge_evidence($1::uuid, null, null, $2, 'wrong-mime.pdf', '', 'Wrong MIME PDF uploaded against PNG challenge.', 'bad-mime')`,
          [restrictedChallenge.id, wrongMimePath]
        )
      ),
    /Uploaded file MIME type \(application\/pdf\) is not accepted/i
  );
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: learnerA.id }, (tx) =>
        tx.query(
          `select public.submit_challenge_evidence($1::uuid, null, null, $2, 'too-big.png', '', 'Oversized PNG file exceeding 2MB limit.', 'bad-size')`,
          [restrictedChallenge.id, oversizedPath]
        )
      ),
    /exceeds the 2 MB size limit/i
  );
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: learnerA.id }, (tx) =>
        tx.query(
          `select public.submit_challenge_evidence($1::uuid, null, null, $2, 'b-shot.png', '', 'Attempting to attach learner B file.', 'bad-owner')`,
          [restrictedChallenge.id, learnerBPath]
        )
      ),
    /must belong to your private user folder/i
  );

  // Valid submission succeeds & blocks deletion of referenced file while allowing orphan deletion
  /** @type {string} */
  let subId = '';
  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    const s = await tx.query(
      `select id, rubric_max from public.submit_challenge_evidence($1::uuid, 'https://example.com/live', null, $2, 'valid-shot.png', '', 'Uploaded valid PNG screenshot under 2MB.', 'valid-sub-1')`,
      [restrictedChallenge.id, validPath]
    );
    subId = s.rows[0].id;
    assert.equal(s.rows[0].rubric_max, 10);

    // Deleting referenced evidence file is denied by RLS
    const delSubmitted = await tx.query(`delete from storage.objects where name = $1 returning name`, [validPath]);
    assert.equal(delSubmitted.rows.length, 0);

    // Deleting unreferenced orphan upload succeeds
    const delOrphan = await tx.query(`delete from storage.objects where name = $1 returning name`, [wrongMimePath]);
    assert.equal(delOrphan.rows.length, 1);
  });

  // Learner cannot call review_submission
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: learnerA.id }, (tx) =>
        tx.query(
          `select public.review_submission($1::uuid, 'approved', '{"c1":5,"c2":5}'::jsonb, 10, 10, 'Self approve')`,
          [subId]
        )
      ),
    /Administrator access required/i
  );

  // Admin review enforces rubric criterion keys, bounds, and passing score
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: admin.id }, (tx) =>
        tx.query(
          `select public.review_submission($1::uuid, 'approved', '{"c1":5}'::jsonb, 5, 10, 'Missing c2')`,
          [subId]
        )
      ),
    /Rubric score missing for criterion c2/i
  );
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: admin.id }, (tx) =>
        tx.query(
          `select public.review_submission($1::uuid, 'approved', '{"c1":2,"c2":2}'::jsonb, 4, 10, 'Below pass')`,
          [subId]
        )
      ),
    /passing score/i
  );

  await asActor(db, { role: 'authenticated', userId: admin.id }, async (tx) => {
    const rev = await tx.query(
      `select status, rubric_total, rubric_max from public.review_submission($1::uuid, 'approved', '{"c1":4,"c2":5}'::jsonb, 9, 10, 'Clean screenshot evidence')`,
      [subId]
    );
    assert.equal(rev.rows[0].status, 'approved');
    assert.equal(rev.rows[0].rubric_total, 9);
    assert.equal(rev.rows[0].rubric_max, 10);
  });
});

test('PostgreSQL get_dashboard() SQL Contract: all 7 test cases + cross-user & anon isolation', async () => {
  const db = await setupMigratedDb();
  const { admin, learnerA, learnerB } = await seedAdminAndLearners(db);
  const fixture = await seedPublishedCatalogForTests(db);

  // Case 1 & 6: Brand-new learner with zero activity & zero attempts
  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    const r = await tx.query(`select public.get_dashboard() as d`);
    const d = r.rows[0].d;
    assert.equal(d.learning.activeCourses, 0);
    assert.equal(d.learning.pausedCourses, 0);
    assert.equal(d.learning.completedCourses, 0);
    assert.equal(d.learning.completedLessons, 0);
    assert.equal(d.learning.minutesLearned, 0);
    assert.equal(d.understanding.passedQuizzes, 0);
    assert.equal(d.understanding.totalAttempts, 0);
    assert.equal(d.understanding.averageScore, 0);
    assert.deepEqual(d.enrolledCourses, []);
    assert.deepEqual(d.archivedCourses, []);
    assert.deepEqual(d.skillLevels, []);
    assert.deepEqual(d.archivedSkillLevels, []);
    assert.equal(d.weeklyMinutes.length, 9);
    assert.equal(d.hourlyDistribution.length, 6);
    assert.ok(d.weeklyMinutes.every((/** @type {{ minutes: number }} */ w) => w.minutes === 0));
    assert.ok(d.hourlyDistribution.every((/** @type {{ minutes: number }} */ h) => h.minutes === 0));
  });

  // Case 2: Learner with 1 enrolled course
  const c1 = fixture.course1;
  const c2 = fixture.course2;
  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    await tx.query(`select public.enroll_in_course($1::uuid)`, [c1.id]);
    const d = (await tx.query(`select public.get_dashboard() as d`)).rows[0].d;
    assert.equal(d.learning.activeCourses, 1);
    assert.equal(d.enrolledCourses.length, 1);
    assert.equal(d.enrolledCourses[0].slug, FIXTURE_FRONTEND_COURSE_SLUG);
    assert.equal(d.enrolledCourses[0].progress.isCompleted, false);
  });

  // Case 3: Learner with multiple courses (1 active + 1 completed theory course)
  const theorySkillId = (
    await db.query(
      `insert into public.skills (slug, title, category, level, summary, publication_status)
       values ('dash-theory-skill', 'Dash Theory', 'Design', 'Beginner', 'Summary.', 'published') returning id`
    )
  ).rows[0].id;
  const theoryCourseId = (
    await db.query(
      `insert into public.courses (skill_id, slug, title, description, publication_status, outcomes, completion_rules)
       values ($1::uuid, 'dash-theory-course', 'Dash Theory Course', 'Dash theory course', 'draft',
         '["Complete dashboard theory"]'::jsonb,
         '{"requireAllRequiredLessons":true,"requireAllActivities":false,"requireAllAssessments":false,"requireChallengeSubmission":false,"requireChallengeApproval":false}'::jsonb) returning id`,
      [theorySkillId]
    )
  ).rows[0].id;
  const tPhaseId = (
    await db.query(`insert into public.phases (course_id, position, title, publication_status) values ($1::uuid, 1, 'P1', 'published') returning id`, [theoryCourseId])
  ).rows[0].id;
  const tLessonId = (
    await db.query(
      `insert into public.lessons (phase_id, position, title, publication_status, is_required, est_minutes, blocks)
       values ($1::uuid, 1, 'L1', 'published', true, 30, '[{"id":"blk-1","type":"paragraph","text":"Dashboard theory lesson."}]'::jsonb) returning id`,
      [tPhaseId]
    )
  ).rows[0].id;
  await db.query(`update public.courses set publication_status = 'published' where id = $1::uuid`, [theoryCourseId]);

  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    await tx.query(`select public.enroll_in_course($1::uuid)`, [c2.id]);
    await tx.query(`select public.set_course_enrollment_status($1::uuid, 'paused')`, [c2.id]);
    await tx.query(`select public.enroll_in_course($1::uuid)`, [theoryCourseId]);
    await tx.query(`select public.set_lesson_completion($1::uuid, true)`, [tLessonId]);
  });

  // Case 4: Set deterministic UTC completed_at timestamp (10:30 UTC today) -> verifies weeklyMinutes & 09-12 hourlyDistribution
  const nowUtc = new Date();
  nowUtc.setUTCHours(10, 30, 0, 0);
  await db.query(
    `update public.lesson_progress set completed_at = $1::timestamptz where user_id = $2::uuid and lesson_id = $3::uuid`,
    [nowUtc.toISOString(), learnerA.id, tLessonId]
  );

  // Case 5: Quiz attempts (1 fail at 0% + 1 pass at 100% -> averageScore = 50, passedQuizzes = 1, totalAttempts = 2)
  const q1 = (await db.query(`select id from public.quizzes where course_id = $1::uuid limit 1`, [c1.id])).rows[0];
  const q1Questions = (
    await db.query(`select id, question_type, correct_index, answer_config from public.questions where quiz_id = $1::uuid`, [q1.id])
  ).rows;
  /** @type {Record<string, unknown>} */
  const wrongAns = {};
  /** @type {Record<string, unknown>} */
  const rightAns = {};
  for (const q of q1Questions) {
    wrongAns[q.id] = q.correct_index === 0 ? 1 : 0;
    if (q.question_type === 'multiple_select') rightAns[q.id] = q.answer_config.correctIndices;
    else if (q.question_type === 'fill_blank') rightAns[q.id] = q.answer_config.acceptedAnswers[0];
    else if (q.question_type === 'ordering') rightAns[q.id] = q.answer_config.correctOrder;
    else rightAns[q.id] = q.correct_index;
  }

  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    const failSession = (await tx.query(
      `select public.start_quiz_session($1::uuid) as s`, [q1.id]
    )).rows[0].s;
    await tx.query(
      `select public.submit_quiz($1::uuid, $2::jsonb, 'dash-fail', $3::uuid)`,
      [q1.id, JSON.stringify(toDisplayAnswers(failSession, wrongAns)), failSession.sessionId]
    );
    const passSession = (await tx.query(
      `select public.start_quiz_session($1::uuid) as s`, [q1.id]
    )).rows[0].s;
    await tx.query(
      `select public.submit_quiz($1::uuid, $2::jsonb, 'dash-pass', $3::uuid)`,
      [q1.id, JSON.stringify(toDisplayAnswers(passSession, rightAns)), passSession.sessionId]
    );

    const d = (await tx.query(`select public.get_dashboard() as d`)).rows[0].d;
    assert.equal(d.learning.activeCourses, 1);
    assert.equal(d.learning.pausedCourses, 1);
    assert.equal(d.learning.completedCourses, 1);
    assert.equal(d.learning.completedLessons, 1);
    assert.equal(d.learning.minutesLearned, 30);
    assert.equal(d.enrolledCourses.length, 3);
    assert.equal(d.weeklyMinutes[8].minutes, 30);
    const bucket0912 = d.hourlyDistribution.find((/** @type {{ start: number }} */ b) => b.start === 9);
    assert.equal(bucket0912.minutes, 30);
    assert.equal(d.understanding.totalAttempts, 2);
    assert.equal(d.understanding.passedQuizzes, 1);
    assert.equal(d.understanding.averageScore, 50);
  });

  // Case 7: Learner B cannot see any of Learner A's dashboard data, and anon is denied
  await asActor(db, { role: 'authenticated', userId: learnerB.id }, async (tx) => {
    const dB = (await tx.query(`select public.get_dashboard() as d`)).rows[0].d;
    assert.equal(dB.learning.activeCourses, 0);
    assert.equal(dB.learning.completedLessons, 0);
    assert.equal(dB.understanding.totalAttempts, 0);
    assert.deepEqual(dB.enrolledCourses, []);
  });
  await assert.rejects(
    () => asActor(db, { role: 'anon' }, (tx) => tx.query(`select public.get_dashboard()`)),
    /permission denied/i
  );

  // Sanity check that admin also exists cleanly and doesn't leak into learner B
  assert.equal(admin.role, 'admin');
});

test('PostgreSQL Bulk Content Import & Snapshot Recovery: RLS, validation rollback, progress preservation, and idempotency', async () => {
  const db = await setupMigratedDb();
  const { admin, learnerA } = await seedAdminAndLearners(db);
  const fixture = await seedPublishedCatalogForTests(db);

  const courseRow = fixture.course1;
  const firstPhase = fixture.phase1;
  const lesson1 = fixture.l1;
  const lesson2 = fixture.l2;

  // Learner A enrolls and completes Lesson 1
  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    await tx.query(`select public.enroll_in_course($1::uuid)`, [courseRow.id]);
    await tx.query(`select public.set_lesson_completion($1::uuid, true)`, [lesson1.id]);
  });

  // 1. Anon and non-admin learners are strictly denied all bulk import/recovery/audit RPCs and content_imports reads
  await assert.rejects(
    () =>
      asActor(db, { role: 'anon' }, (tx) =>
        tx.query(`select public.admin_bulk_import_course_content($1::uuid, '1.0', '[]'::jsonb)`, [
          courseRow.id,
        ])
      ),
    /permission denied/i
  );

  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: learnerA.id }, (tx) =>
        tx.query(`select public.admin_bulk_import_course_content($1::uuid, '1.0', '[]'::jsonb)`, [
          courseRow.id,
        ])
      ),
    /Administrator access required/i
  );

  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: learnerA.id }, (tx) =>
        tx.query(`select public.admin_log_content_import_event($1::uuid, 'rejected')`, [courseRow.id])
      ),
    /Administrator access required/i
  );

  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: learnerA.id }, (tx) =>
        tx.query(
          `select public.admin_restore_course_snapshot($1::uuid, gen_random_uuid(), 'unauthorized')`,
          [courseRow.id]
        )
      ),
    /Administrator access required/i
  );

  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    const res = await tx.query(`select * from public.content_imports`);
    assert.equal(res.rows.length, 0);
  });

  // 2. Validation failure / XSS / unknown block rolls back transaction completely without creating versions or altering lessons
  const preFailVerCount = (
    await db.query(`select count(*)::int as cnt from public.course_versions where course_id = $1::uuid`, [
      courseRow.id,
    ])
  ).rows[0].cnt;

  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: admin.id }, (tx) =>
        tx.query(
          `select public.admin_bulk_import_course_content($1::uuid, '1.0', $2::jsonb, 'Bad batch')`,
          [
            courseRow.id,
            JSON.stringify([
              {
                id: lesson1.id,
                phaseId: firstPhase.id,
                position: 1,
                title: 'Updated Good First Entry',
                estMinutes: 25,
                blocks: [{ type: 'paragraph', text: 'Valid substantive paragraph before invalid sibling entry.' }],
              },
              {
                isNew: true,
                phaseId: firstPhase.id,
                title: 'Malicious Second Entry',
                estMinutes: 20,
                blocks: [{ type: 'paragraph', text: '<script>alert(1)</script> Unsafe payload!' }],
              },
            ]),
          ]
        )
      ),
    /disallowed HTML|script/i
  );

  const postFailVerCount = (
    await db.query(`select count(*)::int as cnt from public.course_versions where course_id = $1::uuid`, [
      courseRow.id,
    ])
  ).rows[0].cnt;
  const lesson1TitleAfterFail = (
    await db.query(`select title from public.lessons where id = $1::uuid`, [lesson1.id])
  ).rows[0].title;
  assert.equal(postFailVerCount, preFailVerCount);
  assert.equal(lesson1TitleAfterFail, lesson1.title);

  // Admin can log rejected attempt cleanly into content_imports + admin_audit_logs
  await asActor(db, { role: 'authenticated', userId: admin.id }, async (tx) => {
    await tx.query(
      `select public.admin_log_content_import_event($1::uuid, 'rejected', '1.0', 2, 1, 'XSS blocked in batch', '{"source":"test"}'::jsonb)`,
      [courseRow.id]
    );
  });

  // 3. Valid atomic bulk import: updates existing lesson1 in-place (keeps ID & 'published'), swaps positions cleanly,
  //    inserts new lesson as 'draft' (even if 'published' requested), syncs lesson_resources, saves pre_import snapshot
  /** @type {any} */
  let commitRes = null;
  await asActor(db, { role: 'authenticated', userId: admin.id }, async (tx) => {
    const r = await tx.query(
      `select public.admin_bulk_import_course_content($1::uuid, '1.0', $2::jsonb, 'Q4 bulk update', 'pg-idem-key-1', 0, 0) as res`,
      [
        courseRow.id,
        JSON.stringify([
          {
            id: lesson1.id,
            phaseId: firstPhase.id,
            position: 2,
            title: `${lesson1.title} — Revised`,
            estMinutes: 35,
            publicationStatus: 'draft',
            blocks: [
              { type: 'heading', text: 'Updated Architecture' },
              { type: 'paragraph', text: 'Comprehensive updated lesson guidance with practical examples.' },
            ],
            furtherReading: [
              {
                title: 'MDN Semantic Reference',
                url: 'https://developer.mozilla.org/en-US/docs/Glossary/Semantics',
                resourceType: 'Documentation',
              },
            ],
          },
          {
            id: lesson2.id,
            phaseId: firstPhase.id,
            position: 1,
            title: lesson2.title,
            estMinutes: 25,
            blocks: [{ type: 'paragraph', text: 'Swapped into position 1 cleanly during bulk import.' }],
          },
          {
            isNew: true,
            phaseId: firstPhase.id,
            title: 'Newly Imported Draft Lesson',
            estMinutes: 30,
            publicationStatus: 'published',
            blocks: [
              { type: 'paragraph', text: 'Brand-new lesson imported via JSON package; must remain draft.' },
            ],
          },
        ]),
      ]
    );
    commitRes = r.rows[0].res;
  });

  assert.equal(commitRes.createdCount, 1);
  assert.equal(commitRes.updatedCount, 2);
  assert.equal(commitRes.idempotentReplay, false);

  // Replay with same idempotency key returns identical result without duplicate mutations
  await asActor(db, { role: 'authenticated', userId: admin.id }, async (tx) => {
    const replay = await tx.query(
      `select public.admin_bulk_import_course_content($1::uuid, '1.0', $2::jsonb, 'Q4 bulk update', 'pg-idem-key-1', 0, 0) as res`,
      [courseRow.id, '[]']
    );
    assert.equal(replay.rows[0].res.idempotentReplay, true);
    assert.equal(replay.rows[0].res.importId, commitRes.importId);
  });

  // Verify lesson1 preserved UUID & 'published', lesson2 moved to pos 1, new lesson forced to 'draft', resources synced, progress intact
  const afterLessons = (
    await db.query(
      `select id, position, title, publication_status from public.lessons where phase_id = $1::uuid order by position asc`,
      [firstPhase.id]
    )
  ).rows;
  const updatedL1 = afterLessons.find((/** @type {any} */ r) => r.id === lesson1.id);
  const newDraft = afterLessons.find((/** @type {any} */ r) => r.title === 'Newly Imported Draft Lesson');
  assert.ok(updatedL1 && newDraft);
  assert.equal(updatedL1.position, 2);
  assert.equal(updatedL1.publication_status, 'published');
  assert.equal(newDraft.publication_status, 'draft');

  const syncedResources = (
    await db.query(`select title, url from public.lesson_resources where lesson_id = $1::uuid`, [lesson1.id])
  ).rows;
  assert.equal(syncedResources.length, 1);
  assert.equal(syncedResources[0].title, 'MDN Semantic Reference');

  const learnerProgressAfterImport = (
    await db.query(
      `select completed from public.lesson_progress where user_id = $1::uuid and lesson_id = $2::uuid`,
      [learnerA.id, lesson1.id]
    )
  ).rows[0];
  assert.equal(learnerProgressAfterImport.completed, true);

  // Publish the newly staged draft lesson so learner completes it, then restore pre_import snapshot -> must archive instead of deleting
  await db.query(`update public.lessons set publication_status = 'published' where id = $1::uuid`, [
    newDraft.id,
  ]);
  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    await tx.query(`select public.set_lesson_completion($1::uuid, true)`, [newDraft.id]);
  });

  // 4. Snapshot recovery restores pre_import title/positions, saves pre_restore safety backup, preserves learner progress,
  //    and archives post-snapshot lesson that has learner_progress instead of deleting it
  /** @type {any} */
  let restoreRes = null;
  await asActor(db, { role: 'authenticated', userId: admin.id }, async (tx) => {
    const r = await tx.query(
      `select public.admin_restore_course_snapshot($1::uuid, $2::uuid, 'Reverting Q4 bulk edit') as res`,
      [courseRow.id, commitRes.snapshotVersionId]
    );
    restoreRes = r.rows[0].res;
  });

  assert.equal(restoreRes.restoredFromVersionId, commitRes.snapshotVersionId);
  assert.equal(restoreRes.archivedExtraLessonsCount, 1);

  const restoredL1 = (
    await db.query(`select title, position from public.lessons where id = $1::uuid`, [lesson1.id])
  ).rows[0];
  assert.equal(restoredL1.title, lesson1.title);
  assert.equal(restoredL1.position, lesson1.position);

  const archivedNewDraft = (
    await db.query(`select publication_status from public.lessons where id = $1::uuid`, [newDraft.id])
  ).rows[0];
  assert.equal(archivedNewDraft.publication_status, 'archived');

  const lpCountAfterRestore = (
    await db.query(
      `select count(*)::int as cnt from public.lesson_progress where user_id = $1::uuid and completed = true`,
      [learnerA.id]
    )
  ).rows[0].cnt;
  assert.equal(lpCountAfterRestore, 2);

  // Verify pre_import & pre_restore snapshots + content_imports + admin_audit_logs exist
  const verTypes = (
    await db.query(
      `select snapshot_type from public.course_versions where course_id = $1::uuid order by version_number desc`,
      [courseRow.id]
    )
  ).rows.map((/** @type {any} */ r) => r.snapshot_type);
  assert.ok(verTypes.includes('pre_import'));
  assert.ok(verTypes.includes('pre_restore'));

  await asActor(db, { role: 'authenticated', userId: admin.id }, async (tx) => {
    const historyRows = (
      await tx.query(
        `select operation_type, status from public.content_imports where course_id = $1::uuid`,
        [courseRow.id]
      )
    ).rows;
    assert.ok(historyRows.some((/** @type {any} */ r) => r.status === 'rejected'));
    assert.ok(historyRows.some((/** @type {any} */ r) => r.status === 'committed'));
    assert.ok(historyRows.some((/** @type {any} */ r) => r.status === 'restored'));
  });
});

test('PostgreSQL Curriculum Reset (000017): backup isolation, non-destructive archival, 100% learner history preservation, and clean post-reset rebuild', async () => {
  const db = await createSupabasePglite();
  await applyMigrationsUpTo(db, '20261130000016_lesson_assignments.sql');
  const { admin, learnerA, learnerB } = await seedAdminAndLearners(db);

  // Seed an existing opportunity row to verify opportunities stay intact and readable across 000017
  await db.query(
    `insert into public.opportunities (title, organization, opportunity_type, work_mode, location, summary)
     values ('Frontend Junior Fellow', 'Kord Studio', 'Apprenticeship', 'Remote', 'Remote', 'Apply semantic web craft on live client builds.')`
  );

  const legacyCourse = (
    await db.query(`select id, skill_id from public.courses where slug = $1`, [SEEDED_FRONTEND_COURSE_SLUG])
  ).rows[0];
  const preResetCounts = (
    await db.query(`
      select
        (select count(*)::int from public.categories) as categories,
        (select count(*)::int from public.opportunities) as opportunities,
        (select count(*)::int from public.skills) as skills,
        (select count(*)::int from public.courses) as courses,
        (select count(*)::int from public.phases) as phases,
        (select count(*)::int from public.lessons) as lessons,
        (select count(*)::int from public.quizzes) as quizzes,
        (select count(*)::int from public.challenges) as challenges
    `)
  ).rows[0];

  // Build full pre-reset historical learner footprint on legacy Frontend course
  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    await tx.query(`select public.enroll_in_course($1::uuid)`, [legacyCourse.id]);
  });
  const lessons = (
    await db.query(
      `select l.id from public.lessons l join public.phases p on p.id = l.phase_id where p.course_id = $1::uuid and l.publication_status = 'published' and l.is_required = true`,
      [legacyCourse.id]
    )
  ).rows;
  const activities = (
    await db.query(
      `select a.id from public.activities a join public.phases p on p.id = a.phase_id where p.course_id = $1::uuid and a.is_required = true`,
      [legacyCourse.id]
    )
  ).rows;
  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    for (const l of lessons) {
      await tx.query(`select public.set_lesson_completion($1::uuid, true)`, [l.id]);
    }
    for (const a of activities) {
      await tx.query(`select public.set_activity_completion($1::uuid, true, 'Pre-reset artifact')`, [a.id]);
    }
  });
  const quizzes = (await db.query(`select id from public.quizzes where course_id = $1::uuid`, [legacyCourse.id])).rows;
  for (const qz of quizzes) {
    const qs = (
      await db.query(`select id, question_type, correct_index, answer_config from public.questions where quiz_id = $1::uuid`, [qz.id])
    ).rows;
    /** @type {Record<string, unknown>} */
    const ans = {};
    for (const q of qs) {
      if (q.question_type === 'multiple_select') ans[q.id] = q.answer_config.correctIndices;
      else if (q.question_type === 'fill_blank') ans[q.id] = q.answer_config.acceptedAnswers[0];
      else if (q.question_type === 'ordering') ans[q.id] = q.answer_config.correctOrder;
      else ans[q.id] = q.correct_index;
    }
    await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
      await tx.query(`select public.start_quiz_session($1::uuid)`, [qz.id]);
      await tx.query(`select public.submit_quiz($1::uuid, $2::jsonb, $3)`, [qz.id, JSON.stringify(ans), `pre-reset-${qz.id}`]);
    });
  }
  const ch = (await db.query(`select id, rubric from public.challenges where course_id = $1::uuid`, [legacyCourse.id])).rows[0];
  let subId = '';
  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    const s = await tx.query(
      `select id from public.submit_challenge_evidence($1::uuid, 'https://example.com/pre-reset-cap', null, null, null, '', 'Completed pre-reset capstone implementation cleanly.', 'pre-reset-cap-1')`,
      [ch.id]
    );
    subId = s.rows[0].id;
  });
  const maxRubric = Object.fromEntries(ch.rubric.map((/** @type {{ id: string; maxPoints: number }} */ r) => [r.id, r.maxPoints]));
  await asActor(db, { role: 'authenticated', userId: admin.id }, async (tx) => {
    await tx.query(
      `select public.review_submission($1::uuid, 'approved', $2::jsonb, 20, 20, 'Pre-reset capstone verified')`,
      [subId, JSON.stringify(maxRubric)]
    );
  });

  // Verify pre-reset completion state before running 000017
  const preSkill = (
    await db.query(`select level from public.user_skills where user_id = $1::uuid and skill_id = $2::uuid`, [learnerA.id, legacyCourse.skill_id])
  ).rows[0];
  assert.equal(preSkill.level, 'verified');

  // Apply 20261207000017_curriculum_reset_archive.sql TWICE (idempotency check)
  const resetSql = fs.readFileSync(
    path.resolve('supabase/migrations/20261207000017_curriculum_reset_archive.sql'),
    'utf8'
  );
  await db.exec(resetSql);
  await db.exec(resetSql);

  // 1. Backup schema snapshots exist with exact pre-reset row counts and stay inaccessible to anon/authenticated
  const backupCounts = (
    await db.query(`
      select
        (select count(*)::int from legacy_backup.skills) as skills,
        (select count(*)::int from legacy_backup.courses) as courses,
        (select count(*)::int from legacy_backup.phases) as phases,
        (select count(*)::int from legacy_backup.lessons) as lessons,
        (select count(*)::int from legacy_backup.quizzes) as quizzes,
        (select count(*)::int from legacy_backup.challenges) as challenges
    `)
  ).rows[0];
  assert.equal(backupCounts.skills, preResetCounts.skills);
  assert.equal(backupCounts.courses, preResetCounts.courses);
  assert.equal(backupCounts.phases, preResetCounts.phases);
  assert.equal(backupCounts.lessons, preResetCounts.lessons);
  assert.equal(backupCounts.quizzes, preResetCounts.quizzes);
  assert.equal(backupCounts.challenges, preResetCounts.challenges);

  for (const role of ['anon', 'authenticated']) {
    await assert.rejects(
      () =>
        asActor(db, { role, userId: role === 'authenticated' ? admin.id : null }, (tx) =>
          tx.query(`select * from legacy_backup.courses limit 1`)
        ),
      /permission denied/i
    );
  }

  // 2. Zero active published curriculum remains; categories & opportunities remain intact
  const postCounts = (
    await db.query(`
      select
        (select count(*)::int from public.categories) as categories,
        (select count(*)::int from public.opportunities) as opportunities,
        (select count(*)::int from public.skills where publication_status = 'published') as pub_skills,
        (select count(*)::int from public.courses where publication_status = 'published') as pub_courses,
        (select count(*)::int from public.phases where publication_status = 'published') as pub_phases,
        (select count(*)::int from public.lessons where publication_status = 'published') as pub_lessons,
        (select count(*)::int from public.quizzes where publication_status = 'published') as pub_quizzes,
        (select count(*)::int from public.challenges where publication_status = 'published') as pub_challenges
    `)
  ).rows[0];
  assert.equal(postCounts.categories, preResetCounts.categories);
  assert.equal(postCounts.opportunities, preResetCounts.opportunities);
  assert.equal(postCounts.pub_skills, 0);
  assert.equal(postCounts.pub_courses, 0);
  assert.equal(postCounts.pub_phases, 0);
  assert.equal(postCounts.pub_lessons, 0);
  assert.equal(postCounts.pub_quizzes, 0);
  assert.equal(postCounts.pub_challenges, 0);

  // 3. Learner A historical records (enrollments, completions, progress, attempts, submissions, user_skills, audit logs) 100% intact
  const preservedEnr = (
    await db.query(
      `select status, completion_state from public.course_enrollments where user_id = $1::uuid and course_id = $2::uuid`,
      [learnerA.id, legacyCourse.id]
    )
  ).rows[0];
  const preservedCc = (
    await db.query(
      `select completion_state, practical_approved from public.course_completions where user_id = $1::uuid and course_id = $2::uuid`,
      [learnerA.id, legacyCourse.id]
    )
  ).rows[0];
  const preservedSkill = (
    await db.query(
      `select level from public.user_skills where user_id = $1::uuid and skill_id = $2::uuid`,
      [learnerA.id, legacyCourse.skill_id]
    )
  ).rows[0];
  const preservedAuditCount = (
    await db.query(`select count(*)::int as cnt from public.admin_audit_logs`)
  ).rows[0].cnt;
  assert.equal(preservedEnr.status, 'completed');
  assert.equal(preservedEnr.completion_state, 'completed_verified');
  assert.equal(preservedCc.completion_state, 'completed_verified');
  assert.equal(preservedCc.practical_approved, true);
  assert.equal(preservedSkill.level, 'verified');
  assert.ok(preservedAuditCount >= 1);

  // 4. Anon sees 0 curriculum rows while categories & opportunities remain public
  await asActor(db, { role: 'anon' }, async (tx) => {
    for (const hiddenTable of ['skills', 'courses', 'phases', 'lessons', 'lesson_resources', 'activities']) {
      const r = await tx.query(`select count(*)::int as n from public.${hiddenTable}`);
      assert.equal(r.rows[0].n, 0, `anon should see 0 archived rows in ${hiddenTable}`);
    }
    const cats = await tx.query(`select count(*)::int as n from public.categories`);
    const opps = await tx.query(`select count(*)::int as n from public.opportunities`);
    assert.equal(cats.rows[0].n, 7);
    assert.equal(opps.rows[0].n, preResetCounts.opportunities);
    assert.ok(opps.rows[0].n >= 1);
  });

  // 5. Learner A (historical) can read own archived history via RLS and get_dashboard(); Learner B sees 0 archived items
  await asActor(db, { role: 'authenticated', userId: learnerA.id }, async (tx) => {
    const coursesRead = await tx.query(`select count(*)::int as n from public.courses where id = $1::uuid`, [legacyCourse.id]);
    assert.equal(coursesRead.rows[0].n, 1);
    const dash = (await tx.query(`select public.get_dashboard() as d`)).rows[0].d;
    assert.equal(dash.learning.activeCourses, 0);
    assert.equal(dash.learning.completedCourses, 0);
    assert.deepEqual(dash.enrolledCourses, []);
    assert.deepEqual(dash.skillLevels, []);
    assert.equal(dash.archivedCourses.length, 1);
    assert.equal(dash.archivedCourses[0].slug, SEEDED_FRONTEND_COURSE_SLUG);
    assert.ok(dash.archivedSkillLevels.length >= 1);
    const primaryArchSkill = dash.archivedSkillLevels.find(
      (/** @type {{ skillId: string; level: string }} */ s) => s.skillId === legacyCourse.skill_id
    );
    assert.ok(primaryArchSkill);
    assert.equal(primaryArchSkill.level, 'verified');
  });

  // Archived items block new enrollment/submission/quiz starts (separate transactions so Postgres errors roll back cleanly)
  await assert.rejects(
    () => asActor(db, { role: 'authenticated', userId: learnerA.id }, (tx) => tx.query(`select public.enroll_in_course($1::uuid)`, [legacyCourse.id])),
    /Published course not found|not currently published/i
  );
  await assert.rejects(
    () => asActor(db, { role: 'authenticated', userId: learnerA.id }, (tx) => tx.query(`select public.start_quiz_session($1::uuid)`, [quizzes[0].id])),
    /Assessment not found|not currently published/i
  );
  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: learnerA.id }, (tx) =>
        tx.query(
          `select public.submit_challenge_evidence($1::uuid, 'https://example.com/late', null, null, null, '', 'Late attempt against archived challenge.', 'arch-ch-1')`,
          [ch.id]
        )
      ),
    /not currently published/i
  );

  await asActor(db, { role: 'authenticated', userId: learnerB.id }, async (tx) => {
    for (const tbl of ['skills', 'courses', 'quizzes', 'challenges']) {
      const r = await tx.query(`select count(*)::int as n from public.${tbl}`);
      assert.equal(r.rows[0].n, 0, `unrelated Learner B must see 0 archived rows in ${tbl}`);
    }
    const dashB = (await tx.query(`select public.get_dashboard() as d`)).rows[0].d;
    assert.deepEqual(dashB.archivedCourses, []);
    assert.deepEqual(dashB.archivedSkillLevels, []);
  });

  // 6. Post-reset brand-new curriculum builds cleanly without disturbing archived records or Learner A's history
  const rebuilt = await seedPublishedCatalogForTests(db);
  assert.notEqual(rebuilt.course1.id, legacyCourse.id);
  await asActor(db, { role: 'authenticated', userId: learnerB.id }, async (tx) => {
    await tx.query(`select public.enroll_in_course($1::uuid)`, [rebuilt.course1.id]);
    const dashB = (await tx.query(`select public.get_dashboard() as d`)).rows[0].d;
    assert.equal(dashB.learning.activeCourses, 1);
    assert.equal(dashB.enrolledCourses.length, 1);
    assert.equal(dashB.enrolledCourses[0].slug, FIXTURE_FRONTEND_COURSE_SLUG);
    assert.deepEqual(dashB.archivedCourses, []);
  });
});


