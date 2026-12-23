import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { matchRoute } from '../src/app/router.js';
import { getAdminOverviewStats } from '../src/lib/repositories/adminOverviewRepository.js';
import {
  createSupabasePglite,
  applyAllMigrations,
  asActor,
  createAuthUser,
} from './helpers/pgliteDb.mjs';

const read = (/** @type {string} */ rel) =>
  readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('router: malformed percent-encoding does not throw and does not match', () => {
  const routes = [
    { pattern: '/skills/:slug' },
    { pattern: '/courses/:slug/lessons/:lessonId' },
  ];
  assert.equal(matchRoute(/** @type {any} */ (routes), '/skills/%E0%A4%A'), null);
  assert.equal(matchRoute(/** @type {any} */ (routes), '/skills/%'), null);
  const ok = matchRoute(/** @type {any} */ (routes), '/skills/web%20dev');
  assert.equal(ok?.params.slug, 'web dev');
});

test('admin overview counts every pending queue', async () => {
  /** @type {Array<[string, string, string]>} */
  const filters = [];
  const client = {
    from(/** @type {string} */ table) {
      const query = {
        select() { return query; },
        eq(/** @type {string} */ col, /** @type {string} */ val) {
          filters.push([table, col, val]);
          return query;
        },
        neq() { return query; },
        or() { return query; },
        then(/** @type {(v: any) => void} */ resolve) {
          resolve({ count: 1, error: null });
        },
      };
      return query;
    },
  };
  const { stats, failures } = await getAdminOverviewStats(/** @type {any} */ (client));
  assert.deepEqual(failures, []);
  assert.equal(stats.pendingLessonAssignments, 1);
  assert.equal(stats.pendingUnlockRequests, 1);
  assert.equal(stats.pendingOrganisationVerifications, 1);
  assert.equal(stats.pendingListingReviews, 1);
  assert.ok(filters.some(([t, c, v]) => t === 'lesson_assignment_submissions' && c === 'status' && v === 'submitted'));
  assert.ok(filters.some(([t, c, v]) => t === 'submission_attempt_unlocks' && c === 'status' && v === 'requested'));
  assert.ok(filters.some(([t, c, v]) => t === 'organisations' && c === 'verification_status' && v === 'pending'));
  assert.ok(filters.some(([t, c, v]) => t === 'opportunities' && c === 'status' && v === 'pending_review'));
});

test('audit-fix UI invariants in source', () => {
  const adminOpps = read('src/pages/admin/AdminOpportunitiesPage.js');
  // Feedback lookup scoped to the clicked row, not the whole page.
  assert.match(adminOpps, /btn\.closest\('\.divider-row'\)/);
  assert.doesNotMatch(adminOpps, /inputValue\('data-/);

  const employer = read('src/pages/employer/EmployerPages.js');
  assert.doesNotMatch(employer, /listMyOpportunities\(org\.id\)\.catch\(\(\) => \[\]\)/);
  assert.match(employer, /listings could not be loaded/);
  assert.match(employer, /Save changes \(stays published\)/);
  assert.match(employer, /Listing stays published/);
  // DB-rejected transitions are not offered.
  assert.match(employer, /org\.verificationStatus === 'verified' && \['draft', 'rejected'\]/);
  assert.match(employer, /org\.directPublishingUnlocked && l\.status === 'draft'/);
  assert.match(employer, /orgBlocksListingWrites/);

  const submissions = read('src/pages/admin/AdminSubmissionsPage.js');
  assert.match(submissions, /queueLoadErrors/);
  assert.match(submissions, /ageBadge\(a\.createdAt, a\.reviewStatus === 'pending_review'\)/);
  assert.match(submissions, /pass mark/);

  const quizRepo = read('src/lib/repositories/quizRepository.js');
  assert.match(quizRepo, /\.order\('created_at', \{ ascending: true \}\)/);
  assert.match(quizRepo, /Math\.min\(3,/);

  const adminQuizzes = read('src/pages/admin/AdminQuizzesPage.js');
  assert.doesNotMatch(adminQuizzes, /unlimited/i);
  assert.match(adminQuizzes, /max="3"/);

  const mfa = read('src/components/AdminMfaSettings.js');
  assert.doesNotMatch(mfa, /Nothing in Kord enforces|does not yet require|cannot lock you out/);
  assert.match(mfa, /AAL2/);

  const app = read('src/app/app.js');
  assert.match(app, /Set up a second factor/);
  assert.match(app, /bindAdminMfaSettings\(rootEl, \{ auth \}\)/);
});

test('migrations: gating backfill, attempt caps, shuffle, pass mark', async () => {
  const db = await createSupabasePglite();
  await applyAllMigrations(db);

  // SEC-03 gating functions + policies exist after a fresh rebuild.
  const fns = await db.query(
    `select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and (proname like 'can_read_%' or proname like 'own_%_history' or proname = 'course_content_counts')
     order by proname`
  );
  assert.deepEqual(
    fns.rows.map((r) => r.proname),
    [
      'can_read_activity', 'can_read_challenge', 'can_read_course',
      'can_read_course_exam', 'can_read_lesson', 'can_read_phase',
      'can_read_quiz', 'can_read_skill_content', 'course_content_counts',
      'own_activity_history', 'own_challenge_history', 'own_lesson_history',
      'own_quiz_history',
    ]
  );
  const policies = await db.query(
    `select policyname from pg_policies
     where schemaname = 'public' and policyname like 'gated_read_%' order by policyname`
  );
  assert.equal(policies.rows.length, 7);
  const broad = await db.query(
    `select policyname from pg_policies where schemaname = 'public'
       and policyname in ('catalog_read_lessons', 'catalog_read_lessons_anon',
         'catalog_read_quizzes', 'catalog_read_challenges',
         'catalog_read_activities', 'catalog_read_lesson_resources',
         'questions_read_authenticated', 'lesson_assignments_select')`
  );
  assert.equal(broad.rows.length, 0);

  // Published quizzes: capped at 3 attempts, shuffling on.
  const quizPolicy = await db.query(
    `select count(*)::int as bad from public.quizzes
     where publication_status = 'published'
       and (max_attempts is null or max_attempts > 3 or shuffle_questions <> true)`
  );
  assert.equal(quizPolicy.rows[0].bad, 0);

  // submit_quiz unmaps shuffled answers for a resolved session even
  // when p_session_id was not passed.
  const submitDef = await db.query(
    `select pg_get_functiondef(oid) as def from pg_proc
     where proname = 'submit_quiz' and pronamespace = 'public'::regnamespace`
  );
  assert.ok(!submitDef.rows[0].def.includes('p_session_id is not null and v_session.id is not null'));
  assert.ok(submitDef.rows[0].def.includes('Resolve the active session even for untimed quizzes'));

  // Assignment pass mark: approve below 14/20 is blocked, 14/20 passes.
  const admin = await createAuthUser(db, {
    email: 'audit.admin@example.com', confirmed: true,
    firstName: 'Admin', fullName: 'Audit Admin', role: 'admin',
  });
  const learner = await createAuthUser(db, {
    email: 'audit.learner@example.com', confirmed: true,
    firstName: 'Learner', fullName: 'Audit Learner',
  });
  // Fresh rebuilds have no imported lesson assignments, so seed a
  // minimal published chain.
  const cat = (await db.query(
    `insert into public.categories (name, slug) values ('Audit Cat', 'audit-cat') returning id`
  )).rows[0];
  const skill = (await db.query(
    `insert into public.skills (category_id, category, slug, title, level, summary, publication_status)
     values ($1::uuid, 'Audit Cat', 'audit-skill', 'Audit Skill', 'Beginner', 'Summary', 'published')
     returning id`, [cat.id]
  )).rows[0];
  const course = (await db.query(
    `insert into public.courses (skill_id, slug, title, description, difficulty, publication_status, outcomes, completion_rules)
     values ($1::uuid, 'audit-course', 'Audit Course', 'Description', 'Beginner', 'draft',
             '["Outcome"]'::jsonb,
             '{"requireAllRequiredLessons":true,"requireAllActivities":false,"requireAllAssessments":false,"requireChallengeSubmission":false,"requireChallengeApproval":false}'::jsonb)
     returning id`, [skill.id]
  )).rows[0];
  await db.query(
    `insert into public.course_skills (course_id, skill_id, is_primary) values ($1::uuid, $2::uuid, true)`,
    [course.id, skill.id]
  );
  const phase = (await db.query(
    `insert into public.phases (course_id, position, title, summary, publication_status)
     values ($1::uuid, 1, 'Phase 1', 'Summary', 'published') returning id`, [course.id]
  )).rows[0];
  const lesson = (await db.query(
    `insert into public.lessons (phase_id, position, title, introduction, summary, publication_status, is_required, blocks)
     values ($1::uuid, 1, 'Lesson 1', 'Intro', 'Summary', 'published', true,
             '[{"id":"a1","type":"paragraph","text":"Material."}]'::jsonb)
     returning id`, [phase.id]
  )).rows[0];
  await db.query(
    `update public.courses set publication_status = 'published' where id = $1::uuid`,
    [course.id]
  );
  const assignmentRow = (await db.query(
    `insert into public.lesson_assignments (lesson_id, title, instructions, required, publication_status, max_score, rubric)
     values ($1::uuid, 'Audit assignment', 'Do the work', true, 'published', 20, $2::jsonb)
     returning id`,
    [lesson.id, JSON.stringify([
      { id: 'c1', label: 'One', maxPoints: 5 },
      { id: 'c2', label: 'Two', maxPoints: 5 },
      { id: 'c3', label: 'Three', maxPoints: 5 },
      { id: 'c4', label: 'Four', maxPoints: 5 },
    ])]
  )).rows[0];
  const assignment = {
    assignment_id: assignmentRow.id,
    lesson_id: lesson.id,
    course_id: course.id,
  };
  const rubric = [
    { id: 'c1', label: 'One', maxPoints: 5 },
    { id: 'c2', label: 'Two', maxPoints: 5 },
    { id: 'c3', label: 'Three', maxPoints: 5 },
    { id: 'c4', label: 'Four', maxPoints: 5 },
  ];
  const sub = (
    await db.query(
      `insert into public.lesson_assignment_submissions
         (assignment_id, user_id, course_id, lesson_id, version_number, status,
          response_text, assignment_snapshot, submitted_at)
       values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 1, 'submitted',
               'Audit fix test submission', $5::jsonb, now())
       returning id`,
      [
        assignment.assignment_id, learner.id, assignment.course_id,
        assignment.lesson_id, JSON.stringify({ rubric, maxScore: 20 }),
      ]
    )
  ).rows[0];

  await assert.rejects(
    () =>
      asActor(db, { role: 'authenticated', userId: admin.id }, (tx) =>
        tx.query(
          `select public.admin_review_lesson_assignment($1::uuid, 'approved', $2::jsonb, 'Below pass mark')`,
          [sub.id, JSON.stringify({ c1: 3, c2: 3, c3: 3, c4: 4 })]
        )
      ),
    /pass mark is 14\/20/i
  );

  const approved = await asActor(
    db, { role: 'authenticated', userId: admin.id }, async (tx) => {
      const res = await tx.query(
        `select public.admin_review_lesson_assignment($1::uuid, 'approved', $2::jsonb, 'Meets the standard') as res`,
        [sub.id, JSON.stringify({ c1: 4, c2: 4, c3: 3, c4: 3 })]
      );
      return res.rows[0].res;
    }
  );
  assert.equal(approved.submission.status, 'approved');
  assert.equal(approved.submission.score_total, 14);
});
