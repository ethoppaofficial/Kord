-- Supabase proposal package (not an applied migration): verify_20261220_flagship_14_orphan_cleanup.sql.
-- Full documentation: docs/codebase/04-DATABASE-SUPABASE.md
-- =============================================================================
-- READ-ONLY DRY-RUN PREVIEW FOR OPTION A ORPHAN-ONLY CLEANUP (Hardened H.1)
-- File: supabase/proposals/verify_20261220_flagship_14_orphan_cleanup.sql
--
-- Pure read-only SQL — contains ZERO writes, updates, or deletes.
-- Mirrors 100% of 20261220_flagship_14_orphan_cleanup.sql predicates to report:
--   1. Full before / to-delete / after counts across all 11 catalogue tables.
--   2. Retained 14 flagship course content counts (unchanged).
--   3. Exact non-flagship courses PRESERVED with reasons + learner counts.
--   4. Exact non-flagship courses eligible for DELETE.
--   5. Exact non-flagship skills PRESERVED with reasons + dependency counts.
--   6. Exact non-flagship skills eligible for DELETE.
--   7. Unexpected relationships (cross-course mismatches, cross-skill refs on
--      flagship courses, opportunities JSONB slug refs, 000016 presence).
-- =============================================================================

-- 1. Full Before / To-Delete / After Summary Counts
with flagship_skills as (
  select id from public.skills where slug in (
    'active-listening', 'public-speaking', 'creative-writing', 'technical-writing',
    'entrepreneurship', 'business-planning', 'digital-marketing-fundamentals', 'social-media-management',
    'graphic-design', 'ui-ux-design', 'web-development', 'data-analysis',
    'cv-and-resume-writing', 'freelancing'
  )
),
active_courses as (
  select id from public.courses where slug in (
    'communication-and-public-speaking', 'creative-writing-foundations', 'technical-writing-documentation',
    'entrepreneurship-foundations', 'business-planning-operating-models', 'digital-marketing-foundations',
    'social-media-community-growth', 'graphic-design-foundations', 'ui-ux-digital-product-design',
    'web-development-and-git', 'frontend-development-foundations', 'data-analysis-ai-machine-learning',
    'cv-interviews-and-portfolio', 'freelancing-clients-and-personal-finance'
  )
),
protected_courses as (
  select id from active_courses
  union select course_id from public.course_enrollments
  union select course_id from public.course_completions
  union select course_id from public.lesson_progress
  union select p.course_id from public.lesson_progress lp join public.lessons l on l.id = lp.lesson_id join public.phases p on p.id = l.phase_id
  union select p.course_id from public.activity_progress ap join public.activities a on a.id = ap.activity_id join public.phases p on p.id = a.phase_id
  union select course_id from public.quiz_attempts where course_id is not null
  union select q.course_id from public.quiz_attempts qa join public.quizzes q on q.id = qa.quiz_id where q.course_id is not null
  union select q.course_id from public.quiz_sessions qs join public.quizzes q on q.id = qs.quiz_id where q.course_id is not null
  union select course_id from public.submissions where course_id is not null
  union select ch.course_id from public.submissions sub join public.challenges ch on ch.id = sub.challenge_id where ch.course_id is not null
  union select course_id from public.content_imports where course_id is not null
),
orphan_courses as (
  select c.id from public.courses c where c.id not in (select id from protected_courses)
),
orphan_quizzes as (
  select q.id from public.quizzes q
  where (q.course_id in (select id from orphan_courses) or (q.course_id is null and q.skill_id not in (select id from flagship_skills)))
    and not exists (select 1 from public.quiz_attempts qa where qa.quiz_id = q.id)
    and not exists (select 1 from public.quiz_sessions qs where qs.quiz_id = q.id)
),
orphan_challenges as (
  select ch.id from public.challenges ch
  where (ch.course_id in (select id from orphan_courses) or (ch.course_id is null and ch.skill_id not in (select id from flagship_skills)))
    and not exists (select 1 from public.submissions sub where sub.challenge_id = ch.id)
),
opp_skills as (
  select distinct s.id from public.skills s
  where s.id not in (select id from flagship_skills)
    and exists (
      select 1 from public.opportunities o
      where (jsonb_typeof(o.required_skill_slugs) = 'array' and exists (select 1 from jsonb_array_elements_text(o.required_skill_slugs) r(v) where r.v = s.slug))
         or (jsonb_typeof(o.required_skills) = 'array' and exists (select 1 from jsonb_array_elements(o.required_skills) r(i) where r.i ->> 'slug' = s.slug))
    )
),
protected_skills as (
  select id from flagship_skills
  union select id from opp_skills
  union select skill_id from public.user_skills
  union select skill_id from public.enrollments
  union select skill_id from public.course_enrollments
  union select c.skill_id from public.courses c join protected_courses pc on pc.id = c.id
  union select p.skill_id from public.phases p join protected_courses pc on pc.id = p.course_id where p.skill_id is not null and p.course_id not in (select id from active_courses)
  union select q.skill_id from public.quizzes q where q.id not in (select id from orphan_quizzes) and (q.course_id is null or q.course_id not in (select id from active_courses))
  union select ch.skill_id from public.challenges ch where ch.id not in (select id from orphan_challenges) and (ch.course_id is null or ch.course_id not in (select id from active_courses))
),
orphan_skills as (
  select s.id from public.skills s where s.id not in (select id from protected_skills)
)
select tbl, before_count, to_delete_count, (before_count - to_delete_count) as after_count
from (
  select 1 as ord, 'skills' as tbl,
    (select count(*) from public.skills) as before_count,
    (select count(*) from orphan_skills) as to_delete_count
  union all select 2, 'courses',
    (select count(*) from public.courses),
    (select count(*) from orphan_courses)
  union all select 3, 'course_skills',
    (select count(*) from public.course_skills),
    (select count(*) from public.course_skills cs where cs.course_id in (select id from orphan_courses) or cs.skill_id in (select id from orphan_skills))
  union all select 4, 'phases',
    (select count(*) from public.phases),
    (select count(*) from public.phases p where p.course_id in (select id from orphan_courses))
  union all select 5, 'lessons',
    (select count(*) from public.lessons),
    (select count(*) from public.lessons l join public.phases p on p.id = l.phase_id where p.course_id in (select id from orphan_courses))
  union all select 6, 'lesson_resources',
    (select count(*) from public.lesson_resources),
    (select count(*) from public.lesson_resources lr join public.lessons l on l.id = lr.lesson_id join public.phases p on p.id = l.phase_id where p.course_id in (select id from orphan_courses))
  union all select 7, 'activities',
    (select count(*) from public.activities),
    (select count(*) from public.activities a join public.phases p on p.id = a.phase_id where p.course_id in (select id from orphan_courses))
  union all select 8, 'quizzes',
    (select count(*) from public.quizzes),
    (select count(*) from orphan_quizzes)
  union all select 9, 'questions',
    (select count(*) from public.questions),
    (select count(*) from public.questions qq where qq.quiz_id in (select id from orphan_quizzes))
  union all select 10, 'challenges',
    (select count(*) from public.challenges),
    (select count(*) from orphan_challenges)
  union all select 11, 'course_versions',
    (select count(*) from public.course_versions),
    (select count(*) from public.course_versions cv where cv.course_id in (select id from orphan_courses))
) s
order by ord;

-- 2. Retained 14 Flagship Course Content Counts (must stay identical before & after)
with active_courses as (
  select id from public.courses where slug in (
    'communication-and-public-speaking', 'creative-writing-foundations', 'technical-writing-documentation',
    'entrepreneurship-foundations', 'business-planning-operating-models', 'digital-marketing-foundations',
    'social-media-community-growth', 'graphic-design-foundations', 'ui-ux-digital-product-design',
    'web-development-and-git', 'frontend-development-foundations', 'data-analysis-ai-machine-learning',
    'cv-interviews-and-portfolio', 'freelancing-clients-and-personal-finance'
  )
)
select
  (select count(*) from active_courses) as flagship_courses,
  (select count(*) from public.phases p where p.course_id in (select id from active_courses)) as flagship_phases,
  (select count(*) from public.lessons l join public.phases p on p.id = l.phase_id where p.course_id in (select id from active_courses)) as flagship_lessons,
  (select count(*) from public.lesson_resources lr join public.lessons l on l.id = lr.lesson_id join public.phases p on p.id = l.phase_id where p.course_id in (select id from active_courses)) as flagship_resources,
  (select count(*) from public.activities a join public.phases p on p.id = a.phase_id where p.course_id in (select id from active_courses)) as flagship_activities,
  (select count(*) from public.quizzes q where q.course_id in (select id from active_courses)) as flagship_quizzes,
  (select count(*) from public.questions qq join public.quizzes q on q.id = qq.quiz_id where q.course_id in (select id from active_courses)) as flagship_questions,
  (select count(*) from public.challenges ch where ch.course_id in (select id from active_courses)) as flagship_challenges,
  (select count(*) from public.course_versions cv where cv.course_id in (select id from active_courses)) as flagship_versions;

-- 3. Non-Flagship Courses: Exact Action (PRESERVE vs DELETE) & Dependency Reasons
select
  c.slug,
  c.title,
  c.publication_status,
  case when (
    exists (select 1 from public.course_enrollments ce where ce.course_id = c.id)
    or exists (select 1 from public.course_completions cc where cc.course_id = c.id)
    or exists (select 1 from public.lesson_progress lp where lp.course_id = c.id)
    or exists (select 1 from public.lesson_progress lp join public.lessons l on l.id = lp.lesson_id join public.phases p on p.id = l.phase_id where p.course_id = c.id)
    or exists (select 1 from public.activity_progress ap join public.activities a on a.id = ap.activity_id join public.phases p on p.id = a.phase_id where p.course_id = c.id)
    or exists (select 1 from public.quiz_attempts qa where qa.course_id = c.id)
    or exists (select 1 from public.quiz_attempts qa join public.quizzes q on q.id = qa.quiz_id where q.course_id = c.id)
    or exists (select 1 from public.quiz_sessions qs join public.quizzes q on q.id = qs.quiz_id where q.course_id = c.id)
    or exists (select 1 from public.submissions sub where sub.course_id = c.id)
    or exists (select 1 from public.submissions sub join public.challenges ch on ch.id = sub.challenge_id where ch.course_id = c.id)
    or exists (select 1 from public.content_imports ci where ci.course_id = c.id)
  ) then 'PRESERVE (ARCHIVED)' else 'DELETE (ORPHAN)' end as proposed_action,
  (select count(*) from public.course_enrollments ce where ce.course_id = c.id) as enrollments,
  (select count(*) from public.course_completions cc where cc.course_id = c.id) as completions,
  (select count(*) from public.lesson_progress lp where lp.course_id = c.id) as lesson_progress,
  (select count(*) from public.activity_progress ap join public.activities a on a.id = ap.activity_id join public.phases p on p.id = a.phase_id where p.course_id = c.id) as activity_progress,
  (select count(*) from public.quiz_attempts qa where qa.course_id = c.id or qa.quiz_id in (select q.id from public.quizzes q where q.course_id = c.id)) as quiz_attempts,
  (select count(*) from public.quiz_sessions qs join public.quizzes q on q.id = qs.quiz_id where q.course_id = c.id) as quiz_sessions,
  (select count(*) from public.submissions sub where sub.course_id = c.id or sub.challenge_id in (select ch.id from public.challenges ch where ch.course_id = c.id)) as submissions,
  (select count(*) from public.content_imports ci where ci.course_id = c.id) as content_imports
from public.courses c
where c.slug not in (
  'communication-and-public-speaking', 'creative-writing-foundations', 'technical-writing-documentation',
  'entrepreneurship-foundations', 'business-planning-operating-models', 'digital-marketing-foundations',
  'social-media-community-growth', 'graphic-design-foundations', 'ui-ux-digital-product-design',
  'web-development-and-git', 'frontend-development-foundations', 'data-analysis-ai-machine-learning',
  'cv-interviews-and-portfolio', 'freelancing-clients-and-personal-finance'
)
order by proposed_action, c.slug;

-- 4. Non-Flagship Skills: Exact Action (PRESERVE vs DELETE) & Dependency Reasons
select
  s.slug,
  s.title,
  s.category,
  s.publication_status,
  (select count(*) from public.user_skills us where us.skill_id = s.id) as user_skills,
  (select count(*) from public.enrollments e where e.skill_id = s.id) as enrollments,
  (select count(*) from public.course_enrollments ce where ce.skill_id = s.id) as course_enrollments,
  (select count(*) from public.opportunities o where
    (jsonb_typeof(o.required_skill_slugs) = 'array' and exists (select 1 from jsonb_array_elements_text(o.required_skill_slugs) r(v) where r.v = s.slug))
    or (jsonb_typeof(o.required_skills) = 'array' and exists (select 1 from jsonb_array_elements(o.required_skills) r(i) where r.i ->> 'slug' = s.slug))
  ) as opportunity_refs,
  case when (
    exists (select 1 from public.user_skills us where us.skill_id = s.id)
    or exists (select 1 from public.enrollments e where e.skill_id = s.id)
    or exists (select 1 from public.course_enrollments ce where ce.skill_id = s.id)
    or exists (select 1 from public.opportunities o where
      (jsonb_typeof(o.required_skill_slugs) = 'array' and exists (select 1 from jsonb_array_elements_text(o.required_skill_slugs) r(v) where r.v = s.slug))
      or (jsonb_typeof(o.required_skills) = 'array' and exists (select 1 from jsonb_array_elements(o.required_skills) r(i) where r.i ->> 'slug' = s.slug)))
  ) then 'PRESERVE (RETIRED)' else 'CHECK COURSE REFS / ORPHAN' end as proposed_action
from public.skills s
where s.slug not in (
  'active-listening', 'public-speaking', 'creative-writing', 'technical-writing',
  'entrepreneurship', 'business-planning', 'digital-marketing-fundamentals', 'social-media-management',
  'graphic-design', 'ui-ux-design', 'web-development', 'data-analysis',
  'cv-and-resume-writing', 'freelancing'
)
order by proposed_action, s.category, s.slug;

-- 5. Unexpected Relationships & Pre-Flight Blocker Checks
select 'cross_course_mismatch' as check_name, count(*) as issue_count from (
  select q.id from public.quizzes q join public.phases p on p.id = q.phase_id where q.course_id is distinct from p.course_id
  union all select q.id from public.quizzes q join public.lessons l on l.id = q.lesson_id join public.phases p on p.id = l.phase_id where q.course_id is distinct from p.course_id
  union all select ch.id from public.challenges ch join public.phases p on p.id = ch.phase_id where ch.course_id is distinct from p.course_id
  union all select a.id from public.activities a join public.lessons l on l.id = a.lesson_id where a.phase_id is distinct from l.phase_id
) m
union all
select 'flagship_cross_skill_refs_to_repoint', count(*) from (
  select p.id from public.phases p join public.courses c on c.id = p.course_id
  where c.slug in ('communication-and-public-speaking','creative-writing-foundations','technical-writing-documentation','entrepreneurship-foundations','business-planning-operating-models','digital-marketing-foundations','social-media-community-growth','graphic-design-foundations','ui-ux-digital-product-design','web-development-and-git','frontend-development-foundations','data-analysis-ai-machine-learning','cv-interviews-and-portfolio','freelancing-clients-and-personal-finance')
    and p.skill_id is not null and p.skill_id <> c.skill_id
    and p.skill_id not in (select id from public.skills where slug in ('active-listening','public-speaking','creative-writing','technical-writing','entrepreneurship','business-planning','digital-marketing-fundamentals','social-media-management','graphic-design','ui-ux-design','web-development','data-analysis','cv-and-resume-writing','freelancing'))
  union all
  select q.id from public.quizzes q join public.courses c on c.id = q.course_id
  where c.slug in ('communication-and-public-speaking','creative-writing-foundations','technical-writing-documentation','entrepreneurship-foundations','business-planning-operating-models','digital-marketing-foundations','social-media-community-growth','graphic-design-foundations','ui-ux-digital-product-design','web-development-and-git','frontend-development-foundations','data-analysis-ai-machine-learning','cv-interviews-and-portfolio','freelancing-clients-and-personal-finance')
    and q.skill_id <> c.skill_id
    and q.skill_id not in (select id from public.skills where slug in ('active-listening','public-speaking','creative-writing','technical-writing','entrepreneurship','business-planning','digital-marketing-fundamentals','social-media-management','graphic-design','ui-ux-design','web-development','data-analysis','cv-and-resume-writing','freelancing'))
  union all
  select ch.id from public.challenges ch join public.courses c on c.id = ch.course_id
  where c.slug in ('communication-and-public-speaking','creative-writing-foundations','technical-writing-documentation','entrepreneurship-foundations','business-planning-operating-models','digital-marketing-foundations','social-media-community-growth','graphic-design-foundations','ui-ux-digital-product-design','web-development-and-git','frontend-development-foundations','data-analysis-ai-machine-learning','cv-interviews-and-portfolio','freelancing-clients-and-personal-finance')
    and ch.skill_id <> c.skill_id
    and ch.skill_id not in (select id from public.skills where slug in ('active-listening','public-speaking','creative-writing','technical-writing','entrepreneurship','business-planning','digital-marketing-fundamentals','social-media-management','graphic-design','ui-ux-design','web-development','data-analysis','cv-and-resume-writing','freelancing'))
) x
union all
select 'has_000016_lesson_assignments_table',
  case when exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'lesson_assignments') then 1 else 0 end;
