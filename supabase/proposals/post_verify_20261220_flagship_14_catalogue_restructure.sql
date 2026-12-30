-- Supabase proposal package (not an applied migration): post_verify_20261220_flagship_14_catalogue_restructure.sql.
-- Full documentation: docs/codebase/04-DATABASE-SUPABASE.md
-- =============================================================================
-- READ-ONLY POST-FLIGHT VERIFICATION FOR STEP 1 ONLY
-- File: supabase/proposals/post_verify_20261220_flagship_14_catalogue_restructure.sql
--
-- Run AFTER 20261220_flagship_14_catalogue_restructure.sql.
-- Pure read-only SQL — contains ZERO writes, updates, or deletes.
-- Does NOT touch or depend on Step 2 (orphan cleanup).
-- =============================================================================

-- 1. High-level summary invariants (compare every row to expected values)
select 'categories_total' as check_name, count(*)::bigint as actual_value, 7::bigint as expected_value
from public.categories
union all
select 'skills_active_published_flagship', count(*)::bigint, 14::bigint
from public.skills
where is_catalogue_active = true
  and retired_at is null
  and publication_status = 'published'
union all
select 'skills_active_non_flagship_must_be_0', count(*)::bigint, 0::bigint
from public.skills
where is_catalogue_active = true
  and slug not in (
    'active-listening', 'public-speaking', 'creative-writing', 'technical-writing',
    'entrepreneurship', 'business-planning', 'digital-marketing-fundamentals', 'social-media-management',
    'graphic-design', 'ui-ux-design', 'web-development', 'data-analysis',
    'cv-and-resume-writing', 'freelancing'
  )
union all
select 'skills_newly_set_to_archived_by_step1_must_be_0', count(*)::bigint, 0::bigint
from public.skills s
join catalogue_restructure_backup.skills_before b on b.id = s.id
where s.is_catalogue_active = false
  and s.publication_status = 'archived'
  and b.publication_status is distinct from 'archived'
union all
select 'courses_published_flagship', count(*)::bigint, 14::bigint
from public.courses
where publication_status = 'published'
union all
select 'courses_published_non_flagship_must_be_0', count(*)::bigint, 0::bigint
from public.courses
where publication_status = 'published'
  and slug not in (
    'communication-and-public-speaking', 'creative-writing-foundations', 'technical-writing-documentation',
    'entrepreneurship-foundations', 'business-planning-operating-models', 'digital-marketing-foundations',
    'social-media-community-growth', 'graphic-design-foundations', 'ui-ux-digital-product-design',
    'web-development-and-git', 'frontend-development-foundations', 'data-analysis-ai-machine-learning',
    'cv-interviews-and-portfolio', 'freelancing-clients-and-personal-finance'
  )
union all
select 'flagship_courses_missing_published_phases_must_be_0', count(*)::bigint, 0::bigint
from public.courses c
where c.publication_status = 'published'
  and not exists (
    select 1 from public.phases p where p.course_id = c.id and p.publication_status = 'published'
  )
union all
select 'flagship_courses_missing_published_lessons_must_be_0', count(*)::bigint, 0::bigint
from public.courses c
where c.publication_status = 'published'
  and not exists (
    select 1 from public.lessons l join public.phases p on p.id = l.phase_id
    where p.course_id = c.id and p.publication_status = 'published' and l.publication_status = 'published'
  )
union all
select 'skills_preserved_vs_backup_diff_must_be_0',
  (select count(*) from public.skills) - (select count(*) from catalogue_restructure_backup.skills_before),
  0::bigint
union all
select 'courses_preserved_vs_backup_diff_must_be_0',
  (select count(*) from public.courses) - (select count(*) from catalogue_restructure_backup.courses_before),
  0::bigint
order by check_name;

-- 2. Confirm exact 14 active flagship skills and categories
select c.name as category_name, s.slug, s.title, s.publication_status, s.is_catalogue_active, s.supported_by_course_slug
from public.skills s
join public.categories c on c.id = s.category_id
where s.is_catalogue_active = true
order by c.position, s.slug;

-- 3. Confirm exact 14 published courses and Web Development / Active Listening relationships
select c.slug, c.title, c.publication_status, owner.slug as owner_skill_slug,
       (
         select jsonb_agg(
           jsonb_build_object('skill', sk.slug, 'is_primary', cs.is_primary)
           order by cs.is_primary desc, sk.slug
         )
         from public.course_skills cs
         join public.skills sk on sk.id = cs.skill_id
         where cs.course_id = c.id
       ) as course_skill_links
from public.courses c
join public.skills owner on owner.id = c.skill_id
where c.publication_status = 'published'
order by c.slug;

-- 4. Confirm active-listening-diagnostic-inquiry remains archived and non-flagship count
select slug, publication_status
from public.courses
where slug = 'active-listening-diagnostic-inquiry';

-- 5. Confirm manifest recorded cleanly
select item_key, recorded_at, notes
from catalogue_restructure_backup.restructure_manifest
where item_key = 'flagship_14_restructure_20261220';
