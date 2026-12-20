# Kord 14-Flagship Catalogue Restructuring Proposal (`000015` Baseline)

> **Status: Review Package Only — NOT Applied to Production**
> Do **not** run `supabase db push` with `supabase/migrations/20261207000017_curriculum_reset_archive.sql` before reviewing this package.

## Why These Files Live in `supabase/proposals/`
Live Supabase (`vqkoukltadvvhsvrelhy`) currently ends at **`20261129000015_assessment_schema_alignment.sql`**. Neither `20261130000016_lesson_assignments.sql` nor `20261207000017_curriculum_reset_archive.sql` is recorded as applied in production.

Placing the restructuring migration in `supabase/migrations/` after `000017` would cause automated runners to execute `000017` (which adds `'archived'` to `skills.publication_status` and archives all 99 skills and 63 courses) first — directly conflicting with the owner-approved plan.

## Files Included
- `20261220_flagship_14_catalogue_restructure.sql` — Additive, idempotent, zero-delete migration targeting **`000015`** directly (also compatible if `000016` is present).
- `rollback_20261220_flagship_14_catalogue_restructure.sql` — Logical non-destructive rollback using `catalogue_restructure_backup.*` snapshots.
- `verify_20261220_flagship_14_catalogue_restructure.sql` — Pure read-only SQL checks for pre-flight and post-flight operator verification on `vqkoukltadvvhsvrelhy`.
- **Option A Orphan-Only Physical Cleanup (run ONLY after restructure + review):**
  - `verify_20261220_flagship_14_orphan_cleanup.sql` — Read-only dry-run preview mirroring 100% of cleanup predicates: full `before / to-delete / after` table counts, flagship content totals, preserved vs. orphan courses & skills, and pre-flight blocker checks.
  - `20261220_flagship_14_orphan_cleanup.sql` — Backed-up, transactional, bottom-up delete removing **only** unreferenced out-of-scope records. Re-points `frontend-development-foundations`'s phases/quizzes/challenge to `web-development` first, aborts on any cross-course/phase FK mismatch (H.3), rejects repeat execution once `cleanup_manifest` records completion (H.4), protects non-flagship skills referenced by `opportunities` JSONB fields (H.5), and aborts if any learner or flagship count changes.
  - `restore_20261220_flagship_14_orphan_cleanup.sql` — Full top-down restore from `catalogue_restructure_backup.*_pre_cleanup` with explicit `000015` column lists, circular `content_imports.snapshot_version_id` recovery, skill-pointer reversion, and post-restore row-count assertions (H.2).

## Hardening & Execution Notes (Safety Review H.1–H.5, H.7)
- **H.1 (Dry-run parity):** `verify_20261220_flagship_14_orphan_cleanup.sql` reports all 11 catalogue tables, retained flagship counts, exact preserved/orphan rows with reasons, and blocker checks.
- **H.2 (Explicit restore):** `restore_20261220_flagship_14_orphan_cleanup.sql` eliminates `SELECT *`, restores `content_imports` + `course_versions` cleanly across their circular FK, reverts re-pointed `skill_id` columns, and asserts row counts before committing.
- **H.3 (Mismatch guard):** Cleanup aborts and rolls back if any `quizzes`, `challenges`, or `activities` row has a cross-course/cross-phase mismatch.
- **H.4 (Repeat-run guard):** Cleanup rejects a second run once `catalogue_restructure_backup.cleanup_manifest` records `'flagship_14_orphan_cleanup_20261220'`, preventing runs against stale backup snapshots.
- **H.5 (`opportunities` protection):** Non-flagship skills referenced by `opportunities.required_skill_slugs` or `opportunities.required_skills` JSONB entries are preserved retired (`is_catalogue_active = false`).
- **H.7 (Privileged DB session):** Run cleanup via a privileged migration/SQL editor session (`postgres` role), **not** a runtime JWT session, to avoid flooding immutable `admin_audit_logs` with ~1,600+ delete entries.

## Scope & Safety Guarantees
- **7 categories:** Retained unchanged.
- **14 approved flagship skills:** Active (`is_catalogue_active = true`, `retired_at = null`, `publication_status = 'published'`).
- **85 non-flagship skills:** Retired cleanly via `is_catalogue_active = false`, `retired_at = now()` during step 1 (`publication_status` untouched). Under Option A step 2, only those with **zero** learner, retained-course, or `opportunities` references are deleted; any referenced skill stays retired/read-only.
- **Web Development (Option 1):** Both `web-development-and-git` and `frontend-development-foundations` remain `published`. `frontend-development-foundations.skill_id` is re-pointed to `web-development` so `enroll_in_course()` never enrolls learners in retired `frontend-development`; during Option A cleanup, its 8 phases, 3 quizzes, and 1 challenge are also re-pointed to `web-development` before deleting any orphan skill so `ON DELETE CASCADE` never touches flagship content.
- **49 out-of-scope courses** (48 unlinked + `active-listening-diagnostic-inquiry`): Archived during step 1. Under Option A step 2, only those with **zero** learner/import references are deleted; any course with learner history remains `archived` and read-only for enrolled learners.
- **Lessons, resources, activities, quizzes, questions, challenges on retained flagship courses + ALL learner history:** Completely untouched.

## Recommended Operator Sequence (After Explicit Owner Approval)
1. Run `verify_20261220_flagship_14_catalogue_restructure.sql` (read-only) against `vqkoukltadvvhsvrelhy` and record actual live counts, `Graphic Design` status, and active enrollments on the 49 courses.
2. Export a full `pg_dump` backup.
3. Test `20261220_flagship_14_catalogue_restructure.sql` + `verify_20261220_flagship_14_orphan_cleanup.sql` + `20261220_flagship_14_orphan_cleanup.sql` on a staging branch/clone of `vqkoukltadvvhsvrelhy`.
4. Confirm post-flight checks (`7` categories, `14` active flagship skills, `14` published flagship courses, unchanged flagship phase/lesson counts, unchanged learner row counts, and `cleanup_manifest` summary).
5. Only after staging sign-off and separate explicit production approval, promote to `vqkoukltadvvhsvrelhy` (keeping `000017` out of production).
