-- Supabase proposal package (not an applied migration): rollback_20261221_pdf_92p_184l_curriculum_alignment.sql.
-- Full documentation: docs/codebase/04-DATABASE-SUPABASE.md
-- =============================================================================
-- NON-DESTRUCTIVE LOGICAL ROLLBACK: 20261221_pdf_92p_184l_curriculum_alignment
-- Restores pre-PDF courses.title, phases.title/summary, and lessons.title/objectives.
-- =============================================================================
begin;

do $$
begin
  if to_regclass('pdf_curriculum_backup.phases_before') is null then
    raise exception 'pdf_curriculum_backup.phases_before does not exist.';
  end if;
end $$;

update public.courses c
set title = b.title,
    publication_status = b.publication_status,
    updated_at = b.updated_at
from pdf_curriculum_backup.courses_before b
where c.id = b.id;

update public.phases p
set title = b.title,
    summary = b.summary,
    publication_status = b.publication_status
from pdf_curriculum_backup.phases_before b
where p.id = b.id;

update public.lessons l
set title = b.title,
    objectives = b.objectives,
    publication_status = b.publication_status
from pdf_curriculum_backup.lessons_before b
where l.id = b.id;

commit;
