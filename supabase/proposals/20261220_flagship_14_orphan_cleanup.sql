-- Supabase proposal package (not an applied migration): 20261220_flagship_14_orphan_cleanup.sql.
-- Full documentation: docs/codebase/04-DATABASE-SUPABASE.md
-- =============================================================================
-- OPTION A: GUARDED ORPHAN-ONLY CLEANUP PROPOSAL — DO NOT RUN ON PRODUCTION
--           WITHOUT EXPLICIT APPROVAL, DRY-RUN REVIEW, AND A FULL pg_dump!
-- File: supabase/proposals/20261220_flagship_14_orphan_cleanup.sql
--
-- Hardened after final SQL safety review (resolves H.3, H.4, H.5):
--   - H.3: Aborts if ANY cross-course/phase FK mismatch exists on live data.
--   - H.4: Explicitly rejects unsafe repeat execution once cleanup_manifest
--          records 'flagship_14_orphan_cleanup_20261220' (prevents stale backups).
--   - H.5: Protects any non-flagship skill referenced by opportunities
--          (required_skill_slugs or required_skills JSONB).
--
-- Prerequisites:
--   1. Run supabase/proposals/20261220_flagship_14_catalogue_restructure.sql first.
--   2. Run supabase/proposals/verify_20261220_flagship_14_orphan_cleanup.sql
--      (read-only) to preview exact deletions vs. preserved rows on live.
--   3. Take a full pg_dump backup of vqkoukltadvvhsvrelhy.
--
-- Note on runtime audit logs (H.7):
--   Run via a privileged DB migration/SQL session (not a runtime JWT session)
--   to avoid appending ~1,600+ immutable delete entries to admin_audit_logs.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. Prerequisite & repeat-execution guards (H.4)
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'skills'
      and column_name = 'is_catalogue_active'
  ) then
    raise exception 'Run 20261220_flagship_14_catalogue_restructure.sql before running orphan cleanup.';
  end if;

  if exists (
    select 1 from information_schema.tables
    where table_schema = 'catalogue_restructure_backup'
      and table_name = 'cleanup_manifest'
  ) then
    if exists (
      select 1 from catalogue_restructure_backup.cleanup_manifest
      where item_key = 'flagship_14_orphan_cleanup_20261220'
    ) then
      raise exception 'Orphan cleanup already executed (see catalogue_restructure_backup.cleanup_manifest). Restore or inspect before re-running.';
    end if;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 1. Full pre-cleanup backup snapshots (operator-only schema)
-- -----------------------------------------------------------------------------
create schema if not exists catalogue_restructure_backup;
revoke all on schema catalogue_restructure_backup from public, anon, authenticated;

create table if not exists catalogue_restructure_backup.skills_pre_cleanup as select * from public.skills;
create table if not exists catalogue_restructure_backup.courses_pre_cleanup as select * from public.courses;
create table if not exists catalogue_restructure_backup.course_skills_pre_cleanup as select * from public.course_skills;
create table if not exists catalogue_restructure_backup.phases_pre_cleanup as select * from public.phases;
create table if not exists catalogue_restructure_backup.lessons_pre_cleanup as select * from public.lessons;
create table if not exists catalogue_restructure_backup.lesson_resources_pre_cleanup as select * from public.lesson_resources;
create table if not exists catalogue_restructure_backup.activities_pre_cleanup as select * from public.activities;
create table if not exists catalogue_restructure_backup.quizzes_pre_cleanup as select * from public.quizzes;
create table if not exists catalogue_restructure_backup.questions_pre_cleanup as select * from public.questions;
create table if not exists catalogue_restructure_backup.challenges_pre_cleanup as select * from public.challenges;
create table if not exists catalogue_restructure_backup.course_versions_pre_cleanup as select * from public.course_versions;
create table if not exists catalogue_restructure_backup.content_imports_pre_cleanup as select * from public.content_imports;

create table if not exists catalogue_restructure_backup.cleanup_manifest (
  item_key text primary key,
  recorded_at timestamptz not null default now(),
  summary jsonb not null default '{}'::jsonb
);

revoke all on all tables in schema catalogue_restructure_backup from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Execute guarded bottom-up orphan cleanup with strict pre/post assertions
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

  v_has_lesson_assignments boolean := false;
  v_mismatch_count bigint := 0;

  -- Pre-cleanup learner counts (must match post-cleanup exactly)
  v_pre_ce bigint;
  v_pre_cc bigint;
  v_pre_lp bigint;
  v_pre_ap bigint;
  v_pre_qa bigint;
  v_pre_qs bigint;
  v_pre_sub bigint;
  v_pre_enr bigint;
  v_pre_us bigint;
  v_pre_las bigint := 0;

  -- Post-cleanup learner counts
  v_post_ce bigint;
  v_post_cc bigint;
  v_post_lp bigint;
  v_post_ap bigint;
  v_post_qa bigint;
  v_post_qs bigint;
  v_post_sub bigint;
  v_post_enr bigint;
  v_post_us bigint;
  v_post_las bigint := 0;

  -- Pre/post flagship structural counts (must stay identical)
  v_pre_flag_phases bigint;
  v_pre_flag_lessons bigint;
  v_pre_flag_quizzes bigint;
  v_pre_flag_challenges bigint;
  v_post_flag_phases bigint;
  v_post_flag_lessons bigint;
  v_post_flag_quizzes bigint;
  v_post_flag_challenges bigint;

  -- Deleted counts
  v_del_questions bigint := 0;
  v_del_quizzes bigint := 0;
  v_del_challenges bigint := 0;
  v_del_activities bigint := 0;
  v_del_resources bigint := 0;
  v_del_lessons bigint := 0;
  v_del_phases bigint := 0;
  v_del_versions bigint := 0;
  v_del_course_skills bigint := 0;
  v_del_courses bigint := 0;
  v_del_skills bigint := 0;

  v_repointed_phases bigint := 0;
  v_repointed_quizzes bigint := 0;
  v_repointed_challenges bigint := 0;

  v_kept_archived_courses bigint := 0;
  v_kept_retired_skills bigint := 0;
  v_kept_opp_skills bigint := 0;
  v_cnt bigint;
begin
  -- 2.0 Cross-course / cross-phase FK mismatch guard (H.3)
  select count(*) into v_mismatch_count
  from (
    select q.id from public.quizzes q join public.phases p on p.id = q.phase_id where q.course_id is distinct from p.course_id
    union all
    select q.id from public.quizzes q join public.lessons l on l.id = q.lesson_id join public.phases p on p.id = l.phase_id where q.course_id is distinct from p.course_id
    union all
    select ch.id from public.challenges ch join public.phases p on p.id = ch.phase_id where ch.course_id is distinct from p.course_id
    union all
    select a.id from public.activities a join public.lessons l on l.id = a.lesson_id where a.phase_id is distinct from l.phase_id
  ) mismatches;

  if v_mismatch_count > 0 then
    raise exception 'SAFETY ABORT: Found % cross-course/cross-phase relationship mismatches. Inspect with verify_20261220_flagship_14_orphan_cleanup.sql before running cleanup.', v_mismatch_count;
  end if;

  select exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'lesson_assignments'
  ) into v_has_lesson_assignments;

  -- Record pre-cleanup learner counts
  select count(*) into v_pre_ce from public.course_enrollments;
  select count(*) into v_pre_cc from public.course_completions;
  select count(*) into v_pre_lp from public.lesson_progress;
  select count(*) into v_pre_ap from public.activity_progress;
  select count(*) into v_pre_qa from public.quiz_attempts;
  select count(*) into v_pre_qs from public.quiz_sessions;
  select count(*) into v_pre_sub from public.submissions;
  select count(*) into v_pre_enr from public.enrollments;
  select count(*) into v_pre_us from public.user_skills;
  if v_has_lesson_assignments then
    execute 'select count(*) from public.lesson_assignment_submissions' into v_pre_las;
  end if;

  -- Record pre-cleanup retained flagship course structure counts
  select count(*) into v_pre_flag_phases
    from public.phases p join public.courses c on c.id = p.course_id
    where c.slug = any(v_active_course_slugs);
  select count(*) into v_pre_flag_lessons
    from public.lessons l join public.phases p on p.id = l.phase_id join public.courses c on c.id = p.course_id
    where c.slug = any(v_active_course_slugs);
  select count(*) into v_pre_flag_quizzes
    from public.quizzes q join public.courses c on c.id = q.course_id
    where c.slug = any(v_active_course_slugs);
  select count(*) into v_pre_flag_challenges
    from public.challenges ch join public.courses c on c.id = ch.course_id
    where c.slug = any(v_active_course_slugs);

  -- 2a. Re-point any retained flagship course phases/quizzes/challenges whose
  --     skill_id still points to a non-flagship skill (e.g. frontend-development-foundations
  --     referencing frontend-development) to the course's flagship owner skill.
  update public.phases p
  set skill_id = c.skill_id
  from public.courses c
  where p.course_id = c.id
    and c.slug = any(v_active_course_slugs)
    and p.skill_id is not null
    and p.skill_id is distinct from c.skill_id
    and not exists (
      select 1 from public.skills s where s.id = p.skill_id and s.slug = any(v_flagship_skill_slugs)
    );
  get diagnostics v_repointed_phases = row_count;

  update public.quizzes q
  set skill_id = c.skill_id
  from public.courses c
  where q.course_id = c.id
    and c.slug = any(v_active_course_slugs)
    and q.skill_id is distinct from c.skill_id
    and not exists (
      select 1 from public.skills s where s.id = q.skill_id and s.slug = any(v_flagship_skill_slugs)
    );
  get diagnostics v_repointed_quizzes = row_count;

  update public.challenges ch
  set skill_id = c.skill_id
  from public.courses c
  where ch.course_id = c.id
    and c.slug = any(v_active_course_slugs)
    and ch.skill_id is distinct from c.skill_id
    and not exists (
      select 1 from public.skills s where s.id = ch.skill_id and s.slug = any(v_flagship_skill_slugs)
    );
  get diagnostics v_repointed_challenges = row_count;

  -- 2b. Compute protected courses (flagship 14 + ANY course with learner or import history)
  create temp table _protected_courses (id uuid primary key) on commit drop;
  insert into _protected_courses (id)
  select distinct c.id
  from public.courses c
  where c.slug = any(v_active_course_slugs)
     or exists (select 1 from public.course_enrollments ce where ce.course_id = c.id)
     or exists (select 1 from public.course_completions cc where cc.course_id = c.id)
     or exists (select 1 from public.lesson_progress lp where lp.course_id = c.id)
     or exists (
       select 1 from public.lesson_progress lp
       join public.lessons l on l.id = lp.lesson_id
       join public.phases p on p.id = l.phase_id
       where p.course_id = c.id
     )
     or exists (
       select 1 from public.activity_progress ap
       join public.activities a on a.id = ap.activity_id
       join public.phases p on p.id = a.phase_id
       where p.course_id = c.id
     )
     or exists (select 1 from public.quiz_attempts qa where qa.course_id = c.id)
     or exists (
       select 1 from public.quiz_attempts qa
       join public.quizzes q on q.id = qa.quiz_id
       where q.course_id = c.id
     )
     or exists (
       select 1 from public.quiz_sessions qs
       join public.quizzes q on q.id = qs.quiz_id
       where q.course_id = c.id
     )
     or exists (select 1 from public.submissions sub where sub.course_id = c.id)
     or exists (
       select 1 from public.submissions sub
       join public.challenges ch on ch.id = sub.challenge_id
       where ch.course_id = c.id
     )
     or exists (select 1 from public.content_imports ci where ci.course_id = c.id);

  if v_has_lesson_assignments then
    execute $la$
      insert into _protected_courses (id)
      select distinct p.course_id
      from public.lesson_assignments la
      join public.lessons l on l.id = la.lesson_id
      join public.phases p on p.id = l.phase_id
      on conflict (id) do nothing
    $la$;
  end if;

  create temp table _orphan_courses (id uuid primary key) on commit drop;
  insert into _orphan_courses (id)
  select c.id
  from public.courses c
  where not exists (select 1 from _protected_courses pc where pc.id = c.id);

  -- 2c. Compute orphan quizzes & challenges (zero learner attempts/submissions)
  create temp table _orphan_quizzes (id uuid primary key) on commit drop;
  insert into _orphan_quizzes (id)
  select q.id
  from public.quizzes q
  where (
      q.course_id in (select id from _orphan_courses)
      or (
        q.course_id is null
        and exists (
          select 1 from public.skills s
          where s.id = q.skill_id and not (s.slug = any(v_flagship_skill_slugs))
        )
      )
    )
    and not exists (select 1 from public.quiz_attempts qa where qa.quiz_id = q.id)
    and not exists (select 1 from public.quiz_sessions qs where qs.quiz_id = q.id);

  create temp table _orphan_challenges (id uuid primary key) on commit drop;
  insert into _orphan_challenges (id)
  select ch.id
  from public.challenges ch
  where (
      ch.course_id in (select id from _orphan_courses)
      or (
        ch.course_id is null
        and exists (
          select 1 from public.skills s
          where s.id = ch.skill_id and not (s.slug = any(v_flagship_skill_slugs))
        )
      )
    )
    and not exists (select 1 from public.submissions sub where sub.challenge_id = ch.id);

  -- 2d. Compute skills referenced by opportunities (H.5 non-FK JSONB protection)
  create temp table _opp_protected_skills (id uuid primary key) on commit drop;
  insert into _opp_protected_skills (id)
  select distinct s.id
  from public.skills s
  where not (s.slug = any(v_flagship_skill_slugs))
    and exists (
      select 1 from public.opportunities o
      where (
        jsonb_typeof(o.required_skill_slugs) = 'array'
        and exists (
          select 1 from jsonb_array_elements_text(o.required_skill_slugs) as rs(slug_val)
          where rs.slug_val = s.slug
        )
      )
      or (
        jsonb_typeof(o.required_skills) = 'array'
        and exists (
          select 1 from jsonb_array_elements(o.required_skills) as rs(item)
          where rs.item ->> 'slug' = s.slug
        )
      )
    );
  select count(*) into v_kept_opp_skills from _opp_protected_skills;

  -- 2e. Compute protected skills (flagship 14 + learner/course/downstream/opportunity refs)
  create temp table _protected_skills (id uuid primary key) on commit drop;
  insert into _protected_skills (id)
  select distinct s.id
  from public.skills s
  where s.slug = any(v_flagship_skill_slugs)
     or exists (select 1 from _opp_protected_skills ops where ops.id = s.id)
     or exists (select 1 from public.user_skills us where us.skill_id = s.id)
     or exists (select 1 from public.enrollments e where e.skill_id = s.id)
     or exists (select 1 from public.course_enrollments ce where ce.skill_id = s.id)
     or exists (
       select 1 from public.courses c
       join _protected_courses pc on pc.id = c.id
       where c.skill_id = s.id
     )
     or exists (
       select 1 from public.phases p
       join _protected_courses pc on pc.id = p.course_id
       where p.skill_id = s.id
     )
     or exists (
       select 1 from public.quizzes q
       where q.skill_id = s.id
         and not exists (select 1 from _orphan_quizzes oq where oq.id = q.id)
     )
     or exists (
       select 1 from public.challenges ch
       where ch.skill_id = s.id
         and not exists (select 1 from _orphan_challenges och where och.id = ch.id)
     );

  create temp table _orphan_skills (id uuid primary key) on commit drop;
  insert into _orphan_skills (id)
  select s.id
  from public.skills s
  where not exists (select 1 from _protected_skills ps where ps.id = s.id);

  -- 2f. Explicit bottom-up deletions (zero reliance on blind ON DELETE CASCADE)
  delete from public.questions q
  where q.quiz_id in (select id from _orphan_quizzes);
  get diagnostics v_del_questions = row_count;

  delete from public.quizzes q
  where q.id in (select id from _orphan_quizzes);
  get diagnostics v_del_quizzes = row_count;

  delete from public.challenges ch
  where ch.id in (select id from _orphan_challenges);
  get diagnostics v_del_challenges = row_count;

  delete from public.activities a
  where a.phase_id in (
    select p.id from public.phases p where p.course_id in (select id from _orphan_courses)
  );
  get diagnostics v_del_activities = row_count;

  delete from public.lesson_resources lr
  where lr.lesson_id in (
    select l.id
    from public.lessons l
    join public.phases p on p.id = l.phase_id
    where p.course_id in (select id from _orphan_courses)
  );
  get diagnostics v_del_resources = row_count;

  delete from public.lessons l
  where l.phase_id in (
    select p.id from public.phases p where p.course_id in (select id from _orphan_courses)
  );
  get diagnostics v_del_lessons = row_count;

  delete from public.phases p
  where p.course_id in (select id from _orphan_courses);
  get diagnostics v_del_phases = row_count;

  delete from public.course_versions cv
  where cv.course_id in (select id from _orphan_courses);
  get diagnostics v_del_versions = row_count;

  delete from public.course_skills cs
  where cs.course_id in (select id from _orphan_courses)
     or cs.skill_id in (select id from _orphan_skills);
  get diagnostics v_del_course_skills = row_count;

  delete from public.courses c
  where c.id in (select id from _orphan_courses);
  get diagnostics v_del_courses = row_count;

  delete from public.skills s
  where s.id in (select id from _orphan_skills);
  get diagnostics v_del_skills = row_count;

  -- 2g. Post-cleanup hard safety assertions (auto-rollback on any mismatch)
  select count(*) into v_post_ce from public.course_enrollments;
  select count(*) into v_post_cc from public.course_completions;
  select count(*) into v_post_lp from public.lesson_progress;
  select count(*) into v_post_ap from public.activity_progress;
  select count(*) into v_post_qa from public.quiz_attempts;
  select count(*) into v_post_qs from public.quiz_sessions;
  select count(*) into v_post_sub from public.submissions;
  select count(*) into v_post_enr from public.enrollments;
  select count(*) into v_post_us from public.user_skills;
  if v_has_lesson_assignments then
    execute 'select count(*) from public.lesson_assignment_submissions' into v_post_las;
  end if;

  if v_post_ce <> v_pre_ce
     or v_post_cc <> v_pre_cc
     or v_post_lp <> v_pre_lp
     or v_post_ap <> v_pre_ap
     or v_post_qa <> v_pre_qa
     or v_post_qs <> v_pre_qs
     or v_post_sub <> v_pre_sub
     or v_post_enr <> v_pre_enr
     or v_post_us <> v_pre_us
     or v_post_las <> v_pre_las then
    raise exception 'SAFETY ABORT: Learner record count changed during orphan cleanup. Rolling back transaction.';
  end if;

  select count(*) into v_cnt from public.categories;
  if v_cnt <> 7 then
    raise exception 'SAFETY ABORT: Expected 7 categories, found %.', v_cnt;
  end if;

  select count(*) into v_cnt from public.skills
    where slug = any(v_flagship_skill_slugs) and is_catalogue_active = true and publication_status = 'published';
  if v_cnt <> 14 then
    raise exception 'SAFETY ABORT: Expected 14 active flagship skills, found %.', v_cnt;
  end if;

  select count(*) into v_cnt from public.skills
    where is_catalogue_active = true and not (slug = any(v_flagship_skill_slugs));
  if v_cnt <> 0 then
    raise exception 'SAFETY ABORT: Found % non-flagship skills still marked is_catalogue_active = true.', v_cnt;
  end if;

  select count(*) into v_cnt from public.courses
    where slug = any(v_active_course_slugs) and publication_status = 'published';
  if v_cnt <> 14 then
    raise exception 'SAFETY ABORT: Expected 14 published flagship courses, found %.', v_cnt;
  end if;

  select count(*) into v_cnt from public.courses
    where publication_status = 'published' and not (slug = any(v_active_course_slugs));
  if v_cnt <> 0 then
    raise exception 'SAFETY ABORT: Found % non-flagship courses still published.', v_cnt;
  end if;

  select count(*) into v_post_flag_phases
    from public.phases p join public.courses c on c.id = p.course_id
    where c.slug = any(v_active_course_slugs);
  select count(*) into v_post_flag_lessons
    from public.lessons l join public.phases p on p.id = l.phase_id join public.courses c on c.id = p.course_id
    where c.slug = any(v_active_course_slugs);
  select count(*) into v_post_flag_quizzes
    from public.quizzes q join public.courses c on c.id = q.course_id
    where c.slug = any(v_active_course_slugs);
  select count(*) into v_post_flag_challenges
    from public.challenges ch join public.courses c on c.id = ch.course_id
    where c.slug = any(v_active_course_slugs);

  if v_post_flag_phases <> v_pre_flag_phases
     or v_post_flag_lessons <> v_pre_flag_lessons
     or v_post_flag_quizzes <> v_pre_flag_quizzes
     or v_post_flag_challenges <> v_pre_flag_challenges then
    raise exception 'SAFETY ABORT: Retained flagship course content changed.';
  end if;

  select count(*) into v_kept_archived_courses
    from public.courses where publication_status = 'archived';
  select count(*) into v_kept_retired_skills
    from public.skills where is_catalogue_active = false;

  insert into catalogue_restructure_backup.cleanup_manifest (item_key, summary)
  values (
    'flagship_14_orphan_cleanup_20261220',
    jsonb_build_object(
      'repointedFlagshipPhases', v_repointed_phases,
      'repointedFlagshipQuizzes', v_repointed_quizzes,
      'repointedFlagshipChallenges', v_repointed_challenges,
      'deletedQuestions', v_del_questions,
      'deletedQuizzes', v_del_quizzes,
      'deletedChallenges', v_del_challenges,
      'deletedActivities', v_del_activities,
      'deletedLessonResources', v_del_resources,
      'deletedLessons', v_del_lessons,
      'deletedPhases', v_del_phases,
      'deletedCourseVersions', v_del_versions,
      'deletedCourseSkills', v_del_course_skills,
      'deletedCourses', v_del_courses,
      'deletedSkills', v_del_skills,
      'preservedArchivedCoursesWithHistory', v_kept_archived_courses,
      'preservedRetiredSkillsWithHistory', v_kept_retired_skills,
      'preservedSkillsForOpportunities', v_kept_opp_skills
    )
  );
end $$;

commit;
