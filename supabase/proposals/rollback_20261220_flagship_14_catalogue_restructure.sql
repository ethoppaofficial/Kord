-- Supabase proposal package (not an applied migration): rollback_20261220_flagship_14_catalogue_restructure.sql.
-- Full documentation: docs/codebase/04-DATABASE-SUPABASE.md
-- =============================================================================
-- LOGICAL ROLLBACK — DO NOT RUN ON PRODUCTION WITHOUT EXPLICIT APPROVAL
-- File: supabase/proposals/rollback_20261220_flagship_14_catalogue_restructure.sql
--
-- Reverts 20261220_flagship_14_catalogue_restructure.sql non-destructively
-- using the snapshots captured in catalogue_restructure_backup.*.
--
-- Guarantees:
--   - Zero deletions of learner records, skills, courses, phases, or lessons.
--   - Retains catalogue_restructure_backup.* for auditability.
--   - Safe to run inside a single transaction.
-- =============================================================================

begin;

-- 1. Restore pre-restructure skills metadata and activate all rows
update public.skills s
set publication_status = b.publication_status,
    roadmap_status = b.roadmap_status,
    supported_by_course_slug = b.supported_by_course_slug,
    is_catalogue_active = true,
    retired_at = null
from catalogue_restructure_backup.skills_before b
where s.id = b.id;

-- 2. Restore pre-restructure courses (skill_id + publication_status)
update public.courses c
set skill_id = b.skill_id,
    publication_status = b.publication_status,
    updated_at = now()
from catalogue_restructure_backup.courses_before b
where c.id = b.id;

-- 3. Restore course_skills primary flags without deleting rows
update public.course_skills cs
set is_primary = b.is_primary
from catalogue_restructure_backup.course_skills_before b
where cs.course_id = b.course_id
  and cs.skill_id = b.skill_id;

-- 3b. Restore child publication_status on phases, lessons, quizzes, questions, challenges
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'catalogue_restructure_backup' and table_name = 'phases_before') then
    update public.phases p
    set publication_status = b.publication_status
    from catalogue_restructure_backup.phases_before b
    where p.id = b.id
      and p.publication_status is distinct from b.publication_status;
  end if;

  if exists (select 1 from information_schema.tables where table_schema = 'catalogue_restructure_backup' and table_name = 'lessons_before') then
    update public.lessons l
    set publication_status = b.publication_status
    from catalogue_restructure_backup.lessons_before b
    where l.id = b.id
      and l.publication_status is distinct from b.publication_status;
  end if;

  if exists (select 1 from information_schema.tables where table_schema = 'catalogue_restructure_backup' and table_name = 'quizzes_before') then
    update public.quizzes q
    set publication_status = b.publication_status
    from catalogue_restructure_backup.quizzes_before b
    where q.id = b.id
      and q.publication_status is distinct from b.publication_status;
  end if;

  if exists (select 1 from information_schema.tables where table_schema = 'catalogue_restructure_backup' and table_name = 'questions_before') then
    update public.questions qq
    set publication_status = b.publication_status
    from catalogue_restructure_backup.questions_before b
    where qq.id = b.id
      and qq.publication_status is distinct from b.publication_status;
  end if;

  if exists (select 1 from information_schema.tables where table_schema = 'catalogue_restructure_backup' and table_name = 'challenges_before')
     and exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'challenges' and column_name = 'publication_status')
     and exists (select 1 from information_schema.columns where table_schema = 'catalogue_restructure_backup' and table_name = 'challenges_before' and column_name = 'publication_status') then
    execute $ch_rb$
      update public.challenges ch
      set publication_status = b.publication_status
      from catalogue_restructure_backup.challenges_before b
      where ch.id = b.id
        and ch.publication_status is distinct from b.publication_status
    $ch_rb$;
  end if;
end $$;

-- Restore only if web-development was newly added to frontend-development-foundations
-- by marking it secondary instead of deleting (safe, zero deletes).
update public.course_skills cs
set is_primary = false
where cs.course_id in (select id from public.courses where slug = 'frontend-development-foundations')
  and not exists (
    select 1 from catalogue_restructure_backup.course_skills_before b
    where b.course_id = cs.course_id and b.skill_id = cs.skill_id
  );

-- 4. Restore 000015-era catalog RLS policies
drop policy if exists "catalog_read_skills_anon" on public.skills;
drop policy if exists "catalog_read_skills" on public.skills;
create policy "catalog_read_skills" on public.skills
  for select to anon, authenticated
  using (publication_status = 'published');

drop policy if exists "catalog_read_courses_anon" on public.courses;
drop policy if exists "catalog_read_courses" on public.courses;
create policy "catalog_read_courses" on public.courses
  for select to anon, authenticated
  using (publication_status = 'published');

drop policy if exists "catalog_read_phases_anon" on public.phases;
drop policy if exists "catalog_read_phases" on public.phases;
create policy "catalog_read_phases" on public.phases
  for select to anon, authenticated
  using (
    publication_status = 'published'
    and exists (
      select 1 from public.courses c
      where c.id = phases.course_id and c.publication_status = 'published'
    )
  );

drop policy if exists "catalog_read_lessons_anon" on public.lessons;
drop policy if exists "catalog_read_lessons" on public.lessons;
create policy "catalog_read_lessons" on public.lessons
  for select to anon, authenticated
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

drop policy if exists "catalog_read_challenges" on public.challenges;
create policy "catalog_read_challenges" on public.challenges
  for select to authenticated
  using (
    public.is_admin()
    or (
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
  );

-- 5. Restore 000015 declare_user_skill()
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
  if not found or v_skill.publication_status <> 'published' then
    raise exception 'Published skill not found';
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

commit;

