import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  createSupabasePglite,
  applyMigrationsUpTo,
  asActor,
  createAuthUser,
} from './helpers/pgliteDb.mjs';

const PROPOSAL_SQL = fs.readFileSync(
  path.resolve('supabase/proposals/20261220_flagship_14_catalogue_restructure.sql'),
  'utf8'
);
const ROLLBACK_SQL = fs.readFileSync(
  path.resolve('supabase/proposals/rollback_20261220_flagship_14_catalogue_restructure.sql'),
  'utf8'
);

const FLAGSHIP_SKILL_SLUGS = [
  'active-listening',
  'public-speaking',
  'creative-writing',
  'technical-writing',
  'entrepreneurship',
  'business-planning',
  'digital-marketing-fundamentals',
  'social-media-management',
  'graphic-design',
  'ui-ux-design',
  'web-development',
  'data-analysis',
  'cv-and-resume-writing',
  'freelancing',
].sort();

const ACTIVE_COURSE_SLUGS = [
  'communication-and-public-speaking',
  'creative-writing-foundations',
  'technical-writing-documentation',
  'entrepreneurship-foundations',
  'business-planning-operating-models',
  'digital-marketing-foundations',
  'social-media-community-growth',
  'graphic-design-foundations',
  'ui-ux-digital-product-design',
  'web-development-and-git',
  'frontend-development-foundations',
  'data-analysis-ai-machine-learning',
  'cv-interviews-and-portfolio',
  'freelancing-clients-and-personal-finance',
].sort();

test('Proposal SQL stays strictly non-destructive and pins search_path / revokes on SECURITY DEFINER functions', () => {
  for (const [label, sql] of [
    ['proposal', PROPOSAL_SQL],
    ['rollback', ROLLBACK_SQL],
  ]) {
    const stripped = sql
      .replace(/--.*$/gm, '')
      .replace(/'(?:''|[^'])*'/g, "''");
    assert.doesNotMatch(stripped, /\bdrop\s+table\b/i, `${label} must not DROP TABLE`);
    assert.doesNotMatch(stripped, /\btruncate\b/i, `${label} must not TRUNCATE`);
    assert.doesNotMatch(stripped, /\bdelete\s+from\b/i, `${label} must not DELETE rows`);
  }
  assert.doesNotMatch(
    PROPOSAL_SQL,
    /skills_publication_status_check|add\s+constraint\s+skills_publication_status_check/i,
    'Proposal must not add archived to skills.publication_status CHECK'
  );
  assert.match(PROPOSAL_SQL, /set search_path = public/i);
  assert.match(PROPOSAL_SQL, /revoke all on function public\.declare_user_skill\(uuid\) from public, anon/i);
  assert.match(PROPOSAL_SQL, /revoke all on function public\.get_dashboard\(\) from public, anon/i);
});

test('Proposal applies cleanly on 000015 baseline (exact live target), stays idempotent, preserves learner history, enforces RLS, and rolls back cleanly', async () => {
  const db = await createSupabasePglite();
  await applyMigrationsUpTo(db, '20261129000015_assessment_schema_alignment.sql');

  // Simulate live drift: Graphic Design draft & Active Listening Diagnostic Inquiry archived
  await db.query(`update public.skills set publication_status = 'draft' where slug = 'graphic-design'`);
  await db.query(`update public.courses set publication_status = 'archived' where slug = 'active-listening-diagnostic-inquiry'`);

  // Create historical learner enrolled in an unlinked legacy course (to be archived)
  const histLearner = await createAuthUser(db, {
    email: 'history@kord.test',
    firstName: 'History',
    fullName: 'History Learner',
  });
  const newLearner = await createAuthUser(db, {
    email: 'newlearner@kord.test',
    firstName: 'New',
    fullName: 'New Learner',
  });

  const legacyCourse = (
    await db.query(
      `select id, slug, skill_id from public.courses where slug = 'copywriting-conversion-craft'`
    )
  ).rows[0];
  assert.ok(legacyCourse, 'Expected unlinked legacy course in 000015 seed');

  const legacyLesson = (
    await db.query(
      `select l.id from public.lessons l join public.phases p on p.id = l.phase_id where p.course_id = $1::uuid order by p.position, l.position limit 1`,
      [legacyCourse.id]
    )
  ).rows[0];

  await asActor(db, { role: 'authenticated', userId: histLearner.id }, async (tx) => {
    await tx.query(`select public.enroll_in_course($1::uuid)`, [legacyCourse.id]);
    await tx.query(`select public.set_lesson_completion($1::uuid, true)`, [legacyLesson.id]);
  });

  // Snapshot pre-migration lesson/assessment counts & content checksums
  const preLessonCount = (await db.query(`select count(*)::int as c from public.lessons`)).rows[0].c;
  const preQuizCount = (await db.query(`select count(*)::int as c from public.quizzes`)).rows[0].c;
  const preQuestionCount = (await db.query(`select count(*)::int as c from public.questions`)).rows[0].c;
  const preChallengeCount = (await db.query(`select count(*)::int as c from public.challenges`)).rows[0].c;
  const preEnrollments = (await db.query(`select count(*)::int as c from public.course_enrollments`)).rows[0].c;
  const preLessonProgress = (await db.query(`select count(*)::int as c from public.lesson_progress`)).rows[0].c;
  const preSampleLesson = (
    await db.query(`select id, title, blocks, summary from public.lessons where id = $1::uuid`, [legacyLesson.id])
  ).rows[0];

  // Apply proposal TWICE to verify idempotency on top of 000015
  await db.exec(PROPOSAL_SQL);
  await db.exec(PROPOSAL_SQL);

  // Run standalone Step 1 post-flight verification SQL and assert every check matches expected_value
  const POST_VERIFY_SQL = fs.readFileSync(
    path.resolve('supabase/proposals/post_verify_20261220_flagship_14_catalogue_restructure.sql'),
    'utf8'
  );
  const postVerifyResults = await db.exec(POST_VERIFY_SQL);
  for (const row of postVerifyResults[0].rows) {
    assert.equal(
      Number(row.actual_value),
      Number(row.expected_value),
      `post_verify check failed: ${row.check_name}`
    );
  }
  assert.equal(postVerifyResults[1].rows.length, 14);
  assert.equal(postVerifyResults[2].rows.length, 14);
  assert.equal(postVerifyResults[3].rows[0].publication_status, 'archived');
  assert.equal(postVerifyResults[4].rows.length, 1);

  // 1. Exactly 7 categories retained
  const cats = (await db.query(`select count(*)::int as c from public.categories`)).rows[0].c;
  assert.equal(cats, 7);

  // 2. Exactly 14 active published flagship skills; 85 retired with publication_status untouched (no 'archived' value!)
  const activeSkills = (
    await db.query(
      `select slug, publication_status, is_catalogue_active, retired_at, supported_by_course_slug
       from public.skills
       where is_catalogue_active = true
       order by slug`
    )
  ).rows;
  assert.deepEqual(activeSkills.map((s) => s.slug), FLAGSHIP_SKILL_SLUGS);
  assert.ok(activeSkills.every((s) => s.publication_status === 'published' && s.retired_at === null));
  assert.equal(
    activeSkills.find((s) => s.slug === 'active-listening')?.supported_by_course_slug,
    'communication-and-public-speaking'
  );

  const retiredSkills = (
    await db.query(
      `select count(*)::int as total,
              count(*) filter (where retired_at is not null)::int as with_ts,
              count(*) filter (where publication_status = 'archived')::int as archived_status_cnt,
              count(*) filter (where publication_status = 'draft')::int as draft_status_cnt
       from public.skills
       where is_catalogue_active = false`
    )
  ).rows[0];
  assert.equal(retiredSkills.total, 85);
  assert.equal(retiredSkills.with_ts, 85);
  assert.equal(retiredSkills.archived_status_cnt, 0, 'Must never use archived status on skills');
  assert.equal(retiredSkills.draft_status_cnt, 0, 'Must never repurpose draft for retired skills');

  // 3. Exactly 14 published courses and 49 archived courses (including active-listening-diagnostic-inquiry)
  const pubCourses = (
    await db.query(`select slug from public.courses where publication_status = 'published' order by slug`)
  ).rows.map((r) => r.slug);
  assert.deepEqual(pubCourses, ACTIVE_COURSE_SLUGS);

  const archCourses = (
    await db.query(`select slug from public.courses where publication_status = 'archived'`)
  ).rows.map((r) => r.slug);
  assert.equal(archCourses.length, 49);
  assert.ok(archCourses.includes('active-listening-diagnostic-inquiry'));

  // 4. Web Development Option 1: frontend-development-foundations owned by web-development, old link kept secondary
  const feCheck = (
    await db.query(`
      select c.skill_id, owner.slug as owner_slug,
             jsonb_agg(jsonb_build_object('slug', s.slug, 'is_primary', cs.is_primary) order by cs.is_primary desc, s.slug) as links
      from public.courses c
      join public.skills owner on owner.id = c.skill_id
      join public.course_skills cs on cs.course_id = c.id
      join public.skills s on s.id = cs.skill_id
      where c.slug = 'frontend-development-foundations'
      group by c.skill_id, owner.slug
    `)
  ).rows[0];
  assert.equal(feCheck.owner_slug, 'web-development');
  assert.deepEqual(feCheck.links, [
    { slug: 'web-development', is_primary: true },
    { slug: 'frontend-development', is_primary: false },
  ]);

  // 5. Enrolling in frontend-development-foundations enrolls learner in Web Development (NOT retired frontend-development!)
  const feCourseId = (
    await db.query(`select id from public.courses where slug = 'frontend-development-foundations'`)
  ).rows[0].id;
  await asActor(db, { role: 'authenticated', userId: newLearner.id }, async (tx) => {
    await tx.query(`select public.enroll_in_course($1::uuid)`, [feCourseId]);
  });
  const enrolledSkillSlugs = (
    await db.query(
      `select s.slug from public.enrollments e join public.skills s on s.id = e.skill_id where e.user_id = $1::uuid`,
      [newLearner.id]
    )
  ).rows.map((r) => r.slug);
  assert.deepEqual(enrolledSkillSlugs, ['web-development']);

  // 6. Lessons, assessments, challenges, and historical learner records untouched verbatim
  assert.equal((await db.query(`select count(*)::int as c from public.lessons`)).rows[0].c, preLessonCount);
  assert.equal((await db.query(`select count(*)::int as c from public.quizzes`)).rows[0].c, preQuizCount);
  assert.equal((await db.query(`select count(*)::int as c from public.questions`)).rows[0].c, preQuestionCount);
  assert.equal((await db.query(`select count(*)::int as c from public.challenges`)).rows[0].c, preChallengeCount);
  assert.equal((await db.query(`select count(*)::int as c from public.course_enrollments`)).rows[0].c, preEnrollments + 1);
  assert.equal((await db.query(`select count(*)::int as c from public.lesson_progress`)).rows[0].c, preLessonProgress);
  const postSampleLesson = (
    await db.query(`select id, title, blocks, summary from public.lessons where id = $1::uuid`, [legacyLesson.id])
  ).rows[0];
  assert.deepEqual(postSampleLesson, preSampleLesson);

  // 7. Anon sees ONLY 14 active skills and 14 published courses (and ZERO 42501 RLS errors)
  await asActor(db, { role: 'anon' }, async (tx) => {
    const anonSkills = (await tx.query(`select count(*)::int as c from public.skills`)).rows[0].c;
    const anonCourses = (await tx.query(`select count(*)::int as c from public.courses`)).rows[0].c;
    assert.equal(anonSkills, 14);
    assert.equal(anonCourses, 14);
  });

  // 8. Historical learner retains read-only access to archived course, lesson, and retired skill via RLS & get_dashboard()
  await asActor(db, { role: 'authenticated', userId: histLearner.id }, async (tx) => {
    const seeCourse = (
      await tx.query(`select slug from public.courses where id = $1::uuid`, [legacyCourse.id])
    ).rows;
    assert.equal(seeCourse.length, 1);
    const seeLesson = (
      await tx.query(`select id from public.lessons where id = $1::uuid`, [legacyLesson.id])
    ).rows;
    assert.equal(seeLesson.length, 1);
    const dash = (await tx.query(`select public.get_dashboard() as d`)).rows[0].d;
    assert.equal(dash.archivedCourses.length, 1);
    assert.equal(dash.archivedCourses[0].slug, 'copywriting-conversion-craft');
    assert.equal(dash.archivedSkillLevels.length, 1);
    assert.equal(dash.skillLevels.length, 0);
  });

  // 9. New learner cannot see archived legacy course or declare a retired skill
  await asActor(db, { role: 'authenticated', userId: newLearner.id }, async (tx) => {
    const seeLegacy = (
      await tx.query(`select id from public.courses where id = $1::uuid`, [legacyCourse.id])
    ).rows;
    assert.equal(seeLegacy.length, 0);
  });
  await assert.rejects(
    asActor(db, { role: 'authenticated', userId: newLearner.id }, async (tx) => {
      await tx.query(`select public.declare_user_skill($1::uuid)`, [legacyCourse.skill_id]);
    }),
    /Active published skill not found/i
  );

  // 10. Non-destructive rollback restores pre-restructure state cleanly without losing learner records
  await db.exec(ROLLBACK_SQL);
  const rolledBackSkills = (
    await db.query(`select count(*)::int as c from public.skills where is_catalogue_active = true`)
  ).rows[0].c;
  assert.equal(rolledBackSkills, 99);
  const rolledBackGD = (
    await db.query(`select publication_status from public.skills where slug = 'graphic-design'`)
  ).rows[0].publication_status;
  assert.equal(rolledBackGD, 'draft');
  const rolledBackFeOwner = (
    await db.query(
      `select s.slug from public.courses c join public.skills s on s.id = c.skill_id where c.slug = 'frontend-development-foundations'`
    )
  ).rows[0].slug;
  assert.equal(rolledBackFeOwner, 'frontend-development');
  assert.equal(
    (await db.query(`select count(*)::int as c from public.course_enrollments`)).rows[0].c,
    preEnrollments + 1
  );
});

test('Proposal also applies cleanly when 000016 is already present', async () => {
  const db = await createSupabasePglite();
  await applyMigrationsUpTo(db, '20261130000016_lesson_assignments.sql');
  await db.exec(PROPOSAL_SQL);
  const activeSkills = (
    await db.query(`select count(*)::int as c from public.skills where is_catalogue_active = true and publication_status = 'published'`)
  ).rows[0].c;
  const pubCourses = (
    await db.query(`select count(*)::int as c from public.courses where publication_status = 'published'`)
  ).rows[0].c;
  assert.equal(activeSkills, 14);
  assert.equal(pubCourses, 14);
});

test('Option A orphan-only cleanup deletes unreferenced records, protects learner history, opportunities, and frontend-development-foundations, rejects unsafe repeat runs, and restores cleanly', async () => {
  const CLEANUP_SQL = fs.readFileSync(
    path.resolve('supabase/proposals/20261220_flagship_14_orphan_cleanup.sql'),
    'utf8'
  );
  const DRY_RUN_SQL = fs.readFileSync(
    path.resolve('supabase/proposals/verify_20261220_flagship_14_orphan_cleanup.sql'),
    'utf8'
  );
  const RESTORE_SQL = fs.readFileSync(
    path.resolve('supabase/proposals/restore_20261220_flagship_14_orphan_cleanup.sql'),
    'utf8'
  );

  const db = await createSupabasePglite();
  await applyMigrationsUpTo(db, '20261129000015_assessment_schema_alignment.sql');

  // Seed historical learner enrolled in ONE out-of-scope course
  const histLearner = await createAuthUser(db, {
    email: 'cleanup-hist@kord.test',
    firstName: 'Cleanup',
    fullName: 'Cleanup History',
  });
  const histCourse = (
    await db.query(`select id, skill_id from public.courses where slug = 'copywriting-conversion-craft'`)
  ).rows[0];
  const histLesson = (
    await db.query(
      `select l.id from public.lessons l join public.phases p on p.id = l.phase_id where p.course_id = $1::uuid order by p.position, l.position limit 1`,
      [histCourse.id]
    )
  ).rows[0];
  await asActor(db, { role: 'authenticated', userId: histLearner.id }, async (tx) => {
    await tx.query(`select public.enroll_in_course($1::uuid)`, [histCourse.id]);
    await tx.query(`select public.set_lesson_completion($1::uuid, true)`, [histLesson.id]);
  });

  // Seed an opportunity referencing a non-flagship skill slug (H.5 protection)
  await db.query(`
    insert into public.opportunities (
      title, organization, opportunity_type, work_mode, summary, required_skill_slugs, required_skills
    ) values (
      'SEO Content Specialist', 'Test Org', 'job', 'Remote', 'Opportunity referencing non-flagship skills.',
      '["seo-writing"]'::jsonb, '[{"slug":"email-marketing","level":"intermediate"}]'::jsonb
    )
  `);

  // Step 1: Apply non-destructive restructure first
  await db.exec(PROPOSAL_SQL);

  // Step 2: Dry-run SQL (H.1) executes cleanly and mirrors exact cleanup predicates
  const dryRunResults = await db.exec(DRY_RUN_SQL);
  const summaryByTbl = Object.fromEntries(
    dryRunResults[0].rows.map((r) => [
      r.tbl,
      {
        before: Number(r.before_count),
        toDelete: Number(r.to_delete_count),
        after: Number(r.after_count),
      },
    ])
  );
  assert.deepEqual(summaryByTbl.courses, { before: 63, toDelete: 48, after: 15 });
  // 14 flagship + 1 history (copywriting) + 2 opportunity-referenced (seo-writing, email-marketing) = 17 retained
  assert.deepEqual(summaryByTbl.skills, { before: 99, toDelete: 82, after: 17 });
  assert.deepEqual(summaryByTbl.phases, { before: 386, toDelete: 288, after: 98 });
  assert.deepEqual(summaryByTbl.lessons, { before: 772, toDelete: 576, after: 196 });

  const blockerChecks = Object.fromEntries(
    dryRunResults[4].rows.map((r) => [r.check_name, Number(r.issue_count)])
  );
  assert.equal(blockerChecks.cross_course_mismatch, 0);
  assert.equal(blockerChecks.flagship_cross_skill_refs_to_repoint, 12);
  assert.equal(blockerChecks.has_000016_lesson_assignments_table, 0);

  // Step 3: Execute guarded orphan cleanup once
  await db.exec(CLEANUP_SQL);

  // H.4: Repeat execution MUST abort cleanly instead of running against stale backups
  await assert.rejects(
    async () => {
      await db.exec(CLEANUP_SQL);
    },
    /Orphan cleanup already executed/i
  );
  await db.exec('rollback;');

  // Verify exact post-cleanup state & manifest
  const remaining = (
    await db.query(`
      select
        (select count(*)::int from public.categories) as cats,
        (select count(*)::int from public.skills) as total_skills,
        (select count(*)::int from public.skills where is_catalogue_active = true) as active_skills,
        (select count(*)::int from public.skills where is_catalogue_active = false) as retired_skills,
        (select count(*)::int from public.courses) as total_courses,
        (select count(*)::int from public.courses where publication_status = 'published') as pub_courses,
        (select count(*)::int from public.courses where publication_status = 'archived') as arch_courses,
        (select count(*)::int from public.phases) as total_phases,
        (select count(*)::int from public.lessons) as total_lessons,
        (select count(*)::int from public.course_enrollments) as ce,
        (select count(*)::int from public.lesson_progress) as lp,
        (select count(*)::int from public.enrollments) as enr,
        (select count(*)::int from public.user_skills) as us
    `)
  ).rows[0];

  assert.equal(remaining.cats, 7);
  assert.equal(remaining.active_skills, 14);
  assert.equal(remaining.retired_skills, 3, 'copywriting (history) + seo-writing + email-marketing (opportunities)');
  assert.equal(remaining.total_skills, 17);
  assert.equal(remaining.pub_courses, 14);
  assert.equal(remaining.arch_courses, 1, 'Only learner-referenced copywriting-conversion-craft should remain archived');
  assert.equal(remaining.total_courses, 15);
  // 14 flagship courses (92 phases / 184 lessons) + 1 preserved historical course (6 phases / 12 lessons)
  assert.equal(remaining.total_phases, 98);
  assert.equal(remaining.total_lessons, 196);
  assert.equal(remaining.ce, 1);
  assert.equal(remaining.lp, 1);
  assert.equal(remaining.enr, 1);
  assert.equal(remaining.us, 1);

  const manifest = (
    await db.query(
      `select summary from catalogue_restructure_backup.cleanup_manifest where item_key = 'flagship_14_orphan_cleanup_20261220'`
    )
  ).rows[0].summary;
  assert.equal(manifest.preservedSkillsForOpportunities, 2);
  assert.equal(manifest.repointedFlagshipPhases, 8);
  assert.equal(manifest.repointedFlagshipQuizzes, 3);
  assert.equal(manifest.repointedFlagshipChallenges, 1);
  assert.equal(manifest.deletedCourses, 48);
  assert.equal(manifest.deletedSkills, 82);

  const preservedOppSlugs = (
    await db.query(
      `select slug from public.skills where slug in ('seo-writing', 'email-marketing') and is_catalogue_active = false order by slug`
    )
  ).rows.map((r) => r.slug);
  assert.deepEqual(preservedOppSlugs, ['email-marketing', 'seo-writing']);

  const feIntegrity = (
    await db.query(`
      select
        (select count(*)::int from public.phases where course_id = c.id) as phases,
        (select count(*)::int from public.lessons l join public.phases p on p.id = l.phase_id where p.course_id = c.id) as lessons,
        (select count(*)::int from public.quizzes where course_id = c.id) as quizzes,
        (select count(*)::int from public.challenges where course_id = c.id) as challenges
      from public.courses c
      where c.slug = 'frontend-development-foundations'
    `)
  ).rows[0];
  assert.deepEqual(feIntegrity, { phases: 8, lessons: 16, quizzes: 3, challenges: 1 });

  // Step 4: Verify full recovery from catalogue_restructure_backup.*_pre_cleanup (H.2 explicit columns + assertions)
  await db.exec(RESTORE_SQL);
  const restored = (
    await db.query(`
      select
        (select count(*)::int from public.skills) as skills,
        (select count(*)::int from public.courses) as courses,
        (select count(*)::int from public.phases) as phases,
        (select count(*)::int from public.lessons) as lessons,
        (select count(*)::int from public.quizzes) as quizzes,
        (select count(*)::int from public.questions) as questions,
        (select count(*)::int from public.challenges) as challenges
    `)
  ).rows[0];
  assert.deepEqual(restored, {
    skills: 99,
    courses: 63,
    phases: 386,
    lessons: 772,
    quizzes: 127,
    questions: 576,
    challenges: 63,
  });
});

test('Option A orphan cleanup aborts and rolls back when a cross-course/phase FK mismatch exists (H.3)', async () => {
  const CLEANUP_SQL = fs.readFileSync(
    path.resolve('supabase/proposals/20261220_flagship_14_orphan_cleanup.sql'),
    'utf8'
  );

  const db = await createSupabasePglite();
  await applyMigrationsUpTo(db, '20261129000015_assessment_schema_alignment.sql');
  await db.exec(PROPOSAL_SQL);

  // Introduce a synthetic cross-course mismatch: quiz.phase_id points to a phase from a different course
  const quiz = (
    await db.query(`select id, course_id from public.quizzes where course_id is not null limit 1`)
  ).rows[0];
  const otherPhase = (
    await db.query(`select id from public.phases where course_id <> $1::uuid limit 1`, [quiz.course_id])
  ).rows[0];
  await db.query(`update public.quizzes set phase_id = $1::uuid where id = $2::uuid`, [
    otherPhase.id,
    quiz.id,
  ]);

  await assert.rejects(
    async () => {
      await db.exec(CLEANUP_SQL);
    },
    /cross-course\/cross-phase relationship mismatches/i
  );
  await db.exec('rollback;');

  // Transaction rolled back: all 63 courses and 99 skills intact, no backup manifest recorded
  const counts = (
    await db.query(`
      select
        (select count(*)::int from public.skills) as skills,
        (select count(*)::int from public.courses) as courses
    `)
  ).rows[0];
  assert.deepEqual(counts, { skills: 99, courses: 63 });
});

test('Step 1 re-publishes archived 14 flagship courses and children cleanly under 000017 publish-readiness trigger and rolls back cleanly', async () => {
  const POST_VERIFY_SQL = fs.readFileSync(
    path.resolve('supabase/proposals/post_verify_20261220_flagship_14_catalogue_restructure.sql'),
    'utf8'
  );

  const db = await createSupabasePglite();
  await applyMigrationsUpTo(db, '20261207000017_curriculum_reset_archive.sql');

  // Confirm live-matching archived baseline before Step 1
  const pre = (
    await db.query(`
      select
        (select count(*)::int from public.skills where publication_status = 'published') as pub_skills,
        (select count(*)::int from public.courses where publication_status = 'published') as pub_courses,
        (select count(*)::int from public.phases where publication_status = 'published') as pub_phases,
        (select count(*)::int from public.lessons where publication_status = 'published') as pub_lessons
    `)
  ).rows[0];
  assert.deepEqual(pre, { pub_skills: 0, pub_courses: 0, pub_phases: 0, pub_lessons: 0 });

  // Apply Step 1 (must succeed through trg_validate_course_publish_readiness WITHOUT disabling it!)
  await db.exec(PROPOSAL_SQL);

  // Post-verify read-only SQL passes every invariant
  const postVerifyResults = await db.exec(POST_VERIFY_SQL);
  for (const row of postVerifyResults[0].rows) {
    assert.equal(
      Number(row.actual_value),
      Number(row.expected_value),
      `post_verify check failed on archived 000017 baseline: ${row.check_name}`
    );
  }

  const post = (
    await db.query(`
      select
        (select count(*)::int from public.skills where is_catalogue_active = true and publication_status = 'published') as active_skills,
        (select count(*)::int from public.skills where is_catalogue_active = false) as retired_skills,
        (select count(*)::int from public.courses where publication_status = 'published') as pub_courses,
        (select count(*)::int from public.courses where publication_status = 'archived') as arch_courses,
        (select count(*)::int from public.phases where publication_status = 'published') as pub_phases,
        (select count(*)::int from public.lessons where publication_status = 'published') as pub_lessons,
        (select count(*)::int from public.quizzes where publication_status = 'published') as pub_quizzes,
        (select count(*)::int from public.challenges where publication_status = 'published') as pub_challenges
    `)
  ).rows[0];
  assert.deepEqual(post, {
    active_skills: 14,
    retired_skills: 85,
    pub_courses: 14,
    arch_courses: 49,
    pub_phases: 92,
    pub_lessons: 184,
    pub_quizzes: 29,
    pub_challenges: 14,
  });

  // Anon sees ONLY 14 flagship skills, 14 flagship courses, 92 phases, 184 lessons
  await asActor(db, { role: 'anon' }, async (tx) => {
    assert.equal((await tx.query(`select count(*)::int as c from public.skills`)).rows[0].c, 14);
    assert.equal((await tx.query(`select count(*)::int as c from public.courses`)).rows[0].c, 14);
    assert.equal((await tx.query(`select count(*)::int as c from public.phases`)).rows[0].c, 92);
    assert.equal((await tx.query(`select count(*)::int as c from public.lessons`)).rows[0].c, 184);
  });

  // Rollback restores all 63 courses, phases, lessons, quizzes, challenges back to archived
  await db.exec(ROLLBACK_SQL);
  const rolledBack = (
    await db.query(`
      select
        (select count(*)::int from public.courses where publication_status = 'published') as pub_courses,
        (select count(*)::int from public.phases where publication_status = 'published') as pub_phases,
        (select count(*)::int from public.lessons where publication_status = 'published') as pub_lessons
    `)
  ).rows[0];
  assert.deepEqual(rolledBack, { pub_courses: 0, pub_phases: 0, pub_lessons: 0 });
});
