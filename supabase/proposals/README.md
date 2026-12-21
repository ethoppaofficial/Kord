# Kord 14-Flagship Catalogue Restructuring Proposal (`000015` Baseline)

> **Status: Review Package Only — NOT Applied to Production**
> **Production Scope: Step 1 ONLY (Zero Deletes).** Keep Step 2 (physical orphan cleanup) **out of production** until Step 1 has been independently verified in production.
> Do **not** run `supabase db push` with `supabase/migrations/20261207000017_curriculum_reset_archive.sql`.

## Why These Files Live in `supabase/proposals/`
Live Supabase (`vqkoukltadvvhsvrelhy`) currently ends at **`20261129000015_assessment_schema_alignment.sql`**. Neither `20261130000016_lesson_assignments.sql` nor `20261207000017_curriculum_reset_archive.sql` is recorded as applied in production.

Placing the restructuring migration in `supabase/migrations/` after `000017` would cause automated runners to execute `000017` (which adds `'archived'` to `skills.publication_status` and archives all 99 skills and 63 courses) first — directly conflicting with the owner-approved plan.

## Step 1 — Active Production Candidate Package (Non-Destructive, Zero Deletes)
Run **only** this package to activate the 14-skill flagship catalogue while keeping 100% of historical records untouched:
- `verify_20261220_flagship_14_catalogue_restructure.sql` — Pure read-only pre-flight inspection against `vqkoukltadvvhsvrelhy`.
- `20261220_flagship_14_catalogue_restructure.sql` — Additive, idempotent, zero-delete migration targeting **`000015`** directly (also compatible if `000016` is present). Includes an automatic inside-transaction assertion block so partial state rolls back cleanly.
- `post_verify_20261220_flagship_14_catalogue_restructure.sql` — Pure read-only post-flight verification confirming exact Step 1 invariants (`7` categories, `14` active flagship skills, `0` active non-flagship skills, `14` published flagship courses, `0` deleted rows vs. backup, `Web Development` and `Active Listening` links).
- `rollback_20261220_flagship_14_catalogue_restructure.sql` — Logical non-destructive rollback restoring pre-Step-1 rows, `catalog_read_skills`, `catalog_read_courses`, `catalog_read_phases`, `catalog_read_lessons`, `catalog_read_quizzes`, `catalog_read_challenges`, and `declare_user_skill()`.

## Step 2 — Curriculum Architecture Restructure Package (Approved Blueprint, Zero Deletes)
Run **only after Step 1 (`20261220_flagship_14_catalogue_restructure.sql`) is applied and verified live**:
- `20261221_flagship_14_curriculum_restructure.sql` — Idempotent, zero-delete, slug-portable structural migration implementing the approved **`kord_curriculum_architecture_blueprint.md`** (resolves `courses.id`/`skills.id` dynamically by `slug`, preserves all deterministic phase/lesson/activity/quiz/challenge UUIDs, inserts `6` new phase shells and `48` new draft lesson shells with zero instructional content injection, links all `32` unlinked original-course activities, anchors all `4` `NULL` capstones + re-points Data Analysis capstone old P6→P7, archives `3` retired phases / `4` duplicate lessons, moves `dc8f2d29` into Data Analysis P7, and clarifies Track 2 display title while keeping slug `web-development-and-git` unchanged).
- `verify_20261221_flagship_14_curriculum_restructure.sql` — Pure read-only post-flight verification checking all 14 structural and FK invariants (`95` active phases [`91` published + `4` draft], `3` archived phases, `228` active lessons [`180` published + `48` draft], `4` archived duplicate lessons, `0` unlinked activities, `0` unanchored capstones, `0` quizzes/capstones on archived phases).
- `rollback_20261221_flagship_14_curriculum_restructure.sql` — Logical non-destructive rollback restoring pre-Step-2 state from `curriculum_restructure_backup` (parks new shells as `'archived'`; zero deletes).
- Verified via `node --test tests/curriculum-restructure-proposal.test.mjs` (3/3 passing on PGlite).

## Step 2 (Alt / PDF-Exact) — 92-Phase / 184-Lesson PDF Curriculum Alignment (`Kord_14_Flagship_Skills_Complete_Curriculum_Structure_1d11a35f.pdf`)
Matches the owner-supplied 33-page PDF structure exactly (`14` courses, `92` phases, `184` lessons — 2 lessons per phase, preserving all existing phase/lesson UUIDs and **100% of instructional `blocks`, `videos`, summaries, quizzes, and learner history**):
- `20261221_pdf_92p_184l_curriculum_alignment.sql` — Zero-delete, idempotent, slug-portable alignment SQL. Automatically reverts the earlier 95p/228l draft Step 2 safely (if it was applied) before aligning exact PDF course titles, phase titles/outcomes, and lesson titles/objectives (snapshot stored in `pdf_curriculum_backup`).
- `verify_20261221_pdf_92p_184l_curriculum_alignment.sql` — Read-only verification checking all 8 invariants (`14` published courses, `92` published phases, `184` published lessons, `0` drafts, `0` missing objectives, exact Track 2 title, archived `active-listening-diagnostic-inquiry`).
- `rollback_20261221_pdf_92p_184l_curriculum_alignment.sql` — Logical non-destructive rollback restoring pre-PDF titles, summaries, and objectives.
- Verified via `node --test tests/pdf-curriculum-alignment.test.mjs` (3/3 passing on PGlite, incl. idempotent double-run of `rollback_20261221_flagship_14_curriculum_restructure.sql`).

> **Editorial reminder (PDF Section 7):** Aligning titles/outcomes/objectives is structural only. Reconcile any existing lesson body prose against the updated PDF titles during the next content-authoring batch.

## Deferred Physical Orphan Cleanup (DO NOT Run in Production Yet)
Physical orphan deletion is **intentionally deferred** and must stay out of production until Step 1 has run and been independently verified:
- `verify_20261220_flagship_14_orphan_cleanup.sql` — Read-only dry-run preview (`H.1`).
- `20261220_flagship_14_orphan_cleanup.sql` — Guarded bottom-up delete with mismatch abort (`H.3`), repeat-run rejection (`H.4`), and `opportunities` JSONB protection (`H.5`).
- `restore_20261220_flagship_14_orphan_cleanup.sql` — Explicit-column top-down restore including circular `content_imports.snapshot_version_id` recovery (`H.2`).

## Scope & Safety Guarantees (Step 1)
- **7 categories:** Retained unchanged.
- **14 approved flagship skills:** Active (`is_catalogue_active = true`, `retired_at = null`, `publication_status = 'published'`).
- **85 non-flagship skills:** Retired cleanly via `is_catalogue_active = false`, `retired_at = now()` (`publication_status` untouched — never `'draft'` or `'archived'`). **Zero skill rows deleted.**
- **Web Development (Option 1):** Both `web-development-and-git` and `frontend-development-foundations` remain `published`. `frontend-development-foundations.skill_id` is re-pointed to `web-development` so `enroll_in_course()` never enrolls learners in retired `frontend-development`, while preserving the historical `frontend-development` row in `course_skills` as `is_primary = false`.
- **49 out-of-scope courses** (48 unlinked + `active-listening-diagnostic-inquiry`): Archived via `publication_status = 'archived'`. Enrolled learners retain read-only historical access. **Zero course rows deleted.**
- **Lessons, resources, activities, quizzes, questions, challenges & ALL learner history:** Completely untouched in Step 1.

## Recommended Production Sequence
1. Run `verify_20261220_flagship_14_catalogue_restructure.sql` (read-only) against `vqkoukltadvvhsvrelhy` and save the output.
2. Export a full `pg_dump` backup.
3. Run `20261220_flagship_14_catalogue_restructure.sql` in the Supabase SQL Editor (`postgres` role) — ideally on a staging clone first, then production.
4. Run `post_verify_20261220_flagship_14_catalogue_restructure.sql` (read-only) and verify the live app shows **14 skills / 14 courses**.
5. Export a second `pg_dump` backup (optional but recommended), then run `20261221_flagship_14_curriculum_restructure.sql`.
6. Run `verify_20261221_flagship_14_curriculum_restructure.sql` (read-only) and verify `95` active phases / `228` active lessons (`180` published visible to learners, `48` draft shells visible only to admins) before starting instructional content authoring.
7. Keep physical orphan cleanup parked until Steps 1 and 2 are verified in production and separately approved.
