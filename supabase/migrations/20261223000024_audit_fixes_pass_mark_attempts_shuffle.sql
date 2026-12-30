-- Supabase migration (applied in filename order; do not edit after applying): 20261223000024_audit_fixes_pass_mark_attempts_shuffle.sql.
-- Full documentation: docs/codebase/04-DATABASE-SUPABASE.md
-- Audit fixes (2026-12-23): assignment pass mark, quiz attempt caps,
-- knowledge-check option shuffling, Active Listening cross-reference.
--
-- Snapshot taken before applying live (schema
-- audit_fix_backup_20261223: affected quiz rows, the Active Listening
-- skill row, and the prior admin_review_lesson_assignment /
-- submit_quiz definitions). No learner state is changed and no real
-- data is deleted: quiz_attempts / submissions are untouched, and the
-- only content-row updates are quiz policy fields on published quizzes
-- plus one stale supported_by_course_slug.
--
-- 1. Lesson-assignment approval enforces the 14/20 pass mark
--    (70% of max, ceil) in the RPC, and approval without a rubric now
--    requires an explicit score instead of defaulting to full marks.
-- 2. Published quizzes are capped at 3 attempts (20 live quizzes
--    allowed 4-5) and option shuffling is switched on for every
--    published quiz: start_quiz_session already builds a per-session
--    option permutation and submit_quiz unmaps display indices back to
--    canonical indices, but shuffle_questions was false everywhere, so
--    the biased stored correct_index distribution (68% at position 2
--    for knowledge checks) was presented as-is. Stored options and
--    correct_index values are NOT rewritten.
-- 3. submit_quiz resolves the active session (explicit id, timed
--    fallback, or untimed lookup) and unmaps shuffled display indices
--    to canonical indices; previously a submit without p_session_id
--    would have graded display indices as canonical. Expiry remains
--    enforced only for timed quizzes, as before.
-- 4. Active Listening supported_by_course_slug pointed at the
--    Communication course from before its own course existed.

create or replace function public.admin_review_lesson_assignment(
  p_submission_id uuid,
  p_status text,
  p_rubric_scores jsonb,
  p_feedback text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sub public.lesson_assignment_submissions;
  v_assignment public.lesson_assignments;
  v_lesson public.lessons;
  v_rubric jsonb := '[]'::jsonb;
  v_crit jsonb;
  v_crit_id text;
  v_crit_max integer;
  v_crit_raw text;
  v_crit_score integer;
  v_calc_total integer := 0;
  v_calc_max integer := 0;
  v_pass_mark integer := 0;
  v_clean_scores jsonb := '{}'::jsonb;
  v_clean_feedback text := trim(coalesce(p_feedback, ''));
  v_now timestamptz := now();
  v_all_req_approved boolean := false;
  v_files jsonb := '[]'::jsonb;
begin
  if not public.is_admin() then
    raise exception 'Administrator access required';
  end if;

  if p_status not in ('approved', 'needs_revision') then
    raise exception 'Decision status must be approved or needs_revision';
  end if;

  if p_status = 'needs_revision' and length(v_clean_feedback) < 10 then
    raise exception 'Actionable revision feedback (at least 10 characters) is required when requesting revision';
  elsif length(v_clean_feedback) = 0 then
    raise exception 'Reviewer feedback is required';
  end if;

  if p_rubric_scores is not null and jsonb_typeof(p_rubric_scores) <> 'object' then
    raise exception 'Rubric scores payload must be a JSON object';
  end if;

  perform pg_advisory_xact_lock(hashtext('la_review:' || p_submission_id::text));

  select * into v_sub from public.lesson_assignment_submissions where id = p_submission_id;
  if not found or v_sub.status = 'draft' then
    raise exception 'Submitted lesson assignment not found';
  end if;

  if v_sub.user_id = auth.uid() then
    raise exception 'Reviewers cannot review or approve their own submissions';
  end if;

  if v_sub.status in ('approved', 'needs_revision') then
    raise exception 'Submission v% has already been reviewed (%). Learner must submit a new version for re-review.', v_sub.version_number, v_sub.status;
  end if;

  select * into v_assignment from public.lesson_assignments where id = v_sub.assignment_id;
  select * into v_lesson from public.lessons where id = v_sub.lesson_id;

  v_rubric := coalesce(
    nullif(v_sub.assignment_snapshot -> 'rubric', 'null'::jsonb),
    v_assignment.rubric,
    '[]'::jsonb
  );

  if jsonb_typeof(v_rubric) = 'array' and jsonb_array_length(v_rubric) > 0 then
    if p_rubric_scores is null then
      raise exception 'Criterion rubric scores are required for this assignment';
    end if;
    for v_crit in select value from jsonb_array_elements(v_rubric) loop
      v_crit_id := v_crit ->> 'id';
      v_crit_max := greatest(1, coalesce((v_crit ->> 'maxPoints')::integer, 5));
      if not (p_rubric_scores ? v_crit_id) then
        raise exception 'Rubric score missing for criterion %', v_crit_id;
      end if;
      v_crit_raw := trim(coalesce(p_rubric_scores ->> v_crit_id, ''));
      if v_crit_raw !~ '^-?\d+$' then
        raise exception 'Rubric score for % must be an integer', v_crit_id;
      end if;
      v_crit_score := v_crit_raw::integer;
      if v_crit_score < 0 or v_crit_score > v_crit_max then
        raise exception 'Rubric score for % must be between 0 and %', v_crit_id, v_crit_max;
      end if;
      v_calc_total := v_calc_total + v_crit_score;
      v_calc_max := v_calc_max + v_crit_max;
      v_clean_scores := v_clean_scores || jsonb_build_object(v_crit_id, v_crit_score);
    end loop;
  else
    v_calc_max := greatest(1, coalesce((v_sub.assignment_snapshot ->> 'maxScore')::integer, v_assignment.max_score, 20));
    if p_rubric_scores is not null and (p_rubric_scores ? '_total') then
      v_crit_raw := trim(coalesce(p_rubric_scores ->> '_total', ''));
      if v_crit_raw !~ '^\d+$' then
        raise exception 'Score must be a non-negative integer';
      end if;
      v_calc_total := v_crit_raw::integer;
      if v_calc_total > v_calc_max then
        raise exception 'Score (%) cannot exceed assignment maximum (%)', v_calc_total, v_calc_max;
      end if;
      v_clean_scores := jsonb_build_object('_total', v_calc_total);
    elsif p_status = 'approved' then
      raise exception 'An explicit score is required to approve this assignment (no rubric is configured); approval never defaults to full marks';
    else
      v_calc_total := 0;
      v_clean_scores := '{}'::jsonb;
    end if;
  end if;

  -- Pass mark: 70% of the maximum (14/20 for every live assignment).
  -- Approval below the pass mark is blocked; request revision instead.
  v_pass_mark := ceil(v_calc_max * 0.7)::integer;
  if p_status = 'approved' and v_calc_total < v_pass_mark then
    raise exception 'Cannot approve at %/%: the pass mark is %/%. Request revision instead, or raise the rubric scores if the work meets the standard.',
      v_calc_total, v_calc_max, v_pass_mark, v_calc_max;
  end if;

  perform set_config('app.lesson_assignment_rpc', '1', true);

  update public.lesson_assignment_submissions
  set status = p_status,
      rubric_scores = v_clean_scores,
      score_total = v_calc_total,
      score_max = v_calc_max,
      feedback = v_clean_feedback,
      reviewed_by = auth.uid(),
      reviewed_at = v_now,
      decision_at = v_now,
      updated_at = v_now
  where id = p_submission_id
  returning * into v_sub;

  if p_status = 'approved' then
    select not exists (
      select 1
      from public.lesson_assignments a
      where a.lesson_id = v_sub.lesson_id
        and a.publication_status = 'published'
        and a.required = true
        and not exists (
          select 1
          from public.lesson_assignment_submissions s2
          where s2.assignment_id = a.id
            and s2.user_id = v_sub.user_id
            and s2.status = 'approved'
        )
    ) into v_all_req_approved;

    if v_all_req_approved then
      insert into public.lesson_progress (
        user_id, lesson_id, course_id, completed, minutes_spent, completed_at, updated_at
      )
      values (
        v_sub.user_id,
        v_sub.lesson_id,
        v_sub.course_id,
        true,
        greatest(1, coalesce(v_lesson.est_minutes, 25)),
        v_now,
        v_now
      )
      on conflict (user_id, lesson_id) do update set
        completed = true,
        minutes_spent = coalesce(public.lesson_progress.minutes_spent, greatest(1, coalesce(v_lesson.est_minutes, 25))),
        completed_at = coalesce(public.lesson_progress.completed_at, v_now),
        updated_at = v_now;
    end if;
  end if;

  perform public.evaluate_course_and_skill_progression(v_sub.user_id, v_sub.course_id);

  perform public.record_admin_audit_log(
    'lesson_assignment_reviewed',
    'lesson_assignment_submissions',
    v_sub.id::text,
    jsonb_build_object('status', 'submitted', 'versionNumber', v_sub.version_number),
    jsonb_build_object('status', v_sub.status, 'scoreTotal', v_sub.score_total, 'scoreMax', v_sub.score_max, 'reviewedBy', auth.uid())
  );

  select coalesce(jsonb_agg(to_jsonb(f) order by f.uploaded_at asc), '[]'::jsonb)
  into v_files
  from public.lesson_assignment_submission_files f
  where f.submission_id = v_sub.id;

  return jsonb_build_object(
    'submission', to_jsonb(v_sub),
    'files', v_files
  );
end;
$$;

revoke all on function public.admin_review_lesson_assignment(uuid, text, jsonb, text) from public, anon;
revoke all on function public.admin_review_lesson_assignment(uuid, text, jsonb, text) from public, anon;
grant execute on function public.admin_review_lesson_assignment(uuid, text, jsonb, text) to authenticated;

-- Attempt caps + option shuffling for published quizzes.
update public.quizzes
set max_attempts = 3
where publication_status = 'published'
  and (max_attempts is null or max_attempts > 3 or max_attempts < 1);

update public.quizzes
set shuffle_questions = true
where publication_status = 'published'
  and shuffle_questions is distinct from true;

alter table public.quizzes alter column max_attempts set default 3;
alter table public.quizzes alter column shuffle_questions set default true;

alter table public.quizzes drop constraint if exists quizzes_published_attempt_cap;
alter table public.quizzes add constraint quizzes_published_attempt_cap
  check (publication_status <> 'published' or (max_attempts between 1 and 3));

alter table public.quizzes drop constraint if exists quizzes_published_shuffle;
alter table public.quizzes add constraint quizzes_published_shuffle
  check (publication_status <> 'published' or shuffle_questions = true);

-- submit_quiz: unmap shuffled answers whenever the active session was
-- resolved, not only when the caller passed p_session_id; resolve the
-- active session for untimed quizzes too (expiry stays timed-only).
do $do$
declare
  v_def text;
  v_changed boolean := false;
begin
  select pg_get_functiondef(oid) into v_def
  from pg_proc
  where proname = 'submit_quiz' and pronamespace = 'public'::regnamespace;
  if v_def is null then
    raise exception 'submit_quiz not found';
  end if;
  if position('p_session_id is not null and v_session.id is not null' in v_def) > 0 then
    v_def := replace(
      v_def,
      'p_session_id is not null and v_session.id is not null',
      'v_session.id is not null'
    );
    v_changed := true;
  end if;
  if position($old$    elsif v_quiz.time_limit_minutes is not null and v_quiz.time_limit_minutes > 0 then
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
    end if;$old$ in v_def) > 0 then
    v_def := replace(v_def, $old$    elsif v_quiz.time_limit_minutes is not null and v_quiz.time_limit_minutes > 0 then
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
    end if;$old$, $new$    else
      -- Resolve the active session even for untimed quizzes so shuffled
      -- display indices are unmapped to canonical indices; expiry is
      -- only enforced for timed quizzes, as before.
      select * into v_session
      from public.quiz_sessions
      where user_id = auth.uid()
        and quiz_id = p_quiz_id
        and status = 'active'
        and completed_attempt_id is null
      order by started_at desc
      limit 1;

      if not found then
        if v_quiz.time_limit_minutes is not null and v_quiz.time_limit_minutes > 0 then
          raise exception 'Active assessment session required before submitting a timed assessment';
        end if;
      else
        if v_quiz.time_limit_minutes is not null and v_quiz.time_limit_minutes > 0
           and v_mode = 'manual' and v_session.expires_at is not null and v_now > (v_session.expires_at + interval '30 seconds') then
          raise exception 'Assessment time limit exceeded for this session';
        end if;
        if jsonb_array_length(coalesce(v_session.question_order, '[]'::jsonb)) > 0 then
          select array_agg(elem) into v_session_qids
          from jsonb_array_elements_text(v_session.question_order) as elem;
        end if;
      end if;
    end if;$new$);
    v_changed := true;
  elsif position('Resolve the active session even for untimed quizzes' in v_def) = 0 then
    raise exception 'submit_quiz session-resolution block not recognised; refusing to guess';
  end if;
  if v_changed then
    execute v_def;
  end if;
end;
$do$;

-- Active Listening: point at its own published course.
update public.skills
set supported_by_course_slug = 'active-listening-diagnostic-inquiry'
where slug = 'active-listening'
  and supported_by_course_slug = 'communication-and-public-speaking'
  and exists (
    select 1 from public.courses c
    where c.slug = 'active-listening-diagnostic-inquiry'
      and c.publication_status = 'published'
  );
