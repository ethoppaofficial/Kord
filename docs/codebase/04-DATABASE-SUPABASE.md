# Kord — Database / Supabase

> Code-only documentation. Sources read: `supabase/01_schema.sql` … `06_dashboard.sql`,
> `supabase/README.md`, `supabase/config.toml`, all 24 files in `supabase/migrations/`
> (in timestamp order), and everything in `supabase/proposals/`. No live database was
> queried and no `.env*`/secret file was read. **"Final state" below means the state
> after replaying migrations `…000001`–`…000024` in order**; where a later migration
> overrides an earlier definition, only the final definition is described as current,
> with the override noted. Live production may differ where migrations themselves say
> a change was first applied directly to the live DB and backfilled into the repo
> (notably `…000019` §0 `is_admin()` AAL2, `…000023` SEC-03 gating, `…000024`).

## 1. Shape of the database at a glance

| Thing | Count (final, repo-defined) |
|---|---|
| `public` tables | **31** |
| `legacy_backup` tables | **16** (1 manifest + 15 `CREATE TABLE AS` snapshots) |
| Views | **1** (`public.public_opportunities`) |
| Functions in `public` | **100** distinct names (96 `SECURITY DEFINER`, 4 invoker — see §7) |
| RLS policies (final) | **55** (52 on `public` tables + 3 on `storage.objects`) |
| Triggers (final) | **33** row triggers + 1 assumed event-trigger binding (see §8) |
| Postgres enum types | **0** — every status/level is `text` + `CHECK` |
| Extensions | `pgcrypto` only (`gen_random_uuid()`) |
| Storage buckets | **1** private bucket, `evidence` |
| Migrations | **24** (`20261121000001` … `20261223000024`) |
| Proposal files | 13 SQL + README — **not** migrations, see §12 |

Architecture in one paragraph: Supabase Auth owns identity (`auth.users`); a trigger
mirrors each user into `public.profiles` with `role ∈ {learner, admin}` — there is
**no employer role**; employers are ordinary accounts linked to `organisations` via
`organisation_members`. The catalogue is
`categories → skills → courses → phases → lessons` (plus `course_skills` many-to-many),
with `activities`, `quizzes`/`questions`, `challenges` (capstones) and
`lesson_assignments` hanging off phases/lessons. Learner state
(enrollments, progress, attempts, submissions, skill levels) is **read-only to
clients**: direct table grants are `SELECT`-only (or column-restricted) and every
mutation goes through a `SECURITY DEFINER` RPC that re-checks `auth.uid()`, account
status, enrollment and progression gating. Admins are gated by `is_admin()`, which in
final form requires an **AAL2 (MFA) JWT** plus an active admin profile. Content reads
are gated by enrollment + sequential assignment approval (`can_read_*`, migration
`…000023`), not merely by `publication_status='published'`.

### Roles as the database sees them

- `anon` — unauthenticated PostgREST role. Can read published catalogue shells
  (categories, skills, courses, course_skills, phases), published opportunities /
  verified organisations (column-restricted), the `public_opportunities` view, and
  call `course_content_counts(uuid)` + two pure JSON validators. Nothing else.
- `authenticated` — any signed-in user (learner, employer-member, or admin at AAL1).
  RLS + column grants + RPC-internal checks do all finer discrimination.
- Admin — not a Postgres role: `profiles.role='admin'` **and**
  `account_status='active'` **and** JWT `aal='aal2'`, via `is_admin()`.
- Active learner — `role='learner'` and `account_status='active'`, via
  `is_active_learner()`. Most learner RPCs require this, so an admin account cannot
  use learner flows (and vice versa), and a suspended account can do almost nothing.
- `service_role` / `postgres` — operator context; bypasses RLS. Required for
  `admin_assign_profile_role()` (first-admin provisioning) and `record_admin_audit_log()`
  direct calls. `is_trusted_service_context()` distinguishes it from client contexts.

### `supabase/config.toml` (local CLI only)

`project_id="kord"`; API port 54321 exposing schemas `public, storage, graphql_public`,
`max_rows=1000`; DB port 54322, Postgres major version **15**; Studio 54323;
Auth `site_url=http://localhost:3000`, redirect allowlist
`localhost:3000/reset-password` + `/auth/callback`, `jwt_expiry=3600`,
refresh-token rotation on (10 s reuse interval), signups enabled; Storage
`file_size_limit="50MiB"` and a declarative private `evidence` bucket (50 MiB, MIME
allowlist matching §9). Production URLs/providers are dashboard-configured, not in
this file (README documents them). Note: nothing in `config.toml` enforces MFA,
password policy, or email confirmation — those are dashboard/Auth settings.

### Standalone files `01`–`06` and README are stale — migrations win

- `01_schema.sql` (748 lines) ≈ migrations 1–2 + parts of 11/14/15/16/17 (it does
  include `lesson_assignments*`, `quiz_sessions`, `admin_audit_logs`,
  `content_imports`), but **not** 18–24: no `submission_attempt_unlocks`,
  `organisations`, `organisation_members`, no `skills.is_catalogue_active/retired_at`,
  and `opportunities` still has the old `UNIQUE(title, organization)` and
  `is_sample DEFAULT true`.
- `02_security.sql` (1,309) and `03_functions.sql` (5,742) contain the
  lesson-assignment and storage-hardening (21) functions/triggers, but **not** the
  employer RPCs (19/20), attempt-unlock RPCs (18), SEC-03 `can_read_*` gating (23),
  the 14/20 pass-mark `admin_review_lesson_assignment` (24), or AAL2 `is_admin()`
  (their `is_admin()` is the pre-19 role+active check). Bootstrapping from `01`–`06`
  therefore produces a materially less gated database than replaying migrations.
- `04_storage.sql` (89) is current (synced with 7 + 10 + 21). `05_seed.sql` (21)
  seeds only the 7 categories. `06_dashboard.sql` (421) is the migration-17
  `get_dashboard()`.
- `supabase/README.md` documents migrations only up to `…000017`, claims standalone
  sync ranges that no longer match the file headers, and its local-reset comment
  still says "apply all migrations 000001-000012". Its first-admin provisioning and
  auth-URL sections remain accurate in substance.

## 2. Enums: none — `text` + `CHECK` domains

There are no `CREATE TYPE … AS ENUM` statements anywhere. The constrained domains
(final state) are:

| Column(s) | Allowed values |
|---|---|
| `profiles.role` | `learner`, `admin` |
| `profiles.account_status` | `active`, `suspended` |
| `skills.level`, `courses.difficulty` | `Beginner`, `Intermediate`, `Advanced` |
| `skills.roadmap_status` | `full`, `coming_soon` |
| `skills.publication_status` | `published`, `draft`, `coming_soon`, `archived` (archived added `…000017`) |
| `courses/phases/lessons/quizzes/questions/challenges/lesson_assignments.publication_status` | `published`, `draft`, `archived` (assignments default `draft`, others `published`) |
| `quizzes.quiz_type` | `knowledge_check`, `phase`, `skill_check`, `course_exam` |
| `questions.question_type` | `multiple_choice`, `multiple_select`, `true_false`, `fill_blank`, `short_answer`, `scenario`, `case_study`, `ordering`, `practical_submission`, `long_form` |
| `questions.difficulty` | `easy`, `medium`, `hard` |
| `course_enrollments.status`, `enrollments.status` | `active`, `paused`, `completed` |
| `*.completion_state` | `in_progress`, `awaiting_practical_assessment`, `completed`, `completed_verified` |
| `quiz_attempts.review_status` | `auto_graded`, `pending_review`, `reviewed`, `graded` |
| `quiz_attempts.submission_mode` | `manual`, `auto_timeout` (nullable) |
| `quiz_sessions.status` | `active`, `completed`, `expired` |
| `submissions.status` | `pending`, `approved`, `needs_revision` |
| `lesson_assignment_submissions.status` | `draft`, `submitted`, `needs_revision`, `approved` |
| `user_skills.level` | `declared`, `practising`, `demonstrated`, `verified` |
| `opportunities.work_mode` | `Remote`, `Hybrid`, `On-site` |
| `opportunities.status` (`…000019`) | `draft`, `pending_review`, `published`, `rejected`, `closed`, `suspended` |
| `opportunities.opportunity_type` (`…000019` check) | `Internship`, `Junior Role`, `Apprenticeship`, `Fellowship`, `Project`, `Graduate Role`, `Full-time Role`, `Part-time Role`, `Contract`, `Volunteer` |
| `organisations.verification_status` | `pending`, `verified`, `rejected`, `suspended` |
| `organisation_members.member_role` / `.membership_status` | `owner`/`recruiter`/`editor`; `active`/`invited`/`revoked` |
| `submission_attempt_unlocks.kind` / `.status` | `lesson_assignment`/`challenge`; `requested`/`granted`/`denied` |
| `content_imports.operation_type` / `.status` | `import`/`restore`; `committed`/`rejected`/`failed`/`restored` |
| `course_versions.snapshot_type` | `manual`, `pre_import`, `pre_restore` |

## 3. Tables (final state)

Notation: `NN` = `NOT NULL`, `PK`/`UQ`/`FK→` = primary/unique/foreign key,
`DF` = default. Every `id uuid PK` defaults to `gen_random_uuid()` unless stated.
"Access" summarises final grants + RLS (§5 gives the policy names); "RPC-only write"
means clients have no direct `INSERT/UPDATE/DELETE` grant and mutations happen inside
`SECURITY DEFINER` functions. RLS is **enabled on all 31 public tables**.

### 3.1 Identity

**`profiles`** — one row per Auth user; role + suspension state.
`id uuid PK FK→auth.users ON DELETE CASCADE; email text NN UQ; first_name text NN DF '';
full_name text NN DF ''; role text NN DF 'learner' CHECK(learner|admin);
account_status text NN DF 'active' CHECK(active|suspended) [added …000011];
created_at timestamptz NN DF now()`.
Access: column-restricted — `authenticated` may `SELECT (id,email,first_name,full_name,role,account_status,created_at)`
for own row or as admin, and `UPDATE (first_name,full_name)` on own row while active.
No client insert/delete (created by auth trigger, §10).

### 3.2 Catalogue

**`categories`** — 7 top-level groupings.
`id uuid PK; slug text NN UQ; name text NN UQ; description text NN DF '';
position integer NN DF 1; created_at timestamptz NN DF now()`.
Access: `anon`+`authenticated` select all; admin all writes.

**`skills`** — catalogue skills (flagship + retired/archived).
`id uuid PK; category_id uuid FK→categories ON DELETE SET NULL; slug text NN UQ;
title text NN; category text NN` (denormalised category name, kept alongside
`category_id`); `level text NN CHECK(Beginner|Intermediate|Advanced); summary text NN;
competency_expectations text NN DF ''; prerequisites jsonb NN DF '[]';
supported_by_course_slug text; roadmap_status text NN DF 'full' CHECK(full|coming_soon);
publication_status text NN DF 'published' CHECK(published|draft|coming_soon|archived);
est_hours numeric(5,1) NN DF 2.0; outcomes jsonb NN DF '[]';
created_at timestamptz NN DF now();
is_catalogue_active boolean NN DF true; retired_at timestamptz` (last two added
`…000023`, backfilled from the flagship-restructure proposal: archived ⇒ inactive).
Access: `anon` select `published`; `authenticated` select `published`, or `archived`
if the user has history (`user_skills`/`enrollments`/`course_enrollments` row);
admin all. Note `is_catalogue_active` is **not** in the select policy (see §13).

**`courses`** — a course teaching one primary skill (plus `course_skills` links).
`id uuid PK; skill_id uuid NN FK→skills CASCADE; slug text NN UQ; title text NN;
description text NN DF ''; target_audience text NN DF ''; outcomes jsonb NN DF '[]';
difficulty text NN DF 'Beginner' CHECK(...); estimated_duration_weeks integer NN DF 4;
recommended_weekly_hours numeric(4,1) NN DF 4.0;
recommended_schedule text NN DF 'Self-paced weekly milestones';
prerequisites jsonb NN DF '[]'; thumbnail_url text NN DF ''; author_name text NN DF '';
completion_rules jsonb NN DF {requireAllRequiredLessons,requireAllActivities,requireAllAssessments,requireChallengeSubmission,requireChallengeApproval : all true};
publication_status text NN DF 'published' CHECK(published|draft|archived);
version integer NN DF 1; position integer NN DF 1;
created_at/updated_at timestamptz NN DF now()`.
Access: like `skills` (anon published; authenticated published or archived-with-history;
admin all). Publishing is further gated by the publish-readiness trigger (§8).

**`course_skills`** — course↔skill many-to-many.
`course_id uuid NN FK→courses CASCADE; skill_id uuid NN FK→skills CASCADE;
is_primary boolean NN DF false; created_at timestamptz NN DF now(); PK(course_id,skill_id)`.
Access: anon+authenticated select where the course is published; admin all.

**`course_versions`** — manual/import/restore snapshots of a course's curriculum.
`id uuid PK; course_id uuid NN FK→courses CASCADE; version_number integer NN;
change_notes text NN DF ''; snapshot_type text NN DF 'manual' CHECK(manual|pre_import|pre_restore);
snapshot jsonb NN DF '{}'; snapshot_data jsonb NN DF '{}' [full curriculum, …000014];
source_import_id uuid FK→content_imports ON DELETE SET NULL [constraint added …000014];
created_by uuid FK→profiles SET NULL; created_at timestamptz NN DF now();
UQ(course_id,version_number)`.
Access: `authenticated` select where course published **or** admin (snapshots included —
see §13); admin all writes (grant exists for authenticated, RLS restricts to admin).

**`phases`** — modules within a course.
`id uuid PK; course_id uuid FK→courses CASCADE; skill_id uuid FK→skills CASCADE;
position integer NN; title text NN; summary text NN DF ''; objectives jsonb NN DF '[]';
difficulty text NN DF 'Beginner' (no CHECK); est_hours numeric(5,1) NN DF 2.0;
completion_requirements jsonb NN DF '[]';
publication_status text NN DF 'published' CHECK(published|draft|archived)`.
No `created_at`. Access: anon select published phase of published course;
authenticated same + archived-with-history; admin all. (Phases are *not* progression-gated
at RLS level; `can_read_phase()` exists for quiz/challenge gating.)

**`lessons`** — lesson content (the gated payload).
`id uuid PK; phase_id uuid NN FK→phases CASCADE; position integer NN DF 1; title text NN;
introduction text NN DF ''; objectives jsonb NN DF '[]'; est_minutes integer NN DF 25 CHECK(>=1);
blocks jsonb NN DF '[]'; videos jsonb NN DF '[]'; summary text NN DF '';
takeaways jsonb NN DF '[]'; further_reading jsonb NN DF '[]';
completion_criteria text NN DF '';
publication_status text NN DF 'published' CHECK(published|draft|archived);
is_required boolean NN DF true; created_at timestamptz NN DF now();
UQ(phase_id,position)`.
Access: authenticated select only via `can_read_lesson(id) OR own_lesson_history(id)`
(§6.1); admin all; **anon has no select grant** (revoked `…000023`).

**`lesson_resources`** — external links per lesson.
`id uuid PK; lesson_id uuid NN FK→lessons CASCADE; title text NN; url text NN;
resource_type text NN DF 'article'; position integer NN DF 1;
created_at timestamptz NN DF now(); UQ(lesson_id,url)`.
Access: authenticated select via `can_read_lesson(lesson_id) OR own_lesson_history(...)`;
admin all; no anon.

**`activities`** — practical activities in a phase, optionally tied to a lesson.
`id uuid PK; phase_id uuid NN FK→phases CASCADE; lesson_id uuid FK→lessons SET NULL;
position integer NN; title text NN; description/instructions/expected_output text NN DF '';
est_minutes integer NN DF 20 CHECK(>=1); is_required boolean NN DF true;
resources jsonb NN DF '[]'; UQ(phase_id,position)`. No publication_status column.
Access: authenticated select via `can_read_activity(id) OR own_activity_history(id)`;
admin all; no anon.

**`quizzes`** — assessments at lesson/phase/course/skill level.
`id uuid PK; skill_id uuid NN FK→skills CASCADE; course_id uuid FK→courses CASCADE;
phase_id uuid FK→phases CASCADE; lesson_id uuid FK→lessons SET NULL;
quiz_type text NN CHECK(knowledge_check|phase|skill_check|course_exam); title text NN;
description text NN DF ''; pass_percent integer DF 70, nullable [null = ungraded/knowledge-check,
…000015] CHECK(null or 1..100); question_count integer CHECK(null or >=1);
seconds_per_question integer NN DF 20 CHECK(5..600);
publication_status text NN DF 'published' CHECK(published|draft|archived);
time_limit_minutes integer; max_attempts integer DF 3 [default set …000024];
shuffle_questions boolean NN DF true [default flipped …000024];
requires_manual_review boolean NN DF false`.
Final constraints (`…000024`): published quizzes must have `max_attempts BETWEEN 1 AND 3`
(`quizzes_published_attempt_cap`) and `shuffle_questions = true`
(`quizzes_published_shuffle`). Access: authenticated select via
`can_read_quiz(id) OR own_quiz_history(id)`; admin all; no anon.

**`questions`** — quiz questions **including answer keys**.
`id uuid PK; quiz_id uuid NN FK→quizzes CASCADE; position integer NN DF 1;
question_type text NN DF 'multiple_choice' CHECK(10 types, §2);
difficulty text NN DF 'medium' CHECK(easy|medium|hard); marks integer NN DF 1 CHECK(>0);
prompt text NN; context_text text NN DF ''; options jsonb NN DF '[]';
correct_index integer NN DF 0 CHECK(>=0); answer_config jsonb NN DF '{}'
(correctIndices/acceptedAnswers/correctOrder per type); explanation text NN DF '';
publication_status text NN DF 'published' CHECK(published|draft|archived)`.
Access: **column-restricted** — authenticated may select only
`(id,quiz_id,position,question_type,difficulty,marks,prompt,context_text,options,publication_status)`
(the last added `…000015`); `correct_index`, `answer_config`, `explanation` are never
client-readable, admin included. Rows: published + `can_read_quiz(quiz_id) OR own_quiz_history(...)`;
admin policy exists but writes are RPC-only (no insert/update/delete grant since `…000010`).

**`challenges`** — capstone practical tasks.
`id uuid PK; skill_id uuid NN FK→skills CASCADE; course_id uuid FK→courses CASCADE;
phase_id uuid FK→phases SET NULL; title text NN; brief text NN;
instructions text NN DF ''; expected_deliverables jsonb NN DF '[]';
submission_format text NN DF 'URL, file upload, or structured written response';
deliverable_hint text NN DF ''; max_score integer NN DF 20; passing_score integer NN DF 14;
deadline_days integer; allowed_evidence_types jsonb NN DF ["written","file","project_url","repo_url","screenshot","audio","video"];
allowed_mime_types jsonb NN DF '[]'; max_file_size_mb integer NN DF 25;
is_required boolean NN DF true;
publication_status text NN DF 'published' CHECK(published|draft|archived) [column added …000017];
rubric jsonb NN DF '[]'; CHECK(max_score>=1, 0<=passing_score<=max_score, max_file_size_mb 1..100)`.
Access: authenticated select via `can_read_challenge(id) OR own_challenge_history(id)`;
admin all; no anon.

**`lesson_assignments`** — per-lesson practical assignments (`…000016`).
`id uuid PK; lesson_id uuid NN FK→lessons RESTRICT; position integer NN DF 1 CHECK(>=1);
title text NN; instructions text NN DF ''; expected_deliverables jsonb NN DF '[]';
learner_guidance text NN DF ''; required boolean NN DF true;
publication_status text NN DF 'draft' CHECK(draft|published|archived);
allow_text boolean NN DF true; allow_files boolean NN DF false; allow_links boolean NN DF false;
require_explanation boolean NN DF false; allowed_mime_types jsonb NN DF '[]';
allowed_extensions jsonb NN DF '[]';
max_file_size_bytes bigint NN DF 26214400 (25 MiB) CHECK(0< x <=52428800);
max_attachments integer NN DF 5 CHECK(1..10); min_text_length integer NN DF 20 CHECK(>=0);
max_text_length integer NN DF 20000 CHECK(min<=x<=50000);
max_score integer NN DF 20 CHECK(>0); rubric jsonb NN DF '[]'; due_at timestamptz;
version_number integer NN DF 1 CHECK(>=1);
created_by/updated_by uuid FK→profiles SET NULL; created_at/updated_at timestamptz NN DF now();
CHECK(allow_text OR allow_files OR allow_links)`.
Access: authenticated select — admin, or published + (`can_read_lesson` or own history),
or has own submission; RPC-only writes; no anon.

### 3.3 Learner state (all: select own-or-admin, RPC-only writes, no anon)

**`course_enrollments`** — enrollment + denormalised completion state.
`id uuid PK; user_id uuid NN FK→profiles CASCADE; course_id uuid NN FK→courses CASCADE;
skill_id uuid NN FK→skills CASCADE; status text NN DF 'active' CHECK(active|paused|completed);
completion_state text NN DF 'in_progress' CHECK(4 states);
enrolled_at timestamptz NN DF now(); projected_completion_at timestamptz;
completed_at timestamptz; updated_at timestamptz NN DF now(); UQ(user_id,course_id)`.

**`course_completions`** — completion record mirrored by the progression engine.
`id uuid PK; user_id/course_id uuid NN FK CASCADE; completion_state text NN CHECK(4 states);
practical_approved boolean NN DF false; completed_at timestamptz;
updated_at timestamptz NN DF now(); UQ(user_id,course_id)`.

**`lesson_progress`** — per-lesson completion + notes.
`id uuid PK; user_id/lesson_id/course_id uuid NN FK CASCADE; notes text NN DF '';
completed boolean NN DF false; minutes_spent integer; completed_at timestamptz;
updated_at timestamptz NN DF now(); UQ(user_id,lesson_id)`.

**`enrollments`** — skill-level enrollment (legacy/parallel to course enrollments).
`id uuid PK; user_id/skill_id uuid NN FK CASCADE; status text NN DF 'active'
CHECK(active|paused|completed); enrolled_at/updated_at timestamptz NN DF now();
UQ(user_id,skill_id)`.

**`activity_progress`** — `id uuid PK; user_id/activity_id uuid NN FK CASCADE;
notes text NN DF ''; completed boolean NN DF false; minutes_spent integer;
completed_at timestamptz; updated_at timestamptz NN DF now(); UQ(user_id,activity_id)`.

**`user_skills`** — earned skill level.
`id uuid PK; user_id/skill_id uuid NN FK CASCADE;
level text NN DF 'declared' CHECK(declared|practising|demonstrated|verified);
updated_at timestamptz NN DF now(); UQ(user_id,skill_id)`.

**`quiz_sessions`** — server-timed assessment sessions (`…000011`, extended `…000015`).
`id uuid PK; user_id/quiz_id uuid NN FK CASCADE;
status text NN DF 'active' CHECK(active|completed|expired);
started_at timestamptz NN DF now(); expires_at timestamptz; duration_seconds integer;
question_order jsonb NN DF '[]'; option_orders jsonb NN DF '{}'; draft_answers jsonb NN DF '{}';
completed_attempt_id uuid FK→quiz_attempts SET NULL; created_at timestamptz NN DF now()`.
Access: select own-or-admin — **including `question_order`/`option_orders`/`draft_answers`**
(the permutation itself is visible to the session owner; it contains no answer keys).

**`quiz_attempts`** — graded attempts.
`id uuid PK; user_id/quiz_id uuid NN FK CASCADE; course_id uuid FK→courses SET NULL;
attempt_number integer NN DF 1; answers jsonb NN DF '{}'; score/total/percentage integer NN;
passed boolean (nullable since `…000015`: null while pending manual review or ungraded);
correct_count/incorrect_count/unanswered_count integer (nullable, historical rows left null);
submission_mode text CHECK(manual|auto_timeout); started_at/submitted_at timestamptz;
review_status text NN DF 'auto_graded' CHECK(auto_graded|pending_review|reviewed|graded);
manual_scores jsonb NN DF '{}'; manual_feedback text NN DF '';
reviewed_by uuid FK→profiles SET NULL; reviewed_at timestamptz;
idempotency_key text; created_at timestamptz NN DF now(); UQ(user_id,idempotency_key);
CHECK(attempt_number>=1, score>=0, total>=0, percentage 0..100, counts>=0)`.

**`submissions`** — capstone challenge evidence + review.
`id uuid PK; user_id/challenge_id uuid NN FK CASCADE; course_id uuid FK→courses SET NULL;
evidence_url text; repo_url text; file_path text; file_name text;
submission_text text NN DF ''; explanation text NN;
status text NN DF 'pending' CHECK(pending|approved|needs_revision);
rubric_scores jsonb NN DF '{}'; rubric_total integer; rubric_max integer;
feedback text NN DF ''; reviewed_by uuid FK→profiles SET NULL; reviewed_at timestamptz;
idempotency_key text; created_at timestamptz NN DF now(); UQ(user_id,idempotency_key);
CHECK(rubric_total>=0, rubric_max>=1 when present)`.

**`lesson_assignment_submissions`** — versioned assignment submissions (`…000016`).
`id uuid PK; assignment_id uuid NN FK→lesson_assignments RESTRICT;
user_id uuid NN FK→profiles CASCADE; course_id uuid NN FK→courses CASCADE;
lesson_id uuid NN FK→lessons RESTRICT;
version_number integer NN DF 0 CHECK(>=0) (0 = draft);
status text NN DF 'draft' CHECK(draft|submitted|needs_revision|approved);
response_text text NN DF ''; external_links jsonb NN DF '[]'; explanation text NN DF '';
assignment_snapshot jsonb NN DF '{}' (assignment as-submitted, incl. rubric/maxScore);
rubric_scores jsonb NN DF '{}'; score_total integer; score_max integer;
feedback text NN DF ''; reviewed_by uuid FK→profiles SET NULL;
reviewed_at/decision_at/submitted_at timestamptz; idempotency_key text;
created_at/updated_at timestamptz NN DF now(); CHECK(score bounds)`.
Partial unique indexes: one active draft per (assignment,user); unique submitted
version per (assignment,user,version_number); unique (user,idempotency_key) when present.

**`lesson_assignment_submission_files`** — attachments (`…000016`).
`id uuid PK; submission_id uuid NN FK→lesson_assignment_submissions CASCADE;
assignment_id uuid NN FK→lesson_assignments RESTRICT; user_id uuid NN FK→profiles CASCADE;
storage_bucket text NN DF 'evidence' CHECK(='evidence'); storage_path text NN;
original_filename text NN; safe_filename text NN; detected_mime_type text NN DF '';
file_size_bytes bigint NN CHECK(0< x <=52428800); checksum text NN DF '';
uploaded_at timestamptz NN DF now(); UQ(submission_id,storage_path); UQ(storage_path)`.

**`submission_attempt_unlocks`** — resubmission unlock requests (`…000018`).
`id uuid PK; user_id uuid NN FK→profiles CASCADE;
kind text NN CHECK(lesson_assignment|challenge); target_id uuid NN (no FK — polymorphic);
note text NN CHECK(length(trim(note))>=20);
status text NN DF 'requested' CHECK(requested|granted|denied);
requested_at timestamptz NN DF now(); decided_by uuid FK→profiles (no ON DELETE action);
decided_at timestamptz`. Access: select own-or-admin; RPC-only writes.

### 3.4 Opportunities & employers

**`organisations`** (`…000019`) — employer organisations.
`id uuid PK; name text NN CHECK(trim length 2..160);
slug text NN UQ CHECK(^[a-z0-9]+(-[a-z0-9]+)*$, <=120);
description text NN DF '' CHECK(<=4000);
website_url text NN CHECK(<=2048, ^https?://…);
logo_url text CHECK(null or <=2048 and ^https://…);
contact_email text NN CHECK(<=320, email regex); country text NN DF '' CHECK(<=120);
verification_status text NN DF 'pending' CHECK(pending|verified|rejected|suspended);
verification_notes text CHECK(<=4000) — admin-only, never column-granted;
verification_feedback text CHECK(<=2000) — employer-visible, RPC-only;
verified_at timestamptz; verified_by uuid FK→profiles SET NULL;
first_listing_approved_at timestamptz; created_by uuid FK→profiles SET NULL;
created_at/updated_at timestamptz NN DF now()`.
Access: column select `(id,name,slug,description,website_url,logo_url,country,verification_status,created_at,updated_at)`
to anon (verified only) and authenticated (verified, admin, or member); no direct writes.

**`organisation_members`** (`…000019`) — membership = employer authorisation.
`id uuid PK; organisation_id uuid NN FK→organisations RESTRICT;
user_id uuid NN FK→profiles RESTRICT;
member_role text NN DF 'editor' CHECK(owner|recruiter|editor);
membership_status text NN DF 'active' CHECK(active|invited|revoked);
created_at/updated_at timestamptz NN DF now()`;
partial UQ `(organisation_id,user_id) WHERE membership_status<>'revoked'`.
Access: column select (all columns) to authenticated who are admin or fellow active
members; no direct writes (owner/admin RPC + guard trigger).

**`opportunities`** — job/gig listings; legacy admin rows + employer rows.
Base: `id uuid PK; title text NN; organization text NN (display snapshot);
opportunity_type text NN; work_mode text NN CHECK(Remote|Hybrid|On-site);
location text NN DF 'Remote'; summary text NN; about_role text NN DF '';
responsibilities/requirements/required_skills/required_skill_slugs jsonb NN DF '[]';
other_info/org_tips jsonb NN DF '{}'; is_sample boolean NN DF false [was true until …000019];
apply_url text NN DF ''; created_at timestamptz NN DF now()`.
Added `…000019`: `organisation_id uuid FK→organisations RESTRICT (NULL = legacy);
created_by/updated_by uuid FK→profiles SET NULL; status text NN DF 'draft' CHECK(6 states);
reviewed_by uuid FK→profiles SET NULL; reviewed_at timestamptz; review_notes text;
internal_review_notes text; published_at timestamptz; expires_at timestamptz;
compensation text; duration text; application_deadline timestamptz;
updated_at timestamptz NN DF now()`.
Checks (`…000019`): type allowlist (§2), length caps, `apply_url` empty-or-http(s),
JSONB shape via `jsonb_string_array_ok`/`required_skills_jsonb_ok` (≤30 items etc.,
required_skills entries `{slug, neededLevel∈declared..verified}`).
Old `UQ(title,organization)` **dropped**; replaced by partial unique index
`(organisation_id, lower(trim(title))) WHERE organisation_id IS NOT NULL AND status IN ('draft','pending_review','published')`.
Access: column-restricted (§5.3); public/member/admin select; member insert/update of
content columns; delete admin-only in effect.

### 3.5 Governance / audit / import

**`admin_audit_logs`** (`…000011`) — append-only audit trail.
`id uuid PK; actor_id uuid FK→profiles SET NULL; actor_role text NN DF 'system';
action text NN; target_table text NN; target_id text NN;
before_data jsonb; after_data jsonb; created_at timestamptz NN DF now()`.
Access: admin select only; inserts only via definer functions/triggers; update/delete
blocked by trigger for everyone (including service contexts that go through SQL).

**`content_imports`** (`…000014`) — bulk-import/restore audit history.
`id uuid PK; course_id uuid NN FK→courses CASCADE; actor_id uuid FK→profiles SET NULL;
actor_email text; operation_type text NN DF 'import' CHECK(import|restore);
package_version text NN DF '1.0'; status text NN CHECK(committed|rejected|failed|restored);
processed/created/updated/unchanged/rejected_count integer NN DF 0 CHECK(>=0);
snapshot_version_id uuid FK→course_versions SET NULL; idempotency_key text;
change_notes text NN DF ''; error_summary text; details jsonb NN DF '{}';
created_at timestamptz NN DF now()`;
partial UQ `(course_id,idempotency_key) WHERE idempotency_key IS NOT NULL`.
Access: admin select only; RPC-only writes.

### 3.6 `legacy_backup` schema (`…000017`)

`archival_manifest(id bigserial PK, archived_at timestamptz NN DF now(),
table_name text NN UQ, pre_reset_total_count/pre_reset_published_count/archived_row_count bigint NN DF 0)`
plus 15 snapshot tables created `AS SELECT *` at migration time (so column sets are
whatever the source had then, with **no PKs/FKs/indexes/RLS policies**):
`skills, courses, course_skills, course_versions, phases, lessons, lesson_resources,
activities, quizzes, questions, challenges, lesson_assignments,
pre_reset_course_enrollments, pre_reset_course_completions, pre_reset_user_skills`.
Schema usage and all table privileges are revoked from `public, anon, authenticated`;
migration `…000022` enables RLS (no policies = deny-all) on any `%backup%`-schema
table lacking it, which covers these on a full replay. Operational backup schemas
named in later migration comments (e.g. `employer_publishing_backup_20261223`,
`sec03_gating_backup_20261222`) are live-only artifacts, **not** created by repo code.

## 4. Views and indexes

### 4.1 `public.public_opportunities` (only view, `…000019`)

`security_barrier = true`, owner-executed (the `WHERE` clause is the gate; base-table
RLS is not re-applied to the caller). Exposes public listing columns
(`id,title,organization,opportunity_type,work_mode,location,summary,about_role,
responsibilities,requirements,required_skills,required_skill_slugs,other_info,org_tips,
is_sample,apply_url,created_at,organisation_id,status,published_at,expires_at,
compensation,duration,application_deadline,updated_at`) plus joined
`organisation_slug/logo_url/website_url/country/verification_status`.
Filter: `status='published' AND (expires_at IS NULL OR expires_at>now()) AND
(organisation_id IS NULL OR org.verification_status='verified')` — so suspending an
organisation hides its listings without touching their status. `SELECT` granted to
`anon, authenticated`; all else revoked. Withheld everywhere public:
`review_notes, internal_review_notes, reviewed_by, created_by, updated_by`.

### 4.2 Indexes (notable; 76 `CREATE INDEX` statements in migrations)

- Catalogue traversal: `idx_skills_category`, `idx_skills_pub_status`,
  `idx_skills_catalogue_active(is_catalogue_active,publication_status)` (`…000023`),
  `idx_courses_skill(skill_id,position)`, `idx_courses_pub_status`,
  `idx_course_skills_skill(skill_id,course_id)`, `idx_phases_course(course_id,position)`,
  `idx_phases_skill`, `idx_lessons_phase(phase_id,position)`,
  `idx_lesson_resources_lesson`, `idx_activities_phase`, `idx_activities_lesson`,
  `idx_quizzes_course/skill/phase/lesson/pub_status`,
  `idx_questions_quiz(quiz_id,position)`, `idx_questions_quiz_pub(quiz_id,publication_status,position)`,
  `idx_challenges_course/skill/phase/pub_status`,
  `idx_lesson_assignments_lesson(lesson_id,position,created_at)`.
- Learner lookups: `idx_course_enrollments_user(user_id,status)` + course/skill FK
  indexes, `idx_course_completions_user/course`, `idx_lesson_progress_user(user_id,course_id,completed)`
  + lesson/course, `idx_enrollments_skill`, `idx_activity_progress_user/activity`,
  `idx_quiz_attempts_user_quiz/quiz/course/reviewed_by`,
  `idx_quiz_sessions_user_quiz(user_id,quiz_id,started_at DESC)`, `idx_quiz_sessions_attempt`,
  `idx_submissions_status(status,created_at DESC)` (admin queue),
  `idx_submissions_user_challenge/challenge/course/reviewed_by`,
  partial `idx_submissions_file_path(file_path) WHERE file_path IS NOT NULL`,
  `idx_user_skills_user/skill`.
- Assignment queue/uniqueness: partial uniques in §3.3 plus
  `idx_lesson_assignment_sub_user/course_lesson/queue(status,submitted_at DESC)`,
  `idx_lesson_assignment_files_sub/user`.
- Audit/import: `idx_admin_audit_logs_created/actor/target`,
  partial unique `idx_content_imports_course_idem`, `idx_content_imports_course_created/actor/snapshot_version`,
  `idx_course_versions_created_by/source_import`.
- Employer/unlock: `organisations_verification_status_idx/created_by_idx`,
  partial unique `organisation_members_live_unique`, `organisation_members_user/org_idx`,
  partial unique `opportunities_org_live_title_unique`,
  `opportunities_status_created/organisation/expires(partial)`,
  `submission_attempt_unlocks_lookup_idx(user_id,kind,target_id,status)`.
- Uniqueness also comes from PK/UQ constraints in §3 (slugs, `(phase_id,position)`,
  `(user_id,course_id)`, `(user_id,idempotency_key)`, file `storage_path`, …).
  No GIN/full-text indexes; JSONB columns are unindexed. No index on
  `profiles(email)` beyond its UQ, none on `opportunities(required_skill_slugs)`.

## 5. RLS and grants (final state)

RLS is enabled on all 31 public tables (22 in `…000004`; `admin_audit_logs` +
`quiz_sessions` in `…000011`; `content_imports` `…000014`; the three
lesson-assignment tables `…000016`; `submission_attempt_unlocks` `…000018`;
`organisations`/`organisation_members` `…000019`, which also re-asserts
`opportunities`). `FORCE ROW LEVEL SECURITY` is never used, so table owners /
`service_role` bypass policies by design. `…000013` additionally revokes
`TRUNCATE` from `authenticated` and `TRIGGER, REFERENCES` from `anon` on the 12
catalogue tables; `…000010` revokes all write privileges from `public, anon`
everywhere and anon `SELECT` on learner/assessment tables.

### 5.1 Policy summary per table (S/I/U/D)

`admin` below means `is_admin()` (AAL2 + active admin profile). "—" = no policy
(denied) and usually no grant either.

| Table | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| profiles | own or admin (`profiles_select_own_or_admin`) | — (auth trigger) | own, active, role/email/status pinned (`profiles_update_own`) | — |
| categories | anon+auth, all rows | admin | admin | admin (`catalog_admin_categories` FOR ALL) |
| skills | anon: published; auth: published or archived-with-history | admin | admin | admin |
| courses | anon: published; auth: published or archived-with-history | admin (+publish trigger) | admin | admin |
| course_skills | anon+auth: course published | admin | admin | admin |
| course_versions | auth: course published or admin | admin | admin | admin |
| phases | anon: published+course published; auth: +archived-with-history | admin | admin | admin |
| lessons | auth: `can_read_lesson` or own history; admin via FOR ALL | admin | admin | admin |
| lesson_resources | auth: gated by lesson; admin FOR ALL | admin | admin | admin |
| activities | auth: `can_read_activity` or own history; admin FOR ALL | admin | admin | admin |
| quizzes | auth: `can_read_quiz` or own history; admin FOR ALL | admin | admin | admin |
| questions | auth: published + `can_read_quiz`/own history, safe columns only; admin FOR ALL (column grant still hides answers) | — RPC only | — RPC only | — RPC only |
| challenges | auth: `can_read_challenge` or own history; admin FOR ALL | admin | admin | admin |
| lesson_assignments | auth: admin, or published+gated/own-history, or own submission exists | — RPC only | — RPC only | — RPC only |
| course_enrollments, course_completions, lesson_progress, enrollments, activity_progress, user_skills, quiz_attempts, quiz_sessions, submissions, lesson_assignment_submissions, lesson_assignment_submission_files, submission_attempt_unlocks | own or admin | — RPC only | — RPC only | — RPC only |
| admin_audit_logs | admin only | — definer only | — (trigger blocks) | — (trigger blocks) |
| content_imports | admin only | — RPC only | — RPC only | — RPC only |
| organisations | anon: verified (public cols); auth: verified/admin/member (public cols) | — RPC only | — RPC only | — |
| organisation_members | auth: admin or fellow active member | — RPC only | — RPC only | — RPC only |
| opportunities | anon+auth: published+unexpired+(legacy or verified org); auth member: own org's rows; admin FOR ALL | auth member (content cols, guard trigger) / admin | auth member / admin | admin only in effect (grant to authenticated, policy admin) |
| legacy_backup.* | — (no grants; RLS deny-all after `…000022`) | — | — | — |
| storage.objects (`evidence`) | own folder or admin | active learner, own folder, ext allowlist | — (no policy: no overwrites) | admin, or own **unreferenced** object |

Policy names, final set (55): `profiles_select_own_or_admin`, `profiles_update_own`;
`catalog_read_categories`, `catalog_admin_categories`;
`catalog_read_skills`, `catalog_read_skills_anon`, `catalog_admin_skills`;
`catalog_read_courses`, `catalog_read_courses_anon`, `catalog_admin_courses`;
`catalog_read_course_skills`, `catalog_admin_course_skills`;
`catalog_read_course_versions`, `catalog_admin_course_versions`;
`catalog_read_phases`, `catalog_read_phases_anon`, `catalog_admin_phases`;
`catalog_admin_lessons`, `gated_read_lessons`;
`catalog_admin_lesson_resources`, `gated_read_lesson_resources`;
`catalog_admin_activities`, `gated_read_activities`;
`catalog_admin_quizzes`, `gated_read_quizzes`;
`questions_admin_all`, `gated_read_questions`;
`catalog_admin_challenges`, `gated_read_challenges`;
`gated_read_lesson_assignments`;
`course_enrollments_select_own_or_admin`, `course_completions_own_or_admin`,
`lesson_progress_select_own_or_admin`, `enrollments_select_own_or_admin`,
`activity_progress_select_own_or_admin`, `quiz_attempts_own_only`,
`quiz_sessions_select_own_or_admin`, `submissions_select_own_or_admin`,
`user_skills_select_own_or_admin`, `lesson_assignment_submissions_select`,
`lesson_assignment_submission_files_select`, `submission_attempt_unlocks_select`;
`admin_audit_logs_select_admin_only`, `content_imports_select_admin_only`;
`organisations_anon_read`, `organisations_authenticated_read`,
`organisation_members_read`, `opportunities_public_read`, `opportunities_member_read`,
`opportunities_member_insert`, `opportunities_member_update`, `opportunities_admin_all`;
storage: `evidence_upload_own_folder`, `evidence_read_own_or_admin`,
`evidence_delete_own_or_admin`.

History of the read policies, briefly: `…000004`/`…000010` allowed broad
published-reads (even anon lessons); `…000017` split anon/authenticated and added
archived-with-history reads for skills/courses/phases (lessons/quizzes/challenges
policies from 17 were then replaced); `…000023` (SEC-03 backfill) dropped the broad
policies on lessons, quizzes, challenges, activities, lesson_resources, questions
and lesson_assignments, revoked anon `SELECT` on those tables, and installed the
`gated_read_*` policies above. Phases/skills/courses/course_skills deliberately
remain catalogue-readable shells.

### 5.2 Table grants (who can even attempt what)

- `anon`: `SELECT` on categories, skills, courses, course_skills, phases
  (`…000010` also granted lessons/lesson_resources/activities/opportunities;
  `…000023` revoked lessons/resources/activities/quizzes/challenges/assignments;
  opportunities/organisations were re-granted column-wise in `…000019`), plus
  column `SELECT` on organisations/opportunities and `SELECT` on
  `public_opportunities`. No writes anywhere.
- `authenticated`: `SELECT` on all public tables except as column-restricted below;
  `INSERT/UPDATE/DELETE` only on the 12 catalogue tables (categories, skills,
  courses, course_skills, course_versions, phases, lessons, lesson_resources,
  activities, quizzes, challenges, opportunities) where RLS then restricts to
  admin/member — plus column writes on opportunities and `UPDATE(first_name,full_name)`
  on profiles. Learner-state tables are `SELECT`-only. `TRUNCATE` revoked (`…000013`).
- `public` role: revoked everywhere it mattered; function `EXECUTE` defaults were
  explicitly revoked per function (§7).

### 5.3 Column-level grants (the complete list)

| Table | Grant |
|---|---|
| profiles | `SELECT (id,email,first_name,full_name,role,account_status,created_at)`, `UPDATE (first_name,full_name)` → authenticated |
| questions | `SELECT (id,quiz_id,position,question_type,difficulty,marks,prompt,context_text,options,publication_status)` → authenticated. Answer columns (`correct_index,answer_config,explanation`) granted to **nobody** client-side |
| organisations | `SELECT (id,name,slug,description,website_url,logo_url,country,verification_status,created_at,updated_at)` → anon, authenticated. Withheld: `contact_email, verification_notes, verification_feedback, verified_at/by, first_listing_approved_at, created_by` (RPC-only) |
| organisation_members | `SELECT (id,organisation_id,user_id,member_role,membership_status,created_at,updated_at)` → authenticated |
| opportunities | `SELECT` 25 public columns (§4.1 list + `reviewed_at`) → anon, authenticated; `INSERT`/`UPDATE` 21 content columns (`id` insert-only; incl. `organisation_id,status,is_sample,organization` — guard trigger pins them) → authenticated; `DELETE` (table-level) → authenticated, RLS admin-only. Withheld: `review_notes, internal_review_notes, reviewed_by, created_by, updated_by` |

## 6. Key business logic in the database

### 6.1 Content gating — `can_access_lesson` + `can_read_*` (SEC-03)

Two cooperating layers, both keyed on **required lesson-assignment approval**, not
lesson completion:

- `can_access_lesson(p_lesson_id) → jsonb` (`…000016`, authenticated): returns
  `{allowed, reason, courseId, blockingLessonId/Title, blockingPhaseId,
  blockingAssignmentIds, unapprovedCurrentAssignmentIds}`. Reasons:
  `authentication_required`, `account_inactive` (profile missing/suspended — checked
  before admin bypass), `lesson_not_found`, `admin` (allowed, even unpublished),
  `lesson_unpublished` (lesson/phase/course not all published),
  `enrollment_required` (no `course_enrollments` row with status active/completed),
  `prior_assignment_unapproved` (some earlier published lesson in
  `(phase.position, phase.id, lesson.position, lesson.id)` order has a published
  required assignment without an `approved` submission from this user),
  `ok` (with current lesson's unapproved required assignments listed).
  Grandfather clause everywhere: an assignment created **after** the learner
  completed the course (`completion_state IN (completed,completed_verified)` and
  `completed_at < assignment.created_at`) does not block.
- `can_read_*` boolean helpers (`…000023`, authenticated, definer) used by RLS:
  `can_read_course` (admin, or active learner enrolled active/completed in published
  course); `can_read_skill_content` (published + `is_catalogue_active` skill and
  skill-enrollment or course-enrollment via `course_skills`);
  `can_read_lesson` / `can_read_phase` / `can_read_course_exam` (same sequential
  prior-assignment rule; phase = all earlier phases clear; course exam = **all**
  required assignments in the course approved); `can_read_quiz` (dispatches by
  anchoring: course_exam→exam gate, lesson→lesson gate, phase→phase gate,
  course-only→exam gate, else skill content; anchor/course consistency checked);
  `can_read_challenge` (phase/course/skill dispatch likewise);
  `can_read_activity` (lesson-anchored→lesson gate, else phase gate).
  Paused enrollments (`status='paused'`) do **not** pass any gate.
- `own_*_history` helpers preserve read access to content the learner already
  touched (progress/attempt/session/submission exists) or that belongs to an
  archived course they were enrolled in — this is what keeps archived/retired
  content readable to its historical learners while invisible to everyone else.
- `course_content_counts(p_course_id) → jsonb` is the one anon-callable content
  function: counts only (phases/lessons/assignments/quizzes/challenges/activities +
  per-phase lesson counts) for a published course, zeros otherwise — catalogue
  denominators without leaking content.

### 6.2 Progression engine

- `evaluate_course_and_skill_progression(user, course)` (internal; final `…000017`):
  no-op for archived courses (history frozen). Counts required published
  lessons/activities/quizzes (passed = `passed=true`, or null-pass-percent attempt
  with `passed IS NULL`)/lesson-assignments (approved; grandfather clause)/
  challenges (submitted/approved) against `courses.completion_rules` flags
  (assignments always required). States: instructional work done + required
  challenges approved ⇒ `completed_verified`; done + challenge submission required
  but approval outstanding ⇒ `awaiting_practical_assessment`; done without
  challenge-approval requirement ⇒ `completed` (or `completed_verified` if practical
  also approved); else `in_progress`. Writes both `course_enrollments`
  (status/completion_state/completed_at) and `course_completions`, then recomputes
  skill levels for the course's skills. Re-evaluation can move a learner
  **backwards** (uncompletion, revision request, curriculum change).
- `recompute_user_skill_level(user, skill)` (internal; final `…000017`): no-op for
  archived skills. `verified` = every published course for the skill
  `completed_verified` with practical approval (or, if none, an approved standalone
  challenge); `demonstrated` = any practical-approved course or approved standalone
  challenge; `practising` = any passed quiz / completed lesson / activity /
  enrollment progress (quizzes alone can never exceed `practising`); `declared` =
  declared/enrolled. Upserts `user_skills`, including downward moves.
- `upgrade_user_skill_level(user, skill, level)` (internal, `…000005`): monotonic
  raise only (`declared<practising<demonstrated<verified`), used by declare/enroll.
- Curriculum edits fan out via `trg_recompute_on_curriculum_change` →
  `recompute_course_progression_for_course(course)` → evaluate every enrollee (§8).

### 6.3 Quizzes: sessions, attempt cap, shuffle, grading

- `start_quiz_session(quiz, restart_expired=false, force_new=false)` (final `…000016`):
  active learner; quiz + course/phase/lesson/skill published; lesson quizzes require
  `can_access_lesson`; course quizzes require active/completed enrollment.
  **Attempt cap enforced here and in submit**: `count(quiz_attempts) >= max_attempts`
  raises (published quizzes: `max_attempts` 1–3 by constraint, default 3, `…000024`).
  Reuses a live active session unless `force_new`; expired session returns an
  expired payload unless `restart_expired`. Selects published questions
  (`question_count` caps the set, random subset), orders them randomly when
  `shuffle_questions` or `question_count` set, builds per-question option
  permutations (`option_orders`) when shuffling, sets
  `expires_at = now + time_limit_minutes` or `seconds_per_question × question count`
  (min 5 s/question). Returns session + questions **without answer keys**
  (options pre-permuted), `questionOrder`, `optionOrders`, `expiresAt`.
- `save_quiz_draft_answers(session, answers)` (final `…000016`): persists draft
  answers on the caller's active session.
- `submit_quiz(quiz, answers, idempotency_key=null, session_id=null, submission_mode='manual')`
  (final `…000016` + `…000024` patch): idempotent replay returns the existing
  attempt (key reuse for a different quiz raises). Same publication/enrollment/
  gating checks as start; attempt cap re-checked. Session resolution after
  `…000024`: explicit `session_id` must be caller's active session; otherwise the
  latest active session is resolved **even for untimed quizzes** so shuffled
  display indices are unmapped to canonical indices via `option_orders` (previously
  a submit without `session_id` graded display indices as canonical). Expiry
  (30 s grace, manual mode only; `auto_timeout` submits are accepted late) is
  enforced for timed quizzes on the fallback path, and whenever an explicit
  session id is supplied. Grading is server-side over the session's question set:
  `multiple_choice/scenario/case_study/true_false` by `correct_index`;
  `multiple_select` exact set vs `answer_config.correctIndices`; `ordering` exact
  vs `correctOrder`; `fill_blank` case-insensitive vs `acceptedAnswers`;
  `short_answer/long_form/practical_submission` ⇒ manual (`pending_review`,
  `passed=null`). Score = Σ marks; `passed = percentage >= pass_percent`
  (null `pass_percent` ⇒ `passed=null`, treated as completion). Solutions
  (explanations/correct answers in the response) are released only when not
  pending review **and** (pass_percent null or attempts exhausted) — see §13.
  Inserts `quiz_attempts` (attempt_number, breakdown counts, mode, timestamps),
  completes the session, and evaluates progression on pass/ungraded completion.
- `admin_grade_attempt(attempt, manual_scores, feedback)` (final `…000015`):
  AAL2 admin, cannot grade own attempt, feedback required; validates a manual score
  (0..marks) for every manual-type question, re-grades auto questions, sets
  `review_status='reviewed'`, recomputes passed/percentage, evaluates progression.

### 6.4 Practical work: 14/20 approval, 3 attempts + unlock

- **Lesson assignments**: draft → submit (versioned, snapshot frozen) → admin
  review. `admin_review_lesson_assignment(submission, status, rubric_scores, feedback)`
  (final `…000024`): AAL2 admin, no self-review, already-reviewed versions immutable,
  feedback always required (≥10 chars for `needs_revision`), per-criterion rubric
  scores validated against the **snapshot** rubric; no-rubric assignments require an
  explicit `_total` score to approve (never defaults to full marks).
  **Pass mark: approval requires `score >= ceil(0.7 × max)` — 14/20** at the standard
  max; approving below it raises. On approval, if all required assignments for the
  lesson are approved, `lesson_progress.completed` is set, progression evaluated,
  audit log written.
- **Capstone challenges**: `submit_challenge_evidence(...)` (final `…000017` +
  `…000021` trigger) validates active learner, published challenge/course/phase/skill,
  enrollment, explanation ≥20 chars, evidence-type allowlist, URL shape, file in own
  `evidence` folder, size vs `max_file_size_mb`, MIME allowlist/blocklist;
  `review_submission(...)` (final `…000018`) mirrors assignment review: rubric
  scores required, feedback rules, no self-review, **approval requires
  `total >= challenges.passing_score`** (default 14 of 20), then progression +
  skill recompute. Unlike assignment review it does not check the submission is
  still `pending` (re-review overwrites — §13).
- **Attempt limit + unlock** (`…000018`): allowance = **3 + number of granted
  unlocks** per (user, kind, target), enforced by BEFORE INSERT triggers on
  `lesson_assignment_submissions` (non-draft rows count) and `submissions`
  (all rows count) — so even direct/RPC inserts cannot exceed it, and drafts are
  free. `get_attempt_status` reports used/allowance/remaining/latest/exhausted
  (exhausted = at allowance **and** latest is `needs_revision`);
  `request_attempt_unlock(kind,target,note≥20)` only when exhausted and no pending
  request; `admin_decide_attempt_unlock` (AAL2) grants (+1 attempt) or denies;
  `admin_list_attempt_unlocks` is the admin queue (requested first, oldest first).
  Turnaround target (2 business days, max 5) is UI-rendered only; no DB deadline.

### 6.5 Employer verification & first-listing unlock (`…000019`/`…000020`)

Lifecycle, enforced in guard triggers so direct API writes cannot bypass it:

1. `register_organisation(...)`: any active account; max 3 pending orgs per creator;
   slug auto-generated/deduped; inserts org `pending` + caller as active `owner`
   (via transaction-local `kord.trusted_rpc` flag, §8). Duplicate-name warning only.
2. `admin_set_organisation_verification(org, action, notes, feedback)` (AAL2):
   `verify` pending/rejected→verified, `reject` pending/verified→rejected,
   `suspend` verified→suspended, `restore` suspended→verified / rejected→pending.
   Reject/suspend require a reason. **Verification never sets
   `first_listing_approved_at`** — verified alone cannot direct-publish.
3. Employer drafts a listing (direct column insert/update as member, or lifecycle
   RPCs). Guard trigger forces `organization` = org name, `is_sample=false`,
   pins ownership/review fields, and enforces transitions
   (draft→draft/pending_review/published/closed; pending_review→pending/draft/closed;
   rejected→rejected/draft/pending/closed; published→published/closed;
   closed→closed/draft; suspended = admin-only; editors cannot touch
   published/closed). Submit-for-review and publish require owner/recruiter +
   verified org + `https://` apply URL; publish additionally requires
   `first_listing_approved_at IS NOT NULL`. Suspended/rejected orgs cannot
   submit/publish/edit live listings (draft→draft and close still allowed).
4. `admin_approve_first_listing(opportunity, notes)` (AAL2): row-locks listing +
   org; requires verified org and `pending_review`; **atomically** publishes the
   listing and sets `first_listing_approved_at = coalesce(existing, now())` —
   this is the direct-publishing unlock. `admin_reject_listing` requires employer
   feedback and never unlocks. `admin_moderate_listing` suspend/close/restore
   (restore to published only if legacy or org verified, else draft).
   `publish_opportunity` re-checks `org_can_direct_publish` (verified + unlocked)
   and owner/recruiter membership before transitioning.
5. Legacy listings (`organisation_id IS NULL`) stay admin-managed via
   `admin_upsert_opportunity(payload)` (create defaults to published; organisation
   display name editable only for legacy rows) and remain learner-visible while
   published/unexpired. The 5 pre-existing sample rows were backfilled to
   `published` in `…000019`.
6. `admin_list_organisations(status)` (final `…000020`) gives the admin the full
   profile before verifying: contact email, internal notes, feedback, owner name,
   member roster, listing summaries, counts. Employers see their own orgs via
   `get_my_organisations()` (incl. feedback + `directPublishingUnlocked`, never
   internal notes) and listings via `list_my_opportunities(org)` (incl.
   `review_notes`, never `internal_review_notes`).
   `manage_organisation_member` (owner or admin) can add/change/revoke members
   incl. editors/recruiters at DB level, though v1 UI is owner-only; owners cannot
   demote/revoke themselves. `update_organisation_profile` is owner-only and the
   guard trigger pins verification fields on that path.

## 7. Functions / RPCs (all 100, final signatures)

Conventions: **SD** = `SECURITY DEFINER` (all set `search_path=public` except
`rls_auto_enable`/`evidence_mime_matches_extension`, which pin `pg_catalog`);
**SI** = security invoker. "Exec" = final `EXECUTE` grantees beyond the owner
(`auth` = authenticated, `svc` = service_role, `—` = nobody; `public`/`anon` were
revoked everywhere except the three noted anon grants). Admin RPCs are executable by
`authenticated` but raise unless `is_admin()` (AAL2) — the grant is not the gate.
"Final in" = migration containing the surviving definition.

### 7.1 Identity, gating & progression helpers

| Function | Returns | SD/SI | Exec | Purpose / key logic | Final in |
|---|---|---|---|---|---|
| `is_admin()` | boolean | SD | auth, svc | JWT `aal='aal2'` **and** active admin profile. Pre-19 versions lacked AAL2/active checks | 19 |
| `is_active_learner()` | boolean | SD | auth, svc | `role='learner'` and `account_status='active'` | 11 |
| `is_trusted_service_context()` | boolean | SD | — | True only for service_role/postgres operator contexts (session_user + JWT role + local role); false for anon/authenticated sessions | 11 |
| `handle_new_user()` | trigger | SD | — | Auth signup → profile, always learner/active (§10) | 11 |
| `protect_profile_privileged_fields()` | trigger | SD | — | Blocks client changes to id/email/role/created_at; account_status only by admin (not self, not on admins) or service | 11 |
| `admin_assign_profile_role(p_target_user_id uuid, p_new_role text)` | profiles | SD | svc | Promote/demote; trusted-service context only (first-admin path) | 11 |
| `can_access_lesson(p_lesson_id uuid)` | jsonb | SD | auth | Sequential gate verdict + blocking ids (§6.1) | 16 |
| `can_read_course(p_course_id uuid)` | boolean | SD | auth | Enrolled in published course, or admin | 23 |
| `can_read_skill_content(p_skill_id uuid)` | boolean | SD | auth | Published catalogue-active skill + skill/course enrollment | 23 |
| `can_read_lesson(p_lesson_id uuid)` | boolean | SD | auth | Enrolled + published chain + prior required assignments approved | 23 |
| `can_read_phase(p_phase_id uuid)` | boolean | SD | auth | As lesson, at phase granularity | 23 |
| `can_read_course_exam(p_course_id uuid)` | boolean | SD | auth | Enrolled + **all** required assignments approved | 23 |
| `can_read_quiz(p_quiz_id uuid)` | boolean | SD | auth | Dispatch by quiz anchor (§6.1) | 23 |
| `can_read_challenge(p_challenge_id uuid)` | boolean | SD | auth | Dispatch by challenge anchor | 23 |
| `can_read_activity(p_activity_id uuid)` | boolean | SD | auth | Lesson- or phase-anchored gate | 23 |
| `own_lesson_history(p_lesson_id uuid)` | boolean | SD | auth | Own submission/progress, or enrolled in archived course | 23 |
| `own_quiz_history(p_quiz_id uuid)` | boolean | SD | auth | Own attempt/session, or archived-course enrollment | 23 |
| `own_challenge_history(p_challenge_id uuid)` | boolean | SD | auth | Own submission, or archived-course enrollment | 23 |
| `own_activity_history(p_activity_id uuid)` | boolean | SD | auth | Own activity progress, or archived-course enrollment | 23 |
| `course_content_counts(p_course_id uuid)` | jsonb | SD | **anon**, auth | Published-course content counts only (§6.1) | 23 |
| `upgrade_user_skill_level(p_user_id uuid, p_skill_id uuid, p_target_level text)` | void | SD | — | Monotonic skill-level raise | 5 |
| `recompute_user_skill_level(p_user_id uuid, p_skill_id uuid)` | void | SD | — | Full skill-level recompute incl. downgrades; archived frozen (§6.2) | 17 |
| `evaluate_course_and_skill_progression(p_user_id uuid, p_course_id uuid)` | void | SD | — | Course completion state machine + skill recompute (§6.2) | 17 |
| `recompute_course_progression_for_course(p_course_id uuid)` | void | SD | — | Evaluate every enrollee of a course | 10 |
| `trg_recompute_on_curriculum_change()` | trigger | SD | — | Curriculum edit → recompute course progression (§8) | 16 |
| `trg_validate_course_publish_readiness()` | trigger | SD | — | Publish gate for courses (§8) | 17 |

### 7.2 Learner RPCs

| Function | Returns | SD/SI | Exec | Purpose / key logic | Final in |
|---|---|---|---|---|---|
| `declare_user_skill(p_skill_id uuid)` | user_skills | SD | auth | Active learner; published skill; raise level to `declared` | 11 |
| `enroll_in_course(p_course_id uuid)` | course_enrollments | SD | auth | Published course; upsert course+skill enrollments, projected completion = max(7, weeks×7) days, declare skill, evaluate | 11 |
| `set_course_enrollment_status(p_course_id uuid, p_status text)` | course_enrollments | SD | auth | `active`/`paused` only; completed courses cannot pause; syncs skill enrollment status | 11 |
| `save_lesson_notes(p_lesson_id uuid, p_notes text)` | lesson_progress | SD | auth | ≤20,000 chars; published lesson; enrollment; `can_access_lesson` | 16 |
| `set_lesson_completion(p_lesson_id uuid, p_completed boolean)` | lesson_progress | SD | auth | Gate + own required assignments approved before completing; evaluates progression | 16 |
| `set_activity_completion(p_activity_id uuid, p_completed boolean, p_notes text = null)` | activity_progress | SD | auth | Published phase activity; enrollment; notes ≤20,000; evaluates | 11 |
| `start_quiz_session(p_quiz_id uuid, p_restart_expired boolean = false, p_force_new boolean = false)` | jsonb | SD | auth | Timed/shuffled session (§6.3); old 2-arg overload dropped in 15 | 16 |
| `save_quiz_draft_answers(p_session_id uuid, p_answers jsonb = '{}')` | jsonb | SD | auth | Persist draft answers on own active session | 16 |
| `submit_quiz(p_quiz_id uuid, p_answers jsonb, p_idempotency_key text = null, p_session_id uuid = null, p_submission_mode text = 'manual')` | jsonb | SD | auth | Server grading, unshuffle, cap, expiry (§6.3); old 3-arg overload dropped in 15 | 16+24 patch |
| `submit_challenge_evidence(p_challenge_id uuid, p_evidence_url text = null, p_repo_url text = null, p_file_path text = null, p_file_name text = null, p_submission_text text = '', p_explanation text = '', p_idempotency_key text = null)` | submissions | SD | auth | Capstone evidence (§6.4); attempt-limit + file triggers also apply | 17 |
| `save_lesson_assignment_draft(p_payload jsonb)` | jsonb | SD | auth | Upsert single active draft; method/length/link validation; gate-checked | 16 |
| `attach_lesson_assignment_file(p_payload jsonb)` | lesson_assignment_submission_files | SD | auth | Attach uploaded evidence object to draft; owner/ext/MIME/size/count checks | 16 |
| `remove_lesson_assignment_draft_file(p_file_id uuid)` | boolean | SD | auth | Delete draft file row (then client deletes object); submitted files immutable | 16 |
| `submit_lesson_assignment(p_payload jsonb)` | jsonb | SD | auth | Freeze draft as next version with snapshot; idempotent; one pending version; approved is terminal | 16 |
| `get_attempt_status(p_kind text, p_target_id uuid)` | jsonb | SD | auth | Attempts used/allowance/remaining/exhausted (§6.4) | 18 |
| `request_attempt_unlock(p_kind text, p_target_id uuid, p_note text)` | jsonb | SD | auth | Unlock request, exhausted + note ≥20 only | 18 |
| `get_dashboard()` | jsonb | SD | auth | Full learner dashboard (§7.5) | 17 |

### 7.3 Admin RPCs (all require `is_admin()` = AAL2 unless noted)

| Function | Returns | SD/SI | Exec | Purpose / key logic | Final in |
|---|---|---|---|---|---|
| `admin_list_users()` | table | SD | auth | All profiles for governance | 11 |
| `admin_set_account_status(p_target_user_id uuid, p_new_status text, p_reason text = '')` | profiles | SD | auth, svc | Suspend/reactivate (AAL2 admin or trusted service); cannot modify self; modifying another admin needs service role | 11 |
| `admin_get_quiz_questions(p_quiz_id uuid)` | setof questions | SD | auth | Full questions incl. answer keys (only admin read path for them) | 6 |
| `admin_upsert_question(p_id uuid, p_quiz_id uuid, p_position integer, p_prompt text, p_options jsonb, p_correct_index integer, p_explanation text, p_question_type text = 'multiple_choice', p_difficulty text = 'medium', p_marks integer = 1, p_context_text text = '', p_answer_config jsonb = '{}', p_publication_status text = 'published')` | questions | SD | auth | Validates type/difficulty/marks 1–100 and per-type answer config; old 12-arg overload dropped in 15 | 15 |
| `admin_delete_question(p_quiz_id uuid, p_question_id uuid)` | boolean | SD | auth | Delete question (direct DML revoked) | 10 |
| `admin_grade_attempt(p_attempt_id uuid, p_manual_scores jsonb, p_feedback text)` | quiz_attempts | SD | auth | Manual grading (§6.3) | 15 |
| `review_submission(p_submission_id uuid, p_status text, p_rubric_scores jsonb, p_rubric_total integer, p_rubric_max integer, p_feedback text)` | submissions | SD | auth | Capstone review, passing-score gate (§6.4) | 18 |
| `admin_upsert_lesson_assignment(p_payload jsonb)` | lesson_assignments | SD | auth | Create/update assignment; cannot move between lessons; rubric/method/file validation | 16 |
| `admin_delete_or_archive_lesson_assignment(p_assignment_id uuid)` | jsonb | SD | auth | Delete if unused, else archive | 16 |
| `admin_list_lesson_assignment_submissions(p_filters jsonb = '{}')` | jsonb | SD | auth | Review queue; pending first, oldest first (18) | 18 |
| `admin_get_lesson_assignment_submission_detail(p_submission_id uuid)` | jsonb | SD | auth | Submission + files + learner detail | 16 |
| `admin_review_lesson_assignment(p_submission_id uuid, p_status text, p_rubric_scores jsonb, p_feedback text)` | jsonb | SD | auth | **14/20 (70%) approval gate** (§6.4) | 24 |
| `admin_reorder_phases(p_course_id uuid, p_phase_ids uuid[])` | void | SD | auth | Exact-set reorder of a course's phases (two-pass position update) | 6 |
| `admin_reorder_lessons(p_phase_id uuid, p_lesson_ids uuid[])` | void | SD | auth | Exact-set reorder of a phase's lessons | 6 |
| `admin_create_course_version(p_course_id uuid, p_change_notes text = '')` | course_versions | SD | auth | Snapshot course (legacy `snapshot` + full `snapshot_data`), bump version | 14 |
| `capture_course_curriculum_snapshot(p_course_id uuid)` | jsonb | SD | — | Internal full-curriculum snapshot builder | 14 |
| `validate_imported_lesson_payload(p_lesson jsonb)` | void | SD | — | Internal lesson-block validator (types, URLs, HTML/script rejection, knowledge-check shape) | 14 |
| `admin_bulk_import_course_content(p_course_id uuid, p_package_version text, p_lessons jsonb, p_change_notes text = '', p_idempotency_key text = null, p_unchanged_count integer = 0, p_rejected_count integer = 0)` | jsonb | SD | auth | Atomic import ≤200 lessons; pre-import snapshot; phase ownership, no silent moves; `content_imports` audit row; idempotent | 14 |
| `admin_log_content_import_event(p_course_id uuid, p_status text, p_package_version text = '1.0', p_processed_count integer = 0, p_rejected_count integer = 0, p_error_summary text = '', p_details jsonb = '{}')` | content_imports | SD | auth | Log rejected/failed import attempts only | 14 |
| `admin_restore_course_snapshot(p_course_id uuid, p_version_id uuid, p_restore_notes text = '')` | jsonb | SD | auth | Transactional restore from snapshot (incl. assignments in 16); pre-restore snapshot; learner records untouched | 16 |
| `admin_list_attempt_unlocks()` | jsonb | SD | auth | Unlock queue with learner/target titles | 18 |
| `admin_decide_attempt_unlock(p_request_id uuid, p_grant boolean)` | jsonb | SD | auth | Grant (+1 attempt) / deny a pending request | 18 |
| `record_admin_audit_log(p_action text, p_target_table text, p_target_id text, p_before_data jsonb = null, p_after_data jsonb = null)` | void | SD | svc | Append audit row; actor role derived (admin/employer/authenticated/system). Authenticated execute revoked in 19 (anti-forgery); definer callers still work | 19 |
| `trg_capture_admin_audit()` | trigger | SD | — | Audit capture (§8) | 19 |
| `prevent_audit_log_mutation()` | trigger | SD | — | Raises on audit update/delete | 11 |
| `rls_auto_enable()` | event_trigger | SD | — | Enables RLS on new public tables, fails closed (§8) | 13 |

### 7.4 Employer / opportunity functions

| Function | Returns | SD/SI | Exec | Purpose / key logic | Final in |
|---|---|---|---|---|---|
| `jsonb_string_array_ok(p_value jsonb, p_max_items integer, p_max_len integer)` | boolean | **SI** immutable | **anon**, auth, svc | Pure CHECK-constraint validator (writers need execute) | 19 |
| `required_skills_jsonb_ok(p_value jsonb)` | boolean | **SI** immutable | **anon**, auth, svc | Pure validator for `required_skills` shape | 19 |
| `is_org_member(p_organisation_id uuid, p_roles text[] = null)` | boolean | SD | auth, svc | Active membership (+optional role filter) and active profile | 19 |
| `org_can_direct_publish(p_organisation_id uuid)` | boolean | SD | auth, svc | Verified **and** `first_listing_approved_at` set | 19 |
| `kord_trusted_rpc()` | boolean | **SI** | — | Reads transaction-local `kord.trusted_rpc` GUC set only inside validating RPCs | 19 |
| `trg_guard_organisation()` | trigger | SD | — | Pins verification fields; owner-only profile updates (§8) | 19 |
| `trg_guard_organisation_member()` | trigger | SD | — | Blocks all non-admin/non-trusted membership writes | 19 |
| `trg_guard_opportunity()` | trigger | SD | — | Listing lifecycle/role/verification/unlock enforcement (§6.5) | 19 |
| `register_organisation(p_name text, p_website_url text, p_contact_email text, p_country text = '', p_description text = '', p_logo_url text = null)` | jsonb | SD | auth, svc | Create pending org + owner membership; ≤3 pending per creator | 19 |
| `get_my_organisations()` | jsonb | SD | auth, svc | Caller's orgs incl. feedback/unlock state, never internal notes | 19 |
| `update_organisation_profile(p_organisation_id uuid, p_name text, p_website_url text, p_contact_email text, p_country text, p_description text, p_logo_url text = null)` | jsonb | SD | auth, svc | Owner-only profile edit (guard pins verification) | 19 |
| `manage_organisation_member(p_organisation_id uuid, p_user_id uuid, p_member_role text, p_membership_status text)` | jsonb | SD | auth, svc | Owner/admin member management; no self-demotion | 19 |
| `list_my_opportunities(p_organisation_id uuid)` | jsonb | SD | auth, svc | Member/admin listing list incl. `review_notes` | 19 |
| `submit_opportunity_for_review(p_opportunity_id uuid)` | jsonb | SD | auth, svc | → `pending_review` (trigger re-validates) | 19 |
| `publish_opportunity(p_opportunity_id uuid)` | jsonb | SD | auth, svc | Direct publish; owner/recruiter + verified + unlocked | 19 |
| `close_opportunity(p_opportunity_id uuid)` | jsonb | SD | auth, svc | → `closed` (trigger enforces role/transition) | 19 |
| `admin_list_organisations(p_status text = null)` | jsonb | SD | auth, svc | Full admin org profile incl. owner/members/listings | 20 |
| `admin_set_organisation_verification(p_organisation_id uuid, p_action text, p_notes text = null, p_feedback text = null)` | jsonb | SD | auth, svc | verify/reject/suspend/restore (§6.5) | 19 |
| `admin_list_opportunities()` | jsonb | SD | auth, svc | All listings incl. internal notes + org state | 19 |
| `admin_approve_first_listing(p_opportunity_id uuid, p_notes text = null)` | jsonb | SD | auth, svc | Atomic publish + direct-publish unlock (§6.5) | 19 |
| `admin_reject_listing(p_opportunity_id uuid, p_feedback text, p_internal_notes text = null)` | jsonb | SD | auth, svc | Reject pending listing; feedback required; no unlock | 19 |
| `admin_moderate_listing(p_opportunity_id uuid, p_action text, p_feedback text = null, p_internal_notes text = null)` | jsonb | SD | auth, svc | suspend/close/restore | 19 |
| `admin_upsert_opportunity(p_payload jsonb)` | jsonb | SD | auth, svc | Legacy admin create/edit (defaults published) | 19 |

### 7.5 Remaining internal/trigger functions + dashboard contract

| Function | Returns | SD/SI | Exec | Purpose / key logic | Final in |
|---|---|---|---|---|---|
| `attempt_allowance(p_kind text, p_user_id uuid, p_target_id uuid)` | integer | SD | — | `3 + granted unlocks` | 18 |
| `trg_enforce_lesson_assignment_attempt_limit()` | trigger | SD | — | BEFORE INSERT cap on non-draft assignment submissions | 18 |
| `trg_enforce_challenge_attempt_limit()` | trigger | SD | — | BEFORE INSERT cap on challenge submissions | 18 |
| `trg_protect_lesson_assignment_submissions()` | trigger | SD | — | RPC-only mutation + submitted-version immutability (GUC `app.lesson_assignment_rpc`) | 16 |
| `trg_protect_lesson_assignment_submission_files()` | trigger | SD | — | Same for attachment rows | 16 |
| `evidence_mime_matches_extension(p_mime text, p_ext text)` | boolean | **SI** immutable | — | Extension↔MIME pairing table (§9) | 21 |
| `trg_validate_lesson_assignment_file_mime()` | trigger | SD | — | Enforces pairing on file rows from any path | 21 |
| `trg_validate_challenge_submission_file()` | trigger | SD | — | Challenge file exists/owned/MIME-matched/not reused across learners or challenges | 21 |

`get_dashboard()` (final `…000017`) requires an active profile (any role) and returns
one JSONB object computed from real rows: `learning`/`understanding`/`demonstrating`
summary blocks, `enrolledCourses` (per-course progress %, counts of required/done
lessons, activities, assignments, assessments, challenges, completion state),
`skillLevels`, `archivedCourses` + `archivedSkillLevels` (history preserved
separately), totals (completed lessons/activities/courses, passed quizzes, total
attempts, average score, submission status counts, minutes learned),
`weeklyMinutes` (9-week series) and `hourlyDistribution` (6 buckets), UTC-based.
Published content only for current metrics; archived history in its own arrays.

## 8. Triggers (33 row triggers + 1 event-trigger function)

| Trigger | Table / timing | Function | Effect |
|---|---|---|---|
| `on_auth_user_created` | `auth.users` AFTER INSERT | `handle_new_user` | Create profile (learner/active) — §10 |
| `trg_protect_profile_privileged_fields` | profiles BEFORE UPDATE | `protect_profile_privileged_fields` | Pin id/email/role/created_at; guard account_status |
| `trg_recompute_courses/phases/lessons/activities/quizzes/challenges` | each AFTER I/U/D | `trg_recompute_on_curriculum_change` | Recompute progression for affected course (skips depth>1; course updates only on publication/rules/skill change) |
| `trg_recompute_lesson_assignments` | lesson_assignments AFTER I/U/D | same | Same, via lesson→phase→course |
| `trg_validate_course_publish_readiness` | courses BEFORE INSERT OR UPDATE | `trg_validate_course_publish_readiness` | New courses cannot insert as published; publishing requires title ≥3, ≥1 published phase, ≥1 published lesson, every published lesson titled with non-empty blocks, and (per completion_rules) a quiz with questions and/or a challenge with rubric. Final `…000017` version drops the `…000011` description ≥15 / skill / ≥1 outcome checks |
| `trg_prevent_audit_log_mutation` | admin_audit_logs BEFORE UPDATE OR DELETE | `prevent_audit_log_mutation` | Audit log is append-only |
| `trg_audit_profiles` | profiles AFTER UPDATE | `trg_capture_admin_audit` | Logs role/account_status changes only |
| `trg_audit_courses/skills/phases/lessons/quizzes/questions/challenges` | each AFTER I/U/D | same | Logs catalogue changes (ids/status/titles only, no answer keys); skips offline/no-runtime-actor writes |
| `trg_audit_submissions` | submissions AFTER UPDATE | same | Logs status/rubric changes |
| `trg_audit_quiz_attempts` | quiz_attempts AFTER UPDATE | same | Logs review_status/score changes |
| `trg_audit_opportunities` | opportunities AFTER I/U/D | same | Logs listing lifecycle (created/submitted/approved/direct-published/rejected/closed/suspended) |
| `trg_audit_organisations` | organisations AFTER I/U/D | same | Logs registration/verification/unlock (`organisation_direct_publishing_unlocked`) |
| `trg_audit_organisation_members` | organisation_members AFTER I/U/D | same | Logs member create/role-change/revoke |
| `trg_protect_lesson_assignment_submissions` | lesson_assignment_submissions BEFORE I/U/D | `trg_protect_…` | Only RPC GUC/trusted context may write; submitted content/snapshot immutable; reviewed versions immutable; only drafts deletable |
| `trg_protect_lesson_assignment_submission_files` | …_files BEFORE I/U/D | `trg_protect_…` | Same; files of non-draft submissions immutable |
| `trg_lesson_assignment_attempt_limit` | lesson_assignment_submissions BEFORE INSERT | `trg_enforce_…` | 3+unlocks cap (drafts exempt) |
| `trg_challenge_attempt_limit` | submissions BEFORE INSERT | `trg_enforce_…` | 3+unlocks cap |
| `trg_guard_organisation` | organisations BEFORE I/U | `trg_guard_organisation` | §6.5 field pinning; stamps `updated_at` |
| `trg_guard_organisation_member` | organisation_members BEFORE I/U/D | `trg_guard_organisation_member` | No direct membership writes outside admin/trusted RPC |
| `trg_guard_opportunity` | opportunities BEFORE I/U | `trg_guard_opportunity` | Full listing lifecycle enforcement (§6.5); stamps `updated_at/updated_by/published_at` |
| `trg_validate_lesson_assignment_file_mime` | …_files BEFORE INSERT OR UPDATE OF storage_path, detected_mime_type | `trg_validate_…` | Extension↔MIME pairing, MIME from row or storage metadata |
| `trg_validate_challenge_submission_file` | submissions BEFORE INSERT OR UPDATE OF file_path | `trg_validate_…` | Object exists, owned by submitter, MIME/ext match, no cross-learner/challenge reuse |
| *(event trigger, binding assumed)* | DDL `CREATE TABLE` in `public` | `rls_auto_enable` | Enables RLS on new public tables, raises (aborts DDL) on failure. `…000013` replaces the function in place but **creates no event trigger** — it assumes the Supabase-template binding already exists; on a bare Postgres replay nothing binds it |

Guard/protect triggers recognise two bypasses: trusted service context, and
transaction-local GUCs set inside validating RPCs (`kord.trusted_rpc='1'` for
organisation/member writes, cleared immediately after; `app.lesson_assignment_rpc='1'`
for assignment submission writes). PostgREST clients cannot set arbitrary GUCs, so
these are not client-forgeable through the API.

## 9. Storage

One bucket: **`evidence`**, private (`public=false`), 50 MiB limit
(52,428,800 bytes), MIME allowlist: PDF, PNG, JPEG, WebP, plain text, Markdown, CSV,
ZIP, DOCX, MP3/WAV/M4A/WebM-audio/Ogg, MP4/WebM-video/MOV (created `…000007`,
mirrored in `config.toml`). No other buckets; organisation logos are external
https URLs, course thumbnails are URL text.

Policies on `storage.objects` (final, `…000021`):

- **Insert** (`evidence_upload_own_folder`): authenticated **active learners only**
  (admins/suspended cannot upload — final form; earlier versions merely excluded
  admins), path has ≥2 segments, first folder = `auth.uid()`, no `..`, no leading
  `/`, extension in `pdf,png,jpg,jpeg,webp,txt,md,csv,zip,docx,mp3,wav,m4a,webm,ogg,mp4,mov`.
- **Select** (`evidence_read_own_or_admin`): own folder or AAL2 admin.
- **Update**: no policy — overwrites impossible via API.
- **Delete** (`evidence_delete_own_or_admin`): admin, or owner of an object
  referenced by **no** `submissions.file_path` and **no**
  `lesson_assignment_submission_files.storage_path` (draft-referenced objects were
  deletable until `…000021`; the legitimate draft-removal flow deletes the file row
  first via RPC, then the object).

Database-side file validation layers on top: assignment attach/submit RPCs check
path scope, ownership (storage object owner), assignment extension/MIME allowlists,
per-assignment size (≤50 MiB) and attachment count, and global path uniqueness;
`trg_validate_lesson_assignment_file_mime` enforces extension↔MIME pairing
(`evidence_mime_matches_extension`: e.g. `jpg/jpeg→image/jpeg`, `md/markdown→text/markdown`,
`webm→audio|video/webm`, `mp4→video|audio/mp4`, `mov→video/quicktime`, unknown ⇒ false);
challenge submissions get the equivalent trigger checks (§8). There is no per-user
storage quota in the database.

## 10. Auth & profile lifecycle

- `on_auth_user_created` AFTER INSERT on `auth.users` → `handle_new_user()`
  (final `…000011`): inserts `profiles(id, lower(email), first_name, full_name,
  role='learner', account_status='active')`, names derived from
  `raw_user_meta_data.full_name/first_name` falling back to the email local part;
  `ON CONFLICT (id)` refreshes names only — **role/status are never touched**, so
  re-signup/Google sign-in preserves an existing admin. The original `…000003`
  version auto-promoted one hard-coded email to admin when confirmed; `…000011`
  removed that entirely. No default credentials are seeded anywhere.
- First admin: sign up normally, then from a service_role/postgres session run
  `select public.admin_assign_profile_role('<uuid>', 'admin')` (README). That RPC
  refuses non-trusted contexts, so it cannot be called from the browser.
- Suspension: `admin_set_account_status` (AAL2; not self; other admins only via
  service role) + `protect_profile_privileged_fields` + `is_active_learner()` /
  `is_admin()` active checks mean a suspended learner/admin loses learner RPCs,
  gated reads, storage uploads and admin powers, while keeping own-row profile
  select (profile update requires active). Historical learner reads via
  `own_*_history` do not check account status (§13).
- MFA: the database only *consumes* the JWT `aal` claim in `is_admin()`. Enrolling
  TOTP, enforcing AAL2 at sign-in, email confirmation, password policy, captcha and
  OAuth providers are Supabase Auth/dashboard configuration, not migrations.
  Consequence: an admin who has not enrolled MFA (AAL1 session) has **no** admin
  powers in the database at all, including via RLS `catalog_admin_*` policies.
- Email changes in Auth are not mirrored to `profiles.email` (no update trigger);
  the profile email is the signup email until an operator changes it.

## 11. Migrations in order (what each changed)

| # | File | Change |
|---|---|---|
| 1 | `20261121000001_extensions_and_schema.sql` | `pgcrypto`; 22 core tables (profiles…opportunities) with additive-column guards; question-type/difficulty/marks and completion-state checks |
| 2 | `20261121000002_constraints_and_indexes.sql` | Check constraints (pass %, review status, score bounds, challenge scores, est. minutes, phase publication) + 23 indexes |
| 3 | `20261121000003_auth_and_profiles.sql` | `is_admin()` (role only), profile-field guard, `handle_new_user()` (with hard-coded admin email — removed in 11), auth trigger, `admin_assign_profile_role()` |
| 4 | `20261121000004_rls_and_permissions.sql` | RLS on 22 tables; column grants for profiles/questions; broad published-catalogue read policies; own-or-admin learner reads; RPC-only learner writes |
| 5 | `20261121000005_progression_functions.sql` | `upgrade_user_skill_level`, first `evaluate_course_and_skill_progression`, declare/enroll/status/notes/completion RPCs |
| 6 | `20261121000006_assessment_and_submission_functions.sql` | `submit_quiz`, `submit_challenge_evidence`, `review_submission`, `admin_grade_attempt`, `admin_get_quiz_questions`, `admin_upsert_question`, reorder RPCs, `admin_create_course_version` |
| 7 | `20261121000007_storage_policies.sql` | Private `evidence` bucket + upload/read/delete policies |
| 8 | `20261121000008_dashboard_functions.sql` | First `get_dashboard()` |
| 9 | `20261121000009_seed_data.sql` | Seed: 7 categories, 99 skills, 4 flagship courses, 16 course_skills, 4 versions, 32 phases, 64 lessons, 65 resources, 32 activities, 9 quizzes, 29 questions, 4 challenges (header also claims 5 opportunities — no such insert exists, §12) |
| 10 | `20261122000010_backend_hardening.sql` | Least-privilege grants (anon write/select revocations, questions RPC-only writes); `recompute_user_skill_level` + curriculum-change triggers; hardened quiz/challenge/question RPCs; `admin_delete_question`; storage upload tightening; full dashboard contract |
| 11 | `20261123000011_remediation_hardening.sql` | `account_status` + `is_active_learner`/`is_trusted_service_context`; hard-coded admin email removed; `is_admin` += active; `quiz_sessions` + timed `start_quiz_session`/submit enforcement; publish-readiness trigger; `admin_audit_logs` + audit triggers; FK indexes; `admin_list_users`/`admin_set_account_status`; active-account checks in learner RPCs/dashboard |
| 12 | `20261123000012_complete_99_skill_pathways.sql` | Seed expansion: 99 skills, 63 courses (staged draft → published), 111 course_skills, 63 versions, 386 phases, 772 lessons, 1,469 resources, 386 activities, 127 quizzes, 576 questions, 63 challenges (again, no opportunities insert despite header) |
| 13 | `20261125000013_privilege_and_rls_trigger_hardening.sql` | Revoke `TRUNCATE` (authenticated) and `TRIGGER,REFERENCES` (anon) on 12 catalogue tables; `rls_auto_enable()` fail-closed |
| 14 | `20261127000014_content_import_export_recovery.sql` | `course_versions.snapshot_type/snapshot_data/source_import_id`; `content_imports`; snapshot capture/validation helpers; bulk import, import-event log, snapshot restore RPCs |
| 15 | `20261129000015_assessment_schema_alignment.sql` | Quizzes: `question_count/seconds_per_question/publication_status`, nullable `pass_percent`; questions `publication_status` + column grant; attempts breakdown/timing columns, nullable `passed`; sessions order/permutation/draft columns; 10 question types end-to-end; new `start_quiz_session`/`save_quiz_draft_answers`/`submit_quiz`/`admin_grade_attempt`/`admin_upsert_question` (old overloads dropped); progression/dashboard ignore draft/archived quizzes |
| 16 | `20261130000016_lesson_assignments.sql` | `lesson_assignments` + submissions + files; immutability triggers; `can_access_lesson`; assignment authoring/draft/attach/submit/review RPCs; gate enforced in notes/completion/quiz RPCs; progression + recompute trigger include assignments; restore includes assignments; dashboard assignment metrics |
| 17 | `20261207000017_curriculum_reset_archive.sql` | `legacy_backup` snapshots + manifest; `archived` for skills/challenges (`challenges.publication_status` added); progression/dashboard/submit hardened for archived content (frozen history); anon/auth catalogue policies split with archived-history reads; **archives every** course/skill/phase/lesson/assignment/quiz/question/challenge row (zero deletes) |
| 18 | `20261222000018_resubmission_turnaround_policy.sql` | `submission_attempt_unlocks`; 3-attempt triggers + allowance/status/request/decide/list RPCs; challenge review feedback alignment; assignment queue oldest-first |
| 19 | `20261223000019_employer_opportunity_publishing.sql` | AAL2 `is_admin()` restated; `organisations`/`organisation_members`; opportunities lifecycle columns/checks/indexes, legacy backfill to published, `is_sample` default false; guard triggers; column grants + member/public/admin policies; `public_opportunities` view; 17 employer/admin RPCs; audit capture extended, `record_admin_audit_log` locked to service_role |
| 20 | `20261223000020_admin_organisation_profile_detail.sql` | `admin_list_organisations` += owner name, member roster, listing summaries |
| 21 | `20261223000021_storage_hardening.sql` | Delete policy protects draft-referenced objects; extension↔MIME trigger; challenge-file linkage trigger; uploads require active learner |
| 22 | `20261223000022_backup_schema_rls.sql` | Enable RLS on any `%backup%`-schema table lacking it (no-op on fresh DB) |
| 23 | `20261223000023_sec03_content_gating_backfill.sql` | Backfills live SEC-03 gating: `skills.is_catalogue_active/retired_at`, 8 `can_read_*` + 4 `own_*_history` + `course_content_counts`, `gated_read_*` policies replacing broad reads, anon select revoked on gated tables |
| 24 | `20261223000024_audit_fixes_pass_mark_attempts_shuffle.sql` | Assignment approval 70% pass mark + explicit-score rule; published quizzes capped at 3 attempts + shuffle forced (data update, defaults, CHECKs); `submit_quiz` session-resolution/unshuffle patch via `pg_get_functiondef` string replacement; Active Listening `supported_by_course_slug` fix |

Replay consequence worth knowing: migrations 9+12 seed a 99-skill/63-course
catalogue and migration 17 then archives **all** of it, so a fresh replay of
1–24 ends with an empty published catalogue (7 categories, archived everything
else, no opportunities, no users). The live flagship catalogue was built by
proposal/content-import steps outside the migration chain (§12).

## 12. Seed data & proposals

### Seed data (in migrations)

- `…000009`: 7 categories; 99 skills; 4 flagship courses; 16 course–skill links;
  4 course versions; 32 phases; 64 lessons; 65 lesson resources; 32 activities;
  9 quizzes; 29 questions; 4 capstone challenges. Idempotent upserts
  (`ON CONFLICT … DO UPDATE`), deterministic UUIDs for phases/lessons/etc.
- `…000012`: superset expansion — 7 categories, 99 skills, 63 courses,
  111 course–skill links, 63 versions, 386 phases, 772 lessons, 1,469 resources,
  386 activities, 127 quizzes, 576 questions, 63 challenges; courses staged as
  draft and published at the end (publish trigger satisfied by then).
- Both headers claim "5 sample opportunities" but **neither file inserts into
  `opportunities`** (verified by search); sample/legacy listings on live came from
  elsewhere. `…000019` backfills whatever legacy rows exist to `published`.
- `05_seed.sql` (standalone) seeds only the 7 categories, post-reset style.
- No users, profiles, enrollments or admin credentials are seeded anywhere.

### Proposals (`supabase/proposals/` — review packages, NOT applied migrations)

These files are deliberately outside `migrations/` so `supabase db push` never runs
them. Their README describes a production baseline of `…000015` at writing time and
a staged, zero-delete plan; parts were evidently applied directly to live later
(`…000023` backfills `skills.is_catalogue_active/retired_at` from the flagship
restructure), but as repo artifacts they remain proposals with verify/rollback
companions, and must not be described as migration state:

- `20261220_flagship_14_catalogue_restructure.sql` (+ `verify_…`, `post_verify_…`,
  `rollback_…`): Step 1 — keep 7 categories, exactly 14 flagship skills active
  (`is_catalogue_active/retired_at` added), retire 85 skills without deleting,
  archive 49 out-of-scope courses, re-point the second Web Development course to
  the flagship skill, rewrite catalogue read policies + `declare_user_skill`,
  snapshot to `catalogue_restructure_backup`. Zero deletes, in-transaction assertions.
- `20261220_flagship_14_orphan_cleanup.sql` (+ `verify_…` dry-run, `restore_…`):
  deferred physical deletion of orphaned non-flagship rows, guarded (FK-mismatch
  abort, repeat-run rejection, opportunities-JSONB protection, explicit-column
  restore). Explicitly "do not run in production yet".
- `20261221_flagship_14_curriculum_restructure.sql` (+ verify/rollback): Step 2
  blueprint — 92→95 active phases, 184→228 lessons (48 new draft shells, no content
  injection), link unlinked activities, anchor capstones, archive duplicates;
  snapshot `curriculum_restructure_backup`.
- `20261221_pdf_92p_184l_curriculum_alignment.sql` (+ verify/rollback): alternative
  Step 2 matching a supplied PDF exactly — 14 courses/92 phases/184 lessons,
  title/objective alignment only, preserves UUIDs and all content/history,
  auto-reverts the 95/228 draft if present; snapshot `pdf_curriculum_backup`.

## 13. Findings / risks (code-only; verify against live before acting)

1. **Standalone bootstrap is unsafe relative to migrations.** `01`–`06` + README
   are stale (§1): no AAL2 admin, no SEC-03 gating, no employer/unlock schema.
   Anyone bootstrapping from them gets broad published-content reads. Either
   regenerate them from migrations 1–24 or delete/mark them historical.
2. **`course_versions` snapshots are readable by any authenticated user** for
   published courses (`catalog_read_course_versions` + table `SELECT` grant),
   including `snapshot_data` full-curriculum JSON — which can contain draft/archived
   lesson content and, depending on snapshot capture, question material. This
   bypasses `gated_read_*` for anything ever snapshotted. Restrict to admin.
3. **Catalogue shells leak retired content metadata.** `skills`/`courses`/`phases`
   select policies ignore `is_catalogue_active`/`retired_at`; retired-but-published
   skills (and their phases) are directly queryable by anon/authenticated even
   though `can_read_skill_content` blocks their content. Frontend filtering is the
   only thing hiding them from the catalogue UI.
4. **Solutions release rule in `submit_quiz`** returns explanations/correct answers
   when attempts are exhausted **or `pass_percent IS NULL`** — for ungraded
   knowledge checks that means full solutions after attempt 1 of 3, by design or
   not. Confirm intent; it also applies on idempotent replay.
5. **`review_submission` has no pending-state check** (unlike assignment review):
   an admin can re-review/overwrite an approved or needs-revision capstone,
   changing scores after progression was granted (progression does recompute).
6. **Suspended/paused history reads.** `own_*_history` and archived-catalogue
   policies check ownership/enrollment but not `account_status` or enrollment
   status, so suspended learners and paused enrollments retain read access to
   already-touched/archived content (gated *new* content is blocked). Decide if
   that is intended.
7. **Quiz expiry asymmetry.** `start_quiz_session` always sets `expires_at`
   (seconds-per-question when no time limit); `submit_quiz` enforces it on the
   explicit-session path for all quizzes but only for timed quizzes on the
   fallback path (`…000024` comment says "expiry stays timed-only"). A client
   omitting `session_id` on an untimed quiz avoids expiry entirely.
8. **Attempt-cap race (quiz).** Cap is count-then-insert in `start/submit_quiz`
   without a uniqueness constraint on `(user_id, quiz_id, attempt_number)`;
   concurrent submits could exceed `max_attempts`. (Assignment/challenge caps are
   trigger-enforced but likewise count-based under concurrency.)
9. **`…000024` patches `submit_quiz` by string replacement** on
   `pg_get_functiondef` output and raises if the expected text is absent — brittle
   across environments where the live definition drifted; a fresh replay works
   because 16's text is known.
10. **Publish-readiness trigger drift.** Final `…000017` version appears to drop
    `…000011`'s description/objectives checks; README still describes the stricter
    gate. Confirm which checks are intended.
11. **No FK on `submission_attempt_unlocks.target_id`** (polymorphic by design) and
    `decided_by` has no `ON DELETE` action (profile deletion would be blocked by
    decided unlocks, while `organisation_members` RESTRICT likewise blocks profile
    deletion for any member — account deletion needs an operator procedure).
12. **`profiles.email` never syncs** with Auth email changes; `admin_list_users`/
    unlock queue display the signup email.
13. **Seed headers overclaim** 5 sample opportunities that are never inserted
    (§12); fresh replay has zero opportunities and, post-17, zero published
    catalogue — disaster-recovery from repo alone does not reproduce live content.
14. **`rls_auto_enable` event-trigger binding is assumed, not created** (§8);
    `…000022` is a no-op without pre-existing backup schemas. New tables created
    outside migrations on a fresh database may silently lack RLS.
15. **JSONB-heavy schema, no JSON indexes**: `blocks`, `options`, `rubric`,
    `required_skills`, snapshot JSON etc. are validated in RPCs/CHECKs only;
    direct admin table writes (catalogue `INSERT/UPDATE/DELETE` grants + admin
    policies) bypass RPC validation for everything except questions/assignments.
16. **Audit coverage gaps**: no audit triggers on `lesson_assignments*`,
    `content_imports` (has own history), `submission_attempt_unlocks` (decisions
    record decider on-row), or storage objects; offline/service writes are
    skipped by `trg_capture_admin_audit` when no runtime actor is present.
17. **`submission_attempt_unlocks_select` policy has no `TO` clause** (applies to
    `public`); harmless today because anon has no grant, but fragile if grants change.
18. **Denormalised duplicates to keep in sync manually**: `skills.category` vs
    `category_id`; `courses.skill_id` vs `course_skills.is_primary`;
    `course_enrollments.completion_state` vs `course_completions`;
    `opportunities.organization` vs org name (trigger-forced for employer rows,
    free text for legacy); `quizzes.skill_id` alongside course/phase/lesson anchors
    (gating checks anchor consistency, other code may not).

### Proposal companion files (complete list)
Each proposal package above ships verify/rollback companions, none applied as migrations: `verify_20261220_flagship_14_catalogue_restructure.sql`, `post_verify_20261220_flagship_14_catalogue_restructure.sql`, `rollback_20261220_flagship_14_catalogue_restructure.sql`, `verify_20261220_flagship_14_orphan_cleanup.sql`, `restore_20261220_flagship_14_orphan_cleanup.sql`, `verify_20261221_flagship_14_curriculum_restructure.sql`, `rollback_20261221_flagship_14_curriculum_restructure.sql`, `verify_20261221_pdf_92p_184l_curriculum_alignment.sql`, `rollback_20261221_pdf_92p_184l_curriculum_alignment.sql`. Verify files are read-only checks; rollback/restore files reverse their proposal if it was applied manually.
