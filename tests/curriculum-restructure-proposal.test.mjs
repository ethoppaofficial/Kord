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

const STEP1_SQL = fs.readFileSync(
  path.resolve('supabase/proposals/20261220_flagship_14_catalogue_restructure.sql'),
  'utf8'
);
const STEP2_SQL = fs.readFileSync(
  path.resolve('supabase/proposals/20261221_flagship_14_curriculum_restructure.sql'),
  'utf8'
);
const VERIFY_SQL = fs.readFileSync(
  path.resolve('supabase/proposals/verify_20261221_flagship_14_curriculum_restructure.sql'),
  'utf8'
);
const ROLLBACK_SQL = fs.readFileSync(
  path.resolve('supabase/proposals/rollback_20261221_flagship_14_curriculum_restructure.sql'),
  'utf8'
);

const FLAGSHIP_SLUGS = [
  'business-planning-operating-models',
  'communication-and-public-speaking',
  'creative-writing-foundations',
  'cv-interviews-and-portfolio',
  'data-analysis-ai-machine-learning',
  'digital-marketing-foundations',
  'entrepreneurship-foundations',
  'freelancing-clients-and-personal-finance',
  'frontend-development-foundations',
  'graphic-design-foundations',
  'social-media-community-growth',
  'technical-writing-documentation',
  'ui-ux-digital-product-design',
  'web-development-and-git',
];

test('Step 2 curriculum restructure SQL and rollback are strictly non-destructive', () => {
  for (const [label, sql] of [
    ['step2', STEP2_SQL],
    ['rollback', ROLLBACK_SQL],
  ]) {
    const stripped = sql
      .replace(/--.*$/gm, '')
      .replace(/'(?:''|[^'])*'/g, "''");
    assert.doesNotMatch(stripped, /\bdrop\s+table\b/i, `${label} must not DROP TABLE`);
    assert.doesNotMatch(stripped, /\btruncate\b/i, `${label} must not TRUNCATE`);
    assert.doesNotMatch(stripped, /\bdelete\s+from\b/i, `${label} must not DELETE rows`);
  }
});

test('Step 2 rejects running before Step 1', async () => {
  const db = await createSupabasePglite();
  await applyMigrationsUpTo(db, '20261129000015_assessment_schema_alignment.sql');
  await assert.rejects(
    () => db.exec(STEP2_SQL),
    /Run 20261220_flagship_14_catalogue_restructure\.sql/
  );
});

test('Step 2 applies cleanly after Step 1, is idempotent, preserves learner history, hides draft shells under RLS, and rolls back cleanly', async () => {
  const db = await createSupabasePglite();
  await applyMigrationsUpTo(db, '20261129000015_assessment_schema_alignment.sql');
  await db.exec(STEP1_SQL);

  // Seed learner progress on a moved lesson, a retained lesson, and an archived duplicate lesson
  const learner = await createAuthUser(db, {
    email: 'learner@kord.test',
    firstName: 'Ada',
    fullName: 'Ada Lovelace',
  });
  const admin = await createAuthUser(db, {
    email: 'admin@kord.test',
    firstName: 'Grace',
    fullName: 'Grace Hopper',
    role: 'admin',
  });

  const commCourse = (await db.query(`select id from public.courses where slug = 'communication-and-public-speaking'`)).rows[0];
  const webGitCourse = (await db.query(`select id from public.courses where slug = 'web-development-and-git'`)).rows[0];
  const dataCourse = (await db.query(`select id from public.courses where slug = 'data-analysis-ai-machine-learning'`)).rows[0];

  const movedAlLesson = 'e891d817-821a-f7fc-57b9-f1ada764ad1e';
  const dupHtmlLesson = 'dad301b7-1c41-923f-dece-6c56b90e2380';
  const movedPolicyLesson = '61a5bae7-b9c2-7e29-811d-dab64ef967c6';

  await asActor(db, { role: 'authenticated', userId: learner.id }, async (tx) => {
    await tx.query(`select public.enroll_in_course($1::uuid)`, [commCourse.id]);
    await tx.query(`select public.enroll_in_course($1::uuid)`, [webGitCourse.id]);
    await tx.query(`select public.enroll_in_course($1::uuid)`, [dataCourse.id]);
    await tx.query(`select public.set_lesson_completion($1::uuid, true)`, [movedAlLesson]);
    await tx.query(`select public.set_lesson_completion($1::uuid, true)`, [dupHtmlLesson]);
    await tx.query(`select public.set_lesson_completion($1::uuid, true)`, [movedPolicyLesson]);
  });

  const preProgressRows = (await db.query(`select count(*)::int as c from public.lesson_progress where user_id = $1::uuid`, [learner.id])).rows[0].c;
  assert.equal(preProgressRows, 3);

  // Execute Step 2 TWICE to prove full idempotency
  await db.exec(STEP2_SQL);
  await db.exec(STEP2_SQL);

  // Verify read-only SQL checks match expected values
  const verifyRes = await db.query(VERIFY_SQL);
  for (const row of verifyRes.rows) {
    assert.equal(
      Number(row.actual_value),
      Number(row.expected_value),
      `verify check failed: ${row.check_name} (actual=${row.actual_value}, expected=${row.expected_value})`
    );
  }

  // Zero physical deletions & exact learner progress preserved
  const postProgressRows = (await db.query(`select count(*)::int as c from public.lesson_progress where user_id = $1::uuid and completed = true`, [learner.id])).rows[0].c;
  assert.equal(postProgressRows, 3);

  // Moved existing published lessons stay visible to learner (Comm P2.1 & Data P4.1 & P7.3)
  await asActor(db, { role: 'authenticated', userId: learner.id }, async (tx) => {
    const visAl = (await tx.query(`select id, position from public.lessons where id = $1::uuid`, [movedAlLesson])).rows;
    assert.equal(visAl.length, 1, 'Moved Active Listening lesson must remain visible to learners');
    assert.equal(visAl[0].position, 1);

    const visViz = (await tx.query(`select id, position from public.lessons where id = '4baa2528-25c1-32b8-98e4-16ff682bf2f2'::uuid`)).rows;
    assert.equal(visViz.length, 1, 'Moved Data Viz lesson must remain visible to learners');
    assert.equal(visViz[0].position, 1);

    // Draft shells must remain hidden from learners
    const draftLessonsVisible = (
      await tx.query(`select count(*)::int as c from public.lessons where publication_status = 'draft'`)
    ).rows[0].c;
    assert.equal(draftLessonsVisible, 0, 'Learners must not see draft lesson shells');

    const draftPhasesVisible = (
      await tx.query(`select count(*)::int as c from public.phases where publication_status = 'draft'`)
    ).rows[0].c;
    assert.equal(draftPhasesVisible, 0, 'Learners must not see draft phase shells');

    // Archived duplicate phases/lessons must not appear to learners
    const archWebPhases = (
      await tx.query(`select count(*)::int as c from public.phases where course_id = $1::uuid and publication_status = 'archived'`, [webGitCourse.id])
    ).rows[0].c;
    assert.equal(archWebPhases, 0, 'Learners must not see archived duplicate phases');
  });

  // Admin sees all draft shells and archived historical rows
  await asActor(db, { role: 'authenticated', userId: admin.id }, async (tx) => {
    const adminDrafts = (
      await tx.query(
        `select count(*)::int as c
         from public.lessons l
         join public.phases p on p.id = l.phase_id
         join public.courses c on c.id = p.course_id
         where c.slug = any($1::text[]) and l.publication_status = 'draft'`,
        [FLAGSHIP_SLUGS]
      )
    ).rows[0].c;
    assert.equal(adminDrafts, 48);
  });

  // Verify Track 2 display title updated while slug preserved
  const track2 = (await db.query(`select slug, title from public.courses where slug = 'web-development-and-git'`)).rows[0];
  assert.equal(track2.slug, 'web-development-and-git');
  assert.equal(track2.title, 'Git Version Control, Debugging & Team Engineering');

  // Verify Data Analysis policy activity moved out of old P6 into P7
  const movedAct = (await db.query(`select phase_id, position from public.activities where id = 'dc8f2d29-6c28-6494-17d2-fd83fc6adb2e'::uuid`)).rows[0];
  assert.equal(movedAct.phase_id, 'e93d904f-1460-188b-640d-d0308260310c');
  assert.equal(movedAct.position, 2);

  // Verify zero instructional content injected into new draft shells
  const nonEmptyDrafts = (
    await db.query(
      `select count(*)::int as c
       from public.lessons
       where publication_status = 'draft'
         and (jsonb_array_length(blocks) > 0 or jsonb_array_length(videos) > 0)`
    )
  ).rows[0].c;
  assert.equal(nonEmptyDrafts, 0);

  // Verify non-destructive rollback restores exact pre-Step-2 counts
  await db.exec(ROLLBACK_SQL);
  const pubPhasesAfterRollback = (
    await db.query(
      `select count(*)::int as c
       from public.phases p join public.courses c on c.id = p.course_id
       where c.slug = any($1::text[]) and p.publication_status = 'published'`,
      [FLAGSHIP_SLUGS]
    )
  ).rows[0].c;
  const pubLessonsAfterRollback = (
    await db.query(
      `select count(*)::int as c
       from public.lessons l join public.phases p on p.id = l.phase_id join public.courses c on c.id = p.course_id
       where c.slug = any($1::text[]) and l.publication_status = 'published'`,
      [FLAGSHIP_SLUGS]
    )
  ).rows[0].c;
  assert.equal(pubPhasesAfterRollback, 92);
  assert.equal(pubLessonsAfterRollback, 184);
  const restoredTrack2 = (await db.query(`select title from public.courses where slug = 'web-development-and-git'`)).rows[0];
  assert.equal(restoredTrack2.title, 'Web Development, Git Version Control & Team Tools');
  const restoredAct = (await db.query(`select phase_id, position from public.activities where id = 'dc8f2d29-6c28-6494-17d2-fd83fc6adb2e'::uuid`)).rows[0];
  assert.equal(restoredAct.phase_id, '43b56bc5-2a1f-1b7d-c148-be0d371dc000');
  assert.equal(restoredAct.position, 1);
});
