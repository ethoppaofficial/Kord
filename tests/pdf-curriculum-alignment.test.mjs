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

const STEP1_SQL = fs.readFileSync(path.resolve('supabase/proposals/20261220_flagship_14_catalogue_restructure.sql'), 'utf8');
const STEP2_SQL = fs.readFileSync(path.resolve('supabase/proposals/20261221_flagship_14_curriculum_restructure.sql'), 'utf8');
const STEP2_ROLLBACK_SQL = fs.readFileSync(path.resolve('supabase/proposals/rollback_20261221_flagship_14_curriculum_restructure.sql'), 'utf8');
const PDF_SQL = fs.readFileSync(path.resolve('supabase/proposals/20261221_pdf_92p_184l_curriculum_alignment.sql'), 'utf8');
const PDF_VERIFY_SQL = fs.readFileSync(path.resolve('supabase/proposals/verify_20261221_pdf_92p_184l_curriculum_alignment.sql'), 'utf8');
const PDF_ROLLBACK_SQL = fs.readFileSync(path.resolve('supabase/proposals/rollback_20261221_pdf_92p_184l_curriculum_alignment.sql'), 'utf8');

test('PDF alignment SQL and rollback are strictly non-destructive', () => {
  for (const [label, sql] of [
    ['pdf_alignment', PDF_SQL],
    ['pdf_rollback', PDF_ROLLBACK_SQL],
    ['step2_rollback', STEP2_ROLLBACK_SQL],
  ]) {
    const stripped = sql.replace(/--.*$/gm, '').replace(/'(?:''|[^'])*'/g, "''");
    assert.doesNotMatch(stripped, /\bdrop\s+table\b/i, `${label} must not DROP TABLE`);
    assert.doesNotMatch(stripped, /\btruncate\b/i, `${label} must not TRUNCATE`);
    assert.doesNotMatch(stripped, /\bdelete\s+from\b/i, `${label} must not DELETE rows`);
  }
});

test('Step 2 rollback runs idempotently TWICE after Step 2 and restores exact 92p/184l state', async () => {
  const db = await createSupabasePglite();
  await applyMigrationsUpTo(db, '20261129000015_assessment_schema_alignment.sql');
  await db.exec(STEP1_SQL);
  await db.exec(STEP2_SQL);

  // Run rollback TWICE to verify full idempotency
  await db.exec(STEP2_ROLLBACK_SQL);
  await db.exec(STEP2_ROLLBACK_SQL);

  const counts = (await db.query(`
    select
      (select count(*)::int from public.phases p join public.courses c on c.id = p.course_id
       where c.publication_status = 'published' and p.publication_status = 'published') as pub_phases,
      (select count(*)::int from public.lessons l join public.phases p on p.id = l.phase_id join public.courses c on c.id = p.course_id
       where c.publication_status = 'published' and l.publication_status = 'published') as pub_lessons,
      (select title from public.courses where slug = 'web-development-and-git') as track2_title
  `)).rows[0];
  assert.equal(counts.pub_phases, 92);
  assert.equal(counts.pub_lessons, 184);
  assert.equal(counts.track2_title, 'Web Development, Git Version Control & Team Tools');
});

test('PDF 92p/184l alignment runs cleanly from Step 1, auto-recovers from Step 2, preserves blocks/history, passes verification, and rolls back cleanly', async () => {
  const db = await createSupabasePglite();
  await applyMigrationsUpTo(db, '20261129000015_assessment_schema_alignment.sql');
  await db.exec(STEP1_SQL);

  const learner = await createAuthUser(db, {
    email: 'pdflearner@kord.test',
    firstName: 'Sam',
    fullName: 'Sam Learner',
  });
  const commCourse = (await db.query(`select id from public.courses where slug = 'communication-and-public-speaking'`)).rows[0];
  const sampleLessonId = 'e891d817-821a-f7fc-57b9-f1ada764ad1e';
  const preLesson = (await db.query(`select title, blocks, summary from public.lessons where id = $1::uuid`, [sampleLessonId])).rows[0];

  await asActor(db, { role: 'authenticated', userId: learner.id }, async (tx) => {
    await tx.query(`select public.enroll_in_course($1::uuid)`, [commCourse.id]);
    await tx.query(`select public.set_lesson_completion($1::uuid, true)`, [sampleLessonId]);
  });

  // Simulate prior 95p/228l Step 2 already applied — then run PDF SQL directly TWICE!
  await db.exec(STEP2_SQL);
  await db.exec(PDF_SQL);
  await db.exec(PDF_SQL);

  // Run read-only verification SQL
  const ver = await db.query(PDF_VERIFY_SQL);
  for (const row of ver.rows) {
    assert.equal(Number(row.actual_value), Number(row.expected_value), `PDF verify failed: ${row.check_name}`);
  }

  // Spot-check exact PDF phase/lesson metadata while verifying blocks/summary/history untouched
  const p2Comm = (await db.query(`
    select p.title, p.summary
    from public.phases p join public.courses c on c.id = p.course_id
    where c.slug = 'communication-and-public-speaking' and p.position = 2 and p.publication_status = 'published'
  `)).rows[0];
  assert.equal(p2Comm.title, 'Listening and interpersonal understanding');

  const feP4L1 = (await db.query(`
    select l.title, l.objectives
    from public.lessons l join public.phases p on p.id = l.phase_id join public.courses c on c.id = p.course_id
    where c.slug = 'frontend-development-foundations' and p.position = 4 and l.position = 1 and l.publication_status = 'published'
  `)).rows[0];
  assert.equal(feP4L1.title, 'Client-side routing and route composition');

  const postLesson = (await db.query(`select blocks, summary from public.lessons where id = $1::uuid`, [sampleLessonId])).rows[0];
  assert.deepEqual(postLesson.blocks, preLesson.blocks, 'Lesson blocks must remain untouched');
  assert.equal(postLesson.summary, preLesson.summary, 'Lesson summary must remain untouched');

  const progressCount = (await db.query(`select count(*)::int as c from public.lesson_progress where user_id = $1::uuid and completed = true`, [learner.id])).rows[0].c;
  assert.equal(progressCount, 1);

  // Verify PDF rollback restores pre-PDF metadata cleanly
  await db.exec(PDF_ROLLBACK_SQL);
  const restoredLesson = (await db.query(`select title from public.lessons where id = $1::uuid`, [sampleLessonId])).rows[0];
  assert.equal(restoredLesson.title, preLesson.title);
});
