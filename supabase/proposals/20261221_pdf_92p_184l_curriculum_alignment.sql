-- Supabase proposal package (not an applied migration): 20261221_pdf_92p_184l_curriculum_alignment.sql.
-- Full documentation: docs/codebase/04-DATABASE-SUPABASE.md
-- =============================================================================
-- KORD PDF CURRICULUM ALIGNMENT (92 PHASES / 184 LESSONS — ZERO DELETES)
-- File: supabase/proposals/20261221_pdf_92p_184l_curriculum_alignment.sql
--
-- Source PDF:
--   Kord_14_Flagship_Skills_Complete_Curriculum_Structure_1d11a35f.pdf
--   (14 approved flagship courses, 92 phases, 184 lesson structures; 2/phase)
--
-- Safety guarantees:
--   - ZERO physical deletes (no DROP TABLE, TRUNCATE, or DELETE FROM).
--   - Slug-portable: resolves courses.id dynamically by slug (never hardcoded).
--   - Auto-recovers cleanly if 95p/228l draft Step 2 was previously applied
--     (checks curriculum_restructure_backup.phases_before & parks extra shells
--     as archived before aligning the original 92 phases / 184 lessons).
--   - Snapshots pre-PDF state into pdf_curriculum_backup (operator-only).
--   - Preserves ALL 92 existing phase UUIDs & ALL 184 existing lesson UUIDs.
--   - Preserves ALL lesson blocks, videos, summary, takeaways, resources,
--     quizzes, questions, challenges, activities & ALL learner history untouched.
--   - 100% idempotent & transactional (rolls back atomically on any mismatch).
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. Pre-flight guard: Step 1 (14 active skills / 14 published courses) required
-- -----------------------------------------------------------------------------
do $$
declare
  v_active_skills integer;
  v_pub_courses integer;
  v_al_status text;
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'skills' and column_name = 'is_catalogue_active'
  ) then
    raise exception 'Run 20261220_flagship_14_catalogue_restructure.sql before applying PDF curriculum alignment.';
  end if;

  select count(*)::int into v_active_skills from public.skills where is_catalogue_active = true;
  if v_active_skills <> 14 then
    raise exception 'Expected 14 active flagship skills, found %.', v_active_skills;
  end if;

  select count(*)::int into v_pub_courses
  from public.courses
  where publication_status = 'published'
    and slug in (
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
    );
  if v_pub_courses <> 14 then
    raise exception 'Expected 14 published flagship courses, found %.', v_pub_courses;
  end if;

  select publication_status into v_al_status
  from public.courses where slug = 'active-listening-diagnostic-inquiry';
  if v_al_status is distinct from 'archived' then
    raise exception 'Expected active-listening-diagnostic-inquiry to remain archived, found %.', v_al_status;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 1. If prior 95p/228l Step 2 was applied, revert cleanly to 92p/184l baseline
--    inside this transaction (zero deletes; idempotent if already rolled back).
-- -----------------------------------------------------------------------------
do $$
begin
  if to_regclass('curriculum_restructure_backup.phases_before') is not null
     and exists (
       select 1 from public.phases p
       join public.courses c on c.id = p.course_id
       where c.slug in ('communication-and-public-speaking',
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
    'freelancing-clients-and-personal-finance')
         and p.id not in (select id from curriculum_restructure_backup.phases_before)
         and p.publication_status <> 'archived'
     ) then
    -- Park any non-baseline lesson shells created by prior Step 2
    update public.lessons l
    set position = case when l.position < 2000 then l.position + 2000 else l.position end,
        publication_status = 'archived'
    where l.phase_id in (
        select p.id from public.phases p join public.courses c on c.id = p.course_id
        where c.slug in ('communication-and-public-speaking',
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
    'freelancing-clients-and-personal-finance')
      )
      and l.id not in (select id from curriculum_restructure_backup.lessons_before);

    -- Park any non-baseline phase shells created by prior Step 2
    update public.phases p
    set position = case when p.position < 2000 then p.position + 2000 else p.position end,
        publication_status = 'archived'
    where p.course_id in (select id from public.courses where slug in ('communication-and-public-speaking',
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
    'freelancing-clients-and-personal-finance'))
      and p.id not in (select id from curriculum_restructure_backup.phases_before);

    -- Two-phase offset & restore original baseline rows
    update public.phases p set position = p.position + 1000 from curriculum_restructure_backup.phases_before b where p.id = b.id and p.position < 1000;
    update public.lessons l set position = l.position + 1000 from curriculum_restructure_backup.lessons_before b where l.id = b.id and l.position < 1000;
    update public.activities a set position = a.position + 1000 from curriculum_restructure_backup.activities_before b where a.id = b.id and a.position < 1000;

    update public.courses c set title = b.title, updated_at = b.updated_at from curriculum_restructure_backup.courses_before b where c.id = b.id;
    update public.phases p set position = b.position, title = b.title, publication_status = b.publication_status from curriculum_restructure_backup.phases_before b where p.id = b.id;
    update public.lessons l set phase_id = b.phase_id, position = b.position, title = b.title, publication_status = b.publication_status from curriculum_restructure_backup.lessons_before b where l.id = b.id;
    update public.activities a set phase_id = b.phase_id, position = b.position, lesson_id = b.lesson_id from curriculum_restructure_backup.activities_before b where a.id = b.id;
    update public.challenges ch set phase_id = b.phase_id from curriculum_restructure_backup.challenges_before b where ch.id = b.id;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 2. Immutable pre-PDF backup snapshot (operator only; never overwritten)
-- -----------------------------------------------------------------------------
create schema if not exists pdf_curriculum_backup;
revoke all on schema pdf_curriculum_backup from public, anon, authenticated;

create table if not exists pdf_curriculum_backup.courses_before as
  select * from public.courses where slug in ('communication-and-public-speaking',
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
    'freelancing-clients-and-personal-finance');
create table if not exists pdf_curriculum_backup.phases_before as
  select p.* from public.phases p join public.courses c on c.id = p.course_id where c.slug in ('communication-and-public-speaking',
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
    'freelancing-clients-and-personal-finance');
create table if not exists pdf_curriculum_backup.lessons_before as
  select l.* from public.lessons l join public.phases p on p.id = l.phase_id join public.courses c on c.id = p.course_id where c.slug in ('communication-and-public-speaking',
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
    'freelancing-clients-and-personal-finance');
revoke all on all tables in schema pdf_curriculum_backup from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Align exact 14 course titles, 92 phase titles/outcomes & 184 lesson
--    titles/objectives (1:1 by slug + position; zero new rows; zero deletes;
--    existing blocks/videos/summaries/quizzes/progress 100% preserved).
-- -----------------------------------------------------------------------------

-- Course: Communication and Public Speaking (communication-and-public-speaking) — 8 phases, 16 lessons
update public.courses set title = 'Communication and Public Speaking', publication_status = 'published', updated_at = now() where slug = 'communication-and-public-speaking';
update public.phases p
set title = 'Communication foundations',
    summary = 'Explain communication as a process, distinguish its major forms, and identify barriers that affect meaning.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'communication-and-public-speaking'
  and p.position = 1
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'The communication process and its elements',
    objectives = '["Map sender, message, channel, receiver, feedback and context in everyday and professional exchanges."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'communication-and-public-speaking'
  and p.position = 1
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Purpose, audience and communication context',
    objectives = '["Adapt message purpose, tone and detail to audience needs, relationship and setting."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'communication-and-public-speaking'
  and p.position = 1
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Listening and interpersonal understanding',
    summary = 'Apply active listening and questioning to understand meaning, emotion and intent before responding.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'communication-and-public-speaking'
  and p.position = 2
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Active listening techniques',
    objectives = '["Demonstrate attentive listening, paraphrasing, clarification and non-verbal attending."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'communication-and-public-speaking'
  and p.position = 2
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Questioning, feedback and conversational repair',
    objectives = '["Use open, probing and clarifying questions and give specific, respectful feedback."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'communication-and-public-speaking'
  and p.position = 2
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Verbal and non-verbal communication',
    summary = 'Use language, voice and non-verbal signals deliberately and interpret them cautiously.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'communication-and-public-speaking'
  and p.position = 3
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Voice, language and message clarity',
    objectives = '["Improve diction, pace, tone, structure and plain-language expression."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'communication-and-public-speaking'
  and p.position = 3
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Body language and non-verbal signals',
    objectives = '["Analyse posture, gesture, facial expression, eye contact and cultural/contextual limits."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'communication-and-public-speaking'
  and p.position = 3
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Planning and structuring speeches',
    summary = 'Develop a speech around a clear purpose, audience analysis, evidence and coherent structure.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'communication-and-public-speaking'
  and p.position = 4
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Audience analysis and speech purpose',
    objectives = '["Define audience characteristics, desired outcome and a suitable central message."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'communication-and-public-speaking'
  and p.position = 4
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Speech openings, structure and conclusions',
    objectives = '["Build attention-getting openings, logically ordered points, transitions and memorable conclusions."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'communication-and-public-speaking'
  and p.position = 4
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Delivery and presentation skills',
    summary = 'Deliver prepared and impromptu presentations with control, presence and audience awareness.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'communication-and-public-speaking'
  and p.position = 5
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Vocal delivery and stage presence',
    objectives = '["Practise projection, pace, pauses, emphasis, posture and movement."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'communication-and-public-speaking'
  and p.position = 5
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Visual aids and presentation technology',
    objectives = '["Select and design visual support that clarifies rather than distracts from the spoken message."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'communication-and-public-speaking'
  and p.position = 5
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Persuasion and audience engagement',
    summary = 'Construct ethical persuasive messages and respond to audience reactions.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'communication-and-public-speaking'
  and p.position = 6
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Ethos, pathos, logos and evidence',
    objectives = '["Use credibility, emotional relevance and reasoning without manipulation or unsupported claims."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'communication-and-public-speaking'
  and p.position = 6
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Storytelling, engagement and audience interaction',
    objectives = '["Use examples, narrative, questions and interaction to maintain attention."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'communication-and-public-speaking'
  and p.position = 6
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Difficult communication and professional settings',
    summary = 'Handle disagreement, questions and high-pressure communication professionally.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'communication-and-public-speaking'
  and p.position = 7
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Managing questions, objections and difficult conversations',
    objectives = '["Listen, clarify, acknowledge concerns and respond with evidence and composure."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'communication-and-public-speaking'
  and p.position = 7
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Meetings, interviews, briefings and collaborative discussions',
    objectives = '["Contribute clearly in meetings, interviews, briefings and collaborative discussions."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'communication-and-public-speaking'
  and p.position = 7
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Performance, evaluation and speaking portfolio',
    summary = 'Evaluate communication performance and demonstrate improvement through recorded and live work.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'communication-and-public-speaking'
  and p.position = 8
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Rehearsal, self-assessment and feedback',
    objectives = '["Use practice recordings, peer feedback and a criteria-based improvement plan."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'communication-and-public-speaking'
  and p.position = 8
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Final public-speaking presentation',
    objectives = '["Plan, deliver and evaluate a complete audience-centred presentation."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'communication-and-public-speaking'
  and p.position = 8
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';

-- Course: Creative Writing: Scene, Character & Narrative (creative-writing-foundations) — 6 phases, 12 lessons
update public.courses set title = 'Creative Writing: Scene, Character & Narrative', publication_status = 'published', updated_at = now() where slug = 'creative-writing-foundations';
update public.phases p
set title = 'Creative writing foundations',
    summary = 'Identify forms, purposes, readers and core elements of effective creative writing.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'creative-writing-foundations'
  and p.position = 1
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Forms, genres and the writer’s purpose',
    objectives = '["Compare fiction, poetry, creative nonfiction and genre expectations."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'creative-writing-foundations'
  and p.position = 1
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Idea generation and observation',
    objectives = '["Generate story ideas from observation, memory, prompts and imaginative constraints."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'creative-writing-foundations'
  and p.position = 1
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Character and point of view',
    summary = 'Create believable characters and choose a point of view that controls reader knowledge.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'creative-writing-foundations'
  and p.position = 2
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Character goals, motivation and conflict',
    objectives = '["Build characters through goals, needs, contradictions, stakes and change."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'creative-writing-foundations'
  and p.position = 2
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Narrative voice and point of view',
    objectives = '["Choose first, second or third person and maintain consistent narrative distance."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'creative-writing-foundations'
  and p.position = 2
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Setting, scene and sensory detail',
    summary = 'Construct settings and scenes that shape action, mood and meaning.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'creative-writing-foundations'
  and p.position = 3
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Setting, atmosphere and world detail',
    objectives = '["Use selective sensory details and setting constraints to establish place and mood."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'creative-writing-foundations'
  and p.position = 3
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Scene design, beats and dramatic movement',
    objectives = '["Build scenes around intention, obstacle, action, change and consequence."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'creative-writing-foundations'
  and p.position = 3
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Plot and narrative structure',
    summary = 'Organise events into a coherent narrative with causality, tension and progression.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'creative-writing-foundations'
  and p.position = 4
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Plot, causality and story structure',
    objectives = '["Develop inciting events, turning points, escalation, climax and resolution."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'creative-writing-foundations'
  and p.position = 4
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Conflict, pacing and suspense',
    objectives = '["Control information, stakes, scene length and tension to sustain reader interest."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'creative-writing-foundations'
  and p.position = 4
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Dialogue and style',
    summary = 'Write purposeful dialogue and develop a precise, distinctive prose style.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'creative-writing-foundations'
  and p.position = 5
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Dialogue, subtext and character voice',
    objectives = '["Use dialogue to reveal character, create tension and avoid exposition dumps."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'creative-writing-foundations'
  and p.position = 5
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Diction, imagery, rhythm and sentence craft',
    objectives = '["Revise word choice, imagery, syntax and rhythm for clarity and effect."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'creative-writing-foundations'
  and p.position = 5
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Revision and publication portfolio',
    summary = 'Revise work using editorial methods and prepare a polished creative piece.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'creative-writing-foundations'
  and p.position = 6
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Drafting, revision and constructive critique',
    objectives = '["Use structural revision, line editing and feedback to improve a manuscript."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'creative-writing-foundations'
  and p.position = 6
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Final short story or creative portfolio',
    objectives = '["Produce a complete revised work with an author note and editorial rationale."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'creative-writing-foundations'
  and p.position = 6
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';

-- Course: Technical Writing & Product Documentation (technical-writing-documentation) — 6 phases, 12 lessons
update public.courses set title = 'Technical Writing & Product Documentation', publication_status = 'published', updated_at = now() where slug = 'technical-writing-documentation';
update public.phases p
set title = 'Technical communication foundations',
    summary = 'Define technical writing, its audiences, purposes and quality criteria.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'technical-writing-documentation'
  and p.position = 1
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Technical writing genres and use cases',
    objectives = '["Distinguish instructions, reference documentation, reports, proposals and release notes."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'technical-writing-documentation'
  and p.position = 1
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Audience, task and information needs',
    objectives = '["Analyse user expertise, tasks, context, risks and required level of detail."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'technical-writing-documentation'
  and p.position = 1
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Research and information architecture',
    summary = 'Gather reliable information and organise it into usable documentation.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'technical-writing-documentation'
  and p.position = 2
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Source research, verification and technical interviews',
    objectives = '["Collect evidence from authoritative sources, subject experts and product behaviour."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'technical-writing-documentation'
  and p.position = 2
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Document structure, information hierarchy and navigation',
    objectives = '["Create outlines, headings, task flows, cross-references and findable information."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'technical-writing-documentation'
  and p.position = 2
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Writing procedures and explanations',
    summary = 'Write accurate explanations and procedures that users can follow.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'technical-writing-documentation'
  and p.position = 3
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Concept explanations and terminology',
    objectives = '["Define technical concepts consistently and explain prerequisites and relationships."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'technical-writing-documentation'
  and p.position = 3
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Procedures, warnings and troubleshooting steps',
    objectives = '["Write task-based instructions with prerequisites, expected results and recovery steps."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'technical-writing-documentation'
  and p.position = 3
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Visual and structured documentation',
    summary = 'Use tables, diagrams, screenshots and structured formats to improve comprehension.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'technical-writing-documentation'
  and p.position = 4
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Tables, diagrams and annotated screenshots',
    objectives = '["Select visual forms that clarify systems, decisions and procedures."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'technical-writing-documentation'
  and p.position = 4
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Markdown, style guides and documentation tools',
    objectives = '["Apply consistent formatting, terminology, version control and documentation workflows."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'technical-writing-documentation'
  and p.position = 4
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Product and developer documentation',
    summary = 'Produce common software product and developer documentation artefacts.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'technical-writing-documentation'
  and p.position = 5
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'API, installation and configuration documentation',
    objectives = '["Document endpoints, inputs, outputs, errors, setup and configuration accurately."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'technical-writing-documentation'
  and p.position = 5
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'User guides, FAQs and release notes',
    objectives = '["Write user-facing guidance that explains features, limitations and changes."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'technical-writing-documentation'
  and p.position = 5
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Review, maintenance and documentation portfolio',
    summary = 'Validate documentation and maintain it as products change.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'technical-writing-documentation'
  and p.position = 6
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Technical review, usability testing and maintenance',
    objectives = '["Test instructions, resolve ambiguity and establish ownership and update triggers."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'technical-writing-documentation'
  and p.position = 6
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Final documentation set',
    objectives = '["Deliver a coherent documentation package with traceable sources and review notes."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'technical-writing-documentation'
  and p.position = 6
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';

-- Course: Entrepreneurship: Problem Discovery & Lean Ventures (entrepreneurship-foundations) — 6 phases, 12 lessons
update public.courses set title = 'Entrepreneurship: Problem Discovery & Lean Ventures', publication_status = 'published', updated_at = now() where slug = 'entrepreneurship-foundations';
update public.phases p
set title = 'Entrepreneurial thinking and opportunity',
    summary = 'Explain entrepreneurship and distinguish a real opportunity from an untested idea.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'entrepreneurship-foundations'
  and p.position = 1
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Entrepreneurship, value creation and venture types',
    objectives = '["Compare venture models, value propositions, uncertainty and stakeholder value."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'entrepreneurship-foundations'
  and p.position = 1
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Opportunity recognition and problem framing',
    objectives = '["Identify meaningful problems and frame them without prematurely prescribing a solution."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'entrepreneurship-foundations'
  and p.position = 1
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Customer discovery and evidence',
    summary = 'Investigate customer needs using ethical, evidence-led discovery methods.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'entrepreneurship-foundations'
  and p.position = 2
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Customer segments and problem hypotheses',
    objectives = '["Define target users, contexts, pains, gains and assumptions."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'entrepreneurship-foundations'
  and p.position = 2
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Interviews, observation and evidence quality',
    objectives = '["Plan non-leading interviews, record evidence and distinguish opinion from behaviour."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'entrepreneurship-foundations'
  and p.position = 2
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Value proposition and solution design',
    summary = 'Develop a solution hypothesis that addresses a validated customer problem.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'entrepreneurship-foundations'
  and p.position = 3
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Value proposition design',
    objectives = '["Connect customer jobs, pains and gains to a specific offer."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'entrepreneurship-foundations'
  and p.position = 3
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Solution concepts and prioritisation',
    objectives = '["Generate alternatives and prioritise using desirability, feasibility and viability."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'entrepreneurship-foundations'
  and p.position = 3
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Business models and market validation',
    summary = 'Describe how a venture creates, delivers and captures value.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'entrepreneurship-foundations'
  and p.position = 4
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Business model patterns and revenue logic',
    objectives = '["Map customers, channels, partners, activities, costs and revenue."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'entrepreneurship-foundations'
  and p.position = 4
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Competitor analysis and market testing',
    objectives = '["Assess alternatives and test demand using proportionate experiments."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'entrepreneurship-foundations'
  and p.position = 4
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Lean experimentation and venture operations',
    summary = 'Run experiments, interpret results and plan essential operations.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'entrepreneurship-foundations'
  and p.position = 5
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Minimum viable products and experiment design',
    objectives = '["Define hypotheses, success measures and the smallest useful test."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'entrepreneurship-foundations'
  and p.position = 5
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Metrics, unit economics and operational basics',
    objectives = '["Estimate costs, pricing, contribution and operational constraints with transparent assumptions."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'entrepreneurship-foundations'
  and p.position = 5
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Launch planning and venture pitch',
    summary = 'Prepare a responsible launch plan and communicate the venture case.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'entrepreneurship-foundations'
  and p.position = 6
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Go-to-market, risk and execution roadmap',
    objectives = '["Plan early adopters, channels, milestones, risks and legal/ethical checks."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'entrepreneurship-foundations'
  and p.position = 6
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Final validated venture proposal and pitch',
    objectives = '["Present problem evidence, solution, business model, test results and next steps."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'entrepreneurship-foundations'
  and p.position = 6
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';

-- Course: Business Planning & Operating Models (business-planning-operating-models) — 6 phases, 12 lessons
update public.courses set title = 'Business Planning & Operating Models', publication_status = 'published', updated_at = now() where slug = 'business-planning-operating-models';
update public.phases p
set title = 'Business planning foundations',
    summary = 'Explain the purpose, audience and limitations of a business plan.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'business-planning-operating-models'
  and p.position = 1
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Business plan structure and decision purpose',
    objectives = '["Distinguish planning for internal execution, lending, investment and grants."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'business-planning-operating-models'
  and p.position = 1
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Business concept, objectives and assumptions',
    objectives = '["Define the business proposition, measurable objectives and key assumptions."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'business-planning-operating-models'
  and p.position = 1
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Market and customer analysis',
    summary = 'Assess target customers, market conditions and competitive alternatives.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'business-planning-operating-models'
  and p.position = 2
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Market segmentation and customer research',
    objectives = '["Estimate customer groups, demand drivers and buying behaviour."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'business-planning-operating-models'
  and p.position = 2
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Industry, competitor and positioning analysis',
    objectives = '["Compare competitors, substitutes, barriers and differentiated positioning."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'business-planning-operating-models'
  and p.position = 2
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Strategy and business model',
    summary = 'Translate market insight into a coherent strategy and operating model.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'business-planning-operating-models'
  and p.position = 3
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Value proposition and strategic choices',
    objectives = '["Define customer value, differentiation and strategic trade-offs."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'business-planning-operating-models'
  and p.position = 3
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Business model and operating design',
    objectives = '["Map revenue, channels, partners, resources, processes and cost drivers."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'business-planning-operating-models'
  and p.position = 3
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Marketing and sales planning',
    summary = 'Design a practical route to customer acquisition, conversion and retention.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'business-planning-operating-models'
  and p.position = 4
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Marketing strategy, channels and budget',
    objectives = '["Select channels based on customer behaviour, objectives and available resources."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'business-planning-operating-models'
  and p.position = 4
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Sales process, pricing and customer retention',
    objectives = '["Plan lead handling, pricing logic, conversion, service and repeat business."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'business-planning-operating-models'
  and p.position = 4
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Operations, people and risk',
    summary = 'Plan the resources, controls and people needed to deliver consistently.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'business-planning-operating-models'
  and p.position = 5
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Operations, suppliers and capacity planning',
    objectives = '["Define workflows, facilities, technology, suppliers and capacity constraints."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'business-planning-operating-models'
  and p.position = 5
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Team, compliance and risk management',
    objectives = '["Identify roles, governance, regulatory obligations and material risks."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'business-planning-operating-models'
  and p.position = 5
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Financial planning and business plan presentation',
    summary = 'Build defensible financial assumptions and communicate a complete plan.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'business-planning-operating-models'
  and p.position = 6
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Startup costs, cash flow and break-even',
    objectives = '["Prepare assumptions-based forecasts and test cash requirements and break-even."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'business-planning-operating-models'
  and p.position = 6
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Final integrated business plan',
    objectives = '["Produce an executive-ready plan with strategy, operations, financials and implementation milestones."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'business-planning-operating-models'
  and p.position = 6
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';

-- Course: Digital Marketing Foundations (digital-marketing-foundations) — 8 phases, 16 lessons
update public.courses set title = 'Digital Marketing Foundations', publication_status = 'published', updated_at = now() where slug = 'digital-marketing-foundations';
update public.phases p
set title = 'Digital marketing foundations',
    summary = 'Explain the digital marketing environment and connect objectives to customer needs.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'digital-marketing-foundations'
  and p.position = 1
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Digital channels, customer journeys and funnel models',
    objectives = '["Compare owned, paid and earned channels across awareness, consideration and conversion."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'digital-marketing-foundations'
  and p.position = 1
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Marketing objectives, audiences and measurement',
    objectives = '["Set measurable objectives and define audiences, conversion events and baselines."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'digital-marketing-foundations'
  and p.position = 1
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Market research and content strategy',
    summary = 'Use audience and market insight to plan useful, consistent content.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'digital-marketing-foundations'
  and p.position = 2
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Audience research, personas and intent',
    objectives = '["Develop evidence-based audience profiles and search/social intent hypotheses."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'digital-marketing-foundations'
  and p.position = 2
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Content pillars, messaging and editorial planning',
    objectives = '["Create message themes, content formats, calendars and distribution plans."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'digital-marketing-foundations'
  and p.position = 2
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Search and organic discovery',
    summary = 'Improve discoverability through search intent, on-page practice and technical fundamentals.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'digital-marketing-foundations'
  and p.position = 3
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Keyword research and search intent',
    objectives = '["Map keywords to user needs and appropriate content types."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'digital-marketing-foundations'
  and p.position = 3
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'On-page SEO and technical discovery basics',
    objectives = '["Apply titles, headings, internal links, metadata, crawlability and accessibility basics."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'digital-marketing-foundations'
  and p.position = 3
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Paid advertising and campaign design',
    summary = 'Plan paid campaigns with clear targeting, creative, budgets and measurement.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'digital-marketing-foundations'
  and p.position = 4
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Paid search and social campaign structure',
    objectives = '["Define campaign objectives, audiences, ad groups, placements and conversion tracking."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'digital-marketing-foundations'
  and p.position = 4
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Ad creative, landing pages and budget control',
    objectives = '["Align message, offer and landing page; manage spend and test variants."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'digital-marketing-foundations'
  and p.position = 4
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Email, conversion and customer relationships',
    summary = 'Use permission-based communication and improve conversion responsibly.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'digital-marketing-foundations'
  and p.position = 5
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Email marketing, segmentation and automation',
    objectives = '["Design consent-based lists, useful sequences and lifecycle communication."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'digital-marketing-foundations'
  and p.position = 5
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Landing pages, conversion optimisation and retention',
    objectives = '["Diagnose friction and test changes against meaningful conversion metrics."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'digital-marketing-foundations'
  and p.position = 5
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Analytics and campaign optimisation',
    summary = 'Interpret performance data and improve marketing decisions.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'digital-marketing-foundations'
  and p.position = 6
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Analytics, attribution and reporting',
    objectives = '["Read channel metrics, distinguish correlation from causation and report limitations."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'digital-marketing-foundations'
  and p.position = 6
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Integrated digital campaign project',
    objectives = '["Plan and evaluate an integrated campaign with audience, content, budget and KPI rationale."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'digital-marketing-foundations'
  and p.position = 6
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Marketing strategy and channel integration',
    summary = 'Coordinate channels into a coherent strategy and operating rhythm.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'digital-marketing-foundations'
  and p.position = 7
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Channel mix, consistency and resource allocation',
    objectives = '["Balance channel roles, costs, timing and audience overlap."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'digital-marketing-foundations'
  and p.position = 7
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Marketing ethics, privacy and brand trust',
    objectives = '["Apply consent, disclosure, data minimisation and responsible persuasion."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'digital-marketing-foundations'
  and p.position = 7
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Capstone campaign and performance review',
    summary = 'Demonstrate the ability to plan, execute conceptually and evaluate a campaign.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'digital-marketing-foundations'
  and p.position = 8
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Campaign brief and implementation plan',
    objectives = '["Produce a campaign brief, creative plan, tracking specification and delivery schedule."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'digital-marketing-foundations'
  and p.position = 8
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Final campaign report and optimisation recommendations',
    objectives = '["Present expected or supplied performance evidence, lessons and next experiments."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'digital-marketing-foundations'
  and p.position = 8
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';

-- Course: Social Media, Community & Brand Growth (social-media-community-growth) — 6 phases, 12 lessons
update public.courses set title = 'Social Media, Community & Brand Growth', publication_status = 'published', updated_at = now() where slug = 'social-media-community-growth';
update public.phases p
set title = 'Social media strategy foundations',
    summary = 'Define platform roles, audience needs and measurable social objectives.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'social-media-community-growth'
  and p.position = 1
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Social platforms, formats and audience behaviour',
    objectives = '["Compare platform contexts, content formats and audience expectations."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'social-media-community-growth'
  and p.position = 1
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Social objectives, positioning and account audit',
    objectives = '["Audit presence and translate organisational goals into social objectives."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'social-media-community-growth'
  and p.position = 1
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Brand voice and content planning',
    summary = 'Create a recognisable brand presence and sustainable content system.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'social-media-community-growth'
  and p.position = 2
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Brand voice, visual consistency and messaging',
    objectives = '["Define voice attributes, message boundaries and visual consistency."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'social-media-community-growth'
  and p.position = 2
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Content pillars, calendars and production workflows',
    objectives = '["Build a balanced calendar and a repeatable approval and production process."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'social-media-community-growth'
  and p.position = 2
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Content creation and platform publishing',
    summary = 'Create platform-native content and publish it accessibly and consistently.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'social-media-community-growth'
  and p.position = 3
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Writing captions, hooks and calls to action',
    objectives = '["Write concise, platform-appropriate captions with clear and honest calls to action."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'social-media-community-growth'
  and p.position = 3
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Short-form video, visuals and accessibility',
    objectives = '["Plan short-form content with captions, readable design and accessible alternatives."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'social-media-community-growth'
  and p.position = 3
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Community management and engagement',
    summary = 'Build healthy communities through responsive and consistent interaction.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'social-media-community-growth'
  and p.position = 4
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Community guidelines, moderation and response practice',
    objectives = '["Set standards and respond to questions, criticism and harmful behaviour."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'social-media-community-growth'
  and p.position = 4
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Engagement, conversations and relationship building',
    objectives = '["Use listening, participation and useful interaction rather than vanity metrics."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'social-media-community-growth'
  and p.position = 4
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Growth, collaboration and social campaigns',
    summary = 'Develop sustainable growth and manage campaigns with partners and creators.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'social-media-community-growth'
  and p.position = 5
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Organic growth, collaborations and creator partnerships',
    objectives = '["Evaluate collaboration fit, disclosure, audience relevance and outcomes."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'social-media-community-growth'
  and p.position = 5
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Social campaigns and paid amplification',
    objectives = '["Plan campaign mechanics, targeting, creative variants and spend limits."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'social-media-community-growth'
  and p.position = 5
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Analytics, reputation and crisis response',
    summary = 'Measure social performance and respond proportionately to reputational issues.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'social-media-community-growth'
  and p.position = 6
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Social metrics, reporting and content experiments',
    objectives = '["Interpret reach, engagement, clicks, conversions and retention in context."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'social-media-community-growth'
  and p.position = 6
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Reputation monitoring and crisis communication',
    objectives = '["Triage issues, verify facts, escalate appropriately and communicate transparently."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'social-media-community-growth'
  and p.position = 6
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';

-- Course: Graphic Design Foundations (graphic-design-foundations) — 8 phases, 16 lessons
update public.courses set title = 'Graphic Design Foundations', publication_status = 'published', updated_at = now() where slug = 'graphic-design-foundations';
update public.phases p
set title = 'Visual communication foundations',
    summary = 'Explain how design communicates meaning and apply core visual principles.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'graphic-design-foundations'
  and p.position = 1
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Purpose, audience and visual communication',
    objectives = '["Translate communication goals and audience needs into design requirements."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'graphic-design-foundations'
  and p.position = 1
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Composition, hierarchy and balance',
    objectives = '["Use alignment, proximity, contrast, repetition and visual hierarchy."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'graphic-design-foundations'
  and p.position = 1
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Typography and colour',
    summary = 'Select and combine type and colour to improve readability and meaning.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'graphic-design-foundations'
  and p.position = 2
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Typography, type anatomy and pairing',
    objectives = '["Choose typefaces, establish hierarchy and manage legibility."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'graphic-design-foundations'
  and p.position = 2
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Colour theory, palettes and accessibility',
    objectives = '["Build purposeful palettes and check contrast and colour accessibility."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'graphic-design-foundations'
  and p.position = 2
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Layout, grids and imagery',
    summary = 'Organise content consistently and use imagery responsibly.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'graphic-design-foundations'
  and p.position = 3
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Grids, spacing and responsive layout',
    objectives = '["Apply grid systems, spacing scales and layout adaptation."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'graphic-design-foundations'
  and p.position = 3
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Image selection, cropping and visual integrity',
    objectives = '["Select, crop and edit imagery while respecting rights and representation."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'graphic-design-foundations'
  and p.position = 3
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Design tools and production workflow',
    summary = 'Use design software and organise editable production files.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'graphic-design-foundations'
  and p.position = 4
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Vector, raster and layout workflows',
    objectives = '["Choose appropriate tools and formats for different design outputs."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'graphic-design-foundations'
  and p.position = 4
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Layers, assets, file formats and export settings',
    objectives = '["Organise files and export suitable print and digital deliverables."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'graphic-design-foundations'
  and p.position = 4
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Brand identity and applied design',
    summary = 'Create consistent design systems for real communication needs.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'graphic-design-foundations'
  and p.position = 5
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Logo systems, identity and brand guidelines',
    objectives = '["Develop identity components and document consistent usage."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'graphic-design-foundations'
  and p.position = 5
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Posters, social graphics and campaign collateral',
    objectives = '["Design coordinated assets for a defined brief and channel."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'graphic-design-foundations'
  and p.position = 5
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Critique, refinement and portfolio',
    summary = 'Evaluate design quality and present a professional body of work.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'graphic-design-foundations'
  and p.position = 6
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Design critique, iteration and accessibility review',
    objectives = '["Use criteria and feedback to improve clarity, consistency and inclusion."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'graphic-design-foundations'
  and p.position = 6
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Final visual communication portfolio',
    objectives = '["Deliver a set of related designs with source files and design rationale."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'graphic-design-foundations'
  and p.position = 6
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Print and digital production',
    summary = 'Prepare accurate assets for production and distribution.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'graphic-design-foundations'
  and p.position = 7
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Print specifications, preflight and production checks',
    objectives = '["Apply resolution, colour mode, bleed, margins and export checks."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'graphic-design-foundations'
  and p.position = 7
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Digital optimisation and asset handoff',
    objectives = '["Optimise dimensions, formats, file sizes and handoff documentation."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'graphic-design-foundations'
  and p.position = 7
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Professional practice and capstone',
    summary = 'Manage a complete design brief from discovery to delivery.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'graphic-design-foundations'
  and p.position = 8
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Client briefs, scope, licensing and presentation',
    objectives = '["Clarify requirements, manage revisions and respect intellectual property."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'graphic-design-foundations'
  and p.position = 8
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Final integrated brand and campaign design project',
    objectives = '["Present a coherent design solution, rationale, assets and implementation guidance."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'graphic-design-foundations'
  and p.position = 8
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';

-- Course: UI/UX, Visual Thinking & Creative Systems (ui-ux-digital-product-design) — 6 phases, 12 lessons
update public.courses set title = 'UI/UX, Visual Thinking & Creative Systems', publication_status = 'published', updated_at = now() where slug = 'ui-ux-digital-product-design';
update public.phases p
set title = 'UX foundations and human-centred design',
    summary = 'Explain UX, usability and human-centred design principles.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'ui-ux-digital-product-design'
  and p.position = 1
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'UX, usability and interaction fundamentals',
    objectives = '["Distinguish user experience, interface, usability and accessibility."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'ui-ux-digital-product-design'
  and p.position = 1
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Human-centred design process and problem framing',
    objectives = '["Frame user problems and plan iterative discovery and evaluation."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'ui-ux-digital-product-design'
  and p.position = 1
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'User research and synthesis',
    summary = 'Gather and interpret user evidence to inform design decisions.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'ui-ux-digital-product-design'
  and p.position = 2
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Research methods, recruitment and ethics',
    objectives = '["Choose interviews, surveys, observation and usability methods appropriately."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'ui-ux-digital-product-design'
  and p.position = 2
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Personas, journeys and problem statements',
    objectives = '["Synthesize findings into needs, journeys and evidence-linked problem statements."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'ui-ux-digital-product-design'
  and p.position = 2
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Information architecture and flows',
    summary = 'Organise information and map user tasks into coherent flows.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'ui-ux-digital-product-design'
  and p.position = 3
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Content structure, navigation and taxonomies',
    objectives = '["Design labels, navigation and information relationships."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'ui-ux-digital-product-design'
  and p.position = 3
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Task flows, user flows and edge cases',
    objectives = '["Map happy paths, errors, empty states and recovery paths."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'ui-ux-digital-product-design'
  and p.position = 3
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Wireframing and interaction design',
    summary = 'Translate requirements into testable layouts and interaction behaviour.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'ui-ux-digital-product-design'
  and p.position = 4
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Low-fidelity wireframes and layout decisions',
    objectives = '["Create structural wireframes and justify hierarchy and prioritisation."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'ui-ux-digital-product-design'
  and p.position = 4
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Interaction patterns, states and feedback',
    objectives = '["Specify controls, states, validation, feedback and system responses."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'ui-ux-digital-product-design'
  and p.position = 4
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Visual systems and responsive interfaces',
    summary = 'Apply visual design systems and responsive behaviour consistently.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'ui-ux-digital-product-design'
  and p.position = 5
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Design systems, components and tokens',
    objectives = '["Define reusable components, variants, spacing, typography and colour tokens."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'ui-ux-digital-product-design'
  and p.position = 5
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Responsive design and accessibility',
    objectives = '["Design across viewports and apply keyboard, contrast and semantic accessibility principles."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'ui-ux-digital-product-design'
  and p.position = 5
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Prototyping and usability evaluation',
    summary = 'Build prototypes and evaluate them with structured usability methods.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'ui-ux-digital-product-design'
  and p.position = 6
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Interactive prototyping and design handoff',
    objectives = '["Create realistic prototypes and document interaction specifications."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'ui-ux-digital-product-design'
  and p.position = 6
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Usability testing, findings and iteration',
    objectives = '["Plan tasks, observe users, prioritise findings and revise the design."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'ui-ux-digital-product-design'
  and p.position = 6
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';

-- Course: Web Development, Git Version Control & Team Tools (web-development-and-git) — 6 phases, 12 lessons
update public.courses set title = 'Web Development, Git Version Control & Team Tools', publication_status = 'published', updated_at = now() where slug = 'web-development-and-git';
update public.phases p
set title = 'Web foundations and development workflow',
    summary = 'Explain how the web works and set up a disciplined development environment.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'web-development-and-git'
  and p.position = 1
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Internet, HTTP, browsers and client-server architecture',
    objectives = '["Trace a browser request and explain DNS, HTTP, servers and browser rendering."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'web-development-and-git'
  and p.position = 1
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Development environment, terminal and project structure',
    objectives = '["Set up tools, navigate the terminal and organise a maintainable project."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'web-development-and-git'
  and p.position = 1
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'HTML and semantic structure',
    summary = 'Build accessible, meaningful document structures using HTML.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'web-development-and-git'
  and p.position = 2
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'HTML document structure and semantic elements',
    objectives = '["Use landmarks, headings, links, lists, tables and appropriate semantic elements."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'web-development-and-git'
  and p.position = 2
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Forms, validation and accessible content',
    objectives = '["Build usable forms with labels, native constraints and accessible error handling."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'web-development-and-git'
  and p.position = 2
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'CSS and responsive presentation',
    summary = 'Style interfaces with maintainable CSS and responsive layout techniques.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'web-development-and-git'
  and p.position = 3
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Selectors, cascade, box model and typography',
    objectives = '["Explain specificity, inheritance, sizing, spacing and readable type."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'web-development-and-git'
  and p.position = 3
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Flexbox, Grid and responsive design',
    objectives = '["Build layouts that adapt to screen sizes and content variation."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'web-development-and-git'
  and p.position = 3
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'JavaScript and browser interaction',
    summary = 'Use JavaScript to implement logic and interactive browser behaviour.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'web-development-and-git'
  and p.position = 4
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'JavaScript fundamentals, data and control flow',
    objectives = '["Work with values, functions, arrays, objects and control structures."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'web-development-and-git'
  and p.position = 4
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'DOM, events, forms and asynchronous requests',
    objectives = '["Handle user events, update the DOM and work with asynchronous data."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'web-development-and-git'
  and p.position = 4
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Git and collaborative development',
    summary = 'Track changes and collaborate safely using version control.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'web-development-and-git'
  and p.position = 5
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Git repositories, commits and branching',
    objectives = '["Use status, add, commit, log, branch and merge in a controlled workflow."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'web-development-and-git'
  and p.position = 5
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Pull requests, conflict resolution and team conventions',
    objectives = '["Review changes, resolve conflicts and document collaborative decisions."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'web-development-and-git'
  and p.position = 5
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Web architecture, APIs and deployment concepts',
    summary = 'Connect frontends to services and understand deployment fundamentals.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'web-development-and-git'
  and p.position = 6
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'REST APIs, JSON and frontend data integration',
    objectives = '["Make requests, handle responses, loading, errors and data validation."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'web-development-and-git'
  and p.position = 6
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Builds, environments, hosting and deployment workflow',
    objectives = '["Explain build output, environment configuration, hosting and release verification."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'web-development-and-git'
  and p.position = 6
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';

-- Course: Frontend Development Foundations (frontend-development-foundations) — 8 phases, 16 lessons
update public.courses set title = 'Frontend Development Foundations', publication_status = 'published', updated_at = now() where slug = 'frontend-development-foundations';
update public.phases p
set title = 'Frontend engineering foundations',
    summary = 'Understand frontend responsibilities and establish a reliable project workflow.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'frontend-development-foundations'
  and p.position = 1
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Frontend architecture and browser execution',
    objectives = '["Explain browser rendering, application structure and separation of concerns."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'frontend-development-foundations'
  and p.position = 1
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Tooling, package management and development scripts',
    objectives = '["Use a package manager, scripts, dependencies and local development tooling."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'frontend-development-foundations'
  and p.position = 1
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Modern JavaScript and modular code',
    summary = 'Write maintainable JavaScript using modern language features and modules.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'frontend-development-foundations'
  and p.position = 2
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Modern JavaScript syntax and data modelling',
    objectives = '["Use destructuring, spread, modules, objects, arrays and clear data transformations."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'frontend-development-foundations'
  and p.position = 2
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Async programming, errors and API integration',
    objectives = '["Handle promises, async/await, errors, cancellation and API states."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'frontend-development-foundations'
  and p.position = 2
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Component-driven interface development',
    summary = 'Build reusable interfaces with a consistent component model.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'frontend-development-foundations'
  and p.position = 3
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Components, props, state and composition',
    objectives = '["Separate concerns and design predictable component interfaces."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'frontend-development-foundations'
  and p.position = 3
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Forms, validation and state management',
    objectives = '["Manage user input, validation, shared state and derived UI."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'frontend-development-foundations'
  and p.position = 3
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Routing and application architecture',
    summary = 'Organise multi-page application experiences and protect navigation flows.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'frontend-development-foundations'
  and p.position = 4
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Client-side routing and route composition',
    objectives = '["Create nested routes, layouts, parameters and not-found handling."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'frontend-development-foundations'
  and p.position = 4
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Data fetching, caching and application state',
    objectives = '["Structure data access, loading/error states and cache invalidation."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'frontend-development-foundations'
  and p.position = 4
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Quality, accessibility and performance',
    summary = 'Improve reliability and user experience through systematic quality practices.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'frontend-development-foundations'
  and p.position = 5
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Frontend testing and debugging',
    objectives = '["Test critical behaviour, isolate defects and use browser debugging tools."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'frontend-development-foundations'
  and p.position = 5
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Accessibility, performance and responsive quality',
    objectives = '["Apply semantic accessibility, performance budgets and responsive verification."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'frontend-development-foundations'
  and p.position = 5
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Integration, security and release',
    summary = 'Integrate services and prepare a controlled frontend release.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'frontend-development-foundations'
  and p.position = 6
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Authentication, authorisation and secure frontend patterns',
    objectives = '["Handle sessions, protected routes and untrusted input without relying on UI gates alone."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'frontend-development-foundations'
  and p.position = 6
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Build, deployment, monitoring and final frontend project',
    objectives = '["Configure builds, verify production behaviour and present a complete frontend application."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'frontend-development-foundations'
  and p.position = 6
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Advanced interface patterns and maintainability',
    summary = 'Improve larger applications through resilient patterns and maintainable structure.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'frontend-development-foundations'
  and p.position = 7
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Reusable patterns, error boundaries and resilience',
    objectives = '["Handle failure states, reusable abstractions and graceful recovery."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'frontend-development-foundations'
  and p.position = 7
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Code organisation, refactoring and technical debt',
    objectives = '["Refactor safely, document decisions and manage maintainability trade-offs."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'frontend-development-foundations'
  and p.position = 7
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Portfolio and professional frontend practice',
    summary = 'Demonstrate frontend competency through a documented, tested project.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'frontend-development-foundations'
  and p.position = 8
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Project planning, review and technical documentation',
    objectives = '["Define scope, acceptance criteria, architecture and handoff documentation."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'frontend-development-foundations'
  and p.position = 8
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Final frontend application and demonstration',
    objectives = '["Deliver a working application with source control, tests and a clear technical walkthrough."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'frontend-development-foundations'
  and p.position = 8
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';

-- Course: Data Analysis, Artificial Intelligence & Machine Learning (data-analysis-ai-machine-learning) — 6 phases, 12 lessons
update public.courses set title = 'Data Analysis, Artificial Intelligence & Machine Learning', publication_status = 'published', updated_at = now() where slug = 'data-analysis-ai-machine-learning';
update public.phases p
set title = 'Data literacy, analytical thinking and data quality',
    summary = 'Frame answerable analytical questions and assess data sources, quality, ethics and privacy.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'data-analysis-ai-machine-learning'
  and p.position = 1
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Data types, sources and analytical questions',
    objectives = '["Identify structured and unstructured data, units, granularity and suitable analytical questions."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'data-analysis-ai-machine-learning'
  and p.position = 1
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Data quality, ethics and privacy',
    objectives = '["Assess completeness, accuracy, bias, consent and safe data handling."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'data-analysis-ai-machine-learning'
  and p.position = 1
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Data preparation and exploratory analysis',
    summary = 'Prepare datasets and explore patterns before drawing conclusions.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'data-analysis-ai-machine-learning'
  and p.position = 2
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Data cleaning, missing values and transformations',
    objectives = '["Detect duplicates, inconsistent values, missingness and transformation risks."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'data-analysis-ai-machine-learning'
  and p.position = 2
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Exploratory analysis and descriptive statistics',
    objectives = '["Use distributions, summaries and visual exploration to understand data."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'data-analysis-ai-machine-learning'
  and p.position = 2
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Spreadsheets, SQL and data management',
    summary = 'Use spreadsheets and relational queries to organise, retrieve and validate data.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'data-analysis-ai-machine-learning'
  and p.position = 3
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Spreadsheet analysis, formulas and pivot tables',
    objectives = '["Apply formulas, lookups, sorting, validation, pivot tables and appropriate charts."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'data-analysis-ai-machine-learning'
  and p.position = 3
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Relational concepts, SQL and reproducible queries',
    objectives = '["Use SELECT, filtering, aggregation and joins; understand keys and relationships."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'data-analysis-ai-machine-learning'
  and p.position = 3
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Visualisation and statistical reasoning',
    summary = 'Communicate patterns and uncertainty without misleading audiences.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'data-analysis-ai-machine-learning'
  and p.position = 4
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Chart selection, visual encoding and dashboard design',
    objectives = '["Choose charts and visual encodings that match the analytical question."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'data-analysis-ai-machine-learning'
  and p.position = 4
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Sampling, correlation, uncertainty and interpretation',
    objectives = '["Distinguish association from causation and explain analytical limitations."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'data-analysis-ai-machine-learning'
  and p.position = 4
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Python, AI and machine learning foundations',
    summary = 'Use computational tools and explain the foundations and limits of machine learning.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'data-analysis-ai-machine-learning'
  and p.position = 5
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Python for data analysis and reproducibility',
    objectives = '["Use notebooks, data frames, transformations and documented analytical workflows."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'data-analysis-ai-machine-learning'
  and p.position = 5
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'AI, machine learning and model evaluation',
    objectives = '["Distinguish common learning approaches and explain data splitting, leakage, baselines and evaluation metrics."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'data-analysis-ai-machine-learning'
  and p.position = 5
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Applied analytics and capstone',
    summary = 'Complete an end-to-end analysis and communicate defensible recommendations.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'data-analysis-ai-machine-learning'
  and p.position = 6
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Applied analytical project and model-risk review',
    objectives = '["Select an appropriate problem, analyse data and assess risks and limitations."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'data-analysis-ai-machine-learning'
  and p.position = 6
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Final data analysis report and presentation',
    objectives = '["Deliver a reproducible analysis, visual report and evidence-based recommendations."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'data-analysis-ai-machine-learning'
  and p.position = 6
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';

-- Course: CVs, Interviews, Portfolios & Career Growth (cv-interviews-and-portfolio) — 6 phases, 12 lessons
update public.courses set title = 'CVs, Interviews, Portfolios & Career Growth', publication_status = 'published', updated_at = now() where slug = 'cv-interviews-and-portfolio';
update public.phases p
set title = 'Career direction and professional positioning',
    summary = 'Identify career goals and communicate a credible professional proposition.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'cv-interviews-and-portfolio'
  and p.position = 1
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Career goals, role research and skills inventory',
    objectives = '["Analyse target roles and map existing evidence to required competencies."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'cv-interviews-and-portfolio'
  and p.position = 1
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Professional value proposition and career narrative',
    objectives = '["Create a concise, truthful narrative linking strengths, evidence and goals."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'cv-interviews-and-portfolio'
  and p.position = 1
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'CV and resume foundations',
    summary = 'Understand CV/resume conventions and choose an appropriate structure.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'cv-interviews-and-portfolio'
  and p.position = 2
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'CV versus resume, formats and section strategy',
    objectives = '["Select a format based on region, career stage and role expectations."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'cv-interviews-and-portfolio'
  and p.position = 2
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Achievement statements and evidence-based bullet writing',
    objectives = '["Write specific bullets using action, context, contribution and outcome."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'cv-interviews-and-portfolio'
  and p.position = 2
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'ATS-aware application documents',
    summary = 'Prepare readable application documents that match role requirements honestly.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'cv-interviews-and-portfolio'
  and p.position = 3
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Job description analysis and keyword alignment',
    objectives = '["Extract relevant skills and terms without keyword stuffing or fabrication."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'cv-interviews-and-portfolio'
  and p.position = 3
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Formatting, tailoring and quality assurance',
    objectives = '["Create clear, accessible documents and check consistency and accuracy."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'cv-interviews-and-portfolio'
  and p.position = 3
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Cover letters and professional applications',
    summary = 'Write targeted applications that connect evidence to employer needs.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'cv-interviews-and-portfolio'
  and p.position = 4
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Cover letter structure and persuasive evidence',
    objectives = '["Write concise, specific letters tied to role requirements."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'cv-interviews-and-portfolio'
  and p.position = 4
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Application tracking and professional correspondence',
    objectives = '["Manage applications and write appropriate follow-up communication."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'cv-interviews-and-portfolio'
  and p.position = 4
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Interview preparation and performance',
    summary = 'Prepare for structured interviews and communicate evidence clearly.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'cv-interviews-and-portfolio'
  and p.position = 5
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Interview formats and STAR evidence',
    objectives = '["Prepare truthful examples using situation, task, action and result."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'cv-interviews-and-portfolio'
  and p.position = 5
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Technical, behavioural and remote interview practice',
    objectives = '["Practise role-specific questions, clarification and professional online presence."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'cv-interviews-and-portfolio'
  and p.position = 5
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Portfolio and professional profile',
    summary = 'Present work evidence in a way that supports evaluation and opportunity.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'cv-interviews-and-portfolio'
  and p.position = 6
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Portfolio selection, case studies and presentation',
    objectives = '["Select work and explain problem, role, process, decisions and outcomes."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'cv-interviews-and-portfolio'
  and p.position = 6
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Professional profiles, networking and references',
    objectives = '["Maintain accurate profiles and build professional relationships."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'cv-interviews-and-portfolio'
  and p.position = 6
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';

-- Course: Freelancing, Client Management, Networking & Personal Finance (freelancing-clients-and-personal-finance) — 6 phases, 12 lessons
update public.courses set title = 'Freelancing, Client Management, Networking & Personal Finance', publication_status = 'published', updated_at = now() where slug = 'freelancing-clients-and-personal-finance';
update public.phases p
set title = 'Freelancing foundations and positioning',
    summary = 'Understand freelance work models and define a focused service proposition.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'freelancing-clients-and-personal-finance'
  and p.position = 1
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Freelance markets, work models and expectations',
    objectives = '["Compare marketplaces, direct clients, retainers and project-based work."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'freelancing-clients-and-personal-finance'
  and p.position = 1
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Niche, service offer and professional positioning',
    objectives = '["Define a target client, service scope, differentiator and credible proof."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'freelancing-clients-and-personal-finance'
  and p.position = 1
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Portfolio, prospecting and client acquisition',
    summary = 'Build proof of capability and identify suitable prospective clients.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'freelancing-clients-and-personal-finance'
  and p.position = 2
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Portfolio evidence and service case studies',
    objectives = '["Present relevant work, process, outcomes and limitations truthfully."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'freelancing-clients-and-personal-finance'
  and p.position = 2
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Prospecting, proposals and platform profiles',
    objectives = '["Research prospects and prepare tailored outreach and proposals."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'freelancing-clients-and-personal-finance'
  and p.position = 2
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Scoping, pricing and negotiation',
    summary = 'Define deliverables and negotiate terms based on value, effort and risk.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'freelancing-clients-and-personal-finance'
  and p.position = 3
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Discovery, requirements and project scoping',
    objectives = '["Clarify goals, deliverables, exclusions, dependencies and acceptance criteria."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'freelancing-clients-and-personal-finance'
  and p.position = 3
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Pricing, estimates and negotiation',
    objectives = '["Estimate effort and costs, set boundaries and negotiate transparently."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'freelancing-clients-and-personal-finance'
  and p.position = 3
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Contracts and project delivery',
    summary = 'Manage agreements and deliver work predictably.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'freelancing-clients-and-personal-finance'
  and p.position = 4
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Contracts, milestones, payment terms and intellectual property',
    objectives = '["Understand essential clauses and when professional legal advice is needed."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'freelancing-clients-and-personal-finance'
  and p.position = 4
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Project planning, communication and delivery',
    objectives = '["Manage schedules, updates, revisions, quality and client approvals."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'freelancing-clients-and-personal-finance'
  and p.position = 4
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Client relationships and business operations',
    summary = 'Maintain client trust and operate a sustainable freelance practice.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'freelancing-clients-and-personal-finance'
  and p.position = 5
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Client communication, feedback and conflict resolution',
    objectives = '["Handle feedback, scope changes, disputes and difficult conversations."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'freelancing-clients-and-personal-finance'
  and p.position = 5
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Record keeping, taxes, cash flow and financial discipline',
    objectives = '["Track income, expenses, reserves and local compliance obligations."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'freelancing-clients-and-personal-finance'
  and p.position = 5
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.phases p
set title = 'Growth, networking and professional resilience',
    summary = 'Develop repeat business and improve the freelance business over time.',
    publication_status = 'published'
from public.courses c
where p.course_id = c.id
  and c.slug = 'freelancing-clients-and-personal-finance'
  and p.position = 6
  and p.publication_status <> 'archived';
update public.lessons l
set title = 'Networking, referrals and repeat-client systems',
    objectives = '["Build ethical referral relationships and follow-up processes."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'freelancing-clients-and-personal-finance'
  and p.position = 6
  and l.position = 1
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';
update public.lessons l
set title = 'Final freelance business operating plan',
    objectives = '["Present a service strategy, portfolio, pricing model, delivery process and financial plan."]'::jsonb,
    publication_status = 'published'
from public.phases p
join public.courses c on c.id = p.course_id
where l.phase_id = p.id
  and c.slug = 'freelancing-clients-and-personal-finance'
  and p.position = 6
  and l.position = 2
  and p.publication_status <> 'archived'
  and l.publication_status <> 'archived';

-- -----------------------------------------------------------------------------
-- 4. Inside-transaction post-condition assertions (atomic rollback on mismatch)
-- -----------------------------------------------------------------------------
do $$
declare
  v_pub_phases integer;
  v_pub_lessons integer;
  v_empty_obj integer;
  v_dup_phases integer;
  v_al_status text;
begin
  select count(*)::int into v_pub_phases
  from public.phases p join public.courses c on c.id = p.course_id
  where c.slug in ('communication-and-public-speaking',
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
    'freelancing-clients-and-personal-finance') and p.publication_status = 'published';
  if v_pub_phases <> 92 then
    raise exception 'ASSERTION FAILED: expected 92 published flagship phases, got %', v_pub_phases;
  end if;

  select count(*)::int into v_pub_lessons
  from public.lessons l join public.phases p on p.id = l.phase_id join public.courses c on c.id = p.course_id
  where c.slug in ('communication-and-public-speaking',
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
    'freelancing-clients-and-personal-finance') and l.publication_status = 'published';
  if v_pub_lessons <> 184 then
    raise exception 'ASSERTION FAILED: expected 184 published flagship lessons, got %', v_pub_lessons;
  end if;

  select count(*)::int into v_empty_obj
  from public.lessons l join public.phases p on p.id = l.phase_id join public.courses c on c.id = p.course_id
  where c.slug in ('communication-and-public-speaking',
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
    'freelancing-clients-and-personal-finance') and l.publication_status = 'published'
    and jsonb_array_length(coalesce(l.objectives, '[]'::jsonb)) < 1;
  if v_empty_obj <> 0 then
    raise exception 'ASSERTION FAILED: % published flagship lessons are missing objectives', v_empty_obj;
  end if;

  select count(*)::int into v_dup_phases
  from (
    select p.course_id, p.position from public.phases p join public.courses c on c.id = p.course_id
    where c.slug in ('communication-and-public-speaking',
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
    'freelancing-clients-and-personal-finance') and p.publication_status = 'published'
    group by p.course_id, p.position having count(*) > 1
  ) d;
  if v_dup_phases <> 0 then
    raise exception 'ASSERTION FAILED: duplicate published phase positions detected (%)', v_dup_phases;
  end if;

  select publication_status into v_al_status
  from public.courses where slug = 'active-listening-diagnostic-inquiry';
  if v_al_status is distinct from 'archived' then
    raise exception 'ASSERTION FAILED: active-listening-diagnostic-inquiry must stay archived';
  end if;
end $$;

commit;
