# Kord Codebase Documentation — Index

- [00 Overview](00-OVERVIEW.md) — architecture, stack, auth, env names, run/build/test, repo map
- [01 Pages & Routes](01-PAGES-AND-ROUTES.md) — 32 routes, guards, all 21 page files
- [02 Components](02-COMPONENTS.md) — 10 components, app shell, styles/tokens
- [03 Lib / Services](03-LIB-SERVICES-HOOKS.md) — 67 lib files, 14 repositories, curriculum seed, types
- [04 Database / Supabase](04-DATABASE-SUPABASE.md) — 31 public tables, 100 functions, RLS, 24 migrations, proposals
- [05 Tests & Config](05-TESTS-AND-CONFIG.md) — 28 test files/148 cases, config, CI, curriculum pipeline

## Complete file inventory (221 tracked files, 151,473 lines)

Every tracked file in `ethoppaofficial/Kord` main appears below with the doc that covers it. Excluded from line counts: lockfiles. `.env.production` values were never read. Untracked local file `.github/workflows/secret-scan.yml` is noted in 05.

| File | Lines | Doc | Note |
|---|---:|---|---|
| `.env.example` | 3 | [05](05-TESTS-AND-CONFIG.md) |  |
| `.env.production` | 6 | [05](05-TESTS-AND-CONFIG.md) | env file — names only, values never read |
| `.github/workflows/ci.yml` | 36 | [05](05-TESTS-AND-CONFIG.md) |  |
| `.gitignore` | 8 | [05](05-TESTS-AND-CONFIG.md) |  |
| `.gitleaks.toml` | 15 | [05](05-TESTS-AND-CONFIG.md) |  |
| `CONTENT_TODO.md` | 3 | [05](05-TESTS-AND-CONFIG.md) |  |
| `DECISIONS.md` | 9 | [05](05-TESTS-AND-CONFIG.md) |  |
| `bun.lock` | 0 | [05](05-TESTS-AND-CONFIG.md) | lockfile — grouped in 05 |
| `curriculum/CURRICULUM_RESEARCH_AND_VIDEO_REPORT.md` | 119 | [05](05-TESTS-AND-CONFIG.md) |  |
| `curriculum/STAGE2_CONTENT_PLANNING_REGISTER.md` | 387 | [05](05-TESTS-AND-CONFIG.md) |  |
| `curriculum/embedded_video_mapping.json` | 519 | [05](05-TESTS-AND-CONFIG.md) | data register — summarized in 05 |
| `curriculum/research_source_register.json` | 11681 | [05](05-TESTS-AND-CONFIG.md) | data register — summarized in 05 |
| `curriculum/scripts/build_research_and_video_register.mjs` | 696 | [05](05-TESTS-AND-CONFIG.md) |  |
| `curriculum/scripts/build_stage2_register.mjs` | 427 | [05](05-TESTS-AND-CONFIG.md) |  |
| `curriculum/scripts/data/cat1_communication.mjs` | 579 | [05](05-TESTS-AND-CONFIG.md) |  |
| `curriculum/scripts/data/cat2_writing.mjs` | 813 | [05](05-TESTS-AND-CONFIG.md) |  |
| `curriculum/scripts/data/cat3_business.mjs` | 780 | [05](05-TESTS-AND-CONFIG.md) |  |
| `curriculum/scripts/data/cat4_marketing.mjs` | 919 | [05](05-TESTS-AND-CONFIG.md) |  |
| `curriculum/scripts/data/cat5_design.mjs` | 867 | [05](05-TESTS-AND-CONFIG.md) |  |
| `curriculum/scripts/data/cat6_tech.mjs` | 1203 | [05](05-TESTS-AND-CONFIG.md) |  |
| `curriculum/scripts/data/cat7_career.mjs` | 742 | [05](05-TESTS-AND-CONFIG.md) |  |
| `curriculum/scripts/validate_research_register.mjs` | 55 | [05](05-TESTS-AND-CONFIG.md) |  |
| `curriculum/scripts/validate_stage2_register.mjs` | 160 | [05](05-TESTS-AND-CONFIG.md) |  |
| `curriculum/scripts/verify_youtube_candidates.mjs` | 100 | [05](05-TESTS-AND-CONFIG.md) |  |
| `curriculum/stage2_register.json` | 17850 | [05](05-TESTS-AND-CONFIG.md) | data register — summarized in 05 |
| `docs/admin-mfa-enrollment.md` | 36 | [05](05-TESTS-AND-CONFIG.md) |  |
| `docs/content-package-schema.md` | 119 | [05](05-TESTS-AND-CONFIG.md) |  |
| `docs/examples/kord-course-content.example.json` | 106 | [05](05-TESTS-AND-CONFIG.md) |  |
| `eslint.config.mjs` | 39 | [05](05-TESTS-AND-CONFIG.md) |  |
| `index.html` | 51 | [05](05-TESTS-AND-CONFIG.md) |  |
| `metadata.json` | 6 | [05](05-TESTS-AND-CONFIG.md) |  |
| `package-lock.json` | 0 | [05](05-TESTS-AND-CONFIG.md) | lockfile — grouped in 05 |
| `package.json` | 26 | [05](05-TESTS-AND-CONFIG.md) |  |
| `public/favicon.svg` | 7 | [05](05-TESTS-AND-CONFIG.md) | binary/asset — grouped in 05 |
| `public/manus-routes.json` | 22 | [05](05-TESTS-AND-CONFIG.md) |  |
| `src/app/app.js` | 1049 | [02](02-COMPONENTS.md) |  |
| `src/app/router.js` | 52 | [01](01-PAGES-AND-ROUTES.md) |  |
| `src/components/AdminLayout.js` | 34 | [02](02-COMPONENTS.md) |  |
| `src/components/AdminMfaSettings.js` | 258 | [02](02-COMPONENTS.md) |  |
| `src/components/AppLayout.js` | 169 | [02](02-COMPONENTS.md) |  |
| `src/components/Common.js` | 372 | [02](02-COMPONENTS.md) |  |
| `src/components/CourseOutlineDrawer.js` | 229 | [02](02-COMPONENTS.md) |  |
| `src/components/ForgotPasswordModal.js` | 256 | [02](02-COMPONENTS.md) |  |
| `src/components/LessonAssignmentWorkspace.js` | 944 | [02](02-COMPONENTS.md) |  |
| `src/components/LessonReader.js` | 399 | [02](02-COMPONENTS.md) |  |
| `src/components/Modal.js` | 74 | [02](02-COMPONENTS.md) |  |
| `src/components/Toast.js` | 47 | [02](02-COMPONENTS.md) |  |
| `src/dashboard/dashboardData.js` | 136 | [02](02-COMPONENTS.md) |  |
| `src/lib/assessmentEngine.js` | 390 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/constants.js` | 109 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/contentPackage.js` | 1509 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/courseNavigation.js` | 460 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/courseThumbnails.js` | 179 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/assessmentBankBuilder.js` | 1125 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/catalog/businessA.js` | 802 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/catalog/businessB.js` | 802 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/catalog/businessC.js` | 802 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/catalog/businessCourses.js` | 13 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/catalog/businessD.js` | 802 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/catalog/businessE.js` | 802 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/catalog/careerCourses.js` | 843 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/catalog/commA.js` | 819 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/catalog/commB.js` | 821 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/catalog/commC.js` | 488 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/catalog/commD.js` | 356 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/catalog/communicationCourses.js` | 12 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/catalog/creativeCourses.js` | 820 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/catalog/marketingCourses.js` | 1350 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/catalog/techCourses.js` | 1375 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/catalog/writingA.js` | 802 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/catalog/writingB.js` | 802 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/catalog/writingC.js` | 802 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/catalog/writingCourses.js` | 13 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/catalog/writingD.js` | 802 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/catalog/writingE.js` | 802 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/catalogSkillsSeed.js` | 200 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/courseBuilder.js` | 372 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/courses/communicationCourse.js` | 675 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/courses/digitalMarketingCourse.js` | 681 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/courses/frontendCourse.js` | 227 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/courses/frontendLessons1.js` | 833 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/courses/frontendLessons2.js` | 745 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/courses/graphicDesignCourse.js` | 687 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/curriculumExpander.js` | 661 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/curriculum/flagshipCoursesSeed.js` | 199 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/formatters.js` | 96 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/greeting.js` | 158 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/icons.js` | 49 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/idempotency.js` | 75 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/lessonArticle.js` | 1065 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/lessonBlocks.js` | 66 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/progressionEngine.js` | 644 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/repositories/adminOrganisationRepository.js` | 99 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/repositories/adminOverviewRepository.js` | 96 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/repositories/attemptUnlockRepository.js` | 70 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/repositories/authRepository.js` | 1262 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/repositories/contentRepository.js` | 2014 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/repositories/employerOpportunityRepository.js` | 137 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/repositories/lessonAssignmentRepository.js` | 634 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/repositories/opportunityRepository.js` | 401 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/repositories/organisationMemberRepository.js` | 50 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/repositories/organisationRepository.js` | 63 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/repositories/progressRepository.js` | 203 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/repositories/quizRepository.js` | 642 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/repositories/skillsRepository.js` | 34 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/repositories/submissionRepository.js` | 258 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/reviewPolicy.js` | 82 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/richTextLesson.js` | 645 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/sessionLifecycle.js` | 23 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/skillCovers.js` | 1234 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/supabase.js` | 385 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/theme.js` | 244 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/turnstile.js` | 254 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/validators.js` | 760 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/lib/videoProvider.js` | 241 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `src/main.js` | 24 | [02](02-COMPONENTS.md) |  |
| `src/pages/admin/AdminContentPage.js` | 3293 | [01](01-PAGES-AND-ROUTES.md) |  |
| `src/pages/admin/AdminGovernancePage.js` | 387 | [01](01-PAGES-AND-ROUTES.md) |  |
| `src/pages/admin/AdminOpportunitiesPage.js` | 321 | [01](01-PAGES-AND-ROUTES.md) |  |
| `src/pages/admin/AdminOverviewPage.js` | 116 | [01](01-PAGES-AND-ROUTES.md) |  |
| `src/pages/admin/AdminQuizzesPage.js` | 870 | [01](01-PAGES-AND-ROUTES.md) |  |
| `src/pages/admin/AdminSubmissionsPage.js` | 1185 | [01](01-PAGES-AND-ROUTES.md) |  |
| `src/pages/employer/EmployerPages.js` | 677 | [01](01-PAGES-AND-ROUTES.md) |  |
| `src/pages/learner/ChallengePage.js` | 496 | [01](01-PAGES-AND-ROUTES.md) |  |
| `src/pages/learner/CourseDetailsPage.js` | 486 | [01](01-PAGES-AND-ROUTES.md) |  |
| `src/pages/learner/CourseLessonPage.js` | 351 | [01](01-PAGES-AND-ROUTES.md) |  |
| `src/pages/learner/CoursePhasePage.js` | 416 | [01](01-PAGES-AND-ROUTES.md) |  |
| `src/pages/learner/DashboardPage.js` | 380 | [01](01-PAGES-AND-ROUTES.md) |  |
| `src/pages/learner/ExplorePage.js` | 332 | [01](01-PAGES-AND-ROUTES.md) |  |
| `src/pages/learner/MySkillsPage.js` | 367 | [01](01-PAGES-AND-ROUTES.md) |  |
| `src/pages/learner/OpportunitiesPage.js` | 211 | [01](01-PAGES-AND-ROUTES.md) |  |
| `src/pages/learner/OpportunityDetailPage.js` | 344 | [01](01-PAGES-AND-ROUTES.md) |  |
| `src/pages/learner/QuizPage.js` | 907 | [01](01-PAGES-AND-ROUTES.md) |  |
| `src/pages/learner/RoadmapPage.js` | 25 | [01](01-PAGES-AND-ROUTES.md) |  |
| `src/pages/learner/SkillDetailPage.js` | 400 | [01](01-PAGES-AND-ROUTES.md) |  |
| `src/pages/public/AuthPages.js` | 857 | [01](01-PAGES-AND-ROUTES.md) |  |
| `src/pages/public/LandingPage.js` | 198 | [01](01-PAGES-AND-ROUTES.md) |  |
| `src/styles/globals.css` | 2908 | [02](02-COMPONENTS.md) |  |
| `src/styles/tokens.css` | 160 | [02](02-COMPONENTS.md) |  |
| `src/types/kord.d.ts` | 1513 | [03](03-LIB-SERVICES-HOOKS.md) |  |
| `supabase/01_schema.sql` | 748 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/02_security.sql` | 1309 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/03_functions.sql` | 5742 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/04_storage.sql` | 89 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/05_seed.sql` | 21 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/06_dashboard.sql` | 421 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/README.md` | 133 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/config.toml` | 56 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/migrations/20261121000001_extensions_and_schema.sql` | 390 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/migrations/20261121000002_constraints_and_indexes.sql` | 74 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/migrations/20261121000003_auth_and_profiles.sql` | 142 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/migrations/20261121000004_rls_and_permissions.sql` | 376 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/migrations/20261121000005_progression_functions.sql` | 663 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/migrations/20261121000006_assessment_and_submission_functions.sql` | 1025 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/migrations/20261121000007_storage_policies.sql` | 81 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/migrations/20261121000008_dashboard_functions.sql` | 113 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/migrations/20261121000009_seed_data.sql` | 568 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/migrations/20261122000010_backend_hardening.sql` | 2063 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/migrations/20261123000011_remediation_hardening.sql` | 2195 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/migrations/20261123000012_complete_99_skill_pathways.sql` | 4453 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/migrations/20261125000013_privilege_and_rls_trigger_hardening.sql` | 102 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/migrations/20261127000014_content_import_export_recovery.sql` | 1259 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/migrations/20261129000015_assessment_schema_alignment.sql` | 2080 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/migrations/20261130000016_lesson_assignments.sql` | 3875 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/migrations/20261207000017_curriculum_reset_archive.sql` | 1607 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/migrations/20261222000018_resubmission_turnaround_policy.sql` | 421 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/migrations/20261223000019_employer_opportunity_publishing.sql` | 1381 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/migrations/20261223000020_admin_organisation_profile_detail.sql` | 58 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/migrations/20261223000021_storage_hardening.sql` | 214 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/migrations/20261223000022_backup_schema_rls.sql` | 30 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/migrations/20261223000023_sec03_content_gating_backfill.sql` | 631 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/migrations/20261223000024_audit_fixes_pass_mark_attempts_shuffle.sql` | 357 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/proposals/20261220_flagship_14_catalogue_restructure.sql` | 1122 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/proposals/20261220_flagship_14_orphan_cleanup.sql` | 579 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/proposals/20261221_flagship_14_curriculum_restructure.sql` | 1159 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/proposals/20261221_pdf_92p_184l_curriculum_alignment.sql` | 3397 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/proposals/README.md` | 56 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/proposals/post_verify_20261220_flagship_14_catalogue_restructure.sql` | 107 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/proposals/restore_20261220_flagship_14_orphan_cleanup.sql` | 220 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/proposals/rollback_20261220_flagship_14_catalogue_restructure.sql` | 240 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/proposals/rollback_20261221_flagship_14_curriculum_restructure.sql` | 127 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/proposals/rollback_20261221_pdf_92p_184l_curriculum_alignment.sql` | 35 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/proposals/verify_20261220_flagship_14_catalogue_restructure.sql` | 99 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/proposals/verify_20261220_flagship_14_orphan_cleanup.sql` | 237 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/proposals/verify_20261221_flagship_14_curriculum_restructure.sql` | 78 | [04](04-DATABASE-SUPABASE.md) |  |
| `supabase/proposals/verify_20261221_pdf_92p_184l_curriculum_alignment.sql` | 53 | [04](04-DATABASE-SUPABASE.md) |  |
| `tests/admin-navigation.test.mjs` | 57 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tests/admin-overview.test.mjs` | 41 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tests/assessment-curriculum-flow.test.mjs` | 461 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tests/assessment-schema-alignment.test.mjs` | 549 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tests/audit-fixes-20261223.test.mjs` | 253 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tests/auth-session.test.mjs` | 726 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tests/confirm-email.test.mjs` | 91 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tests/content-import-export.test.mjs` | 419 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tests/curriculum-restructure-proposal.test.mjs` | 214 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tests/employer-frontend.test.mjs` | 178 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tests/employer-opportunities.test.mjs` | 255 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tests/flagship-restructure.test.mjs` | 614 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tests/forgot-password-audit.test.mjs` | 375 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tests/forgot-password-modal.test.mjs` | 278 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tests/google-oauth-and-redirect.test.mjs` | 493 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tests/greeting-timezone.test.mjs` | 70 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tests/helpers/domHarness.mjs` | 471 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tests/helpers/mockSupabase.mjs` | 3439 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tests/helpers/pgliteDb.mjs` | 261 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tests/integration-contracts.test.mjs` | 478 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tests/lesson-and-admin-redesign.test.mjs` | 510 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tests/lesson-assignments.test.mjs` | 1209 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tests/loader.mjs` | 112 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tests/migrations-static.test.mjs` | 284 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tests/password-reset-lifecycle.test.mjs` | 539 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tests/pdf-curriculum-alignment.test.mjs` | 111 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tests/postgres-hardening.test.mjs` | 1862 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tests/review-policy.test.mjs` | 83 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tests/sec03-content-gating.test.mjs` | 187 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tests/security-audit.test.mjs` | 550 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tests/security-remediation-sec06-13.test.mjs` | 346 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tests/turnstile-captcha.test.mjs` | 61 | [05](05-TESTS-AND-CONFIG.md) |  |
| `tsconfig.json` | 29 | [05](05-TESTS-AND-CONFIG.md) |  |
| `vercel.json` | 43 | [05](05-TESTS-AND-CONFIG.md) |  |
| `vite.config.ts` | 40 | [05](05-TESTS-AND-CONFIG.md) |  |

## Coverage reconciliation

- 221/221 tracked files listed above and mentioned in their assigned doc (verified programmatically by filename).
- Counts: 01 → 22 files (21 pages + router), 02 → 15 (10 components, app shell, main, dashboard, styles), 03 → 68 (67 lib + types), 04 → 46 (supabase), 05 → 70 (tests, curriculum, docs, config, public, root).
- No source file was modified to produce these docs; header comments added separately point back here.
