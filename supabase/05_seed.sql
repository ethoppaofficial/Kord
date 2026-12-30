-- Supabase bootstrap SQL: 05_seed.sql.
-- Full documentation: docs/codebase/04-DATABASE-SUPABASE.md
-- 05_seed.sql
-- Clean Kord structural baseline seed (curriculum reset):
-- Seeds only the 7 foundational skill categories.
-- Legacy curriculum (99 skills, 63 courses, 386 phases, 772 lessons, resources, activities,
-- assessments, questions, and capstone challenges) has been retired cleanly and backed up in:
--   supabase/backups/legacy_curriculum_seed_backup_20261206.sql

-- 1. Categories (7)
insert into public.categories (slug, name, description, position)
values
  ('communication-interpersonal', 'Communication & Interpersonal', 'Clear workplace communication, public speaking, negotiation, active listening, leadership, and conflict resolution.', 1),
  ('writing-content-creation', 'Writing & Content Creation', 'Creative storytelling, business writing, copywriting, technical documentation, editing, and SEO content strategy.', 2),
  ('entrepreneurship-business', 'Entrepreneurship & Business', 'Startup fundamentals, business planning, market research, financial literacy, CRM, product and project management.', 3),
  ('digital-marketing-social', 'Digital Marketing & Social Media', 'Social media management, Meta and Google advertising, SEO, email marketing, analytics, and conversion optimization.', 4),
  ('creative-design', 'Creative & Design', 'Graphic design, Canva, UI/UX design, brand identity, photography, video editing, and art direction.', 5),
  ('technology-digital', 'Technology & Digital', 'Web and mobile development, databases, data analysis, cybersecurity, cloud computing, AI, testing, and DevOps.', 6),
  ('career-professional', 'Career & Professional Development', 'CV writing, interview readiness, freelancing, remote collaboration, time management, and client management.', 7)
on conflict (slug) do update set
  name = excluded.name,
  description = excluded.description,
  position = excluded.position;
