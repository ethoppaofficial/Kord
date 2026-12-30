-- Supabase migration (applied in filename order; do not edit after applying): 20261223000023_sec03_content_gating_backfill.sql.
-- Full documentation: docs/codebase/04-DATABASE-SUPABASE.md
-- SEC-03 content gating backfill (audit fix, 2026-12-23)
--
-- The enrollment + progression gating below has been live since the
-- 2026-12-22 security remediation (applied directly to the database),
-- but was never captured in repo migrations: rebuilding from
-- supabase/migrations alone would silently restore the broad
-- published-read policies from 20261207000017 and expose gated lesson,
-- quiz, challenge, activity, question, resource and assignment rows.
--
-- This migration is the verbatim live definition set (exported
-- 2026-12-23 via pg_get_functiondef / pg_policies) written idempotently:
-- applying it to the live database is a no-op in substance, and
-- applying it after 20261207000017 on a fresh database reproduces the
-- live gated state. It does not change learner state or delete data.
--
-- Note: course_content_counts returns counts only (no content) and is
-- executable by anon/authenticated live, so the catalogue can show
-- locked-item denominators before sign-in; that grant is preserved.

-- skills.is_catalogue_active / retired_at are also live-only (added by
-- the flagship restructure proposal applied directly to the database,
-- never captured in a migration) and can_read_skill_content depends on
-- is_catalogue_active. Add them idempotently; backfill only when the
-- column is newly created so re-applying never rewrites live values.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'skills'
      and column_name = 'is_catalogue_active'
  ) then
    alter table public.skills
      add column is_catalogue_active boolean not null default true;
    update public.skills
    set is_catalogue_active = false
    where publication_status = 'archived';
  end if;
end;
$$;
alter table public.skills add column if not exists retired_at timestamptz;
create index if not exists idx_skills_catalogue_active
  on public.skills (is_catalogue_active, publication_status);

-- can_read_course(p_course_id uuid)
CREATE OR REPLACE FUNCTION public.can_read_course(p_course_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.is_admin() or (
    public.is_active_learner() and exists (
      select 1
      from public.courses c
      join public.course_enrollments ce
        on ce.course_id = c.id
       and ce.user_id = (select auth.uid())
       and ce.status in ('active', 'completed')
      where c.id = p_course_id
        and c.publication_status = 'published'
    )
  );
$function$;
revoke all on function public.can_read_course(uuid) from public, anon;
grant execute on function public.can_read_course(uuid) to authenticated;

-- can_read_skill_content(p_skill_id uuid)
CREATE OR REPLACE FUNCTION public.can_read_skill_content(p_skill_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.is_admin() or (
    public.is_active_learner() and exists (
      select 1
      from public.skills s
      where s.id = p_skill_id
        and s.publication_status = 'published'
        and s.is_catalogue_active = true
        and (
          exists (
            select 1 from public.enrollments e
            where e.skill_id = s.id
              and e.user_id = (select auth.uid())
              and e.status in ('active', 'completed')
          )
          or exists (
            select 1
            from public.course_enrollments ce
            join public.course_skills cs on cs.course_id = ce.course_id
            join public.courses c on c.id = ce.course_id
            where cs.skill_id = s.id
              and c.publication_status = 'published'
              and ce.user_id = (select auth.uid())
              and ce.status in ('active', 'completed')
          )
        )
    )
  );
$function$;
revoke all on function public.can_read_skill_content(uuid) from public, anon;
grant execute on function public.can_read_skill_content(uuid) to authenticated;

-- can_read_lesson(p_lesson_id uuid)
CREATE OR REPLACE FUNCTION public.can_read_lesson(p_lesson_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.is_admin() or (
    public.is_active_learner() and exists (
      select 1
      from public.lessons l
      join public.phases p on p.id = l.phase_id
      join public.courses c on c.id = p.course_id
      join public.course_enrollments ce
        on ce.course_id = c.id
       and ce.user_id = (select auth.uid())
       and ce.status in ('active', 'completed')
      where l.id = p_lesson_id
        and l.publication_status = 'published'
        and p.publication_status = 'published'
        and c.publication_status = 'published'
        and not exists (
          select 1
          from public.lessons pl
          join public.phases pp on pp.id = pl.phase_id
          join public.lesson_assignments a on a.lesson_id = pl.id
          where pp.course_id = c.id
            and pp.publication_status = 'published'
            and pl.publication_status = 'published'
            and (pp.position, pp.id, pl.position, pl.id)
              < (p.position, p.id, l.position, l.id)
            and a.publication_status = 'published'
            and a.required = true
            and not exists (
              select 1
              from public.lesson_assignment_submissions s
              where s.assignment_id = a.id
                and s.user_id = ce.user_id
                and s.status = 'approved'
            )
            and not (
              ce.completion_state in ('completed', 'completed_verified')
              and ce.completed_at is not null
              and ce.completed_at < a.created_at
            )
        )
    )
  );
$function$;
revoke all on function public.can_read_lesson(uuid) from public, anon;
grant execute on function public.can_read_lesson(uuid) to authenticated;

-- can_read_phase(p_phase_id uuid)
CREATE OR REPLACE FUNCTION public.can_read_phase(p_phase_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.is_admin() or (
    public.is_active_learner() and exists (
      select 1
      from public.phases p
      join public.courses c on c.id = p.course_id
      join public.course_enrollments ce
        on ce.course_id = c.id
       and ce.user_id = (select auth.uid())
       and ce.status in ('active', 'completed')
      where p.id = p_phase_id
        and p.publication_status = 'published'
        and c.publication_status = 'published'
        and not exists (
          select 1
          from public.lessons pl
          join public.phases pp on pp.id = pl.phase_id
          join public.lesson_assignments a on a.lesson_id = pl.id
          where pp.course_id = c.id
            and pp.publication_status = 'published'
            and pl.publication_status = 'published'
            and (pp.position, pp.id) < (p.position, p.id)
            and a.publication_status = 'published'
            and a.required = true
            and not exists (
              select 1
              from public.lesson_assignment_submissions s
              where s.assignment_id = a.id
                and s.user_id = ce.user_id
                and s.status = 'approved'
            )
            and not (
              ce.completion_state in ('completed', 'completed_verified')
              and ce.completed_at is not null
              and ce.completed_at < a.created_at
            )
        )
    )
  );
$function$;
revoke all on function public.can_read_phase(uuid) from public, anon;
grant execute on function public.can_read_phase(uuid) to authenticated;

-- can_read_course_exam(p_course_id uuid)
CREATE OR REPLACE FUNCTION public.can_read_course_exam(p_course_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.is_admin() or (
    public.is_active_learner() and exists (
      select 1
      from public.courses c
      join public.course_enrollments ce
        on ce.course_id = c.id
       and ce.user_id = (select auth.uid())
       and ce.status in ('active', 'completed')
      where c.id = p_course_id
        and c.publication_status = 'published'
        and not exists (
          select 1
          from public.lessons pl
          join public.phases pp on pp.id = pl.phase_id
          join public.lesson_assignments a on a.lesson_id = pl.id
          where pp.course_id = c.id
            and pp.publication_status = 'published'
            and pl.publication_status = 'published'
            and a.publication_status = 'published'
            and a.required = true
            and not exists (
              select 1
              from public.lesson_assignment_submissions s
              where s.assignment_id = a.id
                and s.user_id = ce.user_id
                and s.status = 'approved'
            )
            and not (
              ce.completion_state in ('completed', 'completed_verified')
              and ce.completed_at is not null
              and ce.completed_at < a.created_at
            )
        )
    )
  );
$function$;
revoke all on function public.can_read_course_exam(uuid) from public, anon;
grant execute on function public.can_read_course_exam(uuid) to authenticated;

-- can_read_quiz(p_quiz_id uuid)
CREATE OR REPLACE FUNCTION public.can_read_quiz(p_quiz_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.is_admin() or (
    public.is_active_learner() and exists (
      select 1
      from public.quizzes q
      where q.id = p_quiz_id
        and q.publication_status = 'published'
        and case
          when q.quiz_type = 'course_exam' then
            q.course_id is not null
            and public.can_read_course_exam(q.course_id)
          when q.lesson_id is not null then
            public.can_read_lesson(q.lesson_id)
            and (q.course_id is null or exists (
              select 1
              from public.lessons l
              join public.phases p on p.id = l.phase_id
              where l.id = q.lesson_id and p.course_id = q.course_id
            ))
          when q.phase_id is not null then
            public.can_read_phase(q.phase_id)
            and (q.course_id is null or exists (
              select 1 from public.phases p
              where p.id = q.phase_id and p.course_id = q.course_id
            ))
          when q.course_id is not null then
            public.can_read_course_exam(q.course_id)
          else
            public.can_read_skill_content(q.skill_id)
        end
    )
  );
$function$;
revoke all on function public.can_read_quiz(uuid) from public, anon;
grant execute on function public.can_read_quiz(uuid) to authenticated;

-- can_read_challenge(p_challenge_id uuid)
CREATE OR REPLACE FUNCTION public.can_read_challenge(p_challenge_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.is_admin() or (
    public.is_active_learner() and exists (
      select 1
      from public.challenges ch
      where ch.id = p_challenge_id
        and ch.publication_status = 'published'
        and case
          when ch.phase_id is not null then
            public.can_read_phase(ch.phase_id)
            and (ch.course_id is null or exists (
              select 1 from public.phases p
              where p.id = ch.phase_id and p.course_id = ch.course_id
            ))
          when ch.course_id is not null then
            public.can_read_course_exam(ch.course_id)
          else
            public.can_read_skill_content(ch.skill_id)
        end
    )
  );
$function$;
revoke all on function public.can_read_challenge(uuid) from public, anon;
grant execute on function public.can_read_challenge(uuid) to authenticated;

-- can_read_activity(p_activity_id uuid)
CREATE OR REPLACE FUNCTION public.can_read_activity(p_activity_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select public.is_admin() or (
    public.is_active_learner() and exists (
      select 1
      from public.activities a
      join public.phases p on p.id = a.phase_id
      join public.courses c on c.id = p.course_id
      where a.id = p_activity_id
        and p.publication_status = 'published'
        and c.publication_status = 'published'
        and case
          when a.lesson_id is not null then
            exists (
              select 1 from public.lessons l
              where l.id = a.lesson_id and l.phase_id = a.phase_id
            )
            and public.can_read_lesson(a.lesson_id)
          else
            public.can_read_phase(a.phase_id)
        end
    )
  );
$function$;
revoke all on function public.can_read_activity(uuid) from public, anon;
grant execute on function public.can_read_activity(uuid) to authenticated;

-- own_lesson_history(p_lesson_id uuid)
CREATE OR REPLACE FUNCTION public.own_lesson_history(p_lesson_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
      select 1 from public.lesson_assignment_submissions s
      where s.lesson_id = p_lesson_id
        and s.user_id = (select auth.uid())
    )
    or exists (
      select 1 from public.lesson_progress lp
      where lp.lesson_id = p_lesson_id
        and lp.user_id = (select auth.uid())
    )
    or exists (
      select 1
      from public.lessons l
      join public.phases p on p.id = l.phase_id
      join public.courses c on c.id = p.course_id
      join public.course_enrollments ce
        on ce.course_id = c.id
       and ce.user_id = (select auth.uid())
      where l.id = p_lesson_id
        and c.publication_status = 'archived'
    );
$function$;
revoke all on function public.own_lesson_history(uuid) from public, anon;
grant execute on function public.own_lesson_history(uuid) to authenticated;

-- own_quiz_history(p_quiz_id uuid)
CREATE OR REPLACE FUNCTION public.own_quiz_history(p_quiz_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
      select 1 from public.quiz_attempts qa
      where qa.quiz_id = p_quiz_id
        and qa.user_id = (select auth.uid())
    )
    or exists (
      select 1 from public.quiz_sessions qs
      where qs.quiz_id = p_quiz_id
        and qs.user_id = (select auth.uid())
    )
    or exists (
      select 1
      from public.quizzes q
      join public.courses c on c.id = q.course_id
      join public.course_enrollments ce
        on ce.course_id = c.id
       and ce.user_id = (select auth.uid())
      where q.id = p_quiz_id
        and c.publication_status = 'archived'
    );
$function$;
revoke all on function public.own_quiz_history(uuid) from public, anon;
grant execute on function public.own_quiz_history(uuid) to authenticated;

-- own_challenge_history(p_challenge_id uuid)
CREATE OR REPLACE FUNCTION public.own_challenge_history(p_challenge_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
      select 1 from public.submissions s
      where s.challenge_id = p_challenge_id
        and s.user_id = (select auth.uid())
    )
    or exists (
      select 1
      from public.challenges ch
      join public.courses c on c.id = ch.course_id
      join public.course_enrollments ce
        on ce.course_id = c.id
       and ce.user_id = (select auth.uid())
      where ch.id = p_challenge_id
        and c.publication_status = 'archived'
    );
$function$;
revoke all on function public.own_challenge_history(uuid) from public, anon;
grant execute on function public.own_challenge_history(uuid) to authenticated;

-- own_activity_history(p_activity_id uuid)
CREATE OR REPLACE FUNCTION public.own_activity_history(p_activity_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
      select 1 from public.activity_progress ap
      where ap.activity_id = p_activity_id
        and ap.user_id = (select auth.uid())
    )
    or exists (
      select 1
      from public.activities a
      join public.phases p on p.id = a.phase_id
      join public.courses c on c.id = p.course_id
      join public.course_enrollments ce
        on ce.course_id = c.id
       and ce.user_id = (select auth.uid())
      where a.id = p_activity_id
        and c.publication_status = 'archived'
    );
$function$;
revoke all on function public.own_activity_history(uuid) from public, anon;
grant execute on function public.own_activity_history(uuid) to authenticated;

-- course_content_counts(p_course_id uuid)
CREATE OR REPLACE FUNCTION public.course_content_counts(p_course_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case
    when not exists (
      select 1 from public.courses c
      where c.id = p_course_id and c.publication_status = 'published'
    ) then jsonb_build_object(
      'course_id', p_course_id,
      'phases', 0, 'lessons', 0, 'assignments', 0,
      'quizzes', 0, 'challenges', 0, 'activities', 0,
      'per_phase', '[]'::jsonb
    )
    else jsonb_build_object(
      'course_id', p_course_id,
      'phases', (
        select count(*) from public.phases p
        where p.course_id = p_course_id and p.publication_status = 'published'
      ),
      'lessons', (
        select count(*) from public.lessons l
        join public.phases p on p.id = l.phase_id
        where p.course_id = p_course_id
          and p.publication_status = 'published'
          and l.publication_status = 'published'
      ),
      'assignments', (
        select count(*) from public.lesson_assignments a
        join public.lessons l on l.id = a.lesson_id
        join public.phases p on p.id = l.phase_id
        where p.course_id = p_course_id
          and p.publication_status = 'published'
          and l.publication_status = 'published'
          and a.publication_status = 'published'
      ),
      'quizzes', (
        select count(*) from public.quizzes q
        where q.course_id = p_course_id
          and q.publication_status = 'published'
          and (q.phase_id is null or exists (
            select 1 from public.phases p
            where p.id = q.phase_id and p.course_id = p_course_id
              and p.publication_status = 'published'
          ))
          and (q.lesson_id is null or exists (
            select 1 from public.lessons l
            join public.phases p on p.id = l.phase_id
            where l.id = q.lesson_id and p.course_id = p_course_id
              and p.publication_status = 'published'
              and l.publication_status = 'published'
          ))
      ),
      'challenges', (
        select count(*) from public.challenges ch
        where ch.course_id = p_course_id
          and ch.publication_status = 'published'
          and (ch.phase_id is null or exists (
            select 1 from public.phases p
            where p.id = ch.phase_id and p.course_id = p_course_id
              and p.publication_status = 'published'
          ))
      ),
      'activities', (
        select count(*) from public.activities a
        join public.phases p on p.id = a.phase_id
        where p.course_id = p_course_id
          and p.publication_status = 'published'
          and (a.lesson_id is null or exists (
            select 1 from public.lessons l
            where l.id = a.lesson_id and l.phase_id = a.phase_id
              and l.publication_status = 'published'
          ))
      ),
      'per_phase', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'phase_id', p.id,
            'lesson_count', (
              select count(*) from public.lessons l
              where l.phase_id = p.id and l.publication_status = 'published'
            )
          ) order by p.position, p.id
        )
        from public.phases p
        where p.course_id = p_course_id and p.publication_status = 'published'
      ), '[]'::jsonb)
    )
  end;
$function$;
revoke all on function public.course_content_counts(uuid) from public, anon;
grant execute on function public.course_content_counts(uuid) to anon, authenticated;

-- Replace the broad published-read policies with the gated ones.
-- (Policy names dropped here are the pre-SEC-03 repo names; on the live
-- database they are already gone, so the drops are no-ops there.)
drop policy if exists "catalog_read_lessons" on public.lessons;
drop policy if exists "catalog_read_lessons_anon" on public.lessons;
drop policy if exists "catalog_read_quizzes" on public.quizzes;
drop policy if exists "catalog_read_challenges" on public.challenges;
drop policy if exists "catalog_read_activities" on public.activities;
drop policy if exists "catalog_read_lesson_resources" on public.lesson_resources;
drop policy if exists "questions_read_authenticated" on public.questions;
drop policy if exists "lesson_assignments_select" on public.lesson_assignments;

-- Gated content is authenticated-only at the grant level too.
revoke select on public.lessons from anon;
revoke select on public.quizzes from anon;
revoke select on public.challenges from anon;
revoke select on public.activities from anon;
revoke select on public.lesson_resources from anon;
revoke select on public.lesson_assignments from anon;
grant select on public.lessons to authenticated;
grant select on public.quizzes to authenticated;
grant select on public.challenges to authenticated;
grant select on public.activities to authenticated;
grant select on public.lesson_resources to authenticated;
grant select on public.lesson_assignments to authenticated;

drop policy if exists "gated_read_activities" on public.activities;
create policy "gated_read_activities" on public.activities
  for select to authenticated
  using ((can_read_activity(id) OR own_activity_history(id)));

drop policy if exists "gated_read_challenges" on public.challenges;
create policy "gated_read_challenges" on public.challenges
  for select to authenticated
  using ((can_read_challenge(id) OR own_challenge_history(id)));

drop policy if exists "gated_read_lesson_assignments" on public.lesson_assignments;
create policy "gated_read_lesson_assignments" on public.lesson_assignments
  for select to authenticated
  using ((is_admin() OR ((publication_status = 'published'::text) AND (can_read_lesson(lesson_id) OR own_lesson_history(lesson_id))) OR (EXISTS ( SELECT 1
   FROM lesson_assignment_submissions s
  WHERE ((s.assignment_id = lesson_assignments.id) AND (s.user_id = ( SELECT auth.uid() AS uid)))))));

drop policy if exists "gated_read_lesson_resources" on public.lesson_resources;
create policy "gated_read_lesson_resources" on public.lesson_resources
  for select to authenticated
  using ((can_read_lesson(lesson_id) OR own_lesson_history(lesson_id)));

drop policy if exists "gated_read_lessons" on public.lessons;
create policy "gated_read_lessons" on public.lessons
  for select to authenticated
  using ((can_read_lesson(id) OR own_lesson_history(id)));

drop policy if exists "gated_read_questions" on public.questions;
create policy "gated_read_questions" on public.questions
  for select to authenticated
  using (((publication_status = 'published'::text) AND (can_read_quiz(quiz_id) OR own_quiz_history(quiz_id))));

drop policy if exists "gated_read_quizzes" on public.quizzes;
create policy "gated_read_quizzes" on public.quizzes
  for select to authenticated
  using ((can_read_quiz(id) OR own_quiz_history(id)));

