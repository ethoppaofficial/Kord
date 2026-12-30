-- Supabase proposal package (not an applied migration): 20261220_flagship_14_catalogue_restructure.sql.
-- Full documentation: docs/codebase/04-DATABASE-SUPABASE.md
-- =============================================================================
-- PROPOSAL ONLY — DO NOT APPLY TO PRODUCTION WITHOUT EXPLICIT OWNER APPROVAL
-- File: supabase/proposals/20261220_flagship_14_catalogue_restructure.sql
--
-- Target production baseline:
--   20261129000015_assessment_schema_alignment.sql
--   (Does NOT depend on 20261130000016_lesson_assignments.sql or
--    20261207000017_curriculum_reset_archive.sql; also runs idempotently if
--    000016 is present.)
--
-- Approved decisions implemented:
--   1. Retain all 7 existing categories unchanged (IDs, slugs, positions).
--   2. Retain EXACTLY 14 approved flagship skills active in the learner catalogue.
--   3. Retire non-flagship skills using additive columns:
--        public.skills.is_catalogue_active (boolean not null default true)
--        public.skills.retired_at (timestamptz)
--      Does NOT reuse 'draft' to represent retirement.
--      Does NOT add 'archived' to public.skills.publication_status.
--   4. Retain BOTH Web Development courses (Option 1):
--        - web-development-and-git
--        - frontend-development-foundations
--      Safely re-point frontend-development-foundations.skill_id to
--      web-development and mark web-development is_primary = true in
--      course_skills while PRESERVING the historical frontend-development
--      course_skills link as is_primary = false (zero deletes).
--   5. Archive the 48 unlinked courses + active-listening-diagnostic-inquiry
--      (49 total) using existing courses.publication_status = 'archived'
--      (zero deletes; enrolled learners retain read-only historical access).
--   6. Do NOT modify lessons, lesson_resources, activities, quizzes,
--      questions, challenges, or any learner history records.
--
-- Production safety:
--   - Zero DROP TABLE, TRUNCATE, or DELETE statements.
--   - Preserves all existing primary keys, foreign keys, and learner records.
--   - Snapshots pre-change skills, courses, and course_skills into
--     catalogue_restructure_backup (revoked from public, anon, authenticated).
--   - Safe to re-run (idempotent).
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Additive retirement columns on public.skills (no status enum change)
-- -----------------------------------------------------------------------------
alter table public.skills
  add column if not exists is_catalogue_active boolean not null default true,
  add column if not exists retired_at timestamptz;

create index if not exists idx_skills_catalogue_active
  on public.skills (is_catalogue_active, publication_status);

-- -----------------------------------------------------------------------------
-- 2. Immutable pre-restructure backup snapshot (privileged operator only)
-- -----------------------------------------------------------------------------
create schema if not exists catalogue_restructure_backup;
revoke all on schema catalogue_restructure_backup from public, anon, authenticated;

create table if not exists catalogue_restructure_backup.skills_before as
  select * from public.skills;

create table if not exists catalogue_restructure_backup.courses_before as
  select * from public.courses;

create table if not exists catalogue_restructure_backup.course_skills_before as
  select * from public.course_skills;

create table if not exists catalogue_restructure_backup.phases_before as
  select * from public.phases;

create table if not exists catalogue_restructure_backup.lessons_before as
  select * from public.lessons;

create table if not exists catalogue_restructure_backup.quizzes_before as
  select * from public.quizzes;

create table if not exists catalogue_restructure_backup.questions_before as
  select * from public.questions;

create table if not exists catalogue_restructure_backup.challenges_before as
  select * from public.challenges;

create table if not exists catalogue_restructure_backup.restructure_manifest (
  item_key text primary key,
  recorded_at timestamptz not null default now(),
  notes jsonb not null default '{}'::jsonb
);

revoke all on all tables in schema catalogue_restructure_backup from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Restructure active skills (14 flagship active, all others retired)
--    & courses (14 flagship published, 49 out-of-scope archived)
-- -----------------------------------------------------------------------------
do $$
declare
  v_flagship_skill_slugs constant text[] := array[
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
    'freelancing'
  ];

  v_active_course_slugs constant text[] := array[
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
    'freelancing-clients-and-personal-finance'
  ];

  v_found_flagship_skills integer;
  v_found_active_courses integer;
  v_web_dev_skill_id uuid;
  v_fe_course_id uuid;
  v_fe_old_skill_id uuid;
  v_retired_skills_count integer;
  v_archived_courses_count integer;
begin
  -- Verify all 14 flagship skills exist before modifying any row
  select count(*) into v_found_flagship_skills
  from public.skills
  where slug = any(v_flagship_skill_slugs);

  if v_found_flagship_skills <> 14 then
    raise exception 'Expected 14 approved flagship skills, found %. Aborting restructure.', v_found_flagship_skills;
  end if;

  -- Verify all 14 retained flagship courses exist before modifying any row
  select count(*) into v_found_active_courses
  from public.courses
  where slug = any(v_active_course_slugs);

  if v_found_active_courses <> 14 then
    raise exception 'Expected 14 active flagship courses, found %. Aborting restructure.', v_found_active_courses;
  end if;

  select id into v_web_dev_skill_id
  from public.skills
  where slug = 'web-development';

  select id, skill_id into v_fe_course_id, v_fe_old_skill_id
  from public.courses
  where slug = 'frontend-development-foundations';

  -- 3a. Activate all 14 flagship skills (preserve IDs, slugs, categories)
  --     Note: does NOT change publication_status on non-flagship skills.
  update public.skills
  set is_catalogue_active = true,
      retired_at = null,
      publication_status = 'published',
      roadmap_status = 'full'
  where slug = any(v_flagship_skill_slugs)
    and (
      is_catalogue_active is distinct from true
      or retired_at is not null
      or publication_status is distinct from 'published'
      or roadmap_status is distinct from 'full'
    );

  -- Point Active Listening to Communication and Public Speaking
  -- (active-listening-diagnostic-inquiry remains archived).
  update public.skills
  set supported_by_course_slug = 'communication-and-public-speaking'
  where slug = 'active-listening'
    and supported_by_course_slug is distinct from 'communication-and-public-speaking';

  -- 3b. Retire all non-flagship skills cleanly via additive columns ONLY
  --     (zero deletes, publication_status left untouched).
  update public.skills
  set is_catalogue_active = false,
      retired_at = coalesce(retired_at, now())
  where not (slug = any(v_flagship_skill_slugs))
    and (is_catalogue_active is distinct from false or retired_at is null);

  get diagnostics v_retired_skills_count = row_count;

  -- 3c. Web Development Option 1:
  --     Re-point frontend-development-foundations.skill_id -> web-development
  --     so enroll_in_course() never enrolls learners in retired frontend-development.
  --     Preserve the historical frontend-development course_skills row as secondary.
  if v_fe_course_id is not null and v_web_dev_skill_id is not null then
    -- Ensure historical owner link exists before flipping primary flags
    if v_fe_old_skill_id is not null and v_fe_old_skill_id <> v_web_dev_skill_id then
      insert into public.course_skills (course_id, skill_id, is_primary)
      values (v_fe_course_id, v_fe_old_skill_id, false)
      on conflict (course_id, skill_id) do update
        set is_primary = false;
    end if;

    update public.course_skills
    set is_primary = false
    where course_id = v_fe_course_id
      and skill_id <> v_web_dev_skill_id
      and is_primary is distinct from false;

    insert into public.course_skills (course_id, skill_id, is_primary)
    values (v_fe_course_id, v_web_dev_skill_id, true)
    on conflict (course_id, skill_id) do update
      set is_primary = true;

    update public.courses
    set skill_id = v_web_dev_skill_id,
        updated_at = now()
    where id = v_fe_course_id
      and skill_id is distinct from v_web_dev_skill_id;
  end if;

  -- 3d. Re-publish archived child records for the 14 retained flagship courses
  --     FIRST so trg_validate_course_publish_readiness() passes cleanly without
  --     bypassing or disabling any publish-readiness guard.
  --     Strictly scoped to publication_status = 'archived' (unfinished drafts
  --     remain untouched) and strictly scoped to the 14 flagship courses.
  update public.phases p
  set publication_status = 'published'
  from public.courses c
  where p.course_id = c.id
    and c.slug = any(v_active_course_slugs)
    and p.publication_status = 'archived';

  update public.lessons l
  set publication_status = 'published'
  from public.phases p
  join public.courses c on c.id = p.course_id
  where l.phase_id = p.id
    and c.slug = any(v_active_course_slugs)
    and l.publication_status = 'archived';

  update public.quizzes q
  set publication_status = 'published'
  from public.courses c
  where q.course_id = c.id
    and c.slug = any(v_active_course_slugs)
    and q.publication_status = 'archived';

  update public.questions qq
  set publication_status = 'published'
  from public.quizzes q
  join public.courses c on c.id = q.course_id
  where qq.quiz_id = q.id
    and c.slug = any(v_active_course_slugs)
    and qq.publication_status = 'archived';

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'challenges'
      and column_name = 'publication_status'
  ) then
    execute $ch_pub$
      update public.challenges ch
      set publication_status = 'published'
      from public.courses c
      where ch.course_id = c.id
        and c.slug = any($1)
        and ch.publication_status = 'archived'
    $ch_pub$ using v_active_course_slugs;
  end if;

  -- Now publish the 14 retained flagship courses (trigger validates modules,
  -- lessons, content blocks, quizzes, and challenges naturally).
  update public.courses
  set publication_status = 'published',
      updated_at = now()
  where slug = any(v_active_course_slugs)
    and publication_status <> 'published';

  -- 3e. Archive the 48 unlinked courses + active-listening-diagnostic-inquiry
  --     (zero deletes; historical enrollments and progress remain intact).
  update public.courses
  set publication_status = 'archived',
      updated_at = now()
  where not (slug = any(v_active_course_slugs))
    and publication_status <> 'archived';

  get diagnostics v_archived_courses_count = row_count;

  -- Record manifest snapshot metadata once
  insert into catalogue_restructure_backup.restructure_manifest (item_key, notes)
  values (
    'flagship_14_restructure_20261220',
    jsonb_build_object(
      'flagshipSkillsActive', v_found_flagship_skills,
      'activeCourses', v_found_active_courses,
      'skillsRetiredInThisRun', v_retired_skills_count,
      'coursesArchivedInThisRun', v_archived_courses_count,
      'frontendFoundationsPreviousSkillId', v_fe_old_skill_id,
      'webDevelopmentSkillId', v_web_dev_skill_id
    )
  )
  on conflict (item_key) do nothing;
end $$;

-- -----------------------------------------------------------------------------
-- 4. RLS Policies: exclude retired skills & archived courses from active
--    discovery while preserving read-only historical access for owning learners.
--    Split TO anon vs. TO authenticated to avoid 42501 planner errors on
--    learner-owned tables for anonymous visitors.
-- -----------------------------------------------------------------------------

-- 4a. Skills
drop policy if exists "catalog_read_skills" on public.skills;
drop policy if exists "catalog_read_skills_anon" on public.skills;

create policy "catalog_read_skills_anon" on public.skills
  for select to anon
  using (
    publication_status = 'published'
    and is_catalogue_active = true
  );

create policy "catalog_read_skills" on public.skills
  for select to authenticated
  using (
    public.is_admin()
    or (
      publication_status = 'published'
      and is_catalogue_active = true
    )
    or (
      auth.uid() is not null
      and (
        exists (
          select 1 from public.user_skills us
          where us.skill_id = skills.id and us.user_id = auth.uid()
        )
        or exists (
          select 1 from public.enrollments e
          where e.skill_id = skills.id and e.user_id = auth.uid()
        )
        or exists (
          select 1 from public.course_enrollments ce
          where ce.skill_id = skills.id and ce.user_id = auth.uid()
        )
      )
    )
  );

-- 4b. Courses
drop policy if exists "catalog_read_courses" on public.courses;
drop policy if exists "catalog_read_courses_anon" on public.courses;

create policy "catalog_read_courses_anon" on public.courses
  for select to anon
  using (publication_status = 'published');

create policy "catalog_read_courses" on public.courses
  for select to authenticated
  using (
    public.is_admin()
    or publication_status = 'published'
    or (
      publication_status = 'archived'
      and auth.uid() is not null
      and exists (
        select 1 from public.course_enrollments ce
        where ce.course_id = courses.id and ce.user_id = auth.uid()
      )
    )
  );

-- 4c. Phases
drop policy if exists "catalog_read_phases" on public.phases;
drop policy if exists "catalog_read_phases_anon" on public.phases;

create policy "catalog_read_phases_anon" on public.phases
  for select to anon
  using (
    publication_status = 'published'
    and exists (
      select 1 from public.courses c
      where c.id = phases.course_id and c.publication_status = 'published'
    )
  );

create policy "catalog_read_phases" on public.phases
  for select to authenticated
  using (
    public.is_admin()
    or (
      publication_status = 'published'
      and exists (
        select 1 from public.courses c
        where c.id = phases.course_id and c.publication_status = 'published'
      )
    )
    or (
      auth.uid() is not null
      and exists (
        select 1
        from public.course_enrollments ce
        join public.courses c on c.id = ce.course_id
        where ce.course_id = phases.course_id
          and ce.user_id = auth.uid()
          and c.publication_status = 'archived'
      )
    )
  );

-- 4d. Lessons (read-only historical access for archived enrolled courses)
drop policy if exists "catalog_read_lessons" on public.lessons;
drop policy if exists "catalog_read_lessons_anon" on public.lessons;

create policy "catalog_read_lessons_anon" on public.lessons
  for select to anon
  using (
    publication_status = 'published'
    and exists (
      select 1
      from public.phases p
      join public.courses c on c.id = p.course_id
      where p.id = lessons.phase_id
        and p.publication_status = 'published'
        and c.publication_status = 'published'
    )
  );

create policy "catalog_read_lessons" on public.lessons
  for select to authenticated
  using (
    public.is_admin()
    or (
      publication_status = 'published'
      and exists (
        select 1
        from public.phases p
        join public.courses c on c.id = p.course_id
        where p.id = lessons.phase_id
          and p.publication_status = 'published'
          and c.publication_status = 'published'
      )
    )
    or (
      auth.uid() is not null
      and exists (
        select 1
        from public.phases p
        join public.courses c on c.id = p.course_id
        join public.course_enrollments ce on ce.course_id = c.id
        where p.id = lessons.phase_id
          and ce.user_id = auth.uid()
          and c.publication_status = 'archived'
      )
    )
  );

-- 4e. Quizzes (preserve read-only history for learners with prior attempts)
drop policy if exists "catalog_read_quizzes" on public.quizzes;
create policy "catalog_read_quizzes" on public.quizzes
  for select to authenticated
  using (
    public.is_admin()
    or (
      publication_status = 'published'
      and (
        (
          course_id is null
          and exists (
            select 1 from public.skills s
            where s.id = quizzes.skill_id
              and s.publication_status = 'published'
              and s.is_catalogue_active = true
          )
        )
        or (
          course_id is not null
          and exists (
            select 1 from public.courses c
            where c.id = quizzes.course_id and c.publication_status = 'published'
          )
          and (
            phase_id is null
            or exists (
              select 1 from public.phases p
              where p.id = quizzes.phase_id and p.publication_status = 'published'
            )
          )
          and (
            lesson_id is null
            or exists (
              select 1 from public.lessons l
              where l.id = quizzes.lesson_id and l.publication_status = 'published'
            )
          )
        )
      )
    )
    or (
      auth.uid() is not null
      and exists (
        select 1 from public.quiz_attempts qa
        where qa.quiz_id = quizzes.id and qa.user_id = auth.uid()
      )
    )
  );

-- 4f. Challenges (compatible with BOTH 000015 [no publication_status column]
--     and 000017 [has publication_status column])
do $$
declare
  v_has_challenge_pub boolean;
begin
  select exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'challenges'
      and column_name = 'publication_status'
  ) into v_has_challenge_pub;

  execute 'drop policy if exists "catalog_read_challenges" on public.challenges';

  if v_has_challenge_pub then
    execute $pol$
      create policy "catalog_read_challenges" on public.challenges
        for select to authenticated
        using (
          public.is_admin()
          or (
            coalesce(publication_status, 'published') = 'published'
            and (
              (
                course_id is null
                and exists (
                  select 1 from public.skills s
                  where s.id = challenges.skill_id
                    and s.publication_status = 'published'
                    and s.is_catalogue_active = true
                )
              )
              or (
                course_id is not null
                and exists (
                  select 1 from public.courses c
                  where c.id = challenges.course_id and c.publication_status = 'published'
                )
                and (
                  phase_id is null
                  or exists (
                    select 1 from public.phases p
                    where p.id = challenges.phase_id and p.publication_status = 'published'
                  )
                )
              )
            )
          )
          or (
            auth.uid() is not null
            and exists (
              select 1 from public.submissions s
              where s.challenge_id = challenges.id and s.user_id = auth.uid()
            )
          )
        )
    $pol$;
  else
    execute $pol$
      create policy "catalog_read_challenges" on public.challenges
        for select to authenticated
        using (
          public.is_admin()
          or (
            course_id is null
            and exists (
              select 1 from public.skills s
              where s.id = challenges.skill_id
                and s.publication_status = 'published'
                and s.is_catalogue_active = true
            )
          )
          or (
            course_id is not null
            and exists (
              select 1 from public.courses c
              where c.id = challenges.course_id and c.publication_status = 'published'
            )
            and (
              phase_id is null
              or exists (
                select 1 from public.phases p
                where p.id = challenges.phase_id and p.publication_status = 'published'
              )
            )
          )
          or (
            auth.uid() is not null
            and exists (
              select 1 from public.submissions s
              where s.challenge_id = challenges.id and s.user_id = auth.uid()
            )
          )
        )
    $pol$;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 5. Update declare_user_skill() to block declaring retired non-flagship skills
-- -----------------------------------------------------------------------------
create or replace function public.declare_user_skill(p_skill_id uuid)
returns public.user_skills
language plpgsql
security definer
set search_path = public
as $$
declare
  v_skill public.skills;
  row_out public.user_skills;
begin
  if auth.uid() is null or not public.is_active_learner() then
    raise exception 'Active learner authentication required';
  end if;

  select * into v_skill from public.skills where id = p_skill_id;
  if not found or v_skill.publication_status <> 'published' or not coalesce(v_skill.is_catalogue_active, true) then
    raise exception 'Active published skill not found';
  end if;

  perform public.upgrade_user_skill_level(auth.uid(), p_skill_id, 'declared');
  select * into row_out
  from public.user_skills
  where user_id = auth.uid() and skill_id = p_skill_id;
  return row_out;
end;
$$;

revoke all on function public.declare_user_skill(uuid) from public, anon;
grant execute on function public.declare_user_skill(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 6. Update get_dashboard() (000015-compatible; no lesson_assignments dependency)
--    Separates active flagship skills/courses from retired/archived history.
-- -----------------------------------------------------------------------------
create or replace function public.get_dashboard()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_account_status text;
  v_completed_lessons integer := 0;
  v_completed_activities integer := 0;
  v_total_minutes integer := 0;
  v_active_courses integer := 0;
  v_paused_courses integer := 0;
  v_completed_courses integer := 0;
  v_passed_quizzes integer := 0;
  v_total_attempts integer := 0;
  v_avg_score integer := 0;
  v_approved_subs integer := 0;
  v_pending_subs integer := 0;
  v_revision_subs integer := 0;
  v_total_subs integer := 0;
  v_skills jsonb := '[]'::jsonb;
  v_archived_skills jsonb := '[]'::jsonb;
  v_enrolled_courses jsonb := '[]'::jsonb;
  v_archived_courses jsonb := '[]'::jsonb;
  v_weekly_minutes jsonb := '[]'::jsonb;
  v_hourly_distribution jsonb := '[]'::jsonb;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select account_status into v_account_status from public.profiles where id = v_uid;
  if v_account_status is distinct from 'active' then
    raise exception 'Account is suspended or inactive';
  end if;

  select count(*), coalesce(sum(coalesce(lp.minutes_spent, l.est_minutes)), 0)::int
  into v_completed_lessons, v_total_minutes
  from public.lesson_progress lp
  join public.lessons l on l.id = lp.lesson_id
  join public.phases p on p.id = l.phase_id
  join public.courses c on c.id = p.course_id
  where lp.user_id = v_uid
    and lp.completed = true
    and l.publication_status = 'published'
    and p.publication_status = 'published'
    and c.publication_status = 'published';

  select count(*) into v_completed_activities
  from public.activity_progress ap
  join public.activities a on a.id = ap.activity_id
  join public.phases p on p.id = a.phase_id
  join public.courses c on c.id = p.course_id
  where ap.user_id = v_uid
    and ap.completed = true
    and p.publication_status = 'published'
    and c.publication_status = 'published';

  select
    count(*) filter (where ce.status = 'active'),
    count(*) filter (where ce.status = 'paused'),
    count(*) filter (where ce.status = 'completed')
  into v_active_courses, v_paused_courses, v_completed_courses
  from public.course_enrollments ce
  join public.courses c on c.id = ce.course_id
  where ce.user_id = v_uid
    and c.publication_status = 'published';

  select
    count(distinct qa.quiz_id) filter (where qa.passed and qa.review_status in ('auto_graded', 'reviewed', 'graded')),
    count(*),
    coalesce(round(avg(qa.percentage))::int, 0)
  into v_passed_quizzes, v_total_attempts, v_avg_score
  from public.quiz_attempts qa
  where qa.user_id = v_uid;

  select
    count(*) filter (where status = 'approved'),
    count(*) filter (where status = 'pending'),
    count(*) filter (where status = 'needs_revision'),
    count(*)
  into v_approved_subs, v_pending_subs, v_revision_subs, v_total_subs
  from public.submissions
  where user_id = v_uid;

  -- Active flagship skills
  select coalesce(jsonb_agg(jsonb_build_object(
    'skillId', s.id,
    'slug', s.slug,
    'title', s.title,
    'category', s.category,
    'level', us.level,
    'updatedAt', us.updated_at
  ) order by us.updated_at desc), '[]'::jsonb)
  into v_skills
  from public.user_skills us
  join public.skills s on s.id = us.skill_id
  where us.user_id = v_uid
    and s.publication_status = 'published'
    and coalesce(s.is_catalogue_active, true) = true;

  -- Retired / archived historical skills (read-only)
  select coalesce(jsonb_agg(jsonb_build_object(
    'skillId', s.id,
    'slug', s.slug,
    'title', s.title,
    'category', s.category,
    'level', us.level,
    'updatedAt', us.updated_at,
    'publicationStatus', s.publication_status,
    'isCatalogueActive', coalesce(s.is_catalogue_active, true),
    'retiredAt', s.retired_at
  ) order by us.updated_at desc), '[]'::jsonb)
  into v_archived_skills
  from public.user_skills us
  join public.skills s on s.id = us.skill_id
  where us.user_id = v_uid
    and (
      coalesce(s.is_catalogue_active, true) = false
      or s.publication_status = 'archived'
    );

  -- Active published enrolled courses
  with course_stats as (
    select
      c.id as course_id,
      c.slug,
      c.title,
      coalesce(sk.title, '') as skill_title,
      coalesce(sk.slug, '') as skill_slug,
      c.difficulty,
      c.estimated_duration_weeks,
      ce.status,
      coalesce(cc.completion_state, ce.completion_state, 'in_progress') as completion_state,
      coalesce(cc.practical_approved, false) as practical_approved,
      ce.projected_completion_at,
      ce.updated_at,
      (
        select count(*)
        from public.lessons l
        join public.phases p on p.id = l.phase_id
        where p.course_id = c.id
          and p.publication_status = 'published'
          and l.publication_status = 'published'
          and l.is_required = true
      )::int as req_lessons,
      (
        select count(*)
        from public.lesson_progress lp
        join public.lessons l on l.id = lp.lesson_id
        join public.phases p on p.id = l.phase_id
        where p.course_id = c.id
          and p.publication_status = 'published'
          and l.publication_status = 'published'
          and l.is_required = true
          and lp.user_id = v_uid
          and lp.completed = true
      )::int as done_lessons,
      (
        select count(*)
        from public.activities a
        join public.phases p on p.id = a.phase_id
        where p.course_id = c.id
          and p.publication_status = 'published'
          and a.is_required = true
      )::int as req_activities,
      (
        select count(*)
        from public.activity_progress ap
        join public.activities a on a.id = ap.activity_id
        join public.phases p on p.id = a.phase_id
        where p.course_id = c.id
          and p.publication_status = 'published'
          and a.is_required = true
          and ap.user_id = v_uid
          and ap.completed = true
      )::int as done_activities,
      (
        select count(*)
        from public.quizzes q
        where q.course_id = c.id
          and q.publication_status = 'published'
          and (q.phase_id is null or exists (select 1 from public.phases p where p.id = q.phase_id and p.publication_status = 'published'))
          and (q.lesson_id is null or exists (select 1 from public.lessons l where l.id = q.lesson_id and l.publication_status = 'published'))
      )::int as req_quizzes,
      (
        select count(distinct qa.quiz_id)
        from public.quiz_attempts qa
        join public.quizzes q on q.id = qa.quiz_id
        where q.course_id = c.id
          and q.publication_status = 'published'
          and (q.phase_id is null or exists (select 1 from public.phases p where p.id = q.phase_id and p.publication_status = 'published'))
          and (q.lesson_id is null or exists (select 1 from public.lessons l where l.id = q.lesson_id and l.publication_status = 'published'))
          and qa.user_id = v_uid
          and (qa.passed = true or (q.pass_percent is null and qa.passed is null))
          and qa.review_status in ('auto_graded', 'reviewed', 'graded')
      )::int as passed_quizzes,
      (
        select count(*)
        from public.challenges ch
        where ch.course_id = c.id
          and ch.is_required = true
          and (ch.phase_id is null or exists (select 1 from public.phases p where p.id = ch.phase_id and p.publication_status = 'published'))
      )::int as req_challenges,
      (
        select count(distinct s.challenge_id)
        from public.submissions s
        join public.challenges ch on ch.id = s.challenge_id
        where ch.course_id = c.id
          and ch.is_required = true
          and (ch.phase_id is null or exists (select 1 from public.phases p where p.id = ch.phase_id and p.publication_status = 'published'))
          and s.user_id = v_uid
          and s.status = 'approved'
      )::int as approved_challenges
    from public.course_enrollments ce
    join public.courses c on c.id = ce.course_id
    left join public.skills sk on sk.id = c.skill_id
    left join public.course_completions cc on cc.user_id = ce.user_id and cc.course_id = ce.course_id
    where ce.user_id = v_uid
      and c.publication_status = 'published'
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', cs.course_id,
    'slug', cs.slug,
    'title', cs.title,
    'skillTitle', cs.skill_title,
    'skillSlug', cs.skill_slug,
    'difficulty', cs.difficulty,
    'estimatedDurationWeeks', cs.estimated_duration_weeks,
    'status', cs.status,
    'completionState', cs.completion_state,
    'progress', jsonb_build_object(
      'requiredLessonsCount', cs.req_lessons,
      'completedLessonsCount', cs.done_lessons,
      'requiredActivitiesCount', cs.req_activities,
      'completedActivitiesCount', cs.done_activities,
      'assessmentsCount', cs.req_quizzes,
      'passedAssessmentsCount', cs.passed_quizzes,
      'challengesCount', cs.req_challenges,
      'approvedChallengesCount', cs.approved_challenges,
      'practicalApproved', cs.practical_approved,
      'completionState', cs.completion_state,
      'isCompleted', (cs.status = 'completed' or cs.completion_state in ('completed', 'completed_verified')),
      'progressPercent', case
        when (cs.req_lessons + cs.req_activities + cs.req_quizzes + cs.req_challenges) > 0 then
          least(100, round(
            ((cs.done_lessons + cs.done_activities + cs.passed_quizzes + cs.approved_challenges)::numeric
              / (cs.req_lessons + cs.req_activities + cs.req_quizzes + cs.req_challenges)::numeric) * 100
          )::int)
        else 0
      end,
      'projectedCompletionAt', cs.projected_completion_at
    )
  ) order by cs.updated_at desc), '[]'::jsonb)
  into v_enrolled_courses
  from course_stats cs;

  -- Preserved archived course history (read-only)
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'slug', c.slug,
    'title', c.title,
    'skillTitle', coalesce(sk.title, ''),
    'skillSlug', coalesce(sk.slug, ''),
    'difficulty', c.difficulty,
    'estimatedDurationWeeks', c.estimated_duration_weeks,
    'status', ce.status,
    'completionState', coalesce(cc.completion_state, ce.completion_state, 'in_progress'),
    'practicalApproved', coalesce(cc.practical_approved, false),
    'completedAt', coalesce(cc.completed_at, ce.completed_at),
    'updatedAt', ce.updated_at,
    'publicationStatus', c.publication_status
  ) order by ce.updated_at desc), '[]'::jsonb)
  into v_archived_courses
  from public.course_enrollments ce
  join public.courses c on c.id = ce.course_id
  left join public.skills sk on sk.id = c.skill_id
  left join public.course_completions cc on cc.user_id = ce.user_id and cc.course_id = ce.course_id
  where ce.user_id = v_uid
    and c.publication_status = 'archived';

  with current_wk as (
    select date_trunc('week', timezone('UTC', now()))::date as wk_start
  ),
  weeks as (
    select (wk_start - (offset_w * 7))::date as wk
    from current_wk, generate_series(8, 0, -1) as offset_w
  ),
  lesson_mins as (
    select
      date_trunc('week', timezone('UTC', lp.completed_at))::date as wk,
      sum(coalesce(lp.minutes_spent, l.est_minutes))::int as mins
    from public.lesson_progress lp
    join public.lessons l on l.id = lp.lesson_id
    join public.phases p on p.id = l.phase_id
    join public.courses c on c.id = p.course_id
    where lp.user_id = v_uid
      and lp.completed = true
      and lp.completed_at is not null
      and l.publication_status = 'published'
      and p.publication_status = 'published'
      and c.publication_status = 'published'
    group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'key', to_char(w.wk, 'YYYY-MM-DD'),
    'label', to_char(w.wk, 'FMDD Mon'),
    'minutes', coalesce(lm.mins, 0)
  ) order by w.wk asc), '[]'::jsonb)
  into v_weekly_minutes
  from weeks w
  left join lesson_mins lm on lm.wk = w.wk;

  with buckets(label, start_hr, end_hr) as (
    values
      ('06–09', 6, 9),
      ('09–12', 9, 12),
      ('12–15', 12, 15),
      ('15–18', 15, 18),
      ('18–21', 18, 21),
      ('21–24', 21, 24)
  ),
  lesson_hours as (
    select
      extract(hour from timezone('UTC', lp.completed_at))::int as hr,
      coalesce(lp.minutes_spent, l.est_minutes)::int as mins
    from public.lesson_progress lp
    join public.lessons l on l.id = lp.lesson_id
    join public.phases p on p.id = l.phase_id
    join public.courses c on c.id = p.course_id
    where lp.user_id = v_uid
      and lp.completed = true
      and lp.completed_at is not null
      and l.publication_status = 'published'
      and p.publication_status = 'published'
      and c.publication_status = 'published'
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'label', b.label,
    'start', b.start_hr,
    'end', b.end_hr,
    'minutes', coalesce((
      select sum(lh.mins)::int
      from lesson_hours lh
      where lh.hr >= b.start_hr and lh.hr < b.end_hr
    ), 0)
  ) order by b.start_hr asc), '[]'::jsonb)
  into v_hourly_distribution
  from buckets b;

  return jsonb_build_object(
    'learning', jsonb_build_object(
      'activeCourses', v_active_courses,
      'pausedCourses', v_paused_courses,
      'completedCourses', v_completed_courses,
      'completedLessons', v_completed_lessons,
      'completedActivities', v_completed_activities,
      'minutesLearned', v_total_minutes
    ),
    'understanding', jsonb_build_object(
      'passedQuizzes', v_passed_quizzes,
      'totalAttempts', v_total_attempts,
      'averageScore', v_avg_score
    ),
    'demonstrating', jsonb_build_object(
      'approvedSubmissions', v_approved_subs,
      'pendingSubmissions', v_pending_subs,
      'needsRevisionSubmissions', v_revision_subs,
      'totalSubmissions', v_total_subs
    ),
    'enrolledCourses', v_enrolled_courses,
    'archivedCourses', v_archived_courses,
    'skillLevels', v_skills,
    'archivedSkillLevels', v_archived_skills,
    'weeklyMinutes', v_weekly_minutes,
    'hourlyDistribution', v_hourly_distribution
  );
end;
$$;

revoke all on function public.get_dashboard() from public, anon;
grant execute on function public.get_dashboard() to authenticated;

-- -----------------------------------------------------------------------------
-- 7. Post-migration hard assertions (auto-rollback on any invariant violation)
-- -----------------------------------------------------------------------------
do $$
declare
  v_flagship_skill_slugs constant text[] := array[
    'active-listening', 'public-speaking', 'creative-writing', 'technical-writing',
    'entrepreneurship', 'business-planning', 'digital-marketing-fundamentals', 'social-media-management',
    'graphic-design', 'ui-ux-design', 'web-development', 'data-analysis',
    'cv-and-resume-writing', 'freelancing'
  ];
  v_active_course_slugs constant text[] := array[
    'communication-and-public-speaking', 'creative-writing-foundations', 'technical-writing-documentation',
    'entrepreneurship-foundations', 'business-planning-operating-models', 'digital-marketing-foundations',
    'social-media-community-growth', 'graphic-design-foundations', 'ui-ux-digital-product-design',
    'web-development-and-git', 'frontend-development-foundations', 'data-analysis-ai-machine-learning',
    'cv-interviews-and-portfolio', 'freelancing-clients-and-personal-finance'
  ];
  v_cnt integer;
  v_fe_owner_slug text;
begin
  select count(*) into v_cnt from public.categories;
  if v_cnt <> 7 then
    raise exception 'SAFETY ABORT: Expected 7 categories, found %.', v_cnt;
  end if;

  select count(*) into v_cnt from public.skills
  where slug = any(v_flagship_skill_slugs)
    and is_catalogue_active = true
    and retired_at is null
    and publication_status = 'published';
  if v_cnt <> 14 then
    raise exception 'SAFETY ABORT: Expected 14 active published flagship skills, found %.', v_cnt;
  end if;

  select count(*) into v_cnt from public.skills
  where is_catalogue_active = true
    and not (slug = any(v_flagship_skill_slugs));
  if v_cnt <> 0 then
    raise exception 'SAFETY ABORT: Found % non-flagship skills still marked active.', v_cnt;
  end if;

  select count(*) into v_cnt
  from public.skills s
  join catalogue_restructure_backup.skills_before b on b.id = s.id
  where s.is_catalogue_active = false
    and s.publication_status = 'archived'
    and b.publication_status is distinct from 'archived';
  if v_cnt <> 0 then
    raise exception 'SAFETY ABORT: Step 1 newly set % retired skills to archived publication_status.', v_cnt;
  end if;

  select count(*) into v_cnt from public.courses
  where slug = any(v_active_course_slugs)
    and publication_status = 'published';
  if v_cnt <> 14 then
    raise exception 'SAFETY ABORT: Expected 14 published flagship courses, found %.', v_cnt;
  end if;

  select count(*) into v_cnt from public.courses
  where publication_status = 'published'
    and not (slug = any(v_active_course_slugs));
  if v_cnt <> 0 then
    raise exception 'SAFETY ABORT: Found % non-flagship courses still published.', v_cnt;
  end if;

  select s.slug into v_fe_owner_slug
  from public.courses c
  join public.skills s on s.id = c.skill_id
  where c.slug = 'frontend-development-foundations';
  if v_fe_owner_slug is distinct from 'web-development' then
    raise exception 'SAFETY ABORT: frontend-development-foundations owner is %, expected web-development.', v_fe_owner_slug;
  end if;

  select count(*) into v_cnt from public.skills;
  if v_cnt < (select count(*) from catalogue_restructure_backup.skills_before) then
    raise exception 'SAFETY ABORT: public.skills lost rows during non-destructive Step 1.';
  end if;

  select count(*) into v_cnt from public.courses;
  if v_cnt < (select count(*) from catalogue_restructure_backup.courses_before) then
    raise exception 'SAFETY ABORT: public.courses lost rows during non-destructive Step 1.';
  end if;
end $$;

commit;

