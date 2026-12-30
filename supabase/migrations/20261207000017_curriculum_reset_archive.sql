-- Supabase migration (applied in filename order; do not edit after applying): 20261207000017_curriculum_reset_archive.sql.
-- Full documentation: docs/codebase/04-DATABASE-SUPABASE.md
-- 20261207000017_curriculum_reset_archive.sql
-- Non-destructive Kord curriculum reset:
-- 1. Snapshots all legacy curriculum tables and pre-reset learner completion/skill states into private legacy_backup schema.
-- 2. Adds 'archived' status support to skills and challenges.
-- 3. Hardens progression triggers/functions against downgrading archived courses/skills and blocks submissions to archived challenges.
-- 4. Scopes RLS policies so public/catalog queries only see published items while learners can still read their own historical archived records.
-- 5. Archives all legacy curriculum rows in top-down dependency order without deleting any records or altering learner history.

-- ---------------------------------------------------------------------------
-- 1. Recoverable database snapshot schema (inaccessible to anon/authenticated)
-- ---------------------------------------------------------------------------
create schema if not exists legacy_backup;
revoke all on schema legacy_backup from public, anon, authenticated;

create table if not exists legacy_backup.archival_manifest (
  id bigserial primary key,
  archived_at timestamptz not null default now(),
  table_name text not null unique,
  pre_reset_total_count bigint not null default 0,
  pre_reset_published_count bigint not null default 0,
  archived_row_count bigint not null default 0
);
revoke all on table legacy_backup.archival_manifest from public, anon, authenticated;

create table if not exists legacy_backup.skills as select * from public.skills;
create table if not exists legacy_backup.courses as select * from public.courses;
create table if not exists legacy_backup.course_skills as select * from public.course_skills;
create table if not exists legacy_backup.course_versions as select * from public.course_versions;
create table if not exists legacy_backup.phases as select * from public.phases;
create table if not exists legacy_backup.lessons as select * from public.lessons;
create table if not exists legacy_backup.lesson_resources as select * from public.lesson_resources;
create table if not exists legacy_backup.activities as select * from public.activities;
create table if not exists legacy_backup.quizzes as select * from public.quizzes;
create table if not exists legacy_backup.questions as select * from public.questions;
create table if not exists legacy_backup.challenges as select * from public.challenges;
create table if not exists legacy_backup.lesson_assignments as select * from public.lesson_assignments;
create table if not exists legacy_backup.pre_reset_course_enrollments as select * from public.course_enrollments;
create table if not exists legacy_backup.pre_reset_course_completions as select * from public.course_completions;
create table if not exists legacy_backup.pre_reset_user_skills as select * from public.user_skills;

revoke all on all tables in schema legacy_backup from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Extend publication_status constraints for skills and challenges
-- ---------------------------------------------------------------------------
do $$
declare
  v_con record;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.skills'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%publication_status%'
  loop
    execute format('alter table public.skills drop constraint if exists %I', v_con.conname);
  end loop;

  alter table public.skills add constraint skills_publication_status_check
    check (publication_status in ('published', 'draft', 'coming_soon', 'archived'));
end $$;

alter table public.challenges
  add column if not exists publication_status text not null default 'published';

alter table public.challenges drop constraint if exists challenges_publication_status_check;
alter table public.challenges add constraint challenges_publication_status_check
  check (publication_status in ('published', 'draft', 'archived'));

create index if not exists idx_challenges_pub_status on public.challenges(publication_status);

-- ---------------------------------------------------------------------------
-- 3. Harden progression & submission functions for archived curriculum
-- ---------------------------------------------------------------------------
create or replace function public.recompute_user_skill_level(
  p_user_id uuid,
  p_skill_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_skill_pub text;
  v_pub_courses integer := 0;
  v_verified_courses integer := 0;
  v_any_practical_course boolean := false;
  v_any_standalone_approved boolean := false;
  v_any_practising boolean := false;
  v_any_declared boolean := false;
  v_target_level text := null;
begin
  if p_user_id is null or p_skill_id is null then
    return;
  end if;

  select publication_status into v_skill_pub
  from public.skills
  where id = p_skill_id;

  if not found or v_skill_pub = 'archived' then
    return;
  end if;

  select count(distinct c.id) into v_pub_courses
  from public.courses c
  left join public.course_skills cs on cs.course_id = c.id
  where c.publication_status = 'published'
    and (c.skill_id = p_skill_id or cs.skill_id = p_skill_id);

  select count(distinct c.id) into v_verified_courses
  from public.courses c
  left join public.course_skills cs on cs.course_id = c.id
  join public.course_completions cc on cc.course_id = c.id and cc.user_id = p_user_id
  where c.publication_status = 'published'
    and (c.skill_id = p_skill_id or cs.skill_id = p_skill_id)
    and cc.completion_state = 'completed_verified'
    and cc.practical_approved = true;

  select exists (
    select 1
    from public.courses c
    left join public.course_skills cs on cs.course_id = c.id
    join public.course_completions cc on cc.course_id = c.id and cc.user_id = p_user_id
    where c.publication_status = 'published'
      and (c.skill_id = p_skill_id or cs.skill_id = p_skill_id)
      and cc.practical_approved = true
  ) into v_any_practical_course;

  select exists (
    select 1
    from public.submissions s
    join public.challenges ch on ch.id = s.challenge_id
    where s.user_id = p_user_id
      and s.status = 'approved'
      and ch.skill_id = p_skill_id
      and ch.course_id is null
      and coalesce(ch.publication_status, 'published') = 'published'
  ) into v_any_standalone_approved;

  select (
    exists (
      select 1
      from public.lesson_progress lp
      join public.lessons l on l.id = lp.lesson_id
      join public.phases p on p.id = l.phase_id
      join public.courses c on c.id = p.course_id
      left join public.course_skills cs on cs.course_id = c.id
      where lp.user_id = p_user_id
        and lp.completed = true
        and l.publication_status = 'published'
        and p.publication_status = 'published'
        and c.publication_status = 'published'
        and (c.skill_id = p_skill_id or cs.skill_id = p_skill_id)
    )
    or exists (
      select 1
      from public.activity_progress ap
      join public.activities a on a.id = ap.activity_id
      join public.phases p on p.id = a.phase_id
      join public.courses c on c.id = p.course_id
      left join public.course_skills cs on cs.course_id = c.id
      where ap.user_id = p_user_id
        and ap.completed = true
        and p.publication_status = 'published'
        and c.publication_status = 'published'
        and (c.skill_id = p_skill_id or cs.skill_id = p_skill_id)
    )
    or exists (
      select 1
      from public.quiz_attempts qa
      join public.quizzes q on q.id = qa.quiz_id
      where qa.user_id = p_user_id
        and q.skill_id = p_skill_id
        and q.publication_status = 'published'
        and qa.review_status in ('auto_graded', 'reviewed', 'graded')
        and (qa.passed = true or (q.pass_percent is null and qa.passed is null))
    )
  ) into v_any_practising;

  select (
    exists (select 1 from public.user_skills us where us.user_id = p_user_id and us.skill_id = p_skill_id)
    or exists (select 1 from public.enrollments e where e.user_id = p_user_id and e.skill_id = p_skill_id)
    or exists (
      select 1
      from public.course_enrollments ce
      join public.courses c on c.id = ce.course_id
      left join public.course_skills cs on cs.course_id = c.id
      where ce.user_id = p_user_id
        and c.publication_status <> 'archived'
        and (c.skill_id = p_skill_id or cs.skill_id = p_skill_id)
    )
  ) into v_any_declared;

  if (v_pub_courses > 0 and v_verified_courses >= v_pub_courses)
     or (v_pub_courses = 0 and v_any_standalone_approved) then
    v_target_level := 'verified';
  elsif v_any_practical_course or v_any_standalone_approved then
    v_target_level := 'demonstrated';
  elsif v_any_practising then
    v_target_level := 'practising';
  elsif v_any_declared then
    v_target_level := 'declared';
  end if;

  if v_target_level is not null then
    insert into public.user_skills (user_id, skill_id, level, updated_at)
    values (p_user_id, p_skill_id, v_target_level, now())
    on conflict (user_id, skill_id) do update
      set level = excluded.level,
          updated_at = now()
      where public.user_skills.level is distinct from excluded.level;
  end if;
end;
$$;

revoke all on function public.recompute_user_skill_level(uuid, uuid) from public, anon, authenticated;

create or replace function public.evaluate_course_and_skill_progression(
  p_user_id uuid,
  p_course_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_primary_skill_id uuid;
  v_rules jsonb := '{}'::jsonb;
  v_course_pub text;
  v_req_lessons integer := 0;
  v_done_lessons integer := 0;
  v_req_activities integer := 0;
  v_done_activities integer := 0;
  v_req_quizzes integer := 0;
  v_passed_quizzes integer := 0;
  v_req_lesson_assignments integer := 0;
  v_approved_lesson_assignments integer := 0;
  v_req_challenges integer := 0;
  v_submitted_challenges integer := 0;
  v_approved_challenges integer := 0;
  v_lessons_ok boolean := false;
  v_activities_ok boolean := true;
  v_quizzes_ok boolean := false;
  v_assignments_ok boolean := true;
  v_challenges_sub_ok boolean := true;
  v_practical_approved boolean := false;
  v_instructional_done boolean := false;
  v_require_approval boolean := true;
  v_completion_state text := 'in_progress';
  v_course_done boolean := false;
  v_has_content boolean := false;
  v_prev_completion_state text := 'in_progress';
  v_prev_completed_at timestamptz := null;
  v_skill_rec record;
begin
  select skill_id, coalesce(completion_rules, '{}'::jsonb), publication_status
  into v_primary_skill_id, v_rules, v_course_pub
  from public.courses
  where id = p_course_id;

  if v_primary_skill_id is null then
    return;
  end if;

  select ce.completion_state, ce.completed_at
  into v_prev_completion_state, v_prev_completed_at
  from public.course_enrollments ce
  where ce.user_id = p_user_id and ce.course_id = p_course_id;

  if not found then
    return;
  end if;

  -- Freeze historical enrollments, completions, and skill levels for archived courses.
  if v_course_pub = 'archived' then
    return;
  end if;

  if v_course_pub = 'published' then
    select count(*) into v_req_lessons
    from public.lessons l
    join public.phases p on p.id = l.phase_id
    where p.course_id = p_course_id
      and p.publication_status = 'published'
      and l.publication_status = 'published'
      and l.is_required = true;

    select count(*) into v_done_lessons
    from public.lesson_progress lp
    join public.lessons l on l.id = lp.lesson_id
    join public.phases p on p.id = l.phase_id
    where p.course_id = p_course_id
      and p.publication_status = 'published'
      and l.publication_status = 'published'
      and l.is_required = true
      and lp.user_id = p_user_id
      and lp.completed = true;

    select count(*) into v_req_activities
    from public.activities a
    join public.phases p on p.id = a.phase_id
    where p.course_id = p_course_id
      and p.publication_status = 'published'
      and a.is_required = true;

    select count(*) into v_done_activities
    from public.activity_progress ap
    join public.activities a on a.id = ap.activity_id
    join public.phases p on p.id = a.phase_id
    where p.course_id = p_course_id
      and p.publication_status = 'published'
      and a.is_required = true
      and ap.user_id = p_user_id
      and ap.completed = true;

    select count(*) into v_req_quizzes
    from public.quizzes q
    where q.course_id = p_course_id
      and q.publication_status = 'published'
      and (
        q.phase_id is null
        or exists (
          select 1 from public.phases p
          where p.id = q.phase_id and p.publication_status = 'published'
        )
      )
      and (
        q.lesson_id is null
        or exists (
          select 1 from public.lessons l
          where l.id = q.lesson_id and l.publication_status = 'published'
        )
      );

    select count(distinct qa.quiz_id) into v_passed_quizzes
    from public.quiz_attempts qa
    join public.quizzes q on q.id = qa.quiz_id
    where q.course_id = p_course_id
      and q.publication_status = 'published'
      and (
        q.phase_id is null
        or exists (
          select 1 from public.phases p
          where p.id = q.phase_id and p.publication_status = 'published'
        )
      )
      and (
        q.lesson_id is null
        or exists (
          select 1 from public.lessons l
          where l.id = q.lesson_id and l.publication_status = 'published'
        )
      )
      and qa.user_id = p_user_id
      and qa.review_status in ('auto_graded', 'reviewed', 'graded')
      and (qa.passed = true or (q.pass_percent is null and qa.passed is null));

    select count(*) into v_req_lesson_assignments
    from public.lesson_assignments la
    join public.lessons l on l.id = la.lesson_id
    join public.phases p on p.id = l.phase_id
    where p.course_id = p_course_id
      and p.publication_status = 'published'
      and l.publication_status = 'published'
      and la.publication_status = 'published'
      and la.required = true
      and not (
        v_prev_completion_state in ('completed', 'completed_verified')
        and v_prev_completed_at is not null
        and v_prev_completed_at < la.created_at
      );

    select count(distinct la.id) into v_approved_lesson_assignments
    from public.lesson_assignments la
    join public.lessons l on l.id = la.lesson_id
    join public.phases p on p.id = l.phase_id
    join public.lesson_assignment_submissions s on s.assignment_id = la.id
    where p.course_id = p_course_id
      and p.publication_status = 'published'
      and l.publication_status = 'published'
      and la.publication_status = 'published'
      and la.required = true
      and s.user_id = p_user_id
      and s.status = 'approved'
      and not (
        v_prev_completion_state in ('completed', 'completed_verified')
        and v_prev_completed_at is not null
        and v_prev_completed_at < la.created_at
      );

    select count(*) into v_req_challenges
    from public.challenges c
    where c.course_id = p_course_id
      and c.is_required = true
      and coalesce(c.publication_status, 'published') = 'published'
      and (
        c.phase_id is null
        or exists (
          select 1 from public.phases p
          where p.id = c.phase_id and p.publication_status = 'published'
        )
      );

    select count(distinct s.challenge_id) into v_submitted_challenges
    from public.submissions s
    join public.challenges c on c.id = s.challenge_id
    where c.course_id = p_course_id
      and c.is_required = true
      and coalesce(c.publication_status, 'published') = 'published'
      and (
        c.phase_id is null
        or exists (
          select 1 from public.phases p
          where p.id = c.phase_id and p.publication_status = 'published'
        )
      )
      and s.user_id = p_user_id;

    select count(distinct s.challenge_id) into v_approved_challenges
    from public.submissions s
    join public.challenges c on c.id = s.challenge_id
    where c.course_id = p_course_id
      and c.is_required = true
      and coalesce(c.publication_status, 'published') = 'published'
      and (
        c.phase_id is null
        or exists (
          select 1 from public.phases p
          where p.id = c.phase_id and p.publication_status = 'published'
        )
      )
      and s.user_id = p_user_id
      and s.status = 'approved';

    v_has_content := (v_req_lessons + v_req_activities + v_req_quizzes + v_req_lesson_assignments + v_req_challenges) > 0;
    v_lessons_ok := coalesce((v_rules ->> 'requireAllRequiredLessons')::boolean, true) = false or v_done_lessons >= v_req_lessons;
    v_activities_ok := coalesce((v_rules ->> 'requireAllActivities')::boolean, true) = false or v_done_activities >= v_req_activities;
    v_quizzes_ok := coalesce((v_rules ->> 'requireAllAssessments')::boolean, true) = false or v_passed_quizzes >= v_req_quizzes;
    v_assignments_ok := v_approved_lesson_assignments >= v_req_lesson_assignments;
    v_challenges_sub_ok := coalesce((v_rules ->> 'requireChallengeSubmission')::boolean, true) = false or v_submitted_challenges >= v_req_challenges;
    v_require_approval := coalesce((v_rules ->> 'requireChallengeApproval')::boolean, true);
    v_practical_approved := v_req_challenges > 0 and v_approved_challenges >= v_req_challenges;
    v_instructional_done := v_has_content and v_lessons_ok and v_activities_ok and v_quizzes_ok and v_assignments_ok;

    if v_instructional_done then
      if v_req_challenges > 0 and v_require_approval then
        if v_practical_approved then
          v_completion_state := 'completed_verified';
        else
          v_completion_state := 'awaiting_practical_assessment';
        end if;
      elsif v_challenges_sub_ok then
        if v_practical_approved then
          v_completion_state := 'completed_verified';
        else
          v_completion_state := 'completed';
        end if;
      end if;
    end if;
  end if;

  v_course_done := v_completion_state in ('completed', 'completed_verified');

  update public.course_enrollments
  set status = case
        when v_course_done then 'completed'
        when status = 'completed' then 'active'
        else status
      end,
      completion_state = v_completion_state,
      completed_at = case when v_course_done then coalesce(completed_at, now()) else null end,
      updated_at = now()
  where user_id = p_user_id and course_id = p_course_id;

  insert into public.course_completions (user_id, course_id, completion_state, practical_approved, completed_at, updated_at)
  values (
    p_user_id,
    p_course_id,
    v_completion_state,
    v_practical_approved,
    case when v_course_done then now() else null end,
    now()
  )
  on conflict (user_id, course_id) do update set
    completion_state = excluded.completion_state,
    practical_approved = excluded.practical_approved,
    completed_at = case when v_course_done then coalesce(public.course_completions.completed_at, excluded.completed_at) else null end,
    updated_at = now();

  for v_skill_rec in
    select distinct skill_id from (
      select v_primary_skill_id as skill_id
      union
      select cs.skill_id from public.course_skills cs where cs.course_id = p_course_id
    ) s
  loop
    perform public.recompute_user_skill_level(p_user_id, v_skill_rec.skill_id);
  end loop;
end;
$$;

revoke all on function public.evaluate_course_and_skill_progression(uuid, uuid) from public, anon, authenticated;

create or replace function public.trg_validate_course_publish_readiness()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_has_phase boolean := false;
  v_has_lesson boolean := false;
  v_empty_lesson text;
  v_require_quiz boolean := false;
  v_require_challenge boolean := false;
  v_has_quiz boolean := false;
  v_has_challenge boolean := false;
begin
  if new.publication_status <> 'published' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if not exists (
      select 1 from public.courses c
      where c.id = new.id or c.slug = new.slug
    ) then
      raise exception 'New courses must be saved as draft with published modules and lessons before publishing';
    end if;
    return new;
  end if;

  if length(trim(coalesce(new.title, ''))) < 3 then
    raise exception 'Course title must be at least 3 characters before publishing';
  end if;

  select exists (
    select 1 from public.phases p
    where p.course_id = new.id and p.publication_status = 'published'
  ) into v_has_phase;

  if not v_has_phase then
    raise exception 'Course requires at least 1 published module before publishing';
  end if;

  select exists (
    select 1
    from public.lessons l
    join public.phases p on p.id = l.phase_id
    where p.course_id = new.id
      and p.publication_status = 'published'
      and l.publication_status = 'published'
  ) into v_has_lesson;

  if not v_has_lesson then
    raise exception 'Course requires at least 1 published lesson before publishing';
  end if;

  select l.title into v_empty_lesson
  from public.lessons l
  join public.phases p on p.id = l.phase_id
  where p.course_id = new.id
    and p.publication_status = 'published'
    and l.publication_status = 'published'
    and (
      length(trim(coalesce(l.title, ''))) = 0
      or jsonb_typeof(coalesce(l.blocks, '[]'::jsonb)) <> 'array'
      or jsonb_array_length(coalesce(l.blocks, '[]'::jsonb)) < 1
    )
  limit 1;

  if v_empty_lesson is not null then
    raise exception 'Published lesson "%" must contain structured content blocks before publishing course', v_empty_lesson;
  end if;

  v_require_quiz := coalesce((new.completion_rules ->> 'requireAllAssessments')::boolean, false);
  if v_require_quiz then
    select exists (
      select 1
      from public.quizzes q
      where q.course_id = new.id
        and q.publication_status = 'published'
        and exists (select 1 from public.questions qs where qs.quiz_id = q.id)
    ) into v_has_quiz;
    if not v_has_quiz then
      raise exception 'Course requires at least 1 configured assessment with questions before publishing';
    end if;
  end if;

  v_require_challenge := coalesce((new.completion_rules ->> 'requireChallengeSubmission')::boolean, false)
    or coalesce((new.completion_rules ->> 'requireChallengeApproval')::boolean, false);
  if v_require_challenge then
    select exists (
      select 1
      from public.challenges ch
      where ch.course_id = new.id
        and coalesce(ch.publication_status, 'published') = 'published'
        and jsonb_typeof(coalesce(ch.rubric, '[]'::jsonb)) = 'array'
        and jsonb_array_length(coalesce(ch.rubric, '[]'::jsonb)) >= 1
    ) into v_has_challenge;
    if not v_has_challenge then
      raise exception 'Course requires a practical challenge with a valid rubric before publishing';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.trg_validate_course_publish_readiness() from public, anon, authenticated;

create or replace function public.submit_challenge_evidence(
  p_challenge_id uuid,
  p_evidence_url text default null,
  p_repo_url text default null,
  p_file_path text default null,
  p_file_name text default null,
  p_submission_text text default '',
  p_explanation text default '',
  p_idempotency_key text default null
)
returns public.submissions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_challenge public.challenges;
  v_existing public.submissions;
  v_row public.submissions;
  v_obj record;
  v_evidence_url text := nullif(trim(coalesce(p_evidence_url, '')), '');
  v_repo_url text := nullif(trim(coalesce(p_repo_url, '')), '');
  v_file_path text := nullif(trim(coalesce(p_file_path, '')), '');
  v_file_name text := nullif(trim(coalesce(p_file_name, '')), '');
  v_sub_text text := trim(coalesce(p_submission_text, ''));
  v_explanation text := trim(coalesce(p_explanation, ''));
  v_idem text := nullif(trim(coalesce(p_idempotency_key, '')), '');
  v_allowed_types jsonb;
  v_allowed_mimes jsonb;
  v_max_bytes bigint;
  v_obj_size bigint;
  v_obj_mime text;
  v_file_ext text;
  v_rubric_max integer := 0;
  v_crit jsonb;
  v_has_file_evidence boolean := false;
begin
  if auth.uid() is null or not public.is_active_learner() then
    raise exception 'Active learner authentication required';
  end if;

  select * into v_challenge from public.challenges where id = p_challenge_id;
  if not found then
    raise exception 'Challenge not found';
  end if;

  if coalesce(v_challenge.publication_status, 'published') <> 'published' then
    raise exception 'Challenge is not currently published';
  end if;

  perform pg_advisory_xact_lock(hashtext('submit_challenge:' || auth.uid()::text || ':' || p_challenge_id::text));

  if v_idem is not null then
    select * into v_existing
    from public.submissions
    where user_id = auth.uid() and idempotency_key = v_idem;
    if found then
      if v_existing.challenge_id <> p_challenge_id then
        raise exception 'Idempotency key already used for a different challenge';
      end if;
      return v_existing;
    end if;
  end if;

  if v_challenge.course_id is not null then
    if not exists (
      select 1 from public.courses
      where id = v_challenge.course_id and publication_status = 'published'
    ) then
      raise exception 'Course challenge is not currently published';
    end if;

    if v_challenge.phase_id is not null and not exists (
      select 1 from public.phases
      where id = v_challenge.phase_id and publication_status = 'published'
    ) then
      raise exception 'Module challenge is not currently published';
    end if;

    if not exists (
      select 1 from public.course_enrollments
      where user_id = auth.uid()
        and course_id = v_challenge.course_id
        and status in ('active', 'completed')
    ) then
      raise exception 'Active course enrollment required before submitting evidence';
    end if;
  else
    if not exists (
      select 1 from public.skills
      where id = v_challenge.skill_id and publication_status = 'published'
    ) then
      raise exception 'Skill is not currently published';
    end if;
  end if;

  if length(v_explanation) < 20 then
    raise exception 'Submission explanation must be at least 20 characters';
  end if;

  v_allowed_types := coalesce(
    v_challenge.allowed_evidence_types,
    '["written","file","project_url","repo_url","screenshot","audio","video"]'::jsonb
  );
  v_allowed_mimes := coalesce(v_challenge.allowed_mime_types, '[]'::jsonb);
  v_max_bytes := greatest(1, coalesce(v_challenge.max_file_size_mb, 25))::bigint * 1024 * 1024;

  if v_evidence_url is not null then
    if not (v_allowed_types ? 'project_url') then
      raise exception 'Project URL submissions are not permitted for this challenge';
    end if;
    if length(v_evidence_url) > 1000 or v_evidence_url !~* '^https?://' then
      raise exception 'Evidence URL must begin with https:// or http://';
    end if;
  end if;

  if v_repo_url is not null then
    if not (v_allowed_types ? 'repo_url') then
      raise exception 'Repository URL submissions are not permitted for this challenge';
    end if;
    if length(v_repo_url) > 1000 or v_repo_url !~* '^https?://' then
      raise exception 'Repository URL must begin with https:// or http://';
    end if;
  end if;

  if length(v_sub_text) > 0 and not (v_allowed_types ? 'written') then
    raise exception 'Written narrative submissions are not permitted for this challenge';
  end if;

  v_has_file_evidence := (
    (v_allowed_types ? 'file')
    or (v_allowed_types ? 'screenshot')
    or (v_allowed_types ? 'audio')
    or (v_allowed_types ? 'video')
  );

  if v_file_path is not null then
    if not v_has_file_evidence then
      raise exception 'File uploads are not permitted for this challenge';
    end if;
    if left(v_file_path, 1) = '/' or position('..' in v_file_path) > 0 then
      raise exception 'Invalid evidence file path';
    end if;
    if v_file_path not like (auth.uid()::text || '/%') then
      raise exception 'Evidence file must belong to your private user folder';
    end if;
    select id, bucket_id, name, metadata
    into v_obj
    from storage.objects
    where bucket_id = 'evidence' and name = v_file_path;
    if not found then
      raise exception 'Uploaded evidence file not found in private storage';
    end if;

    v_obj_size := coalesce(nullif(v_obj.metadata ->> 'size', '')::bigint, 0);
    v_obj_mime := lower(coalesce(nullif(v_obj.metadata ->> 'mimetype', ''), 'application/octet-stream'));
    v_file_ext := lower(coalesce(substring(coalesce(v_file_name, v_file_path) from '\.([a-zA-Z0-9]+)$'), ''));

    if v_obj_size > v_max_bytes then
      raise exception 'Uploaded evidence file exceeds the % MB size limit', coalesce(v_challenge.max_file_size_mb, 25);
    end if;

    if v_file_ext in ('exe', 'msi', 'bat', 'cmd', 'com', 'scr', 'ps1', 'sh', 'dll', 'so', 'dylib', 'dmg', 'pkg', 'app', 'apk', 'jar', 'vbs', 'js', 'mjs', 'cjs', 'php', 'py', 'rb', 'pl', 'html', 'htm', 'svg')
       or v_obj_mime in ('application/x-msdownload', 'application/x-executable', 'application/x-sh', 'text/html', 'image/svg+xml', 'application/javascript', 'text/javascript') then
      raise exception 'Uploaded file type is blocked for security reasons';
    end if;

    if jsonb_typeof(v_allowed_mimes) = 'array' and jsonb_array_length(v_allowed_mimes) > 0 then
      if not exists (
        select 1
        from jsonb_array_elements_text(v_allowed_mimes) as allowed(m)
        where lower(trim(allowed.m)) = v_obj_mime
           or (
             right(lower(trim(allowed.m)), 2) = '/*'
             and split_part(v_obj_mime, '/', 1) = split_part(lower(trim(allowed.m)), '/', 1)
           )
      ) then
        raise exception 'Uploaded file MIME type (%) is not accepted for this challenge', v_obj_mime;
      end if;
    end if;
  end if;

  if v_evidence_url is null and v_repo_url is null and v_file_path is null and length(v_sub_text) = 0 then
    raise exception 'Provide at least one piece of evidence (file, URL, repository link, or written response)';
  end if;

  for v_crit in select * from jsonb_array_elements(coalesce(v_challenge.rubric, '[]'::jsonb))
  loop
    v_rubric_max := v_rubric_max + coalesce((v_crit ->> 'maxPoints')::int, 0);
  end loop;

  insert into public.submissions (
    user_id, challenge_id, course_id, evidence_url, repo_url, file_path, file_name,
    submission_text, explanation, status, rubric_max, idempotency_key
  )
  values (
    auth.uid(), p_challenge_id, v_challenge.course_id, v_evidence_url, v_repo_url, v_file_path, v_file_name,
    v_sub_text, v_explanation, 'pending', nullif(v_rubric_max, 0), v_idem
  )
  returning * into v_row;

  perform public.evaluate_course_and_skill_progression(auth.uid(), v_challenge.course_id);
  return v_row;
end;
$$;

revoke all on function public.submit_challenge_evidence(uuid, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.submit_challenge_evidence(uuid, text, text, text, text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Update get_dashboard() to preserve archived history arrays separately
-- ---------------------------------------------------------------------------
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
    and s.publication_status = 'published';

  select coalesce(jsonb_agg(jsonb_build_object(
    'skillId', s.id,
    'slug', s.slug,
    'title', s.title,
    'category', s.category,
    'level', us.level,
    'updatedAt', us.updated_at,
    'publicationStatus', s.publication_status
  ) order by us.updated_at desc), '[]'::jsonb)
  into v_archived_skills
  from public.user_skills us
  join public.skills s on s.id = us.skill_id
  where us.user_id = v_uid
    and s.publication_status = 'archived';

  -- Enrolled published courses with live progress calculation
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
          and coalesce(ch.publication_status, 'published') = 'published'
          and (ch.phase_id is null or exists (select 1 from public.phases p where p.id = ch.phase_id and p.publication_status = 'published'))
      )::int as req_challenges,
      (
        select count(distinct s.challenge_id)
        from public.submissions s
        join public.challenges ch on ch.id = s.challenge_id
        where ch.course_id = c.id
          and ch.is_required = true
          and coalesce(ch.publication_status, 'published') = 'published'
          and (ch.phase_id is null or exists (select 1 from public.phases p where p.id = ch.phase_id and p.publication_status = 'published'))
          and s.user_id = v_uid
          and s.status = 'approved'
      )::int as approved_challenges,
      (
        select count(*)
        from public.lesson_assignments la
        join public.lessons l on l.id = la.lesson_id
        join public.phases p on p.id = l.phase_id
        where p.course_id = c.id
          and p.publication_status = 'published'
          and l.publication_status = 'published'
          and la.publication_status = 'published'
          and la.required = true
          and not (
            ce.completion_state in ('completed', 'completed_verified')
            and ce.completed_at is not null
            and ce.completed_at < la.created_at
          )
      )::int as req_lesson_assignments,
      (
        select count(distinct la.id)
        from public.lesson_assignments la
        join public.lessons l on l.id = la.lesson_id
        join public.phases p on p.id = l.phase_id
        join public.lesson_assignment_submissions s on s.assignment_id = la.id
        where p.course_id = c.id
          and p.publication_status = 'published'
          and l.publication_status = 'published'
          and la.publication_status = 'published'
          and la.required = true
          and s.user_id = v_uid
          and s.status = 'approved'
          and not (
            ce.completion_state in ('completed', 'completed_verified')
            and ce.completed_at is not null
            and ce.completed_at < la.created_at
          )
      )::int as approved_lesson_assignments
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
      'requiredLessonAssignmentsCount', cs.req_lesson_assignments,
      'approvedLessonAssignmentsCount', cs.approved_lesson_assignments,
      'practicalApproved', cs.practical_approved,
      'completionState', cs.completion_state,
      'isCompleted', (cs.status = 'completed' or cs.completion_state in ('completed', 'completed_verified')),
      'progressPercent', case
        when (cs.req_lessons + cs.req_activities + cs.req_quizzes + cs.req_challenges + cs.req_lesson_assignments) > 0 then
          least(100, round(
            ((cs.done_lessons + cs.done_activities + cs.passed_quizzes + cs.approved_challenges + cs.approved_lesson_assignments)::numeric
              / (cs.req_lessons + cs.req_activities + cs.req_quizzes + cs.req_challenges + cs.req_lesson_assignments)::numeric) * 100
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

  -- Real 9-week study minutes series ending on the current ISO week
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

  -- Real 6-bucket hourly distribution series from completed_at timestamps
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

-- ---------------------------------------------------------------------------
-- 5. Scoped historical RLS policies (anon/catalog sees published only;
--    learners can read own archived history records without RLS recursion)
-- ---------------------------------------------------------------------------
drop policy if exists "catalog_read_skills_anon" on public.skills;
create policy "catalog_read_skills_anon" on public.skills
  for select to anon
  using (publication_status = 'published');

drop policy if exists "catalog_read_skills" on public.skills;
create policy "catalog_read_skills" on public.skills
  for select to authenticated
  using (
    publication_status = 'published'
    or (
      publication_status = 'archived'
      and auth.uid() is not null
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

drop policy if exists "catalog_read_courses_anon" on public.courses;
create policy "catalog_read_courses_anon" on public.courses
  for select to anon
  using (publication_status = 'published');

drop policy if exists "catalog_read_courses" on public.courses;
create policy "catalog_read_courses" on public.courses
  for select to authenticated
  using (
    publication_status = 'published'
    or (
      publication_status = 'archived'
      and auth.uid() is not null
      and (
        exists (
          select 1 from public.course_enrollments ce
          where ce.course_id = courses.id and ce.user_id = auth.uid()
        )
        or exists (
          select 1 from public.course_completions cc
          where cc.course_id = courses.id and cc.user_id = auth.uid()
        )
        or exists (
          select 1 from public.lesson_progress lp
          where lp.course_id = courses.id and lp.user_id = auth.uid()
        )
      )
    )
  );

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

drop policy if exists "catalog_read_phases" on public.phases;
create policy "catalog_read_phases" on public.phases
  for select to authenticated
  using (
    (
      publication_status = 'published'
      and exists (
        select 1 from public.courses c
        where c.id = phases.course_id and c.publication_status = 'published'
      )
    )
    or (
      publication_status = 'archived'
      and auth.uid() is not null
      and (
        exists (
          select 1 from public.course_enrollments ce
          where ce.course_id = phases.course_id and ce.user_id = auth.uid()
        )
        or exists (
          select 1 from public.lesson_progress lp
          where lp.course_id = phases.course_id and lp.user_id = auth.uid()
        )
      )
    )
  );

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

drop policy if exists "catalog_read_lessons" on public.lessons;
create policy "catalog_read_lessons" on public.lessons
  for select to authenticated
  using (
    (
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
      publication_status = 'archived'
      and auth.uid() is not null
      and (
        exists (
          select 1 from public.lesson_progress lp
          where lp.lesson_id = lessons.id and lp.user_id = auth.uid()
        )
        or exists (
          select 1 from public.lesson_assignment_submissions las
          where las.lesson_id = lessons.id and las.user_id = auth.uid()
        )
      )
    )
  );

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
            where s.id = quizzes.skill_id and s.publication_status = 'published'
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
      publication_status = 'archived'
      and auth.uid() is not null
      and exists (
        select 1 from public.quiz_attempts qa
        where qa.quiz_id = quizzes.id and qa.user_id = auth.uid()
      )
    )
  );

drop policy if exists "catalog_read_challenges" on public.challenges;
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
            where s.id = challenges.skill_id and s.publication_status = 'published'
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
      publication_status = 'archived'
      and auth.uid() is not null
      and exists (
        select 1 from public.submissions s
        where s.challenge_id = challenges.id and s.user_id = auth.uid()
      )
    )
  );

-- ---------------------------------------------------------------------------
-- 6. Archive legacy curriculum in top-down order (idempotent, zero deletes)
-- ---------------------------------------------------------------------------
do $$
declare
  v_pre_skills bigint;
  v_pre_skills_pub bigint;
  v_pre_courses bigint;
  v_pre_courses_pub bigint;
  v_pre_phases bigint;
  v_pre_phases_pub bigint;
  v_pre_lessons bigint;
  v_pre_lessons_pub bigint;
  v_pre_assignments bigint;
  v_pre_assignments_pub bigint;
  v_pre_quizzes bigint;
  v_pre_quizzes_pub bigint;
  v_pre_questions bigint;
  v_pre_questions_pub bigint;
  v_pre_challenges bigint;
  v_pre_challenges_pub bigint;
  v_pre_resources bigint;
  v_pre_activities bigint;
  v_cnt bigint;
begin
  select count(*), count(*) filter (where publication_status = 'published')
  into v_pre_courses, v_pre_courses_pub from public.courses;

  select count(*), count(*) filter (where publication_status = 'published')
  into v_pre_skills, v_pre_skills_pub from public.skills;

  select count(*), count(*) filter (where publication_status = 'published')
  into v_pre_phases, v_pre_phases_pub from public.phases;

  select count(*), count(*) filter (where publication_status = 'published')
  into v_pre_lessons, v_pre_lessons_pub from public.lessons;

  select count(*), count(*) filter (where publication_status = 'published')
  into v_pre_assignments, v_pre_assignments_pub from public.lesson_assignments;

  select count(*), count(*) filter (where publication_status = 'published')
  into v_pre_quizzes, v_pre_quizzes_pub from public.quizzes;

  select count(*), count(*) filter (where publication_status = 'published')
  into v_pre_questions, v_pre_questions_pub from public.questions;

  select count(*), count(*) filter (where coalesce(publication_status, 'published') = 'published')
  into v_pre_challenges, v_pre_challenges_pub from public.challenges;

  select count(*) into v_pre_resources from public.lesson_resources;
  select count(*) into v_pre_activities from public.activities;

  -- Top-down archival: archive courses first so curriculum recomputation triggers never downgrade completions.
  update public.courses
  set publication_status = 'archived',
      updated_at = now()
  where publication_status <> 'archived';
  get diagnostics v_cnt = row_count;
  insert into legacy_backup.archival_manifest (table_name, pre_reset_total_count, pre_reset_published_count, archived_row_count)
  values ('courses', v_pre_courses, v_pre_courses_pub, v_cnt)
  on conflict (table_name) do nothing;

  update public.skills
  set publication_status = 'archived'
  where publication_status <> 'archived';
  get diagnostics v_cnt = row_count;
  insert into legacy_backup.archival_manifest (table_name, pre_reset_total_count, pre_reset_published_count, archived_row_count)
  values ('skills', v_pre_skills, v_pre_skills_pub, v_cnt)
  on conflict (table_name) do nothing;

  update public.phases
  set publication_status = 'archived'
  where publication_status <> 'archived';
  get diagnostics v_cnt = row_count;
  insert into legacy_backup.archival_manifest (table_name, pre_reset_total_count, pre_reset_published_count, archived_row_count)
  values ('phases', v_pre_phases, v_pre_phases_pub, v_cnt)
  on conflict (table_name) do nothing;

  update public.lessons
  set publication_status = 'archived'
  where publication_status <> 'archived';
  get diagnostics v_cnt = row_count;
  insert into legacy_backup.archival_manifest (table_name, pre_reset_total_count, pre_reset_published_count, archived_row_count)
  values ('lessons', v_pre_lessons, v_pre_lessons_pub, v_cnt)
  on conflict (table_name) do nothing;

  update public.lesson_assignments
  set publication_status = 'archived',
      updated_at = now()
  where publication_status <> 'archived';
  get diagnostics v_cnt = row_count;
  insert into legacy_backup.archival_manifest (table_name, pre_reset_total_count, pre_reset_published_count, archived_row_count)
  values ('lesson_assignments', v_pre_assignments, v_pre_assignments_pub, v_cnt)
  on conflict (table_name) do nothing;

  update public.quizzes
  set publication_status = 'archived'
  where publication_status <> 'archived';
  get diagnostics v_cnt = row_count;
  insert into legacy_backup.archival_manifest (table_name, pre_reset_total_count, pre_reset_published_count, archived_row_count)
  values ('quizzes', v_pre_quizzes, v_pre_quizzes_pub, v_cnt)
  on conflict (table_name) do nothing;

  update public.questions
  set publication_status = 'archived'
  where publication_status <> 'archived';
  get diagnostics v_cnt = row_count;
  insert into legacy_backup.archival_manifest (table_name, pre_reset_total_count, pre_reset_published_count, archived_row_count)
  values ('questions', v_pre_questions, v_pre_questions_pub, v_cnt)
  on conflict (table_name) do nothing;

  update public.challenges
  set publication_status = 'archived'
  where coalesce(publication_status, 'published') <> 'archived';
  get diagnostics v_cnt = row_count;
  insert into legacy_backup.archival_manifest (table_name, pre_reset_total_count, pre_reset_published_count, archived_row_count)
  values ('challenges', v_pre_challenges, v_pre_challenges_pub, v_cnt)
  on conflict (table_name) do nothing;

  insert into legacy_backup.archival_manifest (table_name, pre_reset_total_count, pre_reset_published_count, archived_row_count)
  values
    ('lesson_resources', v_pre_resources, v_pre_resources, 0),
    ('activities', v_pre_activities, v_pre_activities, 0)
  on conflict (table_name) do nothing;
end $$;
