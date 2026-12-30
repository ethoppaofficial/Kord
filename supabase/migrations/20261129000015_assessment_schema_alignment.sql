-- Supabase migration (applied in filename order; do not edit after applying): 20261129000015_assessment_schema_alignment.sql.
-- Full documentation: docs/codebase/04-DATABASE-SUPABASE.md
-- 20261129000015_assessment_schema_alignment.sql
-- Additive, non-destructive alignment between PostgreSQL assessment schema/RPCs
-- and the frontend assessment authoring & delivery engine.
--
-- Preserves all existing quizzes, questions, answer keys, explanations, relationships,
-- and historical quiz_attempts without fabricating historical timestamps or breakdown counts.

-- ---------------------------------------------------------------------------
-- 1. public.quizzes: question_count, seconds_per_question, publication_status, nullable pass_percent
-- ---------------------------------------------------------------------------
alter table public.quizzes add column if not exists question_count integer;
alter table public.quizzes add column if not exists seconds_per_question integer not null default 20;
alter table public.quizzes add column if not exists publication_status text not null default 'published';
alter table public.quizzes alter column pass_percent drop not null;

alter table public.quizzes drop constraint if exists quizzes_pass_percent_check;
alter table public.quizzes add constraint quizzes_pass_percent_check
  check (pass_percent is null or pass_percent between 1 and 100);

alter table public.quizzes drop constraint if exists quizzes_question_count_check;
alter table public.quizzes add constraint quizzes_question_count_check
  check (question_count is null or question_count >= 1);

alter table public.quizzes drop constraint if exists quizzes_seconds_per_question_check;
alter table public.quizzes add constraint quizzes_seconds_per_question_check
  check (seconds_per_question between 5 and 600);

alter table public.quizzes drop constraint if exists quizzes_publication_status_check;
alter table public.quizzes add constraint quizzes_publication_status_check
  check (publication_status in ('published', 'draft', 'archived'));

create index if not exists idx_quizzes_pub_status on public.quizzes(publication_status);

-- ---------------------------------------------------------------------------
-- 2. public.questions: publication_status + least-privilege column SELECT grant + RLS
-- ---------------------------------------------------------------------------
alter table public.questions add column if not exists publication_status text not null default 'published';

alter table public.questions drop constraint if exists questions_publication_status_check;
alter table public.questions add constraint questions_publication_status_check
  check (publication_status in ('published', 'draft', 'archived'));

create index if not exists idx_questions_quiz_pub on public.questions(quiz_id, publication_status, position);

-- Preserve answer-key isolation: learners NEVER get SELECT on correct_index, answer_config, or explanation.
revoke all on public.questions from public, anon, authenticated;
grant select (
  id,
  quiz_id,
  position,
  question_type,
  difficulty,
  marks,
  prompt,
  context_text,
  options,
  publication_status
) on public.questions to authenticated;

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
  );

drop policy if exists "questions_read_authenticated" on public.questions;
create policy "questions_read_authenticated" on public.questions
  for select to authenticated
  using (
    not public.is_admin()
    and publication_status = 'published'
    and exists (
      select 1
      from public.quizzes q
      where q.id = questions.quiz_id
        and q.publication_status = 'published'
        and (
          (
            q.course_id is null
            and exists (
              select 1 from public.skills s
              where s.id = q.skill_id and s.publication_status = 'published'
            )
          )
          or (
            q.course_id is not null
            and exists (
              select 1
              from public.courses c
              join public.course_enrollments ce on ce.course_id = c.id
              where c.id = q.course_id
                and c.publication_status = 'published'
                and ce.user_id = auth.uid()
                and ce.status in ('active', 'completed')
            )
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
          )
        )
    )
  );

-- ---------------------------------------------------------------------------
-- 3. public.quiz_attempts: breakdown & timing metadata (leave historical rows NULL)
-- ---------------------------------------------------------------------------
alter table public.quiz_attempts add column if not exists correct_count integer;
alter table public.quiz_attempts add column if not exists incorrect_count integer;
alter table public.quiz_attempts add column if not exists unanswered_count integer;
alter table public.quiz_attempts add column if not exists submission_mode text;
alter table public.quiz_attempts add column if not exists started_at timestamptz;
alter table public.quiz_attempts add column if not exists submitted_at timestamptz;
alter table public.quiz_attempts alter column passed drop not null;

alter table public.quiz_attempts drop constraint if exists quiz_attempts_counts_check;
alter table public.quiz_attempts add constraint quiz_attempts_counts_check
  check (
    (correct_count is null or correct_count >= 0)
    and (incorrect_count is null or incorrect_count >= 0)
    and (unanswered_count is null or unanswered_count >= 0)
  );

alter table public.quiz_attempts drop constraint if exists quiz_attempts_submission_mode_check;
alter table public.quiz_attempts add constraint quiz_attempts_submission_mode_check
  check (submission_mode is null or submission_mode in ('manual', 'auto_timeout'));

-- ---------------------------------------------------------------------------
-- 4. public.quiz_sessions: randomized question order, option permutations & draft answers
-- ---------------------------------------------------------------------------
alter table public.quiz_sessions add column if not exists duration_seconds integer;
alter table public.quiz_sessions add column if not exists question_order jsonb not null default '[]'::jsonb;
alter table public.quiz_sessions add column if not exists option_orders jsonb not null default '{}'::jsonb;
alter table public.quiz_sessions add column if not exists draft_answers jsonb not null default '{}'::jsonb;

-- ---------------------------------------------------------------------------
-- 5. Progression & Dashboard RPCs: ignore draft/archived quizzes & support null pass_percent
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

  select count(*) into v_pub_courses
  from public.courses c
  where c.publication_status = 'published'
    and (
      c.skill_id = p_skill_id
      or exists (
        select 1 from public.course_skills cs
        where cs.course_id = c.id and cs.skill_id = p_skill_id
      )
    );

  select count(*) into v_verified_courses
  from public.courses c
  join public.course_completions cc
    on cc.course_id = c.id and cc.user_id = p_user_id
  where c.publication_status = 'published'
    and cc.completion_state = 'completed_verified'
    and cc.practical_approved = true
    and (
      c.skill_id = p_skill_id
      or exists (
        select 1 from public.course_skills cs
        where cs.course_id = c.id and cs.skill_id = p_skill_id
      )
    );

  select exists (
    select 1
    from public.courses c
    join public.course_completions cc
      on cc.course_id = c.id and cc.user_id = p_user_id
    where c.publication_status = 'published'
      and cc.practical_approved = true
      and (
        c.skill_id = p_skill_id
        or exists (
          select 1 from public.course_skills cs
          where cs.course_id = c.id and cs.skill_id = p_skill_id
        )
      )
  ) into v_any_practical_course;

  select exists (
    select 1
    from public.submissions s
    join public.challenges ch on ch.id = s.challenge_id
    where s.user_id = p_user_id
      and s.status = 'approved'
      and ch.skill_id = p_skill_id
      and ch.course_id is null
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
  v_req_challenges integer := 0;
  v_submitted_challenges integer := 0;
  v_approved_challenges integer := 0;
  v_lessons_ok boolean := false;
  v_activities_ok boolean := true;
  v_quizzes_ok boolean := false;
  v_challenges_sub_ok boolean := true;
  v_practical_approved boolean := false;
  v_instructional_done boolean := false;
  v_require_approval boolean := true;
  v_completion_state text := 'in_progress';
  v_course_done boolean := false;
  v_has_content boolean := false;
  v_skill_rec record;
begin
  select skill_id, coalesce(completion_rules, '{}'::jsonb), publication_status
  into v_primary_skill_id, v_rules, v_course_pub
  from public.courses
  where id = p_course_id;

  if v_primary_skill_id is null then
    return;
  end if;

  if not exists (
    select 1 from public.course_enrollments
    where user_id = p_user_id and course_id = p_course_id
  ) then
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

    select count(*) into v_req_challenges
    from public.challenges c
    where c.course_id = p_course_id
      and c.is_required = true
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
      and (
        c.phase_id is null
        or exists (
          select 1 from public.phases p
          where p.id = c.phase_id and p.publication_status = 'published'
        )
      )
      and s.user_id = p_user_id
      and s.status = 'approved';

    v_has_content := (v_req_lessons + v_req_activities + v_req_quizzes + v_req_challenges) > 0;
    v_lessons_ok := coalesce((v_rules ->> 'requireAllRequiredLessons')::boolean, true) = false or v_done_lessons >= v_req_lessons;
    v_activities_ok := coalesce((v_rules ->> 'requireAllActivities')::boolean, true) = false or v_done_activities >= v_req_activities;
    v_quizzes_ok := coalesce((v_rules ->> 'requireAllAssessments')::boolean, true) = false or v_passed_quizzes >= v_req_quizzes;
    v_challenges_sub_ok := coalesce((v_rules ->> 'requireChallengeSubmission')::boolean, true) = false or v_submitted_challenges >= v_req_challenges;
    v_require_approval := coalesce((v_rules ->> 'requireChallengeApproval')::boolean, true);
    v_practical_approved := v_req_challenges > 0 and v_approved_challenges >= v_req_challenges;
    v_instructional_done := v_has_content and v_lessons_ok and v_activities_ok and v_quizzes_ok;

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

    v_course_done := v_completion_state in ('completed', 'completed_verified');

    update public.course_enrollments
    set completion_state = v_completion_state,
        status = case
          when v_course_done then 'completed'
          when status = 'completed' then 'active'
          else status
        end,
        completed_at = case
          when v_course_done then coalesce(completed_at, now())
          else null
        end,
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
    on conflict (user_id, course_id) do update
      set completion_state = excluded.completion_state,
          practical_approved = excluded.practical_approved,
          completed_at = case
            when excluded.completion_state in ('completed', 'completed_verified')
              then coalesce(public.course_completions.completed_at, now())
            else null
          end,
          updated_at = now();
  end if;

  for v_skill_rec in
    select distinct sid
    from (
      select v_primary_skill_id as sid
      union
      select cs.skill_id as sid from public.course_skills cs where cs.course_id = p_course_id
    ) sids
    where sid is not null
  loop
    perform public.recompute_user_skill_level(p_user_id, v_skill_rec.sid);
  end loop;
end;
$$;

revoke all on function public.evaluate_course_and_skill_progression(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Admin Question Authoring RPC (supports publication_status)
-- ---------------------------------------------------------------------------
drop function if exists public.admin_upsert_question(uuid, uuid, integer, text, jsonb, integer, text, text, text, integer, text, jsonb);

create or replace function public.admin_upsert_question(
  p_id uuid,
  p_quiz_id uuid,
  p_position integer,
  p_prompt text,
  p_options jsonb,
  p_correct_index integer,
  p_explanation text,
  p_question_type text default 'multiple_choice',
  p_difficulty text default 'medium',
  p_marks integer default 1,
  p_context_text text default '',
  p_answer_config jsonb default '{}'::jsonb,
  p_publication_status text default 'published'
)
returns public.questions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.questions;
  v_qtype text := coalesce(p_question_type, 'multiple_choice');
  v_diff text := coalesce(p_difficulty, 'medium');
  v_marks integer := coalesce(p_marks, 1);
  v_opts jsonb := coalesce(p_options, '[]'::jsonb);
  v_cfg jsonb := coalesce(p_answer_config, '{}'::jsonb);
  v_pub_status text := coalesce(nullif(trim(p_publication_status), ''), 'published');
  v_opt_len integer;
  v_bad_idx boolean;
  v_ord_len integer;
  v_ord_distinct integer;
  v_next_pos integer;
begin
  if not public.is_admin() then
    raise exception 'Administrator access required';
  end if;

  if not exists (select 1 from public.quizzes where id = p_quiz_id) then
    raise exception 'Target quiz does not exist';
  end if;

  if v_qtype not in (
    'multiple_choice', 'multiple_select', 'true_false', 'fill_blank',
    'short_answer', 'scenario', 'case_study', 'ordering',
    'practical_submission', 'long_form'
  ) then
    raise exception 'Invalid question type: %', v_qtype;
  end if;

  if v_diff not in ('easy', 'medium', 'hard') then
    raise exception 'Invalid difficulty: %', v_diff;
  end if;

  if v_pub_status not in ('published', 'draft', 'archived') then
    raise exception 'Invalid publication status: %', v_pub_status;
  end if;

  if v_marks < 1 or v_marks > 100 then
    raise exception 'Question marks must be between 1 and 100';
  end if;

  if length(trim(coalesce(p_prompt, ''))) < 3 then
    raise exception 'Question prompt must be at least 3 characters';
  end if;

  if jsonb_typeof(v_opts) <> 'array' then
    raise exception 'Question options must be a JSON array';
  end if;

  if jsonb_typeof(v_cfg) <> 'object' then
    raise exception 'answer_config must be a JSON object';
  end if;

  if v_qtype = 'true_false' and jsonb_array_length(v_opts) = 0 then
    v_opts := '["True","False"]'::jsonb;
  end if;
  v_opt_len := jsonb_array_length(v_opts);

  if v_qtype = 'true_false' then
    if v_opt_len <> 2 then
      raise exception 'True/false questions require exactly 2 options';
    end if;
    if coalesce(p_correct_index, 0) not in (0, 1) then
      raise exception 'correct_index out of bounds for true_false options';
    end if;
  elsif v_qtype in ('multiple_choice', 'scenario', 'case_study') then
    if v_opt_len < 2 then
      raise exception 'Choice questions require at least 2 options';
    end if;
    if coalesce(p_correct_index, 0) < 0 or coalesce(p_correct_index, 0) >= v_opt_len then
      raise exception 'correct_index out of bounds for configured options';
    end if;
  elsif v_qtype = 'multiple_select' then
    if v_opt_len < 2 or jsonb_typeof(v_cfg -> 'correctIndices') <> 'array' or jsonb_array_length(v_cfg -> 'correctIndices') = 0 then
      raise exception 'Multiple-select questions require at least 2 options and non-empty correctIndices';
    end if;
    select exists (
      select 1
      from jsonb_array_elements_text(v_cfg -> 'correctIndices') val
      where val !~ '^\d+$' or val::int < 0 or val::int >= v_opt_len
    ) into v_bad_idx;
    if v_bad_idx then
      raise exception 'correctIndices contains out-of-range or invalid index';
    end if;
  elsif v_qtype = 'fill_blank' then
    if jsonb_typeof(v_cfg -> 'acceptedAnswers') <> 'array'
       or not exists (
         select 1
         from jsonb_array_elements_text(v_cfg -> 'acceptedAnswers') acc
         where trim(acc) <> ''
       ) then
      raise exception 'Fill-blank questions require non-empty acceptedAnswers';
    end if;
  elsif v_qtype = 'ordering' then
    if v_opt_len < 2 or jsonb_typeof(v_cfg -> 'correctOrder') <> 'array' then
      raise exception 'Ordering questions require at least 2 options and correctOrder array';
    end if;
    v_ord_len := jsonb_array_length(v_cfg -> 'correctOrder');
    if v_ord_len <> v_opt_len then
      raise exception 'correctOrder length must equal options count';
    end if;
    select exists (
      select 1
      from jsonb_array_elements_text(v_cfg -> 'correctOrder') val
      where val !~ '^\d+$' or val::int < 0 or val::int >= v_opt_len
    ) into v_bad_idx;
    if v_bad_idx then
      raise exception 'correctOrder contains out-of-range or invalid index';
    end if;
    select count(distinct val::int) into v_ord_distinct
    from jsonb_array_elements_text(v_cfg -> 'correctOrder') val;
    if v_ord_distinct <> v_opt_len then
      raise exception 'correctOrder must contain distinct indices covering all options';
    end if;
  end if;

  if p_id is not null then
    update public.questions
    set position = coalesce(p_position, position),
        question_type = v_qtype,
        difficulty = v_diff,
        marks = v_marks,
        prompt = trim(p_prompt),
        context_text = coalesce(p_context_text, ''),
        options = v_opts,
        correct_index = greatest(0, coalesce(p_correct_index, 0)),
        answer_config = v_cfg,
        explanation = coalesce(p_explanation, ''),
        publication_status = v_pub_status
    where id = p_id and quiz_id = p_quiz_id
    returning * into v_row;

    if not found then
      raise exception 'Question not found for quiz %', p_quiz_id;
    end if;
    return v_row;
  end if;

  if p_position is null then
    select coalesce(max(position), 0) + 1 into v_next_pos
    from public.questions
    where quiz_id = p_quiz_id;
  else
    v_next_pos := p_position;
  end if;

  insert into public.questions (
    quiz_id, position, question_type, difficulty, marks, prompt, context_text, options, correct_index, answer_config, explanation, publication_status
  )
  values (
    p_quiz_id,
    v_next_pos,
    v_qtype,
    v_diff,
    v_marks,
    trim(p_prompt),
    coalesce(p_context_text, ''),
    v_opts,
    greatest(0, coalesce(p_correct_index, 0)),
    v_cfg,
    coalesce(p_explanation, ''),
    v_pub_status
  )
  returning * into v_row;

  return v_row;
end;
$$;

revoke all on function public.admin_upsert_question(uuid, uuid, integer, text, jsonb, integer, text, text, text, integer, text, jsonb, text) from public, anon;
grant execute on function public.admin_upsert_question(uuid, uuid, integer, text, jsonb, integer, text, text, text, integer, text, jsonb, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Learner Session Lifecycle: start_quiz_session, save_quiz_draft_answers, submit_quiz
-- ---------------------------------------------------------------------------
create or replace function public.save_quiz_draft_answers(
  p_session_id uuid,
  p_answers jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile public.profiles;
  v_session public.quiz_sessions;
  v_now timestamptz := now();
begin
  if auth.uid() is null then
    raise exception 'Learner authentication required';
  end if;

  select * into v_profile from public.profiles where id = auth.uid();
  if not found or v_profile.account_status <> 'active' then
    raise exception 'Account is suspended or inactive';
  end if;
  if v_profile.role = 'admin' then
    raise exception 'Learner authentication required';
  end if;

  if p_answers is not null and jsonb_typeof(p_answers) <> 'object' then
    raise exception 'Draft answers must be a JSON object';
  end if;

  update public.quiz_sessions
  set draft_answers = coalesce(p_answers, '{}'::jsonb)
  where id = p_session_id
    and user_id = auth.uid()
    and status = 'active'
    and completed_attempt_id is null
  returning * into v_session;

  if not found then
    raise exception 'Active quiz session not found';
  end if;

  return jsonb_build_object(
    'sessionId', v_session.id,
    'savedAt', v_now
  );
end;
$$;

revoke all on function public.save_quiz_draft_answers(uuid, jsonb) from public, anon;
grant execute on function public.save_quiz_draft_answers(uuid, jsonb) to authenticated;

drop function if exists public.start_quiz_session(uuid, boolean);

create or replace function public.start_quiz_session(
  p_quiz_id uuid,
  p_restart_expired boolean default false,
  p_force_new boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile public.profiles;
  v_quiz public.quizzes;
  v_session public.quiz_sessions;
  v_attempts_used integer := 0;
  v_now timestamptz := now();
  v_expires timestamptz := null;
  v_duration_seconds integer := null;
  v_pub_count integer := 0;
  v_target_count integer := 0;
  v_prior_ids text[] := array[]::text[];
  v_question_order jsonb := '[]'::jsonb;
  v_option_orders jsonb := '{}'::jsonb;
  v_questions_json jsonb := '[]'::jsonb;
  v_q record;
  v_opt_len integer;
  v_perm jsonb;
  v_shuf_opts jsonb;
begin
  if auth.uid() is null then
    raise exception 'Learner authentication required';
  end if;

  select * into v_profile from public.profiles where id = auth.uid();
  if not found or v_profile.account_status <> 'active' then
    raise exception 'Account is suspended or inactive';
  end if;
  if v_profile.role = 'admin' then
    raise exception 'Learner authentication required';
  end if;

  select * into v_quiz from public.quizzes where id = p_quiz_id;
  if not found or coalesce(v_quiz.publication_status, 'published') <> 'published' then
    raise exception 'Assessment not found';
  end if;

  if v_quiz.course_id is not null then
    if not exists (
      select 1 from public.courses
      where id = v_quiz.course_id and publication_status = 'published'
    ) then
      raise exception 'Course assessment is not currently published';
    end if;
    if v_quiz.phase_id is not null and not exists (
      select 1 from public.phases
      where id = v_quiz.phase_id and publication_status = 'published'
    ) then
      raise exception 'Module assessment is not currently published';
    end if;
    if v_quiz.lesson_id is not null and not exists (
      select 1 from public.lessons
      where id = v_quiz.lesson_id and publication_status = 'published'
    ) then
      raise exception 'Lesson assessment is not currently published';
    end if;
    if not exists (
      select 1 from public.course_enrollments
      where user_id = auth.uid()
        and course_id = v_quiz.course_id
        and status in ('active', 'completed')
    ) then
      raise exception 'Active course enrollment required to start this assessment';
    end if;
  else
    if not exists (
      select 1 from public.skills
      where id = v_quiz.skill_id and publication_status = 'published'
    ) then
      raise exception 'Assessment skill is not currently published';
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtext('quiz_session:' || auth.uid()::text || ':' || p_quiz_id::text));

  select count(*) into v_attempts_used
  from public.quiz_attempts
  where user_id = auth.uid() and quiz_id = p_quiz_id;

  if v_quiz.max_attempts is not null and v_attempts_used >= v_quiz.max_attempts then
    raise exception 'Maximum number of attempts reached for this assessment';
  end if;

  if coalesce(p_force_new, false) then
    update public.quiz_sessions
    set status = 'expired'
    where user_id = auth.uid()
      and quiz_id = p_quiz_id
      and status = 'active'
      and completed_attempt_id is null;
  else
    select * into v_session
    from public.quiz_sessions
    where user_id = auth.uid()
      and quiz_id = p_quiz_id
      and status = 'active'
      and completed_attempt_id is null
    order by started_at desc
    limit 1;

    if found then
      if jsonb_array_length(coalesce(v_session.question_order, '[]'::jsonb)) > 0 then
        select coalesce(jsonb_agg(
          jsonb_build_object(
            'id', q.id,
            'position', ord.pos,
            'questionType', q.question_type,
            'difficulty', q.difficulty,
            'marks', q.marks,
            'prompt', q.prompt,
            'contextText', q.context_text,
            'options', case
              when jsonb_typeof(coalesce(v_session.option_orders -> (q.id::text), 'null'::jsonb)) = 'array'
                   and jsonb_array_length(v_session.option_orders -> (q.id::text)) = coalesce(jsonb_array_length(q.options), 0)
              then (
                select coalesce(jsonb_agg(q.options -> (idx_txt::int) order by opt_ord.pos), '[]'::jsonb)
                from jsonb_array_elements_text(v_session.option_orders -> (q.id::text)) with ordinality as opt_ord(idx_txt, pos)
              )
              else q.options
            end
          ) order by ord.pos
        ), '[]'::jsonb)
        into v_questions_json
        from jsonb_array_elements_text(v_session.question_order) with ordinality as ord(qid, pos)
        join public.questions q on q.id::text = ord.qid
        where q.quiz_id = p_quiz_id and q.publication_status = 'published';
      end if;

      if v_session.expires_at is null or v_session.expires_at >= v_now then
        return jsonb_build_object(
          'sessionId', v_session.id,
          'quizId', v_session.quiz_id,
          'startedAt', v_session.started_at,
          'expiresAt', v_session.expires_at,
          'durationSeconds', v_session.duration_seconds,
          'questionOrder', coalesce(v_session.question_order, '[]'::jsonb),
          'optionOrders', coalesce(v_session.option_orders, '{}'::jsonb),
          'draftAnswers', coalesce(v_session.draft_answers, '{}'::jsonb),
          'questions', v_questions_json,
          'serverNow', v_now,
          'expired', false
        );
      elsif not coalesce(p_restart_expired, false) then
        return jsonb_build_object(
          'sessionId', v_session.id,
          'quizId', v_session.quiz_id,
          'startedAt', v_session.started_at,
          'expiresAt', v_session.expires_at,
          'durationSeconds', v_session.duration_seconds,
          'questionOrder', coalesce(v_session.question_order, '[]'::jsonb),
          'optionOrders', coalesce(v_session.option_orders, '{}'::jsonb),
          'draftAnswers', coalesce(v_session.draft_answers, '{}'::jsonb),
          'questions', v_questions_json,
          'serverNow', v_now,
          'expired', true
        );
      else
        update public.quiz_sessions
        set status = 'expired'
        where id = v_session.id;
      end if;
    end if;
  end if;

  select count(*) into v_pub_count
  from public.questions
  where quiz_id = p_quiz_id and publication_status = 'published';

  v_target_count := case
    when v_quiz.question_count is not null and v_quiz.question_count > 0
      then least(v_pub_count, v_quiz.question_count)
    else v_pub_count
  end;

  select coalesce(array_agg(distinct k), array[]::text[])
  into v_prior_ids
  from public.quiz_attempts qa,
       lateral jsonb_object_keys(coalesce(qa.answers, '{}'::jsonb)) as k
  where qa.user_id = auth.uid() and qa.quiz_id = p_quiz_id;

  for v_q in
    select id, position, question_type, difficulty, marks, prompt, context_text, options
    from (
      select q.*
      from public.questions q
      where q.quiz_id = p_quiz_id
        and q.publication_status = 'published'
      order by
        case when q.id::text = any(v_prior_ids) then 1 else 0 end asc,
        case when coalesce(v_quiz.shuffle_questions, false) or v_quiz.question_count is not null then random() else q.position::float end asc
      limit greatest(0, v_target_count)
    ) selected_qs
    order by case when coalesce(v_quiz.shuffle_questions, false) or v_quiz.question_count is not null then random() else selected_qs.position::float end asc
  loop
    v_question_order := v_question_order || to_jsonb(v_q.id::text);
    v_opt_len := coalesce(jsonb_array_length(v_q.options), 0);

    if v_opt_len > 1
       and coalesce(v_quiz.shuffle_questions, false)
       and v_q.question_type in ('multiple_choice', 'multiple_select', 'scenario', 'case_study', 'ordering') then
      select jsonb_agg(idx order by rnd), jsonb_agg(v_q.options -> idx order by rnd)
      into v_perm, v_shuf_opts
      from (
        select gs as idx, random() as rnd
        from generate_series(0, v_opt_len - 1) as gs
      ) sub;
      v_option_orders := v_option_orders || jsonb_build_object(v_q.id::text, v_perm);
    else
      v_shuf_opts := coalesce(v_q.options, '[]'::jsonb);
    end if;

    v_questions_json := v_questions_json || jsonb_build_object(
      'id', v_q.id,
      'position', jsonb_array_length(v_question_order),
      'questionType', v_q.question_type,
      'difficulty', v_q.difficulty,
      'marks', v_q.marks,
      'prompt', v_q.prompt,
      'contextText', v_q.context_text,
      'options', v_shuf_opts
    );
  end loop;

  if v_quiz.time_limit_minutes is not null and v_quiz.time_limit_minutes > 0 then
    v_duration_seconds := v_quiz.time_limit_minutes * 60;
    v_expires := v_now + make_interval(mins => v_quiz.time_limit_minutes);
  else
    v_duration_seconds := greatest(5, coalesce(v_quiz.seconds_per_question, 20)) * greatest(1, jsonb_array_length(v_question_order));
    v_expires := v_now + make_interval(secs => v_duration_seconds);
  end if;

  insert into public.quiz_sessions (
    user_id, quiz_id, status, started_at, expires_at, duration_seconds, question_order, option_orders, draft_answers
  )
  values (
    auth.uid(), p_quiz_id, 'active', v_now, v_expires, v_duration_seconds, v_question_order, v_option_orders, '{}'::jsonb
  )
  returning * into v_session;

  return jsonb_build_object(
    'sessionId', v_session.id,
    'quizId', v_session.quiz_id,
    'startedAt', v_session.started_at,
    'expiresAt', v_session.expires_at,
    'durationSeconds', v_session.duration_seconds,
    'questionOrder', v_session.question_order,
    'optionOrders', v_session.option_orders,
    'draftAnswers', v_session.draft_answers,
    'questions', v_questions_json,
    'serverNow', v_now,
    'expired', false
  );
end;
$$;

revoke all on function public.start_quiz_session(uuid, boolean, boolean) from public, anon;
grant execute on function public.start_quiz_session(uuid, boolean, boolean) to authenticated;

drop function if exists public.submit_quiz(uuid, jsonb, text);

create or replace function public.submit_quiz(
  p_quiz_id uuid,
  p_answers jsonb,
  p_idempotency_key text default null,
  p_session_id uuid default null,
  p_submission_mode text default 'manual'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile public.profiles;
  v_quiz public.quizzes;
  v_session public.quiz_sessions;
  v_q record;
  v_raw jsonb;
  v_mapped_raw jsonb;
  v_opt_order jsonb;
  v_raw_text text;
  v_selected integer;
  v_opt_len integer;
  v_score integer := 0;
  v_total integer := 0;
  v_pct integer := 0;
  v_passed boolean := null;
  v_has_manual boolean := false;
  v_review_status text := 'auto_graded';
  v_solutions_released boolean := false;
  v_results jsonb := '[]'::jsonb;
  v_existing public.quiz_attempts;
  v_attempt_id uuid;
  v_attempt_num integer := 1;
  v_is_correct boolean;
  v_is_unanswered boolean;
  v_correct_count integer := 0;
  v_incorrect_count integer := 0;
  v_unanswered_count integer := 0;
  v_sel_sorted jsonb;
  v_exp_sorted jsonb;
  v_exp_order jsonb;
  v_clean_answers jsonb := '{}'::jsonb;
  v_idem text := nullif(trim(coalesce(p_idempotency_key, '')), '');
  v_mode text := case when coalesce(p_submission_mode, 'manual') = 'auto_timeout' then 'auto_timeout' else 'manual' end;
  v_replay boolean := false;
  v_now timestamptz := now();
  v_session_qids text[] := null;
begin
  if auth.uid() is null then
    raise exception 'Learner authentication required';
  end if;

  select * into v_profile from public.profiles where id = auth.uid();
  if not found or v_profile.account_status <> 'active' then
    raise exception 'Account is suspended or inactive';
  end if;
  if v_profile.role = 'admin' then
    raise exception 'Learner authentication required';
  end if;

  if p_answers is null or jsonb_typeof(p_answers) <> 'object' then
    raise exception 'Answers payload must be a JSON object';
  end if;

  select * into v_quiz from public.quizzes where id = p_quiz_id;
  if not found or coalesce(v_quiz.publication_status, 'published') <> 'published' then
    raise exception 'Assessment not found';
  end if;

  perform pg_advisory_xact_lock(hashtext('submit_quiz:' || auth.uid()::text || ':' || p_quiz_id::text));

  if v_idem is not null then
    select * into v_existing
    from public.quiz_attempts
    where user_id = auth.uid() and idempotency_key = v_idem;
    if found then
      if v_existing.quiz_id <> p_quiz_id then
        raise exception 'Idempotency key already used for a different assessment';
      end if;
      v_replay := true;
      select * into v_session
      from public.quiz_sessions
      where completed_attempt_id = v_existing.id
      limit 1;
      if found and jsonb_array_length(coalesce(v_session.question_order, '[]'::jsonb)) > 0 then
        select array_agg(elem) into v_session_qids
        from jsonb_array_elements_text(v_session.question_order) as elem;
      end if;
    end if;
  end if;

  if v_quiz.course_id is not null then
    if not exists (
      select 1 from public.courses
      where id = v_quiz.course_id and publication_status = 'published'
    ) then
      raise exception 'Course assessment is not currently published';
    end if;

    if v_quiz.phase_id is not null and not exists (
      select 1 from public.phases
      where id = v_quiz.phase_id and publication_status = 'published'
    ) then
      raise exception 'Module assessment is not currently published';
    end if;

    if v_quiz.lesson_id is not null and not exists (
      select 1 from public.lessons
      where id = v_quiz.lesson_id and publication_status = 'published'
    ) then
      raise exception 'Lesson assessment is not currently published';
    end if;

    if not exists (
      select 1 from public.course_enrollments
      where user_id = auth.uid()
        and course_id = v_quiz.course_id
        and status in ('active', 'completed')
    ) then
      raise exception 'Active course enrollment required to submit this assessment';
    end if;
  else
    if not exists (
      select 1 from public.skills
      where id = v_quiz.skill_id and publication_status = 'published'
    ) then
      raise exception 'Assessment skill is not currently published';
    end if;
  end if;

  if not v_replay then
    select count(*) + 1 into v_attempt_num
    from public.quiz_attempts
    where user_id = auth.uid() and quiz_id = p_quiz_id;

    if v_quiz.max_attempts is not null and (v_attempt_num - 1) >= v_quiz.max_attempts then
      raise exception 'Maximum number of attempts reached for this assessment';
    end if;

    if p_session_id is not null then
      select * into v_session
      from public.quiz_sessions
      where id = p_session_id
        and user_id = auth.uid()
        and quiz_id = p_quiz_id
        and status = 'active'
        and completed_attempt_id is null;
      if not found then
        raise exception 'Active assessment session required before submitting';
      end if;
      if v_mode = 'manual' and v_session.expires_at is not null and v_now > (v_session.expires_at + interval '30 seconds') then
        raise exception 'Assessment time limit exceeded for this session';
      end if;
      if jsonb_array_length(coalesce(v_session.question_order, '[]'::jsonb)) > 0 then
        select array_agg(elem) into v_session_qids
        from jsonb_array_elements_text(v_session.question_order) as elem;
      end if;
    elsif v_quiz.time_limit_minutes is not null and v_quiz.time_limit_minutes > 0 then
      select * into v_session
      from public.quiz_sessions
      where user_id = auth.uid()
        and quiz_id = p_quiz_id
        and status = 'active'
        and completed_attempt_id is null
      order by started_at desc
      limit 1;

      if not found then
        raise exception 'Active assessment session required before submitting a timed assessment';
      end if;

      if v_mode = 'manual' and v_session.expires_at is not null and v_now > (v_session.expires_at + interval '30 seconds') then
        raise exception 'Assessment time limit exceeded for this session';
      end if;
    end if;
  end if;

  for v_q in
    select id, position, question_type, marks, prompt, options, correct_index, answer_config, explanation
    from public.questions
    where quiz_id = p_quiz_id
      and (
        (v_replay and (
          (v_session_qids is not null and id::text = any(v_session_qids))
          or (v_session_qids is null and (publication_status = 'published' or (v_existing.answers ? (id::text))))
        ))
        or (not v_replay and publication_status = 'published' and (v_session_qids is null or id::text = any(v_session_qids)))
      )
    order by
      case when v_session_qids is not null then array_position(v_session_qids, id::text) else position end asc,
      position asc
  loop
    v_total := v_total + greatest(1, coalesce(v_q.marks, 1));
    if v_replay then
      v_mapped_raw := v_existing.answers -> (v_q.id::text);
    else
      v_raw := p_answers -> (v_q.id::text);
      v_opt_order := case
        when p_session_id is not null and v_session.id is not null
          then v_session.option_orders -> (v_q.id::text)
        else null
      end;

      if v_raw is not null and v_opt_order is not null and jsonb_typeof(v_opt_order) = 'array' and jsonb_array_length(v_opt_order) > 0 then
        if v_q.question_type in ('multiple_select', 'ordering') and jsonb_typeof(v_raw) = 'array' then
          select coalesce(jsonb_agg(
            case
              when elem ~ '^\d+$' and elem::int >= 0 and elem::int < jsonb_array_length(v_opt_order)
                then (v_opt_order ->> elem::int)::int
              else -1
            end
          ), '[]'::jsonb)
          into v_mapped_raw
          from jsonb_array_elements_text(v_raw) elem;
        elsif v_q.question_type in ('multiple_choice', 'scenario', 'case_study', 'true_false') then
          v_raw_text := trim(coalesce(v_raw #>> '{}', ''));
          if v_raw_text ~ '^\d+$' and v_raw_text::int >= 0 and v_raw_text::int < jsonb_array_length(v_opt_order) then
            v_mapped_raw := to_jsonb((v_opt_order ->> v_raw_text::int)::int);
          else
            v_mapped_raw := to_jsonb(-1);
          end if;
        else
          v_mapped_raw := v_raw;
        end if;
      else
        v_mapped_raw := v_raw;
      end if;
    end if;

    v_is_correct := false;
    v_opt_len := coalesce(jsonb_array_length(v_q.options), 0);

    if v_q.question_type in ('multiple_select', 'ordering') then
      v_is_unanswered := v_mapped_raw is null or jsonb_typeof(v_mapped_raw) <> 'array' or jsonb_array_length(v_mapped_raw) = 0;
    elsif v_q.question_type in ('fill_blank', 'short_answer', 'long_form', 'practical_submission') then
      v_is_unanswered := v_mapped_raw is null or length(trim(coalesce(v_mapped_raw #>> '{}', ''))) = 0;
    else
      v_raw_text := trim(coalesce(v_mapped_raw #>> '{}', ''));
      v_is_unanswered := v_mapped_raw is null or v_raw_text !~ '^\d+$';
    end if;

    if v_mapped_raw is not null then
      v_clean_answers := v_clean_answers || jsonb_build_object(v_q.id::text, v_mapped_raw);
    end if;

    if v_q.question_type in ('short_answer', 'long_form', 'practical_submission') then
      v_has_manual := true;
    elsif v_q.question_type = 'multiple_select' then
      if not v_is_unanswered then
        if not exists (
          select 1 from jsonb_array_elements_text(v_mapped_raw) val
          where val !~ '^\d+$' or val::int < 0 or val::int >= v_opt_len
        ) then
          select coalesce(jsonb_agg(distinct val::int order by val::int), '[]'::jsonb) into v_sel_sorted
          from jsonb_array_elements_text(v_mapped_raw) val;

          select coalesce(jsonb_agg(distinct val::int order by val::int), '[]'::jsonb) into v_exp_sorted
          from jsonb_array_elements_text(coalesce(v_q.answer_config -> 'correctIndices', '[]'::jsonb)) val
          where val ~ '^\d+$';

          v_is_correct := jsonb_array_length(v_exp_sorted) > 0 and v_sel_sorted = v_exp_sorted;
        end if;
      end if;
    elsif v_q.question_type = 'fill_blank' then
      if not v_is_unanswered then
        v_is_correct := exists (
          select 1
          from jsonb_array_elements_text(coalesce(v_q.answer_config -> 'acceptedAnswers', '[]'::jsonb)) acc
          where lower(regexp_replace(trim(acc), '\s+', ' ', 'g')) =
                lower(regexp_replace(trim(coalesce(v_mapped_raw #>> '{}', '')), '\s+', ' ', 'g'))
            and trim(coalesce(v_mapped_raw #>> '{}', '')) <> ''
        );
      end if;
    elsif v_q.question_type = 'ordering' then
      v_exp_order := coalesce(v_q.answer_config -> 'correctOrder', '[]'::jsonb);
      if not v_is_unanswered
         and jsonb_array_length(v_mapped_raw) = jsonb_array_length(v_exp_order)
         and jsonb_array_length(v_exp_order) >= 2 then
        v_is_correct := not exists (
          select 1
          from generate_series(0, jsonb_array_length(v_exp_order) - 1) idx
          where (v_mapped_raw ->> idx) !~ '^\d+$'
             or (v_exp_order ->> idx) !~ '^\d+$'
             or (v_mapped_raw ->> idx)::int <> (v_exp_order ->> idx)::int
        );
      end if;
    elsif v_q.question_type = 'true_false' then
      if not v_is_unanswered then
        v_selected := trim(coalesce(v_mapped_raw #>> '{}', ''))::integer;
        if v_selected >= 0 and v_selected < coalesce(nullif(v_opt_len, 0), 2) then
          v_is_correct := (v_selected = v_q.correct_index);
        end if;
      end if;
    else
      if not v_is_unanswered then
        v_selected := trim(coalesce(v_mapped_raw #>> '{}', ''))::integer;
        if v_selected >= 0 and v_selected < v_opt_len then
          v_is_correct := (v_selected = v_q.correct_index);
        end if;
      end if;
    end if;

    if v_is_unanswered then
      v_unanswered_count := v_unanswered_count + 1;
    elsif v_is_correct then
      v_correct_count := v_correct_count + 1;
      v_score := v_score + greatest(1, coalesce(v_q.marks, 1));
    elsif v_q.question_type not in ('short_answer', 'long_form', 'practical_submission') then
      v_incorrect_count := v_incorrect_count + 1;
    end if;

    v_results := v_results || jsonb_build_object(
      'questionId', v_q.id,
      'questionType', v_q.question_type,
      'marks', greatest(1, coalesce(v_q.marks, 1)),
      'earnedMarks', case when v_is_correct then greatest(1, coalesce(v_q.marks, 1)) else 0 end,
      'submittedAnswer', v_mapped_raw,
      'selectedIndex', case
        when v_q.question_type in ('multiple_choice', 'true_false', 'scenario', 'case_study') and not v_is_unanswered
          then trim(coalesce(v_mapped_raw #>> '{}', ''))::integer
        else null
      end,
      'isCorrect', v_is_correct,
      'isUnanswered', v_is_unanswered,
      'pendingReview', v_q.question_type in ('short_answer', 'long_form', 'practical_submission'),
      'correctIndex', v_q.correct_index,
      'answerConfig', v_q.answer_config,
      'explanation', v_q.explanation
    );
  end loop;

  if v_replay then
    v_solutions_released := (v_existing.review_status <> 'pending_review')
      and (
        v_existing.passed is true
        or v_quiz.pass_percent is null
        or (v_quiz.max_attempts is not null and v_existing.attempt_number >= v_quiz.max_attempts)
      );
    if not v_solutions_released then
      select coalesce(jsonb_agg(
        (elem - 'correctIndex' - 'answerConfig' - 'explanation')
        || jsonb_build_object('correctIndex', null, 'answerConfig', '{}'::jsonb, 'explanation', null)
      ), '[]'::jsonb)
      into v_results
      from jsonb_array_elements(v_results) elem;
    end if;
    return jsonb_build_object(
      'attemptId', v_existing.id,
      'quizId', v_existing.quiz_id,
      'attemptNumber', v_existing.attempt_number,
      'score', v_existing.score,
      'total', v_existing.total,
      'percentage', v_existing.percentage,
      'passed', v_existing.passed,
      'correctCount', coalesce(v_existing.correct_count, v_correct_count),
      'incorrectCount', coalesce(v_existing.incorrect_count, v_incorrect_count),
      'unansweredCount', coalesce(v_existing.unanswered_count, v_unanswered_count),
      'submissionMode', coalesce(v_existing.submission_mode, 'manual'),
      'startedAt', v_existing.started_at,
      'submittedAt', coalesce(v_existing.submitted_at, v_existing.created_at),
      'reviewStatus', v_existing.review_status,
      'solutionsReleased', v_solutions_released,
      'results', v_results
    );
  end if;

  if v_total <= 0 then
    raise exception 'Assessment has no configured questions';
  end if;

  v_pct := round((v_score::numeric / v_total::numeric) * 100);

  if v_has_manual or v_quiz.requires_manual_review then
    v_review_status := 'pending_review';
    v_passed := false;
  elsif v_quiz.pass_percent is null then
    v_passed := null;
  else
    v_passed := v_pct >= v_quiz.pass_percent;
  end if;

  v_solutions_released := (v_review_status <> 'pending_review')
    and (
      v_passed is true
      or v_quiz.pass_percent is null
      or (v_quiz.max_attempts is not null and v_attempt_num >= v_quiz.max_attempts)
    );

  if not v_solutions_released then
    select coalesce(jsonb_agg(
      (elem - 'correctIndex' - 'answerConfig' - 'explanation')
      || jsonb_build_object('correctIndex', null, 'answerConfig', '{}'::jsonb, 'explanation', null)
    ), '[]'::jsonb)
    into v_results
    from jsonb_array_elements(v_results) elem;
  end if;

  insert into public.quiz_attempts (
    user_id, quiz_id, course_id, attempt_number, answers, score, total, percentage, passed,
    correct_count, incorrect_count, unanswered_count, submission_mode, started_at, submitted_at,
    review_status, idempotency_key
  )
  values (
    auth.uid(), p_quiz_id, v_quiz.course_id, v_attempt_num, v_clean_answers, v_score, v_total, v_pct, v_passed,
    v_correct_count, v_incorrect_count, v_unanswered_count, v_mode, coalesce(v_session.started_at, v_now), v_now,
    v_review_status, v_idem
  )
  on conflict (user_id, idempotency_key) do nothing
  returning id into v_attempt_id;

  if v_attempt_id is null and v_idem is not null then
    select id into v_attempt_id
    from public.quiz_attempts
    where user_id = auth.uid() and idempotency_key = v_idem;
  end if;

  if v_session.id is not null and v_attempt_id is not null then
    update public.quiz_sessions
    set status = 'completed',
        completed_attempt_id = v_attempt_id
    where id = v_session.id;
  end if;

  if v_passed is true or (v_quiz.pass_percent is null and v_review_status <> 'pending_review') then
    perform public.recompute_user_skill_level(auth.uid(), v_quiz.skill_id);
    if v_quiz.course_id is not null then
      perform public.evaluate_course_and_skill_progression(auth.uid(), v_quiz.course_id);
    end if;
  end if;

  return jsonb_build_object(
    'attemptId', v_attempt_id,
    'quizId', p_quiz_id,
    'attemptNumber', v_attempt_num,
    'score', v_score,
    'total', v_total,
    'percentage', v_pct,
    'passed', v_passed,
    'correctCount', v_correct_count,
    'incorrectCount', v_incorrect_count,
    'unansweredCount', v_unanswered_count,
    'submissionMode', v_mode,
    'startedAt', coalesce(v_session.started_at, v_now),
    'submittedAt', v_now,
    'reviewStatus', v_review_status,
    'solutionsReleased', v_solutions_released,
    'results', v_results
  );
end;
$$;

revoke all on function public.submit_quiz(uuid, jsonb, text, uuid, text) from public, anon;
grant execute on function public.submit_quiz(uuid, jsonb, text, uuid, text) to authenticated;

create or replace function public.admin_grade_attempt(
  p_attempt_id uuid,
  p_manual_scores jsonb,
  p_feedback text
)
returns public.quiz_attempts
language plpgsql
security definer
set search_path = public
as $$
declare
  v_att public.quiz_attempts;
  v_quiz public.quizzes;
  v_session public.quiz_sessions;
  v_session_qids text[] := null;
  v_q record;
  v_raw jsonb;
  v_raw_text text;
  v_selected integer;
  v_opt_len integer;
  v_score integer := 0;
  v_total integer := 0;
  v_pct integer := 0;
  v_passed boolean := null;
  v_manual_raw text;
  v_manual_val integer;
  v_clean_manual jsonb := '{}'::jsonb;
  v_clean_feedback text := trim(coalesce(p_feedback, ''));
  v_is_correct boolean;
  v_sel_sorted jsonb;
  v_exp_sorted jsonb;
  v_exp_order jsonb;
begin
  if not public.is_admin() then
    raise exception 'Administrator access required';
  end if;

  if length(v_clean_feedback) < 1 then
    raise exception 'Grading feedback is required';
  end if;

  if p_manual_scores is null or jsonb_typeof(p_manual_scores) <> 'object' then
    raise exception 'Manual scores must be a JSON object';
  end if;

  select * into v_att from public.quiz_attempts where id = p_attempt_id;
  if not found then
    raise exception 'Attempt not found';
  end if;
  if v_att.user_id = auth.uid() then
    raise exception 'Administrators cannot grade their own quiz attempts';
  end if;

  select * into v_quiz from public.quizzes where id = v_att.quiz_id;
  if not found then
    raise exception 'Assessment not found';
  end if;

  select * into v_session
  from public.quiz_sessions
  where completed_attempt_id = v_att.id
  limit 1;
  if found and jsonb_array_length(coalesce(v_session.question_order, '[]'::jsonb)) > 0 then
    select array_agg(elem) into v_session_qids
    from jsonb_array_elements_text(v_session.question_order) as elem;
  end if;

  for v_q in
    select id, position, question_type, marks, options, correct_index, answer_config
    from public.questions
    where quiz_id = v_att.quiz_id
      and (v_session_qids is null or id::text = any(v_session_qids))
    order by position asc
  loop
    v_total := v_total + greatest(1, coalesce(v_q.marks, 1));
    v_raw := v_att.answers -> (v_q.id::text);
    v_opt_len := coalesce(jsonb_array_length(v_q.options), 0);

    if v_q.question_type in ('short_answer', 'long_form', 'practical_submission') then
      if not (p_manual_scores ? (v_q.id::text)) then
        raise exception 'Manual score missing for question %', v_q.id;
      end if;
      v_manual_raw := trim(coalesce(p_manual_scores ->> (v_q.id::text), ''));
      if v_manual_raw !~ '^\d+$' then
        raise exception 'Manual score for question % must be a non-negative integer', v_q.id;
      end if;
      v_manual_val := v_manual_raw::integer;
      if v_manual_val < 0 or v_manual_val > greatest(1, coalesce(v_q.marks, 1)) then
        raise exception 'Manual score for question % must be between 0 and %', v_q.id, greatest(1, coalesce(v_q.marks, 1));
      end if;
      v_score := v_score + v_manual_val;
      v_clean_manual := v_clean_manual || jsonb_build_object(v_q.id::text, v_manual_val);
    else
      v_is_correct := false;
      if v_q.question_type = 'multiple_select' then
        if v_raw is not null and jsonb_typeof(v_raw) = 'array' then
          if not exists (
            select 1 from jsonb_array_elements_text(v_raw) val
            where val !~ '^\d+$' or val::int < 0 or val::int >= v_opt_len
          ) then
            select coalesce(jsonb_agg(distinct val::int order by val::int), '[]'::jsonb) into v_sel_sorted
            from jsonb_array_elements_text(v_raw) val;

            select coalesce(jsonb_agg(distinct val::int order by val::int), '[]'::jsonb) into v_exp_sorted
            from jsonb_array_elements_text(coalesce(v_q.answer_config -> 'correctIndices', '[]'::jsonb)) val
            where val ~ '^\d+$';

            v_is_correct := jsonb_array_length(v_exp_sorted) > 0 and v_sel_sorted = v_exp_sorted;
          end if;
        end if;
      elsif v_q.question_type = 'fill_blank' then
        v_is_correct := exists (
          select 1
          from jsonb_array_elements_text(coalesce(v_q.answer_config -> 'acceptedAnswers', '[]'::jsonb)) acc
          where lower(regexp_replace(trim(acc), '\s+', ' ', 'g')) =
                lower(regexp_replace(trim(coalesce(v_raw #>> '{}', '')), '\s+', ' ', 'g'))
            and trim(coalesce(v_raw #>> '{}', '')) <> ''
        );
      elsif v_q.question_type = 'ordering' then
        v_exp_order := coalesce(v_q.answer_config -> 'correctOrder', '[]'::jsonb);
        if v_raw is not null
           and jsonb_typeof(v_raw) = 'array'
           and jsonb_array_length(v_raw) = jsonb_array_length(v_exp_order)
           and jsonb_array_length(v_exp_order) >= 2 then
          v_is_correct := not exists (
            select 1
            from generate_series(0, jsonb_array_length(v_exp_order) - 1) idx
            where (v_raw ->> idx) !~ '^\d+$'
               or (v_exp_order ->> idx) !~ '^\d+$'
               or (v_raw ->> idx)::int <> (v_exp_order ->> idx)::int
          );
        end if;
      elsif v_q.question_type = 'true_false' then
        v_raw_text := trim(coalesce(v_raw #>> '{}', ''));
        if v_raw_text ~ '^\d+$' then
          v_selected := v_raw_text::integer;
          if v_selected >= 0 and v_selected < coalesce(nullif(v_opt_len, 0), 2) then
            v_is_correct := (v_selected = v_q.correct_index);
          end if;
        end if;
      else
        v_raw_text := trim(coalesce(v_raw #>> '{}', ''));
        if v_raw_text ~ '^\d+$' then
          v_selected := v_raw_text::integer;
          if v_selected >= 0 and v_selected < v_opt_len then
            v_is_correct := (v_selected = v_q.correct_index);
          end if;
        end if;
      end if;

      if v_is_correct then
        v_score := v_score + greatest(1, coalesce(v_q.marks, 1));
      end if;
    end if;
  end loop;

  if v_total > 0 then
    v_pct := round((v_score::numeric / v_total::numeric) * 100);
  end if;
  v_passed := case
    when v_quiz.pass_percent is null then null
    else v_pct >= v_quiz.pass_percent
  end;

  update public.quiz_attempts
  set score = v_score,
      total = v_total,
      percentage = v_pct,
      passed = v_passed,
      review_status = 'reviewed',
      manual_scores = v_clean_manual,
      manual_feedback = v_clean_feedback,
      reviewed_by = auth.uid(),
      reviewed_at = now()
  where id = p_attempt_id
  returning * into v_att;

  if v_quiz.course_id is not null then
    perform public.evaluate_course_and_skill_progression(v_att.user_id, v_quiz.course_id);
  end if;
  perform public.recompute_user_skill_level(v_att.user_id, v_quiz.skill_id);

  return v_att;
end;
$$;

revoke all on function public.admin_grade_attempt(uuid, jsonb, text) from public, anon;
grant execute on function public.admin_grade_attempt(uuid, jsonb, text) to authenticated;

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
  v_enrolled_courses jsonb := '[]'::jsonb;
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
    'skillLevels', v_skills,
    'weeklyMinutes', v_weekly_minutes,
    'hourlyDistribution', v_hourly_distribution
  );
end;
$$;

revoke all on function public.get_dashboard() from public, anon;
grant execute on function public.get_dashboard() to authenticated;
