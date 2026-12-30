-- Supabase proposal package (not an applied migration): verify_20261220_flagship_14_catalogue_restructure.sql.
-- Full documentation: docs/codebase/04-DATABASE-SUPABASE.md
-- =============================================================================
-- READ-ONLY VERIFICATION QUERIES FOR LIVE SUPABASE (vqkoukltadvvhsvrelhy)
-- Run BEFORE and AFTER approving 20261220_flagship_14_catalogue_restructure.sql
-- Contains ZERO writes, updates, or deletes.
-- =============================================================================

-- 1. Applied migration history (confirm live ends at 20261129000015)
select version, name
from supabase_migrations.schema_migrations
order by version desc
limit 20;

-- 2. Confirm exact table inventory in public schema
select tablename
from pg_tables
where schemaname = 'public'
order by tablename;

-- 3. Live row counts across catalogue & learner tables
select 'categories' as tbl, count(*) as rows from public.categories
union all select 'skills', count(*) from public.skills
union all select 'courses', count(*) from public.courses
union all select 'course_skills', count(*) from public.course_skills
union all select 'phases', count(*) from public.phases
union all select 'lessons', count(*) from public.lessons
union all select 'lesson_resources', count(*) from public.lesson_resources
union all select 'activities', count(*) from public.activities
union all select 'quizzes', count(*) from public.quizzes
union all select 'questions', count(*) from public.questions
union all select 'challenges', count(*) from public.challenges
union all select 'course_versions', count(*) from public.course_versions
union all select 'course_enrollments', count(*) from public.course_enrollments
union all select 'course_completions', count(*) from public.course_completions
union all select 'lesson_progress', count(*) from public.lesson_progress
union all select 'activity_progress', count(*) from public.activity_progress
union all select 'quiz_attempts', count(*) from public.quiz_attempts
union all select 'quiz_sessions', count(*) from public.quiz_sessions
union all select 'submissions', count(*) from public.submissions
union all select 'user_skills', count(*) from public.user_skills
union all select 'enrollments', count(*) from public.enrollments
order by tbl;

-- 4. Inspect live skills & courses publication states + CHECK constraints
select conname, pg_get_constraintdef(oid) as def
from pg_constraint
where contype = 'c'
  and connamespace = 'public'::regnamespace
  and pg_get_constraintdef(oid) ilike '%publication_status%';

select publication_status, count(*) from public.skills group by 1 order by 1;
select publication_status, count(*) from public.courses group by 1 order by 1;

-- 5. Inspect live learner enrollments on the 49 courses proposed for archival
select c.slug, c.title, c.publication_status,
       count(ce.id) as enrollments,
       count(ce.id) filter (where ce.status = 'active') as active_enrollments,
       count(ce.id) filter (where ce.status = 'completed') as completed_enrollments
from public.courses c
left join public.course_enrollments ce on ce.course_id = c.id
where c.slug not in (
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
group by c.id, c.slug, c.title, c.publication_status
having count(ce.id) > 0
order by enrollments desc, c.slug;

-- 6. Inspect Graphic Design, Active Listening & Web Development live state
select slug, title, publication_status, roadmap_status, supported_by_course_slug
from public.skills
where slug in ('graphic-design', 'active-listening', 'public-speaking', 'web-development', 'frontend-development')
order by slug;

select c.slug, c.title, c.publication_status, s.slug as owner_skill_slug,
       (select jsonb_agg(jsonb_build_object('skill', sk.slug, 'is_primary', cs.is_primary) order by cs.is_primary desc, sk.slug)
        from public.course_skills cs join public.skills sk on sk.id = cs.skill_id
        where cs.course_id = c.id) as course_skill_links
from public.courses c
join public.skills s on s.id = c.skill_id
where c.slug in ('active-listening-diagnostic-inquiry', 'communication-and-public-speaking', 'web-development-and-git', 'frontend-development-foundations', 'graphic-design-foundations')
order by c.slug;

-- 7. Check whether POST-migration state matches target (run after apply only)
--    select count(*) from public.skills where is_catalogue_active = true and publication_status = 'published'; -- expect 14
--    select count(*) from public.skills where is_catalogue_active = false;                                    -- expect 85
--    select count(*) from public.courses where publication_status = 'published';                              -- expect 14
--    select count(*) from public.courses where publication_status = 'archived';                               -- expect 49
