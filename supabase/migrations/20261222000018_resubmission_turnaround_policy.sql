-- Supabase migration (applied in filename order; do not edit after applying): 20261222000018_resubmission_turnaround_policy.sql.
-- Full documentation: docs/codebase/04-DATABASE-SUPABASE.md
-- Resubmission & turnaround policy (approved 2026-12-22)
-- 3 attempts per lesson assignment / challenge (initial + 2 resubmits).
-- After the final failed attempt the learner requests an admin unlock with a
-- note; each grant adds exactly one further attempt. No cooldown.
-- Rejection requires rubric scores + actionable feedback (already enforced for
-- lesson assignments; challenge review aligned here).
-- Admin queue: pending first, oldest first (turnaround target 2 business
-- days, maximum 5; age flags are rendered in the admin UI).

create table if not exists public.submission_attempt_unlocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('lesson_assignment','challenge')),
  target_id uuid not null,
  note text not null check (length(trim(note)) >= 20),
  status text not null default 'requested' check (status in ('requested','granted','denied')),
  requested_at timestamptz not null default now(),
  decided_by uuid references public.profiles(id),
  decided_at timestamptz
);
create index if not exists submission_attempt_unlocks_lookup_idx
  on public.submission_attempt_unlocks (user_id, kind, target_id, status);
alter table public.submission_attempt_unlocks enable row level security;
drop policy if exists submission_attempt_unlocks_select on public.submission_attempt_unlocks;
create policy submission_attempt_unlocks_select on public.submission_attempt_unlocks
  for select using (user_id = auth.uid() or public.is_admin());
revoke all on public.submission_attempt_unlocks from public, anon, authenticated;
grant select on public.submission_attempt_unlocks to authenticated;

create or replace function public.attempt_allowance(p_kind text, p_user_id uuid, p_target_id uuid)
returns integer language sql stable security definer set search_path = public as $$
  select 3 + count(*)::integer from public.submission_attempt_unlocks
  where user_id = p_user_id and kind = p_kind and target_id = p_target_id and status = 'granted';
$$;

create or replace function public.trg_enforce_lesson_assignment_attempt_limit()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_used integer;
begin
  if new.status = 'draft' then return new; end if;
  select count(*) into v_used from public.lesson_assignment_submissions
   where user_id = new.user_id and assignment_id = new.assignment_id and status <> 'draft';
  if v_used >= public.attempt_allowance('lesson_assignment', new.user_id, new.assignment_id) then
    raise exception 'Attempt limit reached (% attempts). Request an administrator unlock with a note on what you will change before submitting again.', v_used;
  end if;
  return new;
end $$;
drop trigger if exists trg_lesson_assignment_attempt_limit on public.lesson_assignment_submissions;
create trigger trg_lesson_assignment_attempt_limit
  before insert on public.lesson_assignment_submissions
  for each row execute function public.trg_enforce_lesson_assignment_attempt_limit();

create or replace function public.trg_enforce_challenge_attempt_limit()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_used integer;
begin
  select count(*) into v_used from public.submissions
   where user_id = new.user_id and challenge_id = new.challenge_id;
  if v_used >= public.attempt_allowance('challenge', new.user_id, new.challenge_id) then
    raise exception 'Attempt limit reached (% attempts). Request an administrator unlock with a note on what you will change before submitting again.', v_used;
  end if;
  return new;
end $$;
drop trigger if exists trg_challenge_attempt_limit on public.submissions;
create trigger trg_challenge_attempt_limit
  before insert on public.submissions
  for each row execute function public.trg_enforce_challenge_attempt_limit();

create or replace function public.get_attempt_status(p_kind text, p_target_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_used integer; v_allow integer; v_latest text; v_pending boolean;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  if p_kind = 'lesson_assignment' then
    select count(*) into v_used from public.lesson_assignment_submissions
     where user_id = v_uid and assignment_id = p_target_id and status <> 'draft';
    select status into v_latest from public.lesson_assignment_submissions
     where user_id = v_uid and assignment_id = p_target_id and status <> 'draft'
     order by version_number desc limit 1;
  elsif p_kind = 'challenge' then
    select count(*) into v_used from public.submissions
     where user_id = v_uid and challenge_id = p_target_id;
    select status into v_latest from public.submissions
     where user_id = v_uid and challenge_id = p_target_id
     order by created_at desc limit 1;
  else raise exception 'Unknown attempt kind'; end if;
  v_allow := public.attempt_allowance(p_kind, v_uid, p_target_id);
  select exists(select 1 from public.submission_attempt_unlocks
    where user_id = v_uid and kind = p_kind and target_id = p_target_id and status = 'requested')
    into v_pending;
  return jsonb_build_object('kind', p_kind, 'targetId', p_target_id,
    'attemptsUsed', v_used, 'allowance', v_allow,
    'attemptsRemaining', greatest(0, v_allow - v_used),
    'latestStatus', v_latest, 'unlockPending', v_pending,
    'exhausted', v_used >= v_allow and coalesce(v_latest,'') = 'needs_revision');
end $$;

create or replace function public.request_attempt_unlock(p_kind text, p_target_id uuid, p_note text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_status jsonb; v_row public.submission_attempt_unlocks;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  if length(trim(coalesce(p_note,''))) < 20 then
    raise exception 'Explain what you will change in your next attempt (at least 20 characters).';
  end if;
  v_status := public.get_attempt_status(p_kind, p_target_id);
  if not (v_status ->> 'exhausted')::boolean then
    raise exception 'An unlock can only be requested after your final attempt has been reviewed and returned for revision.';
  end if;
  if (v_status ->> 'unlockPending')::boolean then
    raise exception 'An unlock request is already awaiting administrator review.';
  end if;
  insert into public.submission_attempt_unlocks (user_id, kind, target_id, note)
  values (v_uid, p_kind, p_target_id, trim(p_note)) returning * into v_row;
  return to_jsonb(v_row);
end $$;

create or replace function public.admin_decide_attempt_unlock(p_request_id uuid, p_grant boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_row public.submission_attempt_unlocks;
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  update public.submission_attempt_unlocks
     set status = case when p_grant then 'granted' else 'denied' end,
         decided_by = auth.uid(), decided_at = now()
   where id = p_request_id and status = 'requested'
  returning * into v_row;
  if not found then raise exception 'Pending unlock request not found'; end if;
  return to_jsonb(v_row);
end $$;

create or replace function public.admin_list_attempt_unlocks()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Administrator access required'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', u.id, 'userId', u.user_id, 'kind', u.kind, 'targetId', u.target_id,
      'note', u.note, 'status', u.status, 'requestedAt', u.requested_at,
      'learnerName', pr.full_name, 'learnerEmail', pr.email,
      'targetTitle', coalesce(la.title, ch.title, 'Submission')
    ) order by case when u.status='requested' then 0 else 1 end, u.requested_at asc)
    from public.submission_attempt_unlocks u
    join public.profiles pr on pr.id = u.user_id
    left join public.lesson_assignments la on u.kind='lesson_assignment' and la.id = u.target_id
    left join public.challenges ch on u.kind='challenge' and ch.id = u.target_id
  ), '[]'::jsonb);
end $$;

revoke all on function public.attempt_allowance(text,uuid,uuid) from public, anon;
revoke all on function public.trg_enforce_lesson_assignment_attempt_limit() from public, anon;
revoke all on function public.trg_enforce_challenge_attempt_limit() from public, anon;
revoke all on function public.get_attempt_status(text,uuid) from public, anon;
revoke all on function public.request_attempt_unlock(text,uuid,text) from public, anon;
revoke all on function public.admin_decide_attempt_unlock(uuid,boolean) from public, anon;
revoke all on function public.admin_list_attempt_unlocks() from public, anon;
grant execute on function public.get_attempt_status(text,uuid) to authenticated;
grant execute on function public.request_attempt_unlock(text,uuid,text) to authenticated;
grant execute on function public.admin_decide_attempt_unlock(uuid,boolean) to authenticated;
grant execute on function public.admin_list_attempt_unlocks() to authenticated;

-- Challenge rejection: actionable feedback required (rubric scores already required).
CREATE OR REPLACE FUNCTION public.review_submission(p_submission_id uuid, p_status text, p_rubric_scores jsonb, p_rubric_total integer, p_rubric_max integer, p_feedback text)
 RETURNS submissions
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
declare
  v_sub public.submissions;
  v_challenge public.challenges;
  v_crit jsonb;
  v_crit_id text;
  v_crit_max integer;
  v_crit_raw text;
  v_crit_score integer;
  v_calc_total integer := 0;
  v_calc_max integer := 0;
  v_clean_scores jsonb := '{}'::jsonb;
  v_clean_feedback text := trim(coalesce(p_feedback, ''));
  v_target_course_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Administrator access required';
  end if;

  if p_status not in ('approved', 'needs_revision') then
    raise exception 'Invalid status';
  end if;

  if p_status = 'needs_revision' and length(v_clean_feedback) < 10 then
    raise exception 'Actionable revision feedback (at least 10 characters) is required when requesting revision';
  elsif length(v_clean_feedback) = 0 then
    raise exception 'Reviewer feedback is required';
  end if;

  if p_rubric_scores is not null and jsonb_typeof(p_rubric_scores) <> 'object' then
    raise exception 'Rubric scores payload must be a JSON object';
  end if;

  select * into v_sub from public.submissions where id = p_submission_id;
  if not found then
    raise exception 'Submission not found';
  end if;

  if v_sub.user_id = auth.uid() then
    raise exception 'Reviewers cannot approve or evaluate their own submissions';
  end if;

  select * into v_challenge from public.challenges where id = v_sub.challenge_id;
  if found and jsonb_typeof(v_challenge.rubric) = 'array' and jsonb_array_length(v_challenge.rubric) > 0 then
    if p_rubric_scores is null then
      raise exception 'Rubric scores are required for rubric-evaluated challenges';
    end if;
    for v_crit in select value from jsonb_array_elements(v_challenge.rubric) loop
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
    v_calc_total := greatest(0, coalesce(p_rubric_total, 0));
    v_calc_max := greatest(1, coalesce(p_rubric_max, v_challenge.max_score, 20));
    if v_calc_total > v_calc_max then
      raise exception 'Rubric total cannot exceed maximum score';
    end if;
    v_clean_scores := coalesce(p_rubric_scores, '{}'::jsonb);
  end if;

  if p_status = 'approved' and v_calc_total < coalesce(v_challenge.passing_score, 0) then
    raise exception 'Approved submissions must meet or exceed the passing score (%)', coalesce(v_challenge.passing_score, 0);
  end if;

  update public.submissions
  set status = p_status,
      rubric_scores = v_clean_scores,
      rubric_total = v_calc_total,
      rubric_max = v_calc_max,
      feedback = v_clean_feedback,
      reviewed_by = auth.uid(),
      reviewed_at = now()
  where id = p_submission_id
  returning * into v_sub;

  v_target_course_id := coalesce(v_challenge.course_id, v_sub.course_id);
  if v_target_course_id is not null then
    perform public.evaluate_course_and_skill_progression(v_sub.user_id, v_target_course_id);
  end if;
  if v_challenge.skill_id is not null then
    perform public.recompute_user_skill_level(v_sub.user_id, v_challenge.skill_id);
  end if;

  return v_sub;
end;
$function$

;

-- Admin assignment queue: pending first, oldest first.
CREATE OR REPLACE FUNCTION public.admin_list_lesson_assignment_submissions(p_filters jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
declare
  v_course_id uuid := nullif(trim(coalesce(p_filters ->> 'courseId', '')), '')::uuid;
  v_phase_id uuid := nullif(trim(coalesce(p_filters ->> 'phaseId', '')), '')::uuid;
  v_lesson_id uuid := nullif(trim(coalesce(p_filters ->> 'lessonId', '')), '')::uuid;
  v_assignment_id uuid := nullif(trim(coalesce(p_filters ->> 'assignmentId', '')), '')::uuid;
  v_status text := nullif(trim(coalesce(p_filters ->> 'status', '')), '');
  v_search text := lower(trim(coalesce(p_filters ->> 'search', '')));
  v_date_from timestamptz := nullif(trim(coalesce(p_filters ->> 'dateFrom', '')), '')::timestamptz;
  v_date_to timestamptz := nullif(trim(coalesce(p_filters ->> 'dateTo', '')), '')::timestamptz;
  v_page integer := greatest(1, coalesce(nullif(trim(coalesce(p_filters ->> 'page', '')), '')::integer, 1));
  v_page_size integer := least(100, greatest(1, coalesce(nullif(trim(coalesce(p_filters ->> 'pageSize', '')), '')::integer, 20)));
  v_offset integer := (v_page - 1) * v_page_size;
  v_total integer := 0;
  v_items jsonb := '[]'::jsonb;
begin
  if not public.is_admin() then
    raise exception 'Administrator access required';
  end if;

  with filtered as (
    select
      s.*,
      a.title as current_assignment_title,
      a.required as assignment_required,
      l.title as lesson_title,
      l.position as lesson_position,
      ph.id as phase_id,
      ph.title as phase_title,
      ph.position as phase_position,
      c.title as course_title,
      c.slug as course_slug,
      pr.full_name as learner_name,
      pr.email as learner_email,
      rv.full_name as reviewer_name
    from public.lesson_assignment_submissions s
    join public.lesson_assignments a on a.id = s.assignment_id
    join public.lessons l on l.id = s.lesson_id
    join public.phases ph on ph.id = l.phase_id
    join public.courses c on c.id = ph.course_id
    join public.profiles pr on pr.id = s.user_id
    left join public.profiles rv on rv.id = s.reviewed_by
    where s.status <> 'draft'
      and (v_course_id is null or c.id = v_course_id)
      and (v_phase_id is null or ph.id = v_phase_id)
      and (v_lesson_id is null or l.id = v_lesson_id)
      and (v_assignment_id is null or a.id = v_assignment_id)
      and (v_status is null or s.status = v_status)
      and (
        v_search = ''
        or lower(coalesce(pr.full_name, '')) like '%' || v_search || '%'
        or lower(coalesce(pr.email, '')) like '%' || v_search || '%'
        or lower(coalesce(a.title, '')) like '%' || v_search || '%'
        or lower(coalesce(l.title, '')) like '%' || v_search || '%'
      )
      and (v_date_from is null or s.submitted_at >= v_date_from)
      and (v_date_to is null or s.submitted_at <= v_date_to)
  ),
  counted as (
    select count(*)::integer as total_cnt from filtered
  ),
  paged as (
    select *
    from filtered
    order by
      case when status = 'submitted' then 0 when status = 'needs_revision' then 1 else 2 end asc,
      submitted_at asc nulls last,
      created_at asc
    limit v_page_size offset v_offset
  )
  select
    coalesce((select total_cnt from counted), 0),
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', p.id,
            'assignmentId', p.assignment_id,
            'assignmentTitle', coalesce(nullif(p.assignment_snapshot ->> 'title', ''), p.current_assignment_title),
            'assignmentRequired', coalesce((p.assignment_snapshot ->> 'required')::boolean, p.assignment_required),
            'userId', p.user_id,
            'learnerName', coalesce(nullif(p.learner_name, ''), p.learner_email, 'Learner'),
            'learnerEmail', coalesce(p.learner_email, ''),
            'courseId', p.course_id,
            'courseTitle', p.course_title,
            'courseSlug', p.course_slug,
            'phaseId', p.phase_id,
            'phaseTitle', p.phase_title,
            'phasePosition', p.phase_position,
            'lessonId', p.lesson_id,
            'lessonTitle', p.lesson_title,
            'lessonPosition', p.lesson_position,
            'versionNumber', p.version_number,
            'status', p.status,
            'responseText', p.response_text,
            'externalLinks', p.external_links,
            'explanation', p.explanation,
            'assignmentSnapshot', p.assignment_snapshot,
            'rubricScores', p.rubric_scores,
            'scoreTotal', p.score_total,
            'scoreMax', p.score_max,
            'feedback', p.feedback,
            'reviewedBy', p.reviewed_by,
            'reviewerName', p.reviewer_name,
            'reviewedAt', p.reviewed_at,
            'decisionAt', p.decision_at,
            'submittedAt', p.submitted_at,
            'createdAt', p.created_at,
            'files', coalesce(
              (
                select jsonb_agg(
                  jsonb_build_object(
                    'id', f.id,
                    'submissionId', f.submission_id,
                    'storageBucket', f.storage_bucket,
                    'storagePath', f.storage_path,
                    'originalFilename', f.original_filename,
                    'safeFilename', f.safe_filename,
                    'detectedMimeType', f.detected_mime_type,
                    'fileSizeBytes', f.file_size_bytes,
                    'checksum', f.checksum,
                    'uploadedAt', f.uploaded_at
                  ) order by f.uploaded_at asc
                )
                from public.lesson_assignment_submission_files f
                where f.submission_id = p.id
              ),
              '[]'::jsonb
            )
          )
        )
        from paged p
      ),
      '[]'::jsonb
    )
  into v_total, v_items;

  return jsonb_build_object(
    'items', v_items,
    'totalCount', v_total,
    'page', v_page,
    'pageSize', v_page_size
  );
end;
$function$;
