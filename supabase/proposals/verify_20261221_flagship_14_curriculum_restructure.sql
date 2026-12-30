-- Supabase proposal package (not an applied migration): verify_20261221_flagship_14_curriculum_restructure.sql.
-- Full documentation: docs/codebase/04-DATABASE-SUPABASE.md
-- =============================================================================
-- READ-ONLY VERIFICATION: 20261221_flagship_14_curriculum_restructure.sql
-- Returns invariant checks comparing actual_value vs expected_value.
-- =============================================================================
with flagship_courses as (
  select id, slug, title from public.courses
  where slug in (
    'business-planning-operating-models',
    'communication-and-public-speaking',
    'creative-writing-foundations',
    'cv-interviews-and-portfolio',
    'data-analysis-ai-machine-learning',
    'digital-marketing-foundations',
    'entrepreneurship-foundations',
    'freelancing-clients-and-personal-finance',
    'frontend-development-foundations',
    'graphic-design-foundations',
    'social-media-community-growth',
    'technical-writing-documentation',
    'ui-ux-digital-product-design',
    'web-development-and-git'
  )
)
select 'flagship_courses_published' as check_name,
  (select count(*)::int from public.courses c join flagship_courses f on f.id = c.id where c.publication_status = 'published') as actual_value,
  14 as expected_value
union all
select 'active_flagship_phases',
  (select count(*)::int from public.phases p join flagship_courses f on f.id = p.course_id where p.publication_status in ('published', 'draft')),
  95
union all
select 'published_flagship_phases',
  (select count(*)::int from public.phases p join flagship_courses f on f.id = p.course_id where p.publication_status = 'published'),
  91
union all
select 'draft_flagship_phases',
  (select count(*)::int from public.phases p join flagship_courses f on f.id = p.course_id where p.publication_status = 'draft'),
  4
union all
select 'archived_flagship_phases',
  (select count(*)::int from public.phases p join flagship_courses f on f.id = p.course_id where p.publication_status = 'archived'),
  3
union all
select 'active_flagship_lessons',
  (select count(*)::int from public.lessons l join public.phases p on p.id = l.phase_id join flagship_courses f on f.id = p.course_id where l.publication_status in ('published', 'draft')),
  228
union all
select 'published_flagship_lessons',
  (select count(*)::int from public.lessons l join public.phases p on p.id = l.phase_id join flagship_courses f on f.id = p.course_id where l.publication_status = 'published'),
  180
union all
select 'draft_flagship_lessons',
  (select count(*)::int from public.lessons l join public.phases p on p.id = l.phase_id join flagship_courses f on f.id = p.course_id where l.publication_status = 'draft'),
  48
union all
select 'archived_flagship_lessons',
  (select count(*)::int from public.lessons l join public.phases p on p.id = l.phase_id join flagship_courses f on f.id = p.course_id where l.publication_status = 'archived'),
  4
union all
select 'unlinked_flagship_activities',
  (select count(*)::int from public.activities a join public.phases p on p.id = a.phase_id join flagship_courses f on f.id = p.course_id where a.lesson_id is null),
  0
union all
select 'unanchored_flagship_capstones',
  (select count(*)::int from public.challenges ch join flagship_courses f on f.id = ch.course_id where ch.phase_id is null),
  0
union all
select 'quizzes_on_archived_phases',
  (select count(*)::int from public.quizzes q join public.phases p on p.id = q.phase_id join flagship_courses f on f.id = q.course_id where p.publication_status = 'archived'),
  0
union all
select 'capstones_on_archived_phases',
  (select count(*)::int from public.challenges ch join public.phases p on p.id = ch.phase_id join flagship_courses f on f.id = ch.course_id where p.publication_status = 'archived'),
  0
union all
select 'archived_active_listening_course_preserved',
  (select count(*)::int from public.courses where slug = 'active-listening-diagnostic-inquiry' and publication_status = 'archived'),
  1;
