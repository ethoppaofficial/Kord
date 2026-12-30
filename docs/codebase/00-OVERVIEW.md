# Kord Codebase Documentation — Overview

> Generated 2026-12-30 from `ethoppaofficial/Kord` main (remote head `0976c41`, greeting timezone fix; local clone content-identical). Live site: https://kord-lcec.vercel.app
> Companion docs: [01 Pages & Routes](01-PAGES-AND-ROUTES.md) · [02 Components](02-COMPONENTS.md) · [03 Lib/Services](03-LIB-SERVICES-HOOKS.md) · [04 Database](04-DATABASE-SUPABASE.md) · [05 Tests & Config](05-TESTS-AND-CONFIG.md) · [INDEX](INDEX.md)

## What Kord is

Kord is a web-based skill-development platform. A **skill** contains one or more **courses**; a course contains ordered **phases**; a phase contains ordered **lessons**. Live catalogue (Dec 2026): 14 flagship published skills, 15 published courses, 196 published lessons. Older archived skills/courses/lessons remain in the database unpublished.

The defining rule is **evidence-based progression**: every lesson has a mandatory practical assignment. The next lesson stays locked until the assignment is reviewed and approved at **14/20 (70%)** by the admin. Lessons also carry backend-graded knowledge checks (answers never shipped to the browser), phase assessments and practical challenges.

Three roles share one account system:
- **Learner** — enrols, learns, submits assignments/challenges, sits quizzes, tracks progress, browses opportunities.
- **Employer** — a signed-in learner who registers an organisation. Rex (admin) verifies the organisation; its first listing must pass admin review, and that approval atomically unlocks direct publishing. Rejection does not unlock; suspension hides listings.
- **Admin** (Rex) — reviews submissions, manages content/quizzes/opportunities, verifies organisations, governs users. Admin access requires MFA at assurance level AAL2, enforced in the database (`is_admin()`), and the admin workspace is isolated from learner/employer navigation.

## Tech stack

| Layer | Choice |
|---|---|
| Frontend | Vanilla JavaScript (ES modules), no framework. String-template renderers + `bind*` event wiring, custom router |
| Build | Vite 8 (`vite.config.ts`), output `dist/` |
| Types | JSDoc + `src/types/kord.d.ts`, checked with TypeScript 7 (`tsc --noEmit`, strict off) |
| Lint | ESLint 10 flat config (`src/**/*.js`, `tests/**/*.mjs`) |
| Backend | Supabase (Postgres + Auth + Storage + RLS). No custom server; browser talks to Supabase directly with the anon key, security enforced by RLS + RPCs |
| Auth | Supabase Auth email/password + Google OAuth, Turnstile captcha, confirm-email, PKCE reset |
| Hosting | Vercel, auto-deploy from `main`; SPA rewrite + security headers/CSP in `vercel.json` |
| Tests | Node test runner, 28 files / 148 cases, PGlite (in-process Postgres) + MockSupabase + mini-DOM harness |
| Only runtime deps | `@supabase/supabase-js`, `vite` |

## Architecture

```mermaid
flowchart TD
  B[Browser] -->|static bundle| V[Vercel CDN<br/>CSP + headers, SPA rewrite]
  B -->|anon key + user JWT| S[Supabase]
  S --> A[Auth: email/Google, MFA AAL2]
  S --> P[(Postgres: RLS + RPCs<br/>gating, grading, employer flow)]
  S --> ST[Storage: private evidence bucket]
  B -->|captcha| T[Cloudflare Turnstile]
  B -->|embedded video| Y[YouTube nocookie]
  GH[GitHub main] -->|auto-deploy| V
```

Request/data flow:
1. `index.html` loads theme script (hash-pinned in CSP), then `src/main.js` → `src/app/app.js`.
2. `app.js` resolves the Supabase session (with clock-skew guard and cross-tab reconciliation), matches the route in `src/app/router.js`, applies the access guard (public/auth/recovery/oauth/learner/employer/admin + AAL2 gate), and renders the page's `{html, bind}` view inside `AppLayout`/`AdminLayout`.
3. Pages never query tables directly. They call **repositories** in `src/lib/repositories/`, which call Supabase tables/RPCs/storage. The database is the authority: RLS decides row visibility, RPCs enforce gating/grading/state transitions, triggers enforce invariants.
4. Locked content returns counts/metadata only — lesson bodies, assignment briefs, quiz questions and answer keys are withheld by RLS/column grants until enrolment + progression unlock them.

## Auth model (summary)

- Sign-up with Turnstile captcha; confirm-email flow with resend cooldown; Google OAuth via `/auth/callback`; password reset via PKCE (`/reset-password`), verifier kept in localStorage so email links work cross-tab.
- Session persists across tabs; a **clock-skew guard** (`src/lib/sessionLifecycle.js`) stops a device clock running ahead from causing a refresh-token storm that ends the session right after sign-in.
- Admin: profile role + MFA enrolment; `is_admin()` requires AAL2, so an AAL1 admin session cannot use admin powers. Break-glass is a database operation (see 04).
- Employer is not a separate login: same account, organisation membership rows decide employer rights; no global employer role.

## Environment variables (names only — never commit values)

| Name | Used in | Public? | Purpose |
|---|---|---|---|
| `VITE_SUPABASE_URL` | `src/lib/supabase.js` | Public (bundled) | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | `src/lib/supabase.js` | Public (bundled, RLS-protected) | Anon API key |
| `VITE_SITE_URL` | auth redirect building | Public | Canonical site origin for auth links |
| `VITE_TURNSTILE_SITE_KEY` | `src/lib/turnstile.js` | Public | Turnstile widget site key (secret stays in Supabase dashboard) |
| `VITE_ALLOW_DEMO_MODE` | referenced in curriculum text / env file | Public flag | Demo-mode gate; verify production value |
| `DISABLE_HMR` | `vite.config.ts` (dev only) | n/a | Disables hot reload in some dev sandboxes |

Production builds fail closed with a configuration screen if the Supabase vars are missing. `.env.production` is tracked in git and contains public `VITE_` values only (owner-inspected, "Class P"); deleting it is pending Vercel env-var confirmation. No service-role key exists anywhere in the frontend.

## Run / build / test

```bash
npm install        # or bun install (dual lockfiles exist)
npm run dev        # vite --port=3000 --host=0.0.0.0
npm run build      # vite build -> dist/
npm run preview
npm run lint       # eslint . && tsc --noEmit
npm test           # node --import ./tests/loader.mjs --test tests/*.test.mjs (run from repo root)
```

Deployment: push to `main` → Vercel builds and deploys automatically. CI (`.github/workflows/ci.yml`, Node 22: lint → test → build) does not gate Vercel deploys. Database changes ship as new files in `supabase/migrations/` applied to the Supabase project; never edit an applied migration.

## Repo map

| Path | Files | What |
|---|---:|---|
| `src/pages/` | 21 | Public (2), learner (12), employer (1 file, 6 routes), admin (6) pages → doc 01 |
| `src/components/` | 10 | Layouts, modal, toast, lesson workspace/reader, MFA settings → doc 02 |
| `src/app/` + `src/main.js` | 3 | Router, app orchestrator/guards, entry → docs 01–02 |
| `src/lib/` | 67 | Core lib (21), repositories (14), legacy curriculum seed data (32) → doc 03 |
| `src/styles/`, `src/types/`, `src/dashboard/` | 4 | Design tokens + global CSS, JSDoc types, dashboard data shaping → docs 02–03 |
| `supabase/` | 46 | 24 migrations, 01–06 bootstrap SQL, 14 proposals, config/README → doc 04 |
| `tests/` | 32 | 28 test files + helpers/loader → doc 05 |
| `curriculum/` | 17 | Research/video register pipeline (scripts, data, JSON) → doc 05 |
| `docs/`, root config | 15 | MFA/content-package docs, Vite/TS/ESLint/Vercel/CI config → doc 05 |

Total: **221 tracked files, ~151,473 lines** (including curriculum JSON registers and seed data). Full per-file inventory in [INDEX.md](INDEX.md).

## Known findings (detail in each doc)

- Dead code: `LessonReader.js` component, whole `organisationMemberRepository.js`, legacy curriculum seed tree (test-only, does not reflect live catalogue), `public/manus-routes.json`, several unused exports.
- `course_versions` snapshots are readable by any authenticated user for published courses — review against content gating.
- Standalone `supabase/01–06` bootstrap SQL is stale vs migrations (no AAL2/SEC-03/employer schema); fresh migration replay does not reproduce the live catalogue.
- Secret-scan workflow exists locally but is untracked, so gitleaks does not run in CI (GitHub App lacks workflows permission; add via GitHub UI).
- Accessibility gaps: modal/drawer focus traps, `aria-current` on nav, route-change focus management.
