-- Supabase proposal package (not an applied migration): restore_20261220_flagship_14_orphan_cleanup.sql.
-- Full documentation: docs/codebase/04-DATABASE-SUPABASE.md
-- =============================================================================
-- RECOVERY / RESTORE FOR OPTION A ORPHAN-ONLY CLEANUP (Hardened H.2)
-- File: supabase/proposals/restore_20261220_flagship_14_orphan_cleanup.sql
--
-- Re-inserts every row removed by 20261220_flagship_14_orphan_cleanup.sql
-- from catalogue_restructure_backup.*_pre_cleanup snapshots in top-down FK
-- order using EXPLICIT column lists (zero fragile SELECT * assumptions).
--
-- Includes:
--   - content_imports restore (with circular snapshot_version_id restored
--     after course_versions is inserted).
--   - Revert of re-pointed skill_id columns on phases, quizzes, challenges.
--   - Post-restore row-count assertions (auto-rollback on mismatch).
--
-- Note: This restores the pre-cleanup (post-Step-1) state where retired skills
-- remain is_catalogue_active = false and archived courses remain 'archived'.
-- To revert Step 1 as well, ALSO run:
--   supabase/proposals/rollback_20261220_flagship_14_catalogue_restructure.sql
-- =============================================================================

begin;

-- 1. Skills (explicit 000015 + additive retirement columns)
insert into public.skills (
  id, category_id, slug, title, category, level, summary,
  competency_expectations, prerequisites, supported_by_course_slug,
  roadmap_status, publication_status, est_hours, outcomes, created_at,
  is_catalogue_active, retired_at
)
select
  id, category_id, slug, title, category, level, summary,
  competency_expectations, prerequisites, supported_by_course_slug,
  roadmap_status, publication_status, est_hours, outcomes, created_at,
  is_catalogue_active, retired_at
from catalogue_restructure_backup.skills_pre_cleanup
on conflict (id) do nothing;

-- 2. Courses
insert into public.courses (
  id, skill_id, slug, title, description, target_audience, outcomes,
  difficulty, estimated_duration_weeks, recommended_weekly_hours,
  recommended_schedule, prerequisites, thumbnail_url, author_name,
  completion_rules, publication_status, version, position, created_at, updated_at
)
select
  id, skill_id, slug, title, description, target_audience, outcomes,
  difficulty, estimated_duration_weeks, recommended_weekly_hours,
  recommended_schedule, prerequisites, thumbnail_url, author_name,
  completion_rules, publication_status, version, position, created_at, updated_at
from catalogue_restructure_backup.courses_pre_cleanup
on conflict (id) do nothing;

-- 3. Course-skill links
insert into public.course_skills (course_id, skill_id, is_primary, created_at)
select course_id, skill_id, is_primary, created_at
from catalogue_restructure_backup.course_skills_pre_cleanup
on conflict (course_id, skill_id) do nothing;

-- 4. Phases
insert into public.phases (
  id, course_id, skill_id, position, title, summary, objectives,
  difficulty, est_hours, completion_requirements, publication_status
)
select
  id, course_id, skill_id, position, title, summary, objectives,
  difficulty, est_hours, completion_requirements, publication_status
from catalogue_restructure_backup.phases_pre_cleanup
on conflict (id) do nothing;

-- 5. Lessons
insert into public.lessons (
  id, phase_id, position, title, introduction, objectives, est_minutes,
  blocks, videos, summary, takeaways, further_reading, completion_criteria,
  publication_status, is_required, created_at
)
select
  id, phase_id, position, title, introduction, objectives, est_minutes,
  blocks, videos, summary, takeaways, further_reading, completion_criteria,
  publication_status, is_required, created_at
from catalogue_restructure_backup.lessons_pre_cleanup
on conflict (id) do nothing;

-- 6. Lesson resources
insert into public.lesson_resources (
  id, lesson_id, title, url, resource_type, position, created_at
)
select
  id, lesson_id, title, url, resource_type, position, created_at
from catalogue_restructure_backup.lesson_resources_pre_cleanup
on conflict (id) do nothing;

-- 7. Activities
insert into public.activities (
  id, phase_id, lesson_id, position, title, description, instructions,
  expected_output, est_minutes, is_required, resources
)
select
  id, phase_id, lesson_id, position, title, description, instructions,
  expected_output, est_minutes, is_required, resources
from catalogue_restructure_backup.activities_pre_cleanup
on conflict (id) do nothing;

-- 8. Quizzes
insert into public.quizzes (
  id, skill_id, course_id, phase_id, lesson_id, quiz_type, title, description,
  pass_percent, time_limit_minutes, max_attempts, shuffle_questions,
  requires_manual_review, question_count, seconds_per_question, publication_status
)
select
  id, skill_id, course_id, phase_id, lesson_id, quiz_type, title, description,
  pass_percent, time_limit_minutes, max_attempts, shuffle_questions,
  requires_manual_review, question_count, seconds_per_question, publication_status
from catalogue_restructure_backup.quizzes_pre_cleanup
on conflict (id) do nothing;

-- 9. Questions
insert into public.questions (
  id, quiz_id, position, question_type, difficulty, marks, prompt,
  context_text, options, correct_index, answer_config, explanation, publication_status
)
select
  id, quiz_id, position, question_type, difficulty, marks, prompt,
  context_text, options, correct_index, answer_config, explanation, publication_status
from catalogue_restructure_backup.questions_pre_cleanup
on conflict (id) do nothing;

-- 10. Challenges
insert into public.challenges (
  id, skill_id, course_id, phase_id, title, brief, instructions,
  expected_deliverables, submission_format, deliverable_hint, max_score,
  passing_score, deadline_days, allowed_evidence_types, allowed_mime_types,
  max_file_size_mb, is_required, rubric
)
select
  id, skill_id, course_id, phase_id, title, brief, instructions,
  expected_deliverables, submission_format, deliverable_hint, max_score,
  passing_score, deadline_days, allowed_evidence_types, allowed_mime_types,
  max_file_size_mb, is_required, rubric
from catalogue_restructure_backup.challenges_pre_cleanup
on conflict (id) do nothing;

-- 11. Content imports (phase 1: insert with null snapshot_version_id to break circular FK)
insert into public.content_imports (
  id, course_id, actor_id, actor_email, operation_type, package_version,
  status, processed_count, created_count, updated_count, unchanged_count,
  rejected_count, snapshot_version_id, idempotency_key, change_notes,
  error_summary, details, created_at
)
select
  id, course_id, actor_id, actor_email, operation_type, package_version,
  status, processed_count, created_count, updated_count, unchanged_count,
  rejected_count, null, idempotency_key, change_notes,
  error_summary, details, created_at
from catalogue_restructure_backup.content_imports_pre_cleanup
on conflict (id) do nothing;

-- 12. Course versions
insert into public.course_versions (
  id, course_id, version_number, change_notes, snapshot, created_by,
  created_at, snapshot_type, snapshot_data, source_import_id
)
select
  id, course_id, version_number, change_notes, snapshot, created_by,
  created_at, snapshot_type, snapshot_data, source_import_id
from catalogue_restructure_backup.course_versions_pre_cleanup
on conflict (id) do nothing;

-- 13. Restore circular content_imports.snapshot_version_id pointer
update public.content_imports ci
set snapshot_version_id = b.snapshot_version_id
from catalogue_restructure_backup.content_imports_pre_cleanup b
where ci.id = b.id
  and ci.snapshot_version_id is distinct from b.snapshot_version_id;

-- 14. Restore original skill_id pointers on retained flagship courses
update public.phases p set skill_id = b.skill_id
from catalogue_restructure_backup.phases_pre_cleanup b
where p.id = b.id and p.skill_id is distinct from b.skill_id;

update public.quizzes q set skill_id = b.skill_id
from catalogue_restructure_backup.quizzes_pre_cleanup b
where q.id = b.id and q.skill_id is distinct from b.skill_id;

update public.challenges ch set skill_id = b.skill_id
from catalogue_restructure_backup.challenges_pre_cleanup b
where ch.id = b.id and ch.skill_id is distinct from b.skill_id;

-- 15. Post-restore hard row-count assertions (auto-rollback if any table short)
do $$
declare
  v_pair record;
  v_live_cnt bigint;
  v_bak_cnt bigint;
begin
  for v_pair in
    select * from (values
      ('skills', 'skills_pre_cleanup'),
      ('courses', 'courses_pre_cleanup'),
      ('course_skills', 'course_skills_pre_cleanup'),
      ('phases', 'phases_pre_cleanup'),
      ('lessons', 'lessons_pre_cleanup'),
      ('lesson_resources', 'lesson_resources_pre_cleanup'),
      ('activities', 'activities_pre_cleanup'),
      ('quizzes', 'quizzes_pre_cleanup'),
      ('questions', 'questions_pre_cleanup'),
      ('challenges', 'challenges_pre_cleanup'),
      ('course_versions', 'course_versions_pre_cleanup'),
      ('content_imports', 'content_imports_pre_cleanup')
    ) as t(live_tbl, bak_tbl)
  loop
    execute format('select count(*) from public.%I', v_pair.live_tbl) into v_live_cnt;
    execute format('select count(*) from catalogue_restructure_backup.%I', v_pair.bak_tbl) into v_bak_cnt;
    if v_live_cnt < v_bak_cnt then
      raise exception 'RESTORE ABORT: public.% has % rows, expected at least % from backup.',
        v_pair.live_tbl, v_live_cnt, v_bak_cnt;
    end if;
  end loop;
end $$;

commit;
