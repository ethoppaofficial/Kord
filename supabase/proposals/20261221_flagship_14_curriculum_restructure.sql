-- Supabase proposal package (not an applied migration): 20261221_flagship_14_curriculum_restructure.sql.
-- Full documentation: docs/codebase/04-DATABASE-SUPABASE.md
-- =============================================================================
-- PROPOSAL ONLY — DO NOT APPLY TO PRODUCTION WITHOUT STEP 1 VERIFIED LIVE
-- File: supabase/proposals/20261221_flagship_14_curriculum_restructure.sql
--
-- Implements the owner-approved blueprint:
--   kord_curriculum_architecture_blueprint.md
--
-- Pre-condition:
--   Step 1 (20261220_flagship_14_catalogue_restructure.sql) MUST be applied
--   and verified first (7 categories, 14 active flagship skills, 14 published
--   flagship courses, 92 flagship phases, 184 flagship lessons, and
--   active-listening-diagnostic-inquiry archived).
--
-- Structural outcome (ZERO physical deletions, ZERO content injection):
--   - Active phases:  92 -> 95  (89 retained + 6 new [2 published for moved
--                               existing lessons, 4 draft]; 3 archived)
--   - Active lessons: 184 -> 228 (180 retained published [176 same phase +
--                                4 moved] + 48 new draft shells; 4 archived)
--   - Activities: 32 unlinked activities in the 4 original courses linked to
--                 their parent lesson_id; Data Analysis activity dc8f2d29
--                 moved from emptied old P6 into P7 (position 2).
--   - Capstones:  4 NULL phase_id capstones anchored to their final phase;
--                 Data Analysis capstone re-pointed old P6 -> P7.
--   - Course display title updated on web-development-and-git (slug & ID
--     preserved identically).
--   - No lesson blocks, videos, or assessment questions are written.
--   - Safe to re-run (100% idempotent, transactional).
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. Pre-flight guard: Step 1 must already be applied
-- -----------------------------------------------------------------------------
do $$
declare
  v_pub_courses integer;
  v_active_skills integer;
  v_al_status text;
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'skills' and column_name = 'is_catalogue_active'
  ) then
    raise exception 'Run 20261220_flagship_14_catalogue_restructure.sql before running Step 2 curriculum restructure.';
  end if;

  select count(*)::int into v_active_skills from public.skills where is_catalogue_active = true;
  if v_active_skills <> 14 then
    raise exception 'Expected 14 active flagship skills before Step 2, found %.', v_active_skills;
  end if;

  select count(*)::int into v_pub_courses
  from public.courses
  where publication_status = 'published'
    and slug in (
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
    );
  if v_pub_courses <> 14 then
    raise exception 'Expected 14 published flagship courses before Step 2, found %.', v_pub_courses;
  end if;

  select publication_status into v_al_status
  from public.courses where slug = 'active-listening-diagnostic-inquiry';
  if v_al_status is distinct from 'archived' then
    raise exception 'Expected active-listening-diagnostic-inquiry to remain archived, found %.', v_al_status;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 1. Immutable pre-restructure backup snapshot (privileged operator only)
-- -----------------------------------------------------------------------------
create schema if not exists curriculum_restructure_backup;
revoke all on schema curriculum_restructure_backup from public, anon, authenticated;

create table if not exists curriculum_restructure_backup.courses_before as select * from public.courses;
create table if not exists curriculum_restructure_backup.phases_before as select * from public.phases;
create table if not exists curriculum_restructure_backup.lessons_before as select * from public.lessons;
create table if not exists curriculum_restructure_backup.activities_before as select * from public.activities;
create table if not exists curriculum_restructure_backup.quizzes_before as select * from public.quizzes;
create table if not exists curriculum_restructure_backup.challenges_before as select * from public.challenges;
create table if not exists curriculum_restructure_backup.manifest (
  item_key text primary key,
  recorded_at timestamptz not null default now(),
  notes jsonb not null default '{}'::jsonb
);
revoke all on all tables in schema curriculum_restructure_backup from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Clarify Track 2 Web Development display title (slug & course ID preserved)
-- -----------------------------------------------------------------------------
update public.courses
set title = 'Git Version Control, Debugging & Team Engineering',
    updated_at = now()
where slug = 'web-development-and-git'
  and title is distinct from 'Git Version Control, Debugging & Team Engineering';

-- -----------------------------------------------------------------------------
-- 3. Two-phase phase offset + insert 6 new phase shells + reorder/rename 89
--    retained phases (NOTE: Comm P2 and Data Analysis P4 are 'published' so
--    moved existing published lessons e891d817 and 4baa2528 stay visible to
--    learners under RLS; all 4 new lesson-empty phases stay 'draft'.)
-- -----------------------------------------------------------------------------
update public.phases
set position = position + 1000
where course_id in (select id from public.courses where slug in (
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
  ))
  and position < 1000;

-- 3a. Insert / upsert 6 new phase shells (deterministic UUIDs)
insert into public.phases (id, course_id, skill_id, position, title, summary, objectives, difficulty, est_hours, publication_status)
values ('4d1617d4-aa72-5225-a395-02d5843d4cbf'::uuid, (select id from public.courses where slug = 'communication-and-public-speaking'), (select id from public.skills where slug = 'active-listening'), 2, 'Active Listening & Diagnostic Inquiry', 'Give flagship skill Active Listening dedicated coverage: reflective paraphrasing, open inquiry funneling, emotion labeling, and productive silence.', '["Paraphrase content and intent accurately before replying","Formulate non-leading open questions using a discovery funnel","Label unspoken emotions neutrally and hold productive silence"]'::jsonb, 'Beginner', 3.5, 'published')
on conflict (id) do update set
  position = excluded.position,
  title = excluded.title,
  summary = excluded.summary,
  objectives = excluded.objectives,
  difficulty = excluded.difficulty,
  est_hours = excluded.est_hours,
  publication_status = excluded.publication_status;
insert into public.phases (id, course_id, skill_id, position, title, summary, objectives, difficulty, est_hours, publication_status)
values ('ed5e14d0-d8e8-5715-a6f8-1a7f0f357f05'::uuid, (select id from public.courses where slug = 'creative-writing-foundations'), (select id from public.skills where slug = 'creative-writing'), 2, 'Setting, Atmosphere & Narrative Worldbuilding', 'Ground scenes in active physical and social environments that constrain and reveal character rather than serving as wallpaper.', '["Use physical time, place, and rules as active narrative pressure","Filter environmental detail through POV bias to shape mood and tone"]'::jsonb, 'Beginner', 2.5, 'draft')
on conflict (id) do update set
  position = excluded.position,
  title = excluded.title,
  summary = excluded.summary,
  objectives = excluded.objectives,
  difficulty = excluded.difficulty,
  est_hours = excluded.est_hours,
  publication_status = excluded.publication_status;
insert into public.phases (id, course_id, skill_id, position, title, summary, objectives, difficulty, est_hours, publication_status)
values ('681080b3-6ff5-563f-98ec-62630d1f8f4c'::uuid, (select id from public.courses where slug = 'ui-ux-digital-product-design'), (select id from public.skills where slug = 'ui-ux-design'), 1, 'User Research & Problem Framing', 'Ground product design in observed user behavior, structured interviews, and clear problem framing before ideation begins.', '["Select generative vs. evaluative user research methods","Synthesize research notes into journey friction maps and HMW briefs"]'::jsonb, 'Intermediate', 3, 'draft')
on conflict (id) do update set
  position = excluded.position,
  title = excluded.title,
  summary = excluded.summary,
  objectives = excluded.objectives,
  difficulty = excluded.difficulty,
  est_hours = excluded.est_hours,
  publication_status = excluded.publication_status;
insert into public.phases (id, course_id, skill_id, position, title, summary, objectives, difficulty, est_hours, publication_status)
values ('ee3f0c12-f751-5e1e-a4c1-94a35df1361c'::uuid, (select id from public.courses where slug = 'web-development-and-git'), (select id from public.skills where slug = 'web-development'), 4, 'Quality Checks, Automation & Release Hygiene', 'Bridge collaborative Git workflows to automated lint/typecheck/build gates, secret hygiene, semantic versioning, and safe rollbacks.', '["Interpret failing pre-merge CI checks and resolve root causes","Keep secrets out of Git, tag releases, and plan clean rollbacks"]'::jsonb, 'Intermediate', 2.5, 'draft')
on conflict (id) do update set
  position = excluded.position,
  title = excluded.title,
  summary = excluded.summary,
  objectives = excluded.objectives,
  difficulty = excluded.difficulty,
  est_hours = excluded.est_hours,
  publication_status = excluded.publication_status;
insert into public.phases (id, course_id, skill_id, position, title, summary, objectives, difficulty, est_hours, publication_status)
values ('e1af8265-2b01-573b-8550-2b0136ef2229'::uuid, (select id from public.courses where slug = 'data-analysis-ai-machine-learning'), (select id from public.skills where slug = 'data-analysis'), 2, 'Spreadsheet Analysis & Exploratory Data Analysis', 'Build repeatable spreadsheet cleaning models, dynamic lookups, conditional aggregations, and pivot summaries for rapid exploratory analysis.', '["Build repeatable spreadsheet models with lookups and conditional formulas","Slice datasets via pivot tables to surface skew and missing segments"]'::jsonb, 'Intermediate', 3.5, 'draft')
on conflict (id) do update set
  position = excluded.position,
  title = excluded.title,
  summary = excluded.summary,
  objectives = excluded.objectives,
  difficulty = excluded.difficulty,
  est_hours = excluded.est_hours,
  publication_status = excluded.publication_status;
insert into public.phases (id, course_id, skill_id, position, title, summary, objectives, difficulty, est_hours, publication_status)
values ('c2ee965f-4247-5729-a4c8-2c38a3cdda83'::uuid, (select id from public.courses where slug = 'data-analysis-ai-machine-learning'), (select id from public.skills where slug = 'data-analysis'), 4, 'Data Visualization & Decision Storytelling', 'Complete the core Data Analysis pipeline with clarity-first charts, honest scales, uncertainty framing, and executive one-pagers before Applied AI/ML.', '["Match chart types cleanly to the exact comparison question","Prevent misleading scales and present evidence-backed decision memos"]'::jsonb, 'Intermediate', 2.5, 'published')
on conflict (id) do update set
  position = excluded.position,
  title = excluded.title,
  summary = excluded.summary,
  objectives = excluded.objectives,
  difficulty = excluded.difficulty,
  est_hours = excluded.est_hours,
  publication_status = excluded.publication_status;

-- 3b. Reorder & sharpen titles on all 89 retained phases (UUIDs preserved)
update public.phases set position = 1, title = 'Communication Foundations & Listening Context', publication_status = 'published' where id = 'a37791dc-3d3a-9c1a-2ea0-d13fe9246459'::uuid;
update public.phases set position = 3, title = 'Effective Verbal Communication', publication_status = 'published' where id = 'de26ab8c-a851-617c-5422-c354be6c14a7'::uuid;
update public.phases set position = 4, title = 'Non-Verbal Communication & Presence', publication_status = 'published' where id = 'ee983d8d-2805-6161-6ecf-c65338897282'::uuid;
update public.phases set position = 5, title = 'Audience Analysis & Framing', publication_status = 'published' where id = '667f0407-11a9-0e7c-1d61-dc368efd2f01'::uuid;
update public.phases set position = 6, title = 'Presentation Structure', publication_status = 'published' where id = '0094ebe1-50a1-eb7f-a60d-a31d7cf80bbb'::uuid;
update public.phases set position = 7, title = 'Persuasive Communication & Q&A', publication_status = 'published' where id = '093c960b-d447-0ba6-c2ef-5cf102b861cb'::uuid;
update public.phases set position = 8, title = 'Presentation Delivery & Rehearsal', publication_status = 'published' where id = '5b22e202-5186-acaa-dd56-23c790c35cf6'::uuid;
update public.phases set position = 9, title = 'Feedback, Self-Review & Capstone', publication_status = 'published' where id = '150dc5cb-6006-190d-a257-5f17784ef5bb'::uuid;
update public.phases set position = 1, title = 'Prose Craft: Sensory Grounding, POV & Showing', publication_status = 'published' where id = 'a8602a79-407a-8393-c8b8-da1fc498c574'::uuid;
update public.phases set position = 3, title = 'Character Desire, Flaw & Pressure', publication_status = 'published' where id = '2cee3435-3fd3-cfad-f2ab-e3cb32b3839f'::uuid;
update public.phases set position = 4, title = 'Scene Structure & Narrative Pacing', publication_status = 'published' where id = '9b163f74-b560-3bb7-ad01-16a324dbc122'::uuid;
update public.phases set position = 5, title = 'Dialogue, Subtext & Distinct Voice', publication_status = 'published' where id = 'bf1bdae5-83be-ee19-0527-b2467b3434d7'::uuid;
update public.phases set position = 6, title = 'Openings, Hooks & Full Narrative Arcs', publication_status = 'published' where id = '612d21ca-312a-547c-a7e6-08273f6d80c6'::uuid;
update public.phases set position = 7, title = 'Two-Stage Editorial Revision & Capstone', publication_status = 'published' where id = 'e8daafd7-04a1-f5e3-8f70-1bf6c6844a4f'::uuid;
update public.phases set position = 1, title = 'Documentation Strategy, Users & Diataxis', publication_status = 'published' where id = '191567f5-4ac3-1101-b5e4-f62856e45805'::uuid;
update public.phases set position = 2, title = 'Unambiguous Procedures, Troubleshooting & Microcopy', publication_status = 'published' where id = 'fccdd898-ead5-a394-07f5-1325085c6c05'::uuid;
update public.phases set position = 3, title = 'Visual Clarity: Tables, Diagrams & Accessibility', publication_status = 'published' where id = 'e7240d8a-1685-c26b-44e8-1bbe136bf590'::uuid;
update public.phases set position = 4, title = 'API Reference & Developer Documentation', publication_status = 'published' where id = '35caa7bf-7c78-e77c-9703-a503a6670ffa'::uuid;
update public.phases set position = 5, title = 'Style Guides, Editing & Release Communications', publication_status = 'published' where id = '2d5c34de-2be8-ec85-d6e9-aa5f4dcc6bbd'::uuid;
update public.phases set position = 6, title = 'Docs-as-Code, Review & Maintenance', publication_status = 'published' where id = '28535f22-56ee-6c60-4239-326b33bdb121'::uuid;
update public.phases set position = 1, title = 'Opportunity Discovery & Customer Research', publication_status = 'published' where id = 'cdafc95f-8439-7aa4-9097-88388f0d1e9a'::uuid;
update public.phases set position = 2, title = 'Lean Value Propositions & Minimal Validation', publication_status = 'published' where id = 'fbb08209-e8e7-ece6-e1ce-7a61d887dfaf'::uuid;
update public.phases set position = 3, title = 'Simple Unit Economics, Pricing & Bootstrapping', publication_status = 'published' where id = '82c1a8d4-127b-4511-c76b-a64013ce97e4'::uuid;
update public.phases set position = 4, title = 'Early Sales, Trust & Repeatable Acquisition', publication_status = 'published' where id = 'c2f1b19f-0f22-a0f4-1f06-fcbddefa5f57'::uuid;
update public.phases set position = 5, title = 'Day-1 Venture Hygiene, Legal & Partnerships', publication_status = 'published' where id = 'a44b965e-31ac-d5d4-67f6-956f06f35a92'::uuid;
update public.phases set position = 6, title = 'Pivot vs. Persevere, Sustainable Pacing & Capstone', publication_status = 'published' where id = '0a6a29e1-4b16-e3d3-47cd-a6f98fed0a8a'::uuid;
update public.phases set position = 1, title = 'Operating Plans & Strategic Assumptions', publication_status = 'published' where id = '3b3b09c6-24e3-5fee-191f-093fea8c75ca'::uuid;
update public.phases set position = 2, title = 'Driver-Based Financial, Cash & Capacity Modeling', publication_status = 'published' where id = '6693a3b8-dd2e-f9e2-037f-97feea1475dc'::uuid;
update public.phases set position = 3, title = 'Translating Strategy Into Quarterly Execution', publication_status = 'published' where id = '8017a505-ba38-0d5b-6453-5d6e93e1b065'::uuid;
update public.phases set position = 4, title = 'Risk Registers, Scenarios & Contingency Triggers', publication_status = 'published' where id = 'a478d12f-793e-cdad-6e0b-a624bd126a23'::uuid;
update public.phases set position = 5, title = 'Communicating & Stress-Testing the Plan', publication_status = 'published' where id = '0eba751d-f050-102e-83f8-6088908a5c3c'::uuid;
update public.phases set position = 6, title = 'Governance, Resource Reallocation & Refresh Loops', publication_status = 'published' where id = '6da62af6-f984-e21f-b76e-bf925d91eff3'::uuid;
update public.phases set position = 1, title = 'Introduction to Digital Marketing', publication_status = 'published' where id = '6ee2ae2b-51e5-30da-6985-df81dcd26c65'::uuid;
update public.phases set position = 2, title = 'Audience Research & Search Intent', publication_status = 'published' where id = '4fbbb134-2d0a-2a8f-0cd3-2e5d2da2f1ac'::uuid;
update public.phases set position = 3, title = 'Content Marketing & Search (SEO) Fundamentals', publication_status = 'published' where id = 'eef6d687-2e34-9aa3-e674-dc02fe223505'::uuid;
update public.phases set position = 4, title = 'Channel Strategy: Social, Email & Lifecycle Retention', publication_status = 'published' where id = '8927aa09-f63d-ace2-96c4-a60f0deee13b'::uuid;
update public.phases set position = 5, title = 'Conversion Copywriting & Landing Pages', publication_status = 'published' where id = '5f2f372b-dd2c-ac45-c4dc-55da52b3fdc4'::uuid;
update public.phases set position = 6, title = 'Campaign Planning, Paid Media & Attribution Setup', publication_status = 'published' where id = '114e11c2-a54b-c081-a03a-cb36e2526054'::uuid;
update public.phases set position = 7, title = 'Digital Marketing Analytics & Reporting', publication_status = 'published' where id = '9f52fbd6-9d99-0385-cee9-e5387e33ec33'::uuid;
update public.phases set position = 8, title = 'Campaign Optimisation & Capstone', publication_status = 'published' where id = '9fb320ae-27f3-b05e-789b-a184bc9e631a'::uuid;
update public.phases set position = 1, title = 'Organic Content Pillars, Formats & 30-Day Calendars', publication_status = 'published' where id = '59a9bf82-d8f6-45ea-9ecc-49dc4dc3d4aa'::uuid;
update public.phases set position = 2, title = 'Facebook Page & Meta Business Suite Operations', publication_status = 'published' where id = '6a4eba77-5608-3e2f-65be-045343e00b4b'::uuid;
update public.phases set position = 3, title = 'Online Community Management & Moderation', publication_status = 'published' where id = '78796d63-7096-fdc0-1be2-13c15303df53'::uuid;
update public.phases set position = 4, title = 'Authentic Personal & Brand Voice Authority', publication_status = 'published' where id = '3f2d31dd-f9a3-af07-22d2-6ec4b7323ba9'::uuid;
update public.phases set position = 5, title = 'Organic Social Insights & Sustainable Iteration', publication_status = 'published' where id = '91deffb6-99f6-117b-8a98-a878a0616526'::uuid;
update public.phases set position = 6, title = 'Integrated Organic Growth Playbook & Governance', publication_status = 'published' where id = '965709ff-e1ed-ad00-39bc-deeaeaec1ce7'::uuid;
update public.phases set position = 1, title = 'Introduction to Graphic Design', publication_status = 'published' where id = '31078ffa-e680-0e73-5784-4bc0204f658f'::uuid;
update public.phases set position = 2, title = 'Elements & Core Principles of Design', publication_status = 'published' where id = '5cb69c74-cde2-63c7-9eff-99d475b442fe'::uuid;
update public.phases set position = 3, title = 'Colour Theory & Print/Screen Contrast', publication_status = 'published' where id = '72747bc7-f08d-7150-456f-63ed8621c540'::uuid;
update public.phases set position = 4, title = 'Typography', publication_status = 'published' where id = 'a536bd2d-4629-4ffd-e289-1fb96a3701db'::uuid;
update public.phases set position = 5, title = 'Layout and Composition', publication_status = 'published' where id = '649489f2-ad65-af24-188f-a3aa20b13aa2'::uuid;
update public.phases set position = 6, title = 'Branding Fundamentals', publication_status = 'published' where id = '01eaf2c3-097d-3b9f-0c1d-97df91122f34'::uuid;
update public.phases set position = 7, title = 'Digital Design Tools & Asset Hygiene', publication_status = 'published' where id = 'd1af902a-0525-a077-325b-48ae16152342'::uuid;
update public.phases set position = 8, title = 'Professional Design Production & Capstone', publication_status = 'published' where id = '70274843-cdb0-65d3-eec9-1e9773769b27'::uuid;
update public.phases set position = 2, title = 'Structured Creative Thinking & Ideation', publication_status = 'published' where id = '8eb08669-7325-eb88-7f2f-dd5730d10cfe'::uuid;
update public.phases set position = 3, title = 'Visual Communication & Information Architecture', publication_status = 'published' where id = '733d3632-4560-f930-7662-1235bd074bc6'::uuid;
update public.phases set position = 4, title = 'Wireframing, Component Systems & Accessibility', publication_status = 'published' where id = 'ad2b4c5c-c7eb-8fb0-fc07-43de63ae7392'::uuid;
update public.phases set position = 5, title = 'Prototyping & Lightweight Usability Testing', publication_status = 'published' where id = 'dbfb24b5-e6b4-1685-0fbf-36920ccc6fef'::uuid;
update public.phases set position = 6, title = 'Responsive Architecture & Developer Handoff', publication_status = 'published' where id = '15a41479-bfba-f2f3-46fb-f6607a003698'::uuid;
update public.phases set position = 7, title = 'Product Design Case Studies, Critique & Capstone', publication_status = 'published' where id = '627d3a93-99b4-0074-d8b5-a3bb91b84062'::uuid;
update public.phases set position = 1, title = 'Introduction to Web Development', publication_status = 'published' where id = '1452f148-671a-6af7-3d7d-91427b39afa1'::uuid;
update public.phases set position = 2, title = 'HTML5 & Semantic Accessibility', publication_status = 'published' where id = 'd038cf02-89ce-4d92-fa33-4a10e271793e'::uuid;
update public.phases set position = 3, title = 'CSS Fundamentals & Design Tokens', publication_status = 'published' where id = '2d272456-d4a8-88d6-a92e-1eb58dcc0503'::uuid;
update public.phases set position = 4, title = 'Layout and Responsive Design', publication_status = 'published' where id = '1939f24b-98de-af0a-4beb-3217cfcdacba'::uuid;
update public.phases set position = 5, title = 'JavaScript Fundamentals', publication_status = 'published' where id = '420b4329-9c17-0c00-c0fd-c951a1cc859a'::uuid;
update public.phases set position = 6, title = 'DOM Manipulation, Async Data & Safe Rendering', publication_status = 'published' where id = 'b5b3aedb-70a3-ad9b-f3cc-53d5e98b49e8'::uuid;
update public.phases set position = 7, title = 'Forms and Validation', publication_status = 'published' where id = 'fd887f97-0b99-8407-d9b7-28bc23d4f741'::uuid;
update public.phases set position = 8, title = 'Website Integration, Performance & Deployment', publication_status = 'published' where id = 'd4e2b59d-c916-e976-6b79-4d636f308e48'::uuid;
update public.phases set position = 1, title = 'Frontend Codebase Orientation & Safe Engineering Bridge', publication_status = 'published' where id = 'ea794c90-99e1-9318-5345-7391e813eaaf'::uuid;
update public.phases set position = 2, title = 'Git Fundamentals, Branching & Atomic History', publication_status = 'published' where id = '995e5007-6009-244f-b198-88c43cb1cb46'::uuid;
update public.phases set position = 3, title = 'Remote Collaboration, Pull Requests & Code Review', publication_status = 'published' where id = '296e5bc2-6bc4-594e-cca7-6db8c150a870'::uuid;
update public.phases set position = 5, title = 'Technical Coordination, Docs & Capstone', publication_status = 'published' where id = '6e6984b5-de07-5aa6-de2c-58b18c35080d'::uuid;
update public.phases set position = 1, title = 'Data Hygiene, Profiling & Bias Detection', publication_status = 'published' where id = '6569f7ec-a6ac-4bf7-d620-dd4501c31ca7'::uuid;
update public.phases set position = 3, title = 'SQL Foundations, Joins & Analytical Grouping', publication_status = 'published' where id = '7f4ce696-c057-f195-cfac-225f96d9a19e'::uuid;
update public.phases set position = 5, title = 'Applied AI Workflows & Verification', publication_status = 'published' where id = '959c621a-549b-9018-3541-57ddbc2a7fcd'::uuid;
update public.phases set position = 6, title = 'Machine Learning Literacy & Problem Framing', publication_status = 'published' where id = '86bb8341-4330-83b8-01cb-53fdcd2966df'::uuid;
update public.phases set position = 7, title = 'Evaluating Models, Fairness & Responsible Governance', publication_status = 'published' where id = 'e93d904f-1460-188b-640d-d0308260310c'::uuid;
update public.phases set position = 1, title = 'Outcome-Driven CV, Resume & Cover Letter Architecture', publication_status = 'published' where id = 'f0069dfb-a7a6-7ecd-af8c-f5d5d542f42e'::uuid;
update public.phases set position = 2, title = 'Proof-First Portfolio Development', publication_status = 'published' where id = '63f542f2-94f8-20ca-730f-de573fa66679'::uuid;
update public.phases set position = 3, title = 'Structured Interview Preparation', publication_status = 'published' where id = 'edf119cf-8fb2-5572-37ae-32c145efa471'::uuid;
update public.phases set position = 4, title = 'Opportunity Matching, Online Proof & Warm Outreach', publication_status = 'published' where id = 'e3d0bc6b-8f89-9949-9790-6612e81d05b1'::uuid;
update public.phases set position = 5, title = 'Career Strategy, Skill Compounding & Mentorship', publication_status = 'published' where id = 'ef871bea-05c3-39d7-9b10-10f6763c216e'::uuid;
update public.phases set position = 6, title = 'Evaluating Offers, Onboarding & First 90 Days', publication_status = 'published' where id = '5c092ee8-8a8e-3ab6-0495-6868e470d4d2'::uuid;
update public.phases set position = 1, title = 'Freelance Positioning, Proposals & Contracts', publication_status = 'published' where id = '1a40eb23-c0d4-f485-3bc0-dfcce2e720dd'::uuid;
update public.phases set position = 2, title = 'Client Management, Scope Creep & Getting Paid', publication_status = 'published' where id = '9b5a8662-e4d7-0158-fbf5-8d8fe92f48f1'::uuid;
update public.phases set position = 3, title = 'Authentic Networking & Referral Loops', publication_status = 'published' where id = 'e206c3a8-4c7c-a59b-70b2-ec9d45a20e18'::uuid;
update public.phases set position = 4, title = 'Personal Finance Foundations & Variable Income', publication_status = 'published' where id = 'be01fc18-23f5-2ae8-1499-62041721dc25'::uuid;
update public.phases set position = 5, title = 'Taxes, Debt Management & Long-Term Resilience', publication_status = 'published' where id = '06fc45f3-5ce7-b9a8-9e66-1665d734dfd8'::uuid;
update public.phases set position = 6, title = 'Scaling Independently Without Burnout', publication_status = 'published' where id = 'a1596dc2-a427-e2ed-0598-e60c9df66bc7'::uuid;

-- -----------------------------------------------------------------------------
-- 4. Two-phase lesson offset (respects UNIQUE(phase_id, position)), move/
--    reorder retained lessons, and upsert 48 new draft lesson shells
--    (NO instructional content blocks, videos, or questions injected.)
-- -----------------------------------------------------------------------------
update public.lessons
set position = position + 1000
where phase_id in (
    select p.id from public.phases p
    join public.courses c on c.id = p.course_id
    where c.slug in (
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
  and position < 1000;

-- 4a. Restore all unchanged retained lessons to their canonical positions
update public.lessons set position = 1, publication_status = 'published' where id = 'fbfe6d97-6fc7-fa60-0567-5281927ed734'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '109830f9-73df-ad21-7b12-198d19ea153f'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '55f66221-0268-c376-811a-58f3f50db72a'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '1673e385-6513-90c1-3e93-e85e6e5eb612'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = 'ff5d784a-9d97-bb59-2d50-8b9f9fc374a9'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '68f43d10-38f2-ca35-ab4e-44c902137435'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '629661d5-341e-bf55-6a98-6afb844892b0'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '2cd79a87-e4bc-5e70-07e2-328ec1ca386e'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '7db6ca93-44d2-0dfe-9548-b1076df184c2'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '57cb848d-3a5b-1800-a34a-f18967b6e01a'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '7d4e0259-d96a-2787-9e55-776bd02d49c8'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = 'b85d577f-ea92-5458-f063-7170cce06ad2'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '487d77c8-2667-ee02-8e57-e7b8ba429d40'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '19df7ab2-6058-d206-c209-d37f9422456d'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '0f60a6f3-ac76-9eb7-595d-bf03280cccdb'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '7c95b25a-5428-b443-0574-e8aa66e5f3a4'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '5c99309f-001e-7d50-0225-45cdd4053357'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '0f25d74a-07ad-21fc-8119-170bee6dfabd'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '87086aaa-7a96-4cbb-a0f2-ae804d03e69e'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = 'eba202b4-0370-f040-a704-fddf26776025'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '0c24496c-a51d-1c84-9698-0e2cbbbec8fa'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '392648b2-0ef1-013a-ccb1-52c13a1c9c74'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = 'ef763b4b-cd5d-c7f3-6c90-bdfdcd38e13d'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '70c41de5-b402-56d6-b3f7-159e5554d1fd'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '4012a253-4ed5-4f22-efc6-a90f4c36e4e5'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '4e138cf6-86eb-6479-1a4c-c9602f725ca0'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = 'd41e3746-aadb-b71e-dc07-4b85024ada8b'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '7943bba7-24c6-1824-ae75-4a10e14dbb81'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = 'f71fdb23-0450-479a-062a-1c8679cfddcf'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '07a31016-8e74-e6ae-2cd6-328100350299'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = 'c120303c-ccea-f413-4d20-0a40b21726d0'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '0cab7c54-2746-fd9c-6c88-b8c2aa30cb87'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '5156beff-8993-88b7-ab56-c8018808ee24'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '16b70b5c-5bee-56e5-bd6f-4fcd70548515'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '4707c98d-4ac7-a158-ee4f-5dc4e9d4078f'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '7d76dbdb-a892-6f5d-0bc5-2181a2bf087a'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = 'b77ce673-20a0-3029-5496-de127e7d2680'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '35b858f8-697b-adba-6198-e4fdb768d828'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '7edc4954-7260-c66b-ebe4-2cdfe7d3597b'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = 'f74c38ab-0524-cac4-e70e-dd5c13c2ff8f'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '370c291b-b9e2-6cb8-44a7-09efffb64add'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '48b50d30-db3c-d240-9040-e00375cc3006'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '2a41da4b-39e3-3aaf-12b3-151d236790ad'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = 'ee175702-ecc2-88c5-97e9-307d6b1b870d'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '34cc593a-8d38-596a-c770-87eb3714f71e'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '3d31dbf8-d9a6-1152-6a5c-0eb156e01b68'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = 'a3c3b324-ada6-5ef9-fa0e-2344330c9591'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '3cbdb49a-5f1c-6b4a-e713-7eca574dffae'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '16cda052-b47a-0857-e526-a0d2a21fbcee'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = 'c7dc9465-0f3c-db24-585c-fd0e320d9ed9'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = 'ae2e9f4f-eef3-b512-0ddc-d2404745b72b'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '40a592ec-f9fb-31bf-1c66-c97737affe87'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = 'cd38fdd0-3e06-a6a6-5776-e9e888c6cd0f'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '75bf489f-2e1a-7e80-19cd-7add43b45f4e'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = 'a83a8cac-7432-117d-6226-52be994aeabc'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '1c9d9cfb-5b84-4624-753a-c9ef2aab4e94'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = 'c7932c7f-db7a-396e-4b68-4218c7b77eb9'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '05805afd-9f29-e392-50ce-cd3f546f1764'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = 'ffdf17d7-66b5-4233-8909-1bdf10f671ee'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '8972d7e2-83d3-2e1b-f915-cfcedd359839'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '72c31def-c65c-2f25-647f-b31df9221456'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '465e98f7-fb84-9862-702e-584a9e0e4b49'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '2cef8647-7817-2a65-cb6c-fa2ae489b6fb'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '619b21d7-70e4-d5bf-75a4-79d1af67e457'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '30961c63-888c-f510-0a52-d5b2a336cedb'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '786f25b3-cfd6-0181-89e7-1ea45ac9780c'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '682a7ee4-2036-630b-bdcc-12cc2665a336'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = 'aef76ac0-957a-251d-7b14-cd09a296043c'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '2aba22b7-c3b3-959f-0d72-32d684fe8c19'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '1494ed38-8a09-2bbd-df5a-c5e3e40fabca'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '07e2d64a-aefd-cb44-0e50-841e08d7b621'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '7f206d20-c51f-8e6e-2fdd-2e15bfb2d811'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '935f40a2-1bc9-ab73-cbe7-d088168512be'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '997aa882-3d2f-e9d8-0f78-dafe1b73124a'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '24637aae-461b-4e0a-3b36-f40da29149f2'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = 'a402d1db-4416-a3c1-3b21-e8a1f7dd3274'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '01adf4b9-b43d-6165-29fa-4455be66bace'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '1a7c909c-0cd4-d7a4-739f-c75d3c3aa2d7'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '180d9865-7dfe-4194-5fe0-d8935c36eb5a'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = 'e42ec5c6-3a18-fd30-4088-3ef82d33c13a'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '48f4c25a-5865-cea0-8287-d46da90ba0cc'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '784e4a81-a404-1d79-87c3-4c422a4742c6'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = 'b98f5e89-eb1d-d146-03f7-1c84cf0188fd'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '6ace6ba6-1961-083e-1874-dc919fa0d7e7'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '1eb2c22a-a91d-9426-a8ec-3fce9a2bddc0'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = 'ba4712d5-9ea0-d90b-3ef7-5fb2a00430e0'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '00756f8d-d14d-1a08-a775-43d0cfcb465d'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '0bf16bd7-ad6e-feed-c5a7-8c99b5d11f69'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = 'a513fd17-0366-744d-9f4b-f73a5e2832d9'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '400ddbf9-4364-3d71-8f32-d885f8eee3d3'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '100e6071-6c3a-4d52-3dca-fdbe74f2af5a'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '0395e2c4-0509-85a6-2916-007f5702ada3'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = 'e4584cfb-2c49-aa78-f655-5eadd9d5a6af'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = 'dca59952-93be-93d4-2974-717be7ca6426'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '9e861047-e1d9-e985-cc06-ca10f61d4441'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '800e6f8e-598e-1bb3-46f3-5ab9ce0b1384'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = 'd10ff81d-6546-aea1-03f6-1ee2c60c82f9'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = 'b0ac8efb-69ee-7b2e-3fb4-8e7e19587341'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '8d3c9d89-01e9-56d4-792d-c7e46c78d09b'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '6d2721b2-5692-032b-97f3-9c0ff5adea45'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '23b78877-7535-3648-f5f4-fc06e9fa65cf'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '38ca110b-a5d7-f9b0-a430-fa9bc22d2f10'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = 'eaa961f9-27d5-e504-c5d7-346b0d847786'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '1df4a4fa-b690-8f11-3be8-a570ac8fdcf7'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = 'f41d6b8e-3f05-64e5-7046-98e3599179a9'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '3fd2ab5c-4767-ec41-b595-9937cb398a34'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = 'bef8107c-71e8-0c47-9fd6-40062d64c688'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '51247b0a-a9d9-6941-c32c-187fa978a5dc'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = 'e7d659ba-319c-f564-a616-82795c0cdc60'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '299ce0be-ba21-cbfc-f0e0-e1550c467a6a'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = 'abdd6401-db02-0e20-51f4-6545945ce0de'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '14cad72f-1a35-5e3a-f557-6949e8ba5e46'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '1d33a098-a032-bfb7-81c1-f5cd8dd7c496'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '895a70aa-f257-594c-0c73-1afe5eabd0ec'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '081918c2-cdf6-d6f0-3520-b648c5bf8118'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = 'ad6c1c93-fc32-92da-aef3-587de1289d44'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = 'a7ab382b-c404-cedc-6922-3f724845f17d'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = 'aa9ce985-7fc3-0d4e-2e0b-5011dd822da5'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = 'df04ecb4-7df7-f3bd-d934-569c3e467cf9'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '18f7b294-b3a7-92fa-fdf3-48bff6c87cb1'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = 'c849a992-69c0-5c3d-64d9-83b36716bd26'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = 'f2aa68de-af2b-099e-0864-c270c4fe7b89'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = 'cf9c7245-c62e-e7f4-5c48-cc2968cb0125'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '2ddd1ac4-20cc-591e-957e-3ad5d825162f'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = 'f7fb0519-806a-97c2-0645-496e78ddb5cc'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '65c2473d-3a8f-346f-2413-feed3582d59e'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = 'c83c41b2-ce03-1976-c33d-2fb46d76b8b4'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '9eec3320-06ac-1975-961d-7f81e402443c'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = 'd9ee5e75-d40b-b670-98d9-6e53c8c3507e'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '6ba853b8-2b1a-017c-0e90-a3f8ae008a9b'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '7d5121b3-269a-089a-6017-6042244187ee'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = 'c4d6050a-a3d7-8a84-9ac2-e7b45976d17e'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '97783328-5531-8769-132c-ab8ffb8ca607'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '042cbe29-00ec-aee0-4514-2a330e60bbb0'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '172d1f56-00bd-a646-ed7a-70763b0ae5fc'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '1100bc87-abfc-f95a-aae7-6ebd28b78bc0'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '7c0b509a-2da4-3744-c9d9-a60608809e89'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '514b3c2e-824c-91c7-19bf-0c9df11f8645'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = 'abede27c-f80e-c34e-6237-dbd49c5cbad4'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '4b8c4c26-3df5-8477-f375-91064c0279a6'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '5e682a05-8e32-c239-52ee-10bd20ea7755'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = 'cb8e28ac-0726-d9df-7835-81b47e500cb3'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '9c045ab4-89b9-4232-551a-8fe9fc942e37'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = 'f41cfa35-0ae9-861b-6014-b2ee34d1950f'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = '478526c9-d003-796d-1db7-b659d5aaf45c'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '390675f7-50ad-7469-c58c-c3758cb44d60'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = 'bbeee985-8efb-4440-c0b2-6ebd35fc4eb8'::uuid;
update public.lessons set position = 1, publication_status = 'published' where id = '15adac35-e91a-d5b6-9c1f-45d9f9dd79a2'::uuid;
update public.lessons set position = 2, publication_status = 'published' where id = 'a084a647-71c1-c7dd-3206-82a4a0a13d5d'::uuid;

-- 4b. Apply cross-phase moves, reorders, and title refinements (31 lessons)
update public.lessons set phase_id = '4d1617d4-aa72-5225-a395-02d5843d4cbf'::uuid, position = 1, publication_status = 'published' where id = 'e891d817-821a-f7fc-57b9-f1ada764ad1e'::uuid;
update public.lessons set phase_id = 'e8daafd7-04a1-f5e3-8f70-1bf6c6844a4f'::uuid, position = 1, title = 'Developmental Pruning: Opening Late & Cutting Dead Weight', publication_status = 'published' where id = '8cbae475-e232-4ca3-fe16-d6402253f231'::uuid;
update public.lessons set phase_id = 'e8daafd7-04a1-f5e3-8f70-1bf6c6844a4f'::uuid, position = 2, title = 'Line Editing: Removing Filter Words & Prose Distance', publication_status = 'published' where id = 'c11022ab-cef2-a829-bbb3-6ee29a4aa50f'::uuid;
update public.lessons set phase_id = 'fbb08209-e8e7-ece6-e1ce-7a61d887dfaf'::uuid, position = 1, title = 'Clear Niche Positioning Over "For Everyone"', publication_status = 'published' where id = '050f9dc5-7b20-3249-6973-579ccd2ea20f'::uuid;
update public.lessons set phase_id = 'fbb08209-e8e7-ece6-e1ce-7a61d887dfaf'::uuid, position = 2, title = 'Concierge & Smoke-Test Pilots Before Building', publication_status = 'published' where id = 'c404cf1d-4405-60e2-7f53-65716595bef7'::uuid;
update public.lessons set phase_id = '82c1a8d4-127b-4511-c76b-a64013ce97e4'::uuid, position = 2, publication_status = 'published' where id = '5f664587-ecd1-296b-3677-f3bc53da2894'::uuid;
update public.lessons set phase_id = '82c1a8d4-127b-4511-c76b-a64013ce97e4'::uuid, position = 3, publication_status = 'published' where id = '981096f9-6cf5-b28e-8215-ca7c60605182'::uuid;
update public.lessons set phase_id = '3b3b09c6-24e3-5fee-191f-093fea8c75ca'::uuid, position = 3, publication_status = 'published' where id = '8c551490-e096-4843-f77d-4ddb32854171'::uuid;
update public.lessons set phase_id = '6693a3b8-dd2e-f9e2-037f-97feea1475dc'::uuid, position = 3, publication_status = 'published' where id = '7f2fea8c-1af7-de40-7262-ab6e195879e4'::uuid;
update public.lessons set phase_id = '6da62af6-f984-e21f-b76e-bf925d91eff3'::uuid, position = 3, publication_status = 'published' where id = '27fc5114-c942-4aea-297b-21e17c225431'::uuid;
update public.lessons set phase_id = 'eef6d687-2e34-9aa3-e674-dc02fe223505'::uuid, position = 3, publication_status = 'published' where id = 'ba355674-df85-6102-af29-13a036df805d'::uuid;
update public.lessons set phase_id = '114e11c2-a54b-c081-a03a-cb36e2526054'::uuid, position = 3, publication_status = 'published' where id = '70c27851-127f-8e0f-6757-e32b12776fd8'::uuid;
update public.lessons set phase_id = '91deffb6-99f6-117b-8a98-a878a0616526'::uuid, position = 3, publication_status = 'published' where id = '68d86acd-27e0-47a2-9fb9-f30d5f4685e7'::uuid;
update public.lessons set phase_id = 'ad2b4c5c-c7eb-8fb0-fc07-43de63ae7392'::uuid, position = 3, publication_status = 'published' where id = '99efd117-ba25-26b7-a044-dbc075669a35'::uuid;
update public.lessons set phase_id = 'dbfb24b5-e6b4-1685-0fbf-36920ccc6fef'::uuid, position = 2, publication_status = 'published' where id = 'a174013f-9f2d-e5e6-0eb1-95f6432e3b76'::uuid;
update public.lessons set phase_id = 'dbfb24b5-e6b4-1685-0fbf-36920ccc6fef'::uuid, position = 3, publication_status = 'published' where id = 'dc25f76e-ade9-4a9a-758f-2b143cffad99'::uuid;
update public.lessons set phase_id = 'b5b3aedb-70a3-ad9b-f3cc-53d5e98b49e8'::uuid, position = 2, title = 'Event Delegation & Safe Dynamic Rendering', publication_status = 'published' where id = '79752d11-d441-34c2-f078-42675c83fe13'::uuid;
update public.lessons set phase_id = 'ea794c90-99e1-9318-5345-7391e813eaaf'::uuid, position = 2, publication_status = 'published' where id = 'e2171f0c-6d51-c4a5-8ddc-e9b72b489c6b'::uuid;
update public.lessons set phase_id = 'ea794c90-99e1-9318-5345-7391e813eaaf'::uuid, position = 3, publication_status = 'published' where id = '0745e27f-a2e8-0381-c788-cc21db1808be'::uuid;
update public.lessons set phase_id = '296e5bc2-6bc4-594e-cca7-6db8c150a870'::uuid, position = 2, publication_status = 'published' where id = '6b9eeeaa-22c0-5a1d-8afa-5f7fb0cc9163'::uuid;
update public.lessons set phase_id = '296e5bc2-6bc4-594e-cca7-6db8c150a870'::uuid, position = 3, publication_status = 'published' where id = 'a73b30e0-377c-61b4-bce7-cb6f6aa8d578'::uuid;
update public.lessons set phase_id = '7f4ce696-c057-f195-cfac-225f96d9a19e'::uuid, position = 2, publication_status = 'published' where id = '52f3d991-247b-6e92-c5d9-a94518d900a5'::uuid;
update public.lessons set phase_id = '7f4ce696-c057-f195-cfac-225f96d9a19e'::uuid, position = 3, publication_status = 'published' where id = '6bb2b751-5cc2-4681-fbec-826552505476'::uuid;
update public.lessons set phase_id = 'c2ee965f-4247-5729-a4c8-2c38a3cdda83'::uuid, position = 1, publication_status = 'published' where id = '4baa2528-25c1-32b8-98e4-16ff682bf2f2'::uuid;
update public.lessons set phase_id = 'e93d904f-1460-188b-640d-d0308260310c'::uuid, position = 3, publication_status = 'published' where id = '61a5bae7-b9c2-7e29-811d-dab64ef967c6'::uuid;
update public.lessons set phase_id = 'edf119cf-8fb2-5572-37ae-32c145efa471'::uuid, position = 3, publication_status = 'published' where id = '00addda9-610a-bbab-91e7-cd20d416e770'::uuid;
update public.lessons set phase_id = 'e3d0bc6b-8f89-9949-9790-6612e81d05b1'::uuid, position = 3, publication_status = 'published' where id = '45aa5a59-b5f5-2c5e-745d-d4cef820487f'::uuid;
update public.lessons set phase_id = '1a40eb23-c0d4-f485-3bc0-dfcce2e720dd'::uuid, position = 2, publication_status = 'published' where id = 'c79eb13c-9db9-dda4-36d2-3688c0bdee86'::uuid;
update public.lessons set phase_id = '1a40eb23-c0d4-f485-3bc0-dfcce2e720dd'::uuid, position = 3, publication_status = 'published' where id = '33837e83-c0cd-cb95-86a6-90d232b5978d'::uuid;
update public.lessons set phase_id = '9b5a8662-e4d7-0158-fbf5-8d8fe92f48f1'::uuid, position = 3, publication_status = 'published' where id = '34a889f3-5def-faa8-c7ee-4f5e7d363877'::uuid;
update public.lessons set phase_id = 'a1596dc2-a427-e2ed-0598-e60c9df66bc7'::uuid, position = 3, publication_status = 'published' where id = '6e3224e9-88fb-90f6-8a4a-53fa3315d77c'::uuid;

-- 4c. Keep the 4 archived duplicate Web Dev Git lessons inside their archived phases
update public.lessons set position = 1, publication_status = 'archived' where id = 'dad301b7-1c41-923f-dece-6c56b90e2380'::uuid;
update public.lessons set position = 2, publication_status = 'archived' where id = '9c214d72-7b48-3bd9-57b5-7ec6b0ac4f53'::uuid;
update public.lessons set position = 1, publication_status = 'archived' where id = 'b7f9bc33-52ad-a703-cd11-286c2e5410e7'::uuid;
update public.lessons set position = 2, publication_status = 'archived' where id = 'd54426b7-c3db-1c9c-a0bf-e20c1392a551'::uuid;

-- 4d. Insert / upsert 48 new draft lesson shells (blocks='[]', videos='[]')
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('14158bd6-5227-57f7-9ad0-a45ffc6aec88'::uuid, 'a37791dc-3d3a-9c1a-2ea0-d13fe9246459'::uuid, 2, 'Listening to Understand vs. Listening to Reply', 'Expose reactive listening habits that sabotage comprehension before practicing inquiry techniques.', '["Contrast reactive vs. attentive listening","Apply attention hygiene rules in conversations"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('cd2fa496-6a62-50b3-836c-c28861d9ab4a'::uuid, '4d1617d4-aa72-5225-a395-02d5843d4cbf'::uuid, 2, 'Open Inquiry & Question Funneling', 'Replace closed or leading questions with structured diagnostic discovery funnels.', '["Formulate non-leading open questions","Funnel broad context down to specific needs"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('5335ddae-3b01-5784-bfd8-90b2fcc7bac1'::uuid, '4d1617d4-aa72-5225-a395-02d5843d4cbf'::uuid, 3, 'Emotion Labeling & Productive Silence', 'Recognize unspoken stakes and hold calm pauses so speakers finish complex thoughts.', '["Label emotions neutrally without judgment","Hold 3–5 second pauses productively"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('8e39212d-1473-51f4-a78c-938607980b61'::uuid, '0094ebe1-50a1-eb7f-a60d-a31d7cf80bbb'::uuid, 3, 'Minimal Visual Aids & Slide Hygiene', 'Prevent text-dense slide reading by applying one-idea-per-slide visual restraint.', '["Apply one-idea-per-slide visual hierarchy","Separate presenter narrative from visual cues"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('476494de-9096-5808-977c-691e6e958256'::uuid, 'ed5e14d0-d8e8-5715-a6f8-1a7f0f357f05'::uuid, 1, 'Setting as Pressure, Not Wallpaper', 'Turn time, place, and physical rules into active constraints that shape character action.', '["Integrate setting through action instead of info-dumps","Use physical constraints to raise scene pressure"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('220afda3-ff73-55c9-b428-cb146b847bc1'::uuid, 'ed5e14d0-d8e8-5715-a6f8-1a7f0f357f05'::uuid, 2, 'Mood, Tone & Specific Detail Selection', 'Filter environment through POV character bias to create consistent atmosphere.', '["Match diction and detail choice to emotional tone","Maintain consistent atmosphere across scene beats"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('a28e6d9d-9604-5778-8e0a-0c47d29c514e'::uuid, '612d21ca-312a-547c-a7e6-08273f6d80c6'::uuid, 3, 'Balancing Exposition, Flashbacks & Transitions', 'Weave backstory unobtrusively into active friction without stalling momentum.', '["Convert info-dumps into friction-anchored reveals","Trim dead transitional prose"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('acde8527-a3bd-54ca-9783-ebb28945c71a'::uuid, 'e8daafd7-04a1-f5e3-8f70-1bf6c6844a4f'::uuid, 3, 'Reading Aloud, Self-Audit & Feedback Synthesis', 'Audit cadence aloud and triage peer critique without losing authorial intent.', '["Identify cadence flaws via read-aloud review","Triage conflicting feedback against story intent"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('f260f208-47a1-5b86-93f4-a843ebb1a0b2'::uuid, '191567f5-4ac3-1101-b5e4-f62856e45805'::uuid, 3, 'User Task Analysis & Quickstart Design', 'Distinguish first-run Tutorials from repeatable How-To guides.', '["Map a minimal happy-path onboarding sequence","Keep quickstarts free of tangential detours"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('12d3eee2-4dac-5030-bc07-7aaaa1dd889d'::uuid, 'fccdd898-ead5-a394-07f5-1325085c6c05'::uuid, 3, 'Actionable Error Messages & Product Microcopy', 'Write clear in-app error, empty-state, and helper copy that supports self-recovery.', '["Structure errors as what happened, why, and next step","Write blame-free product microcopy"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('9c65f738-b7b0-5036-add0-07c2a74ca684'::uuid, '35caa7bf-7c78-e77c-9703-a503a6670ffa'::uuid, 3, 'Documenting Webhooks, Pagination & Rate Limits', 'Cover stateful, asynchronous developer docs beyond simple CRUD endpoints.', '["Specify webhook verification and retry semantics","Document cursor pagination and 429 recovery rules"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('eae90588-70db-553f-bab2-b260eada44aa'::uuid, 'cdafc95f-8439-7aa4-9097-88388f0d1e9a'::uuid, 3, 'Synthesizing Discovery Notes Into Problem Statements', 'Turn raw interview notes into ranked, falsifiable problem hypotheses.', '["Separate observed behaviors from polite opinions","Draft falsifiable problem statements"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('9a8c4f06-e967-5535-b1cc-e349990a2829'::uuid, 'fbb08209-e8e7-ece6-e1ce-7a61d887dfaf'::uuid, 3, 'Assumption Mapping & Pass/Fail Experiment Thresholds', 'Pre-commit numeric pass/fail gates before running validation experiments.', '["Rank Desirability, Feasibility, and Viability risks","Set explicit pre-test pass/fail thresholds"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('35669e21-c40f-54b3-8049-1132dc6351e7'::uuid, '82c1a8d4-127b-4511-c76b-a64013ce97e4'::uuid, 1, 'Pricing Discovery & Willingness-to-Pay Signals', 'Validate real price tolerance instead of guessing cost-plus markups.', '["Contrast value-based vs. cost-plus pricing","Design commitment-based willingness-to-pay tests"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('c0866237-cb6b-5c37-a724-5599d6c8cca9'::uuid, '3b3b09c6-24e3-5fee-191f-093fea8c75ca'::uuid, 2, 'Market Context, Competitors & Explicit Assumptions', 'Anchor operating plans in realistic market boundaries and competitive responses.', '["Document market boundaries and switching costs","List explicit testable planning assumptions"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('51bc571f-944b-5ce0-8c93-f9e6e460d4af'::uuid, '6693a3b8-dd2e-f9e2-037f-97feea1475dc'::uuid, 2, 'Profit vs. Cash-Flow Timing & Working Capital', 'Model payment lags and buffers showing why profitable plans still run out of cash.', '["Map receivable and payable timing lags","Size a 12-week operational cash buffer"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('93c3ed1b-e133-516e-85a8-b1aa4f486b1b'::uuid, '6da62af6-f984-e21f-b76e-bf925d91eff3'::uuid, 2, 'Budget Trade-Offs & Strategic Reallocation', 'Shift capital cleanly from stalled bets toward outperforming operational drivers.', '["Separate sunk costs from forward ROI","Document disciplined quarterly reallocation decisions"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('f99b3c33-f8a0-5cc5-b7d4-1c96192080aa'::uuid, 'eef6d687-2e34-9aa3-e674-dc02fe223505'::uuid, 2, 'On-Page SEO Foundations & Technical Discoverability', 'Cover titles, headings, internal links, crawlability, and intent match.', '["Audit page structure for on-page SEO fundamentals","Align titles and snippets to search intent"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('9d116002-1d53-586e-8258-48975951e81a'::uuid, '8927aa09-f63d-ace2-96c4-a60f0deee13b'::uuid, 3, 'Email Marketing, Segmentation & Lifecycle Flows', 'Build owned-audience retention using welcome, nurture, and win-back sequences.', '["Design opt-in value and list hygiene rules","Outline a 3-email welcome lifecycle flow"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('9626fdb3-04b4-5d3a-beef-832209ce58ed'::uuid, '114e11c2-a54b-c081-a03a-cb36e2526054'::uuid, 2, 'Paid Media Structure, Bidding & Budget Pacing', 'Demystify campaign/ad-set/ad hierarchy, CPC/CPM/CPA bidding, and budget pacing.', '["Structure test ad campaigns cleanly","Allocate paid test budgets without fragmentation"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('dd90d5cc-d985-5f76-89b5-13dcf1874389'::uuid, '59a9bf82-d8f6-45ea-9ecc-49dc4dc3d4aa'::uuid, 3, 'Short-Form Video & Visual Asset Planning', 'Plan repeatable vertical video batches with accessible captions and alt text.', '["Storyboard a 30-second vertical clip","Include accessible captions and alt text norms"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('eff003d4-b147-501f-be70-fe0812edffb7'::uuid, '78796d63-7096-fdc0-1be2-13c15303df53'::uuid, 3, 'Escalation Matrix & Social Crisis Response', 'Protect brand trust during spam waves, public complaints, or PR incidents.', '["Define severity tiers and hold statements","Assign clear crisis escalation ownership"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('ad2df8e3-1be6-52a8-9d2c-f017ca4a0577'::uuid, '91deffb6-99f6-117b-8a98-a878a0616526'::uuid, 2, 'Community Health & Active Participation Metrics', 'Track response time, peer replies, returning members, and sentiment beyond follower counts.', '["Distinguish vanity reach from community vitality","Build a 5-metric community health scorecard"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('70b7a035-3327-57de-94ad-adc02c2cc865'::uuid, '5cb69c74-cde2-63c7-9eff-99d475b442fe'::uuid, 3, 'Contrast, Repetition, Alignment & Proximity', 'Codify core grouping and rhythm laws used across all static layouts.', '["Apply CRAP principles systematically to diagnose layouts","Fix cluttered drafts using alignment and proximity"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('75ef668f-031e-5ecc-b832-95f77a2ac3bc'::uuid, 'd1af902a-0525-a077-325b-48ae16152342'::uuid, 3, 'Asset Sourcing, Copyright & Commercial Licensing Ethics', 'Verify commercial usage rights for fonts, stock photos, icons, and third-party media.', '["Check commercial license terms before delivery","Maintain an asset licensing attribution log"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('62074022-aabb-5933-bbe2-111184268d10'::uuid, '681080b3-6ff5-563f-98ec-62630d1f8f4c'::uuid, 1, 'User Research Methods: Interviews, Observation & Surveys', 'Ground design decisions in observed user behavior rather than designer assumptions.', '["Choose generative vs. evaluative research methods","Draft unbiased user research questions"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('dc65b060-dde3-581b-b910-7bfaf770c4d4'::uuid, '681080b3-6ff5-563f-98ec-62630d1f8f4c'::uuid, 2, 'Synthesizing Research Into Jobs, Journeys & Problem Statements', 'Translate raw research notes into prioritized friction maps and HMW prompts.', '["Map current-state task friction across journeys","Write clear opportunity-ranked HMW briefs"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('81e96dce-a732-5ade-9292-f0cd137187cf'::uuid, 'ad2b4c5c-c7eb-8fb0-fc07-43de63ae7392'::uuid, 2, 'Interactive States: Hover, Focus, Loading, Empty & Error', 'Design living UI components across all 6 core states, not just ideal screenshots.', '["Specify default, hover, focus, loading, empty, and error states","Document state transitions for engineering handoff"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('a2cb5593-b3e5-5fd2-9382-5742388dc926'::uuid, 'dbfb24b5-e6b4-1685-0fbf-36920ccc6fef'::uuid, 1, 'Low- vs. High-Fidelity Prototyping Choices', 'Match prototype fidelity to the exact risk or usability question being tested.', '["Select paper, clickable wireframe, or hi-fi prototypes","Avoid over-investing before validating flows"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('0066be12-b956-5506-a2a1-a4562bc329b8'::uuid, 'd038cf02-89ce-4d92-fa33-4a10e271793e'::uuid, 3, 'Keyboard Navigation & Essential ARIA Patterns', 'Apply native HTML first plus essential ARIA labeling, live regions, and tab order checks.', '["Apply the first rule of ARIA with native semantics","Audit keyboard-only tab, Enter, and Escape flows"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('666bf41d-0cbb-5e7b-b2f0-8d070ad37fce'::uuid, '1939f24b-98de-af0a-4beb-3217cfcdacba'::uuid, 3, 'Responsive Images, Aspect Ratios & Overflow Debugging', 'Prevent layout shifts, stretched media, and horizontal scrollbars across viewports.', '["Use object-fit, aspect-ratio, and responsive srcset","Diagnose overflow bugs with browser DevTools"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('e2dd2bad-0c96-5d9b-957b-6c73ea84da87'::uuid, 'b5b3aedb-70a3-ad9b-f3cc-53d5e98b49e8'::uuid, 3, 'Async JavaScript, fetch() & JSON API Consumption', 'Use promises and async/await to load external JSON safely with loading/error states.', '["Fetch JSON data and handle HTTP error responses","Render clear loading, empty, and error UI states"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('f9f92c4e-77df-5879-a245-9da850c97b48'::uuid, 'd4e2b59d-c916-e976-6b79-4d636f308e48'::uuid, 3, 'Next Step: Preparing Your Codebase for Git & Team Workflows', 'Bridge Track 1 graduates cleanly into Track 2 collaborative engineering.', '["Organize a clean repo-ready folder structure","Draft a concise README and baseline .gitignore checklist"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('10dbaa17-2444-5abb-9f27-6ffcd29cb3d9'::uuid, 'ea794c90-99e1-9318-5345-7391e813eaaf'::uuid, 1, 'Reading & Auditing an Existing Frontend Codebase', 'Orient quickly inside multi-file repositories before making edits.', '["Trace HTML, CSS, and JS entry points in a repo","Identify layout and accessibility tech debt before editing"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('654005c9-7781-554b-b88a-fef3208695a8'::uuid, '995e5007-6009-244f-b198-88c43cb1cb46'::uuid, 3, 'Undoing Mistakes Safely: restore, revert & stash', 'Recover cleanly from wrong commits, broken trees, or accidental edits.', '["Choose non-destructive revert for shared history","Use restore and stash safely for local recovery"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('4ad98f57-045b-51ee-9e5c-56bd55bcce48'::uuid, '296e5bc2-6bc4-594e-cca7-6db8c150a870'::uuid, 1, 'Remotes, Syncing & Fork/Clone Team Workflows', 'Operate reliably across local and remote Git repositories.', '["Distinguish fetch, pull, push, and upstream syncing","Follow branch-protection conventions cleanly"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('6dbfef39-68f6-529b-855b-d730bfe8a31c'::uuid, 'ee3f0c12-f751-5e1e-a4c1-94a35df1361c'::uuid, 1, 'Linting, Formatting & Pre-Merge CI Checks', 'Read failing automated lint, typecheck, and build logs and fix root causes.', '["Explain why teams automate PR quality gates","Triage failing CI check output methodically"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('a49a52af-0b11-5453-9deb-f72573a1ef72'::uuid, 'ee3f0c12-f751-5e1e-a4c1-94a35df1361c'::uuid, 2, 'Versioning, Rollbacks & Environment Hygiene', 'Protect secrets with .env examples, tag releases, and plan safe rollbacks.', '["Separate dev, staging, and production config hygiene","Apply semantic versioning and rollback basics"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('59bea9a9-3136-509f-ae60-efc1f0e80171'::uuid, 'e1af8265-2b01-573b-8550-2b0136ef2229'::uuid, 1, 'Cleaning, Lookups & Conditional Formulas in Spreadsheets', 'Replace fragile copy-paste edits with structured tables, lookups, and conditional formulas.', '["Use structured lookup and conditional aggregation formulas","Apply data validation rules to prevent entry drift"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('de3824a2-32ea-5cb4-8036-27cd251bb190'::uuid, 'e1af8265-2b01-573b-8550-2b0136ef2229'::uuid, 2, 'Pivot Tables & Exploratory Summary Comparisons', 'Slice datasets rapidly across segments, periods, and outliers.', '["Build multi-angle pivot table summaries","Spot distribution skew and missing segments early"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('3cff1995-6b76-5f09-9162-0ebde3840f09'::uuid, '7f4ce696-c057-f195-cfac-225f96d9a19e'::uuid, 1, 'Core SQL Filtering, Aggregation & Safe Joins', 'Ground cohort specs in relational filtering, grouping, and join fan-out safety.', '["Write SELECT, WHERE, GROUP BY, and HAVING queries","Distinguish INNER vs. LEFT JOIN fan-out traps"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('fee439cf-8202-5e36-8ae7-c9ed9a2794df'::uuid, 'c2ee965f-4247-5729-a4c8-2c38a3cdda83'::uuid, 2, 'Honest Scales, Uncertainty & Executive One-Pagers', 'Avoid truncated or dual-axis distortion and communicate evidence limits concisely.', '["Detect misleading chart scales and dual axes","Draft a concise Finding-Evidence-Limits-Action memo"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('007e93c2-a169-5e21-b407-60f7651f5c33'::uuid, 'f0069dfb-a7a6-7ecd-af8c-f5d5d542f42e'::uuid, 3, 'Targeted Cover Letters & Career-Switcher Framing', 'Frame career transitions, gaps, and student profiles concisely with transferable proof.', '["Write a focused 3-paragraph tailored cover letter","Address career switches or gaps honestly with proof"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('e2e48b3a-3112-5a01-ac06-7c3e7337e55d'::uuid, 'edf119cf-8fb2-5572-37ae-32c145efa471'::uuid, 2, 'Technical, Practical & Case Interview Formats', 'Prepare for take-home work samples, live exercises, and structured case prompts.', '["Clarify constraints and trade-offs aloud","Structure work-sample walkthroughs cleanly"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('acbd0657-3983-515f-a703-569f6f237712'::uuid, 'e3d0bc6b-8f89-9949-9790-6612e81d05b1'::uuid, 2, 'LinkedIn & Public Profile Alignment', 'Keep CV, portfolio, and public profiles factually aligned and discoverable.', '["Align headlines, proof links, and timeline consistency","Audit public profiles from a recruiter view"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('c2d98784-dd13-55a2-a927-71c620c67ea9'::uuid, '1a40eb23-c0d4-f485-3bc0-dfcce2e720dd'::uuid, 1, 'Niche Service Positioning & Discovery Calls', 'Define a clear, buyable freelance service offer before scoping deliverables.', '["Write a concrete niche offer statement","Run a focused client discovery checklist"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('07c7a9ef-9330-550f-b233-7bbd401d8f68'::uuid, '06fc45f3-5ce7-b9a8-9e66-1665d734dfd8'::uuid, 1, 'Separate Accounts, Tax Set-Asides & Bookkeeping Habits', 'Apply jurisdiction-agnostic bucket separation and monthly close habits.', '["Separate operating, tax reserve, and personal accounts","Track deductible expenses consistently each month"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;
insert into public.lessons (id, phase_id, position, title, introduction, objectives, est_minutes, blocks, videos, summary, takeaways, further_reading, completion_criteria, publication_status, is_required)
values ('185ccf19-df98-592e-b289-93209019073a'::uuid, 'a1596dc2-a427-e2ed-0598-e60c9df66bc7'::uuid, 2, 'Raising Rates & Saying No to Misaligned Clients', 'Upgrade client quality professionally with advance notice and respectful declines.', '["Plan advance rate-increase notices clearly","Decline misaligned inquiries without burning bridges"]'::jsonb, 25, '[]'::jsonb, '[]'::jsonb, '', '[]'::jsonb, '[]'::jsonb, 'Structural lesson shell awaiting content authoring.', 'draft', true)
on conflict (id) do update set
  phase_id = excluded.phase_id,
  position = excluded.position,
  title = excluded.title,
  introduction = excluded.introduction,
  objectives = excluded.objectives;

-- -----------------------------------------------------------------------------
-- 5. Re-point foreign keys BEFORE archiving retired phases
-- -----------------------------------------------------------------------------
-- 5a. Anchor 4 NULL capstones to final phase + move Data Analysis capstone off old P6 -> P7
update public.challenges set phase_id = '150dc5cb-6006-190d-a257-5f17784ef5bb'::uuid where id = '1499f3ea-3553-be49-09f5-1dc9d659c4e0'::uuid;
update public.challenges set phase_id = '9fb320ae-27f3-b05e-789b-a184bc9e631a'::uuid where id = 'c0835f0e-6a94-6eee-ab76-ecedb36338b4'::uuid;
update public.challenges set phase_id = '70274843-cdb0-65d3-eec9-1e9773769b27'::uuid where id = '1d619738-ed90-b833-09f7-280c491ce91d'::uuid;
update public.challenges set phase_id = 'd4e2b59d-c916-e976-6b79-4d636f308e48'::uuid where id = 'd0275d62-fe57-8036-7761-b44437ba981e'::uuid;
update public.challenges set phase_id = 'e93d904f-1460-188b-640d-d0308260310c'::uuid where id = 'd71a6689-d3fe-e46d-7887-3c8b764fa883'::uuid;

-- 5b. Move Data Analysis activity dc8f2d29 alongside its lesson 61a5bae7 into P7 (pos 2)
update public.activities
set phase_id = 'e93d904f-1460-188b-640d-d0308260310c'::uuid,
    position = 2
where id = 'dc8f2d29-6c28-6494-17d2-fd83fc6adb2e'::uuid;

-- 5c. Link all 32 previously unlinked activities in the 4 original courses
update public.activities set lesson_id = '57cb848d-3a5b-1800-a34a-f18967b6e01a'::uuid where id = '1a8d9960-8693-9223-f6a9-8eaf77125ba8'::uuid;
update public.activities set lesson_id = '7d4e0259-d96a-2787-9e55-776bd02d49c8'::uuid where id = 'd7acecfe-a17e-c6fc-3f19-904990ea15fc'::uuid;
update public.activities set lesson_id = '19df7ab2-6058-d206-c209-d37f9422456d'::uuid where id = '350d42be-b03f-ee16-6d80-e65f7ec9ad58'::uuid;
update public.activities set lesson_id = '7c95b25a-5428-b443-0574-e8aa66e5f3a4'::uuid where id = '4f9f06b1-4435-5ead-9d55-6b66207f1c95'::uuid;
update public.activities set lesson_id = '0f25d74a-07ad-21fc-8119-170bee6dfabd'::uuid where id = 'b93af8d2-a352-e8e0-0513-2b9ddd38da64'::uuid;
update public.activities set lesson_id = 'eba202b4-0370-f040-a704-fddf26776025'::uuid where id = 'd356ac2c-2cdf-9f28-5145-b166103502e8'::uuid;
update public.activities set lesson_id = '0c24496c-a51d-1c84-9698-0e2cbbbec8fa'::uuid where id = '2401fae2-9276-2e64-c8fb-261e5892a9d1'::uuid;
update public.activities set lesson_id = 'ef763b4b-cd5d-c7f3-6c90-bdfdcd38e13d'::uuid where id = '81bf9bc3-9f23-422c-f2b2-7fb7dd237d51'::uuid;
update public.activities set lesson_id = 'cd38fdd0-3e06-a6a6-5776-e9e888c6cd0f'::uuid where id = 'c2b6d708-492c-a268-158e-ab2b848299ff'::uuid;
update public.activities set lesson_id = 'a83a8cac-7432-117d-6226-52be994aeabc'::uuid where id = '55761b8f-b1fc-3202-c73a-80266cc85349'::uuid;
update public.activities set lesson_id = 'c7932c7f-db7a-396e-4b68-4218c7b77eb9'::uuid where id = 'd8799a0c-df58-7093-ec77-bfe649c455e0'::uuid;
update public.activities set lesson_id = 'ffdf17d7-66b5-4233-8909-1bdf10f671ee'::uuid where id = '195eb8ed-d92b-6d6f-060c-870e5605778a'::uuid;
update public.activities set lesson_id = '8972d7e2-83d3-2e1b-f915-cfcedd359839'::uuid where id = '232847dd-1caa-0a18-ae89-7cef2da79922'::uuid;
update public.activities set lesson_id = '465e98f7-fb84-9862-702e-584a9e0e4b49'::uuid where id = '64051bd2-3345-accd-c7c7-a1a23bfb8d40'::uuid;
update public.activities set lesson_id = '2cef8647-7817-2a65-cb6c-fa2ae489b6fb'::uuid where id = '26b54d3d-133c-9c67-706c-76fd6483e1b4'::uuid;
update public.activities set lesson_id = '30961c63-888c-f510-0a52-d5b2a336cedb'::uuid where id = '101ab3e3-1995-a28c-9764-bd85813c5e44'::uuid;
update public.activities set lesson_id = 'b0ac8efb-69ee-7b2e-3fb4-8e7e19587341'::uuid where id = 'e782926d-f5e6-3387-6196-0cb09bf218a5'::uuid;
update public.activities set lesson_id = '23b78877-7535-3648-f5f4-fc06e9fa65cf'::uuid where id = 'a2415faa-746f-0294-0cfa-a84184989717'::uuid;
update public.activities set lesson_id = '38ca110b-a5d7-f9b0-a430-fa9bc22d2f10'::uuid where id = '35cd1db0-f22f-4e53-1033-b1ac60f2e9b8'::uuid;
update public.activities set lesson_id = '1df4a4fa-b690-8f11-3be8-a570ac8fdcf7'::uuid where id = 'c34f47f8-d545-bc0d-309a-ba7966465546'::uuid;
update public.activities set lesson_id = '3fd2ab5c-4767-ec41-b595-9937cb398a34'::uuid where id = '975098ec-fc0e-a52e-2b15-bffc2aee3760'::uuid;
update public.activities set lesson_id = 'e7d659ba-319c-f564-a616-82795c0cdc60'::uuid where id = 'fe9f726b-ee83-f2f1-4fc4-27fe71faf1c9'::uuid;
update public.activities set lesson_id = 'abdd6401-db02-0e20-51f4-6545945ce0de'::uuid where id = '584669c9-e628-f194-5023-3a2c8d87e5db'::uuid;
update public.activities set lesson_id = '14cad72f-1a35-5e3a-f557-6949e8ba5e46'::uuid where id = 'e5133ac1-c0e6-4dc1-f713-9f316d5e5273'::uuid;
update public.activities set lesson_id = 'b98f5e89-eb1d-d146-03f7-1c84cf0188fd'::uuid where id = '16685950-0db0-224b-fdfd-358686131332'::uuid;
update public.activities set lesson_id = '1eb2c22a-a91d-9426-a8ec-3fce9a2bddc0'::uuid where id = '846f7c5c-f69f-c0b2-25a3-a57a0eb82b82'::uuid;
update public.activities set lesson_id = '00756f8d-d14d-1a08-a775-43d0cfcb465d'::uuid where id = '361b7cd4-98ef-f968-ea06-2667ec01e775'::uuid;
update public.activities set lesson_id = '400ddbf9-4364-3d71-8f32-d885f8eee3d3'::uuid where id = 'd73a12fb-d9c0-bde0-3391-2aa3557d7ea7'::uuid;
update public.activities set lesson_id = '0395e2c4-0509-85a6-2916-007f5702ada3'::uuid where id = '8508b5d0-f72d-1092-28f8-750b845597ab'::uuid;
update public.activities set lesson_id = '79752d11-d441-34c2-f078-42675c83fe13'::uuid where id = '1a7f5c3b-ff21-c5a5-c852-123ab635cfee'::uuid;
update public.activities set lesson_id = '9e861047-e1d9-e985-cc06-ca10f61d4441'::uuid where id = '531a06e5-0128-b999-b11e-1dfcf550a45d'::uuid;
update public.activities set lesson_id = '800e6f8e-598e-1bb3-46f3-5ab9ce0b1384'::uuid where id = '67630f50-f116-a2d4-68a0-dd402f9e6969'::uuid;

-- -----------------------------------------------------------------------------
-- 6. Archive retired phases (ZERO deletions; positions parked at 91..99)
-- -----------------------------------------------------------------------------
update public.phases set position = 91, publication_status = 'archived' where id = '4dc4b867-fd1c-b239-defe-dcedcc42c6e1'::uuid;
update public.phases set position = 92, publication_status = 'archived' where id = '17159e50-a843-6993-a9a0-0ef82de437f2'::uuid;
update public.phases set position = 99, publication_status = 'archived' where id = '43b56bc5-2a1f-1b7d-c148-be0d371dc000'::uuid;

-- Record manifest entry
insert into curriculum_restructure_backup.manifest (item_key, notes)
values ('step2_curriculum_restructure_20261221', jsonb_build_object('active_phases', 95, 'archived_phases', 3, 'active_lessons', 228, 'archived_lessons', 4, 'deletes', 0))
on conflict (item_key) do update set recorded_at = now(), notes = excluded.notes;

-- -----------------------------------------------------------------------------
-- 7. Inside-transaction post-condition assertions (atomic rollback on error)
-- -----------------------------------------------------------------------------
do $$
declare
  v_active_phases integer;
  v_arch_phases integer;
  v_active_lessons integer;
  v_arch_lessons integer;
  v_null_ch integer;
  v_null_act integer;
  v_bad_quizzes integer;
  v_bad_challenges integer;
  v_bad_phase_pos integer;
begin
  select count(*)::int into v_active_phases
  from public.phases p join public.courses c on c.id = p.course_id
  where c.slug in ('business-planning-operating-models',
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
    'web-development-and-git') and p.publication_status in ('published', 'draft');
  if v_active_phases <> 95 then
    raise exception 'ASSERTION FAILED: expected 95 active flagship phases, got %', v_active_phases;
  end if;

  select count(*)::int into v_arch_phases
  from public.phases p join public.courses c on c.id = p.course_id
  where c.slug in ('business-planning-operating-models',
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
    'web-development-and-git') and p.publication_status = 'archived';
  if v_arch_phases <> 3 then
    raise exception 'ASSERTION FAILED: expected 3 archived flagship phases, got %', v_arch_phases;
  end if;

  select count(*)::int into v_active_lessons
  from public.lessons l join public.phases p on p.id = l.phase_id join public.courses c on c.id = p.course_id
  where c.slug in ('business-planning-operating-models',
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
    'web-development-and-git') and l.publication_status in ('published', 'draft');
  if v_active_lessons <> 228 then
    raise exception 'ASSERTION FAILED: expected 228 active flagship lessons, got %', v_active_lessons;
  end if;

  select count(*)::int into v_arch_lessons
  from public.lessons l join public.phases p on p.id = l.phase_id join public.courses c on c.id = p.course_id
  where c.slug in ('business-planning-operating-models',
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
    'web-development-and-git') and l.publication_status = 'archived';
  if v_arch_lessons <> 4 then
    raise exception 'ASSERTION FAILED: expected 4 archived flagship lessons, got %', v_arch_lessons;
  end if;

  select count(*)::int into v_null_ch
  from public.challenges ch join public.courses c on c.id = ch.course_id
  where c.slug in ('business-planning-operating-models',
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
    'web-development-and-git') and ch.phase_id is null;
  if v_null_ch <> 0 then
    raise exception 'ASSERTION FAILED: expected 0 unanchored flagship capstones, got %', v_null_ch;
  end if;

  select count(*)::int into v_null_act
  from public.activities a join public.phases p on p.id = a.phase_id join public.courses c on c.id = p.course_id
  where c.slug in ('business-planning-operating-models',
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
    'web-development-and-git') and a.lesson_id is null;
  if v_null_act <> 0 then
    raise exception 'ASSERTION FAILED: expected 0 unlinked flagship activities, got %', v_null_act;
  end if;

  select count(*)::int into v_bad_quizzes
  from public.quizzes q join public.phases p on p.id = q.phase_id
  where p.publication_status = 'archived'
    and q.course_id in (select id from public.courses where slug in ('business-planning-operating-models',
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
    'web-development-and-git'));
  if v_bad_quizzes <> 0 then
    raise exception 'ASSERTION FAILED: % flagship quizzes still point to archived phases', v_bad_quizzes;
  end if;

  select count(*)::int into v_bad_challenges
  from public.challenges ch join public.phases p on p.id = ch.phase_id
  where p.publication_status = 'archived'
    and ch.course_id in (select id from public.courses where slug in ('business-planning-operating-models',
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
    'web-development-and-git'));
  if v_bad_challenges <> 0 then
    raise exception 'ASSERTION FAILED: % flagship capstones still point to archived phases', v_bad_challenges;
  end if;

  select count(*)::int into v_bad_phase_pos
  from (
    select course_id, position from public.phases
    where course_id in (select id from public.courses where slug in ('business-planning-operating-models',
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
    'web-development-and-git'))
      and publication_status in ('published', 'draft')
    group by course_id, position having count(*) > 1
  ) dup;
  if v_bad_phase_pos <> 0 then
    raise exception 'ASSERTION FAILED: duplicate active phase positions detected (%)', v_bad_phase_pos;
  end if;
end $$;

commit;
