-- Supabase proposal package (not an applied migration): verify_20261221_pdf_92p_184l_curriculum_alignment.sql.
-- Full documentation: docs/codebase/04-DATABASE-SUPABASE.md
-- =============================================================================
-- READ-ONLY VERIFICATION: 20261221_pdf_92p_184l_curriculum_alignment.sql
-- =============================================================================
with flagship_courses as (
  select id, slug, title from public.courses
  where slug in (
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
  )
)
select 'flagship_courses_published' as check_name,
  (select count(*)::int from public.courses c join flagship_courses f on f.id = c.id where c.publication_status = 'published') as actual_value,
  14 as expected_value
union all
select 'published_flagship_phases',
  (select count(*)::int from public.phases p join flagship_courses f on f.id = p.course_id where p.publication_status = 'published'),
  92
union all
select 'published_flagship_lessons',
  (select count(*)::int from public.lessons l join public.phases p on p.id = l.phase_id join flagship_courses f on f.id = p.course_id where l.publication_status = 'published'),
  184
union all
select 'active_draft_flagship_phases',
  (select count(*)::int from public.phases p join flagship_courses f on f.id = p.course_id where p.publication_status = 'draft'),
  0
union all
select 'active_draft_flagship_lessons',
  (select count(*)::int from public.lessons l join public.phases p on p.id = l.phase_id join flagship_courses f on f.id = p.course_id where l.publication_status = 'draft'),
  0
union all
select 'published_lessons_missing_objectives',
  (select count(*)::int from public.lessons l join public.phases p on p.id = l.phase_id join flagship_courses f on f.id = p.course_id where l.publication_status = 'published' and jsonb_array_length(coalesce(l.objectives, '[]'::jsonb)) < 1),
  0
union all
select 'web_dev_track2_title_exact',
  (select count(*)::int from public.courses where slug = 'web-development-and-git' and title = 'Web Development, Git Version Control & Team Tools'),
  1
union all
select 'archived_active_listening_course_preserved',
  (select count(*)::int from public.courses where slug = 'active-listening-diagnostic-inquiry' and publication_status = 'archived'),
  1;
