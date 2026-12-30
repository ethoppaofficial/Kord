# Kord — Tests, Configuration, Root Files, Curriculum Tooling & Docs

Scope of this chapter: `tests/` (28 test files, 3 helpers, 1 loader), root
config (`package.json`, `vite.config.ts`, `tsconfig.json`,
`eslint.config.mjs`, `vercel.json`, `index.html`, `metadata.json`,
`.gitignore`, `.gitleaks.toml`, `CONTENT_TODO.md`, `DECISIONS.md`),
`public/` (2 files), `.github/workflows/` (2 files), `docs/` (3 files) and
`curriculum/` (17 files). Env files were inspected for variable **names
only**; no values are reproduced anywhere in this chapter.

> **Count correction:** the brief said 29 test files; the repo actually
> contains **28** `tests/*.test.mjs` files holding **148** top-level
> `test(...)` cases (counted statically from test names; the suite was not
> re-run for this documentation pass) and ~1,579 `assert.` occurrences.
> Several cases are large multi-scenario matrices, so 148 understates the
> assertion surface. There are no `describe` blocks, no `.skip`/`.only`/
> `todo`, and no coverage tooling.

## 1. How to run the tests

From the repository root (this matters — see §2.3):

```bash
npm ci          # CI uses npm + package-lock.json (a bun.lock also exists)
npm test        # node --import ./tests/loader.mjs --test tests/*.test.mjs
npm run lint    # eslint . && tsc --noEmit
npm run build   # vite build
```

Single file / single case:

```bash
node --import ./tests/loader.mjs --test tests/auth-session.test.mjs
node --import ./tests/loader.mjs --test --test-name-pattern="SEC-14" tests/auth-session.test.mjs
```

- Runner is Node's built-in test runner (`node:test` + `node:assert/strict`);
  no Jest/Vitest/jsdom dependency. CI pins Node 22; `package.json` has **no
  `engines` field**, so local Node version is unconstrained.
- Tests need no network, no Supabase project and no env vars: the database
  is either an in-memory mock or PGlite (WASM Postgres), and browser
  globals are shimmed by `tests/loader.mjs`.
- There is no watch script, no coverage script, and no per-test timeout
  configured (Node defaults apply); the PGlite files apply the full
  migration chain, so they dominate runtime.

## 2. Test harness

### 2.1 `tests/loader.mjs` (112 lines) — preloaded browser shim

Passed via `node --import` so it runs before any test file. Installs, only
if absent: in-memory `localStorage`/`sessionStorage` (Map-backed `Storage`
shape) and a minimal `window` with `location`
(`http://localhost:3000`), `history.pushState/replaceState` that parse the
URL into `pathname/search/hash`, `scrollTo` no-op, timers, and an
event-listener registry (`addEventListener`/`removeEventListener`/
`dispatchEvent`). It does **not** provide `document` — that is the DOM
harness's job, installed per test file. Because storage is process-global,
state can leak between cases in the same file unless the test resets it.

### 2.2 `tests/helpers/domHarness.mjs` (471 lines) — hand-rolled mini-DOM

Used by 5 test files. Exports `TestElement`, `installDomHarness()` and
`flushMicrotasks(ticks = 6)`.

- A small HTML parser (`parseHtmlInto`, void-tag aware) builds an element
  tree from `innerHTML` strings; attributes, `id`, `className`, `dataset`,
  `textContent`, `appendChild/removeChild/contains/closest` are supported.
- Selector engine supports comma groups, descendant combinators, and
  simple `tag`, `#id`, `.class`, `[attr]`, `[attr=value]` parts — **no**
  pseudo-classes, child/sibling combinators or `:not()`, so page code using
  those selectors cannot be exercised here.
- `installDomHarness()` installs a fake `document` (`body`,
  `createElement`, document listeners with async dispatch,
  `querySelector(All)` delegated to `body`, `visibilityState: 'visible'`)
  and a `TestFormData` that harvests named `input/textarea/select` values;
  returns `{ document, body, createRoot(), cleanup() }`. `cleanup()` clears
  the body and restores the real `FormData` but leaves `globalThis.document`
  installed.
- Events: elements support `addEventListener/removeEventListener`, async
  `dispatchEvent`, and `click()`.

### 2.3 `tests/helpers/pgliteDb.mjs` (261 lines) — real Postgres in WASM

Used by 8 test files; the strongest part of the suite. Exports
`createSupabasePglite()`, `getMigrationFiles()`, `applyMigrationsUpTo(db,
maxFile)`, `applyAllMigrations(db)`, `applyStandaloneSql(db)`,
`asActor(db, {role, userId, aal}, fn)` and `createAuthUser(db, {...})`.

- Boots `@electric-sql/pglite` (devDependency) and applies a bootstrap that
  recreates the Supabase surface the migrations expect: roles `anon`,
  `authenticated`, `service_role`/`supabase_admin` (both `bypassrls`),
  `auth.users`, `auth.uid()/role()/jwt()` reading
  `request.jwt.claim.*` settings, and a minimal `storage.buckets/objects`
  schema with RLS plus `storage.foldername()/extension()`.
- `applyMigrationsUpTo` reads `supabase/migrations/*.sql` in filename order
  (optionally capped at a file, for upgrade-path tests), stripping
  `create extension pgcrypto` (built into PGlite). `applyStandaloneSql`
  applies `supabase/01_schema.sql` … `06_dashboard.sql` in fixed order.
- `asActor` runs a callback in a transaction with `set local role` and JWT
  claim settings; role is allowlisted. Default `aal` is **`aal2`** (admin
  `is_admin()` requires MFA step-up), so aal1 denial must be requested
  explicitly — easy to forget when adding admin tests.
- `createAuthUser` inserts into `auth.users` (firing the profile trigger)
  and optionally promotes via `admin_assign_profile_role` as
  `service_role`.
- **Caveat:** paths are `path.resolve('supabase')` — relative to the
  **current working directory**, not the repo. Running tests from anywhere
  other than the repo root breaks every PGlite/static file. PGlite also
  cannot prove behaviour that depends on real Supabase Auth/Storage
  services, PostgREST, or dashboard settings (confirm-email, SMTP, MFA
  enrolment against GoTrue).

### 2.4 `tests/helpers/mockSupabase.mjs` (3,439 lines) — in-memory Supabase double

Used by 8 test files. Single export:
`createCurriculumTestDatabase({ seedCurriculum = true })` returning
`{ tables, seedUser, createClient }`.

- Seeds 31 in-memory tables (auth_users, profiles, categories, skills,
  courses, course_skills, phases, lessons, lesson_resources, activities,
  quizzes, questions, challenges, course_versions, content_imports,
  opportunities, public_opportunities, organisations, organisation_members,
  course_enrollments, lesson_progress, activity_progress, quiz_sessions,
  quiz_attempts, submissions, lesson_assignments,
  lesson_assignment_submissions, lesson_assignment_submission_files,
  user_skills, admin_audit_logs) from the real seed modules
  (`catalogSkillsSeed`, `flagshipCoursesSeed`, `DEFAULT_CATEGORIES`) — zero
  demo users.
- `seedUser({email, password, firstName, role, accountStatus, ...})`
  creates an auth user + profile (role coerced to learner unless `admin`).
- `createClient({ storage, initialUserEmail })` returns a Supabase-shaped
  client: `auth` (getSession, signInWithPassword, signUp — always learner,
  resetPasswordForEmail stub, updateUser, signOut incl. `scope:'others'`
  semantics, onAuthStateChange), a PostgREST-like `from(table)` query
  builder (filters, ordering, ranges, head counts, insert/update/upsert/
  delete, `single/maybeSingle`), `rpc(fn, params)` implementing ~35 RPCs
  (enrolment, lesson/activity completion, quiz session/submit/grading,
  challenge submission/review, dashboard, bulk import + snapshot restore,
  lesson-assignment lifecycle incl. file attach/remove, admin user/question
  management; unknown RPCs return an `Unhandled RPC` error), and
  `storage.from()` (upload/remove with submitted-evidence delete locks,
  fake signed URLs). A `__emitAuthEvent` backdoor lets tests fire auth
  events. Session persistence can be backed by a supplied storage object,
  which is how multi-tab tests model separate tabs over one database.
- **Risk:** this is a second implementation of the backend contract
  (progression, skill-level precedence, grading, assignment rules are
  re-implemented in JS). It can drift from the SQL; the PGlite tests are
  the guard against that, but only for behaviour they also cover. It is by
  far the largest test file and the most likely place for a test to pass
  against the mock while production differs.

### 2.5 Test styles in use

| Style | Files | Notes |
|---|---:|---|
| PGlite (real SQL/RLS/RPC) | 8 | Migrations, proposals, employer policy, assignments |
| MockSupabase (frontend contract) | 8 | Repositories/pages against in-memory DB |
| DOM harness (SPA flows) | 5 | Auth, modal, OAuth, reset lifecycle |
| Static source assertions (`readFileSync` + regex) | 16 | Headers/CSP, invariants, migration text, "no X in source" |
| Plain unit | rest | Validators, greeting, turnstile, review policy |

Static assertions are cheap and numerous; they pin wording/structure, so
they fail on harmless refactors and can pass while runtime behaviour is
broken. They complement, but do not replace, the PGlite/mock tests.

## 3. Per-file test coverage

Cases = top-level `test(...)` count. Lines exclude helpers.

| File | Cases | Lines | Style | What it covers |
|---|---:|---:|---|---|
| `admin-navigation.test.mjs` | 2 | 57 | unit/render | Admin sees AdminLayout tabs only (no duplicated header/mobile nav); learner header + mobile bottom nav unchanged |
| `admin-overview.test.mjs` | 2 | 41 | mock-ish + static | Overview stats use head-only count queries that settle independently; page no longer downloads full course/lesson content |
| `assessment-curriculum-flow.test.mjs` | 3 | 461 | Mock | Every seeded lesson has a varied 20–40-question assessment, every course a distinct 50-question final; random repeat-minimising draw, option shuffling/unmapping, grading breakdown, publish guard; end-to-end navigation, answer isolation, draft save, timeout auto-submit, session lock |
| `assessment-schema-alignment.test.mjs` | 4 | 549 | PGlite + Mock + static | Migration 000015 upgrades 000001–000014 idempotently preserving history; standalone SQL 01–06 boots aligned; RLS/column grants/RPC lifecycle enforce answer-key isolation; four previously failing pages render against mock |
| `audit-fixes-20261223.test.mjs` | 4 | 253 | PGlite + static | Router survives malformed percent-encoding; admin overview counts every pending queue; audit-fix UI invariants in source; migrations for gating backfill, attempt caps, shuffle, pass mark |
| `auth-session.test.mjs` | 17 | 726 | Mock + DOM + static | Fail-closed when Supabase unconfigured; admin/learner login and cross-role route blocking; per-tab isolation and shared-backend sync; persistent storage key `kord-auth-v2`; logout clears DOM/back-navigation; password reset; dashboard enrolment card; show/hide password; SEC-14 transient-vs-genuine sign-out; SEC-06 aal1 MFA challenge vs aal2 |
| `confirm-email.test.mjs` | 7 | 91 | unit (stubbed auth) | Confirm-email OFF (session returned) and ON (`confirmationRequired`, no bounce); resend with captcha + rate-limit mapping; unconfirmed-login message/code; `token_hash` signup callback; expired/hash callback shapes; check-email/resend UI affordances |
| `content-import-export.test.mjs` | 5 | 419 | Mock + static | All 15 lesson block types validate, malformed reject; XSS/unsafe-URL/title-only-shell rejection while code/prose pass; every seed course passes publish validation and the example JSON package dry-runs; export→re-import = unchanged, edits/mismatched IDs/position collisions handled with error report; bulk import, admin guard, draft staging, progress preservation, snapshot recovery |
| `curriculum-restructure-proposal.test.mjs` | 3 | 214 | PGlite + static | Step-2 restructure SQL/rollback strictly non-destructive; refuses to run before Step 1; applies after Step 1 idempotently, preserves learner history, hides draft shells under RLS, rolls back |
| `employer-frontend.test.mjs` | 7 | 178 | unit + static | Organisation/opportunity validators mirror DB rules; required-skills `neededLevel` preserved; learner list maps public view, filters non-published/expired, keeps Sample flag; skill-match ranking (0.7 level + 0.3 evidence); honest status messages, no private-note leakage; admin sees full employer profile pre-verification; portal hidden from learner nav with discreet footer link |
| `employer-opportunities.test.mjs` | 1 | 255 | PGlite | Single acceptance-matrix case: hybrid publishing policy is database-enforced (verification, first-listing review unlocking direct publish, rejection not unlocking, suspension hiding listings, ownership) |
| `flagship-restructure.test.mjs` | 6 | 614 | PGlite + static | Proposal SQL non-destructive, `search_path` pinned, SECURITY DEFINER revokes; applies on 000015 and on 000016 baselines, idempotent, preserves history, RLS, rollback; Option-A orphan-only cleanup incl. FK-mismatch abort; Step 1 re-publishes 14 flagship courses under 000017 publish-readiness trigger |
| `forgot-password-audit.test.mjs` | 9 | 375 | unit | Session persists in localStorage; legacy per-tab session migrates; v2 key isolates old-bundle tabs; write fallback when localStorage throws; `recoverPassword` error mapping + enumeration safety; `updatePassword` revokes other sessions; clock-skew expiry correction; `TOKEN_REFRESHED`/stale `INITIAL_SESSION` never notify (no refresh loop/false sign-out) |
| `forgot-password-modal.test.mjs` | 4 | 278 | DOM | Email validation (empty/malformed/oversized/valid); auth service interfaces with Supabase recovery; modal validation/error/success rendering; login "Forgot password?" opens modal pre-filled |
| `google-oauth-and-redirect.test.mjs` | 5 | 493 | DOM | Redirect resolver allowlists approved origins, rejects untrusted; recovery redirect allowlisted + enumeration-safe; "Continue with Google" on sign-in/sign-up, duplicate-click guard, errors; `/auth/callback` PKCE exchange, metadata hydration, URL stripping, routing; cancelled OAuth/missing params/suspended account handling |
| `greeting-timezone.test.mjs` | 5 | 70 | unit + static | Greeting hour boundaries; same instant differs per timezone; synchronous device-timezone greeting; invalid timezone falls back to local, never UTC; no IP-geolocation lookup in greeting path or CSP |
| `integration-contracts.test.mjs` | 7 | 478 | Mock | Auth repository fails closed (missing profile/query failure/unexpected role), sign-up never grants admin; submission validation, evidence types, cross-challenge idempotency; assessment engine index validation; progression false-`demonstrated` prevention and downward recalculation; dashboard payload normalisation; live-repository contracts (opportunities/quizzes/content publish guard); skill-cover rendering for all catalog + custom skills |
| `lesson-and-admin-redesign.test.mjs` | 3 | 510 | Mock | Rich-text lesson parsing into validated blocks with HTML escaping; LessonReader/CourseLessonPage render 8 sections and withhold quiz keys pre-submission; admin Skill→Course→Phase→Lesson edit/reorder/delete + quiz cleanup |
| `lesson-assignments.test.mjs` | 2 | 1,209 | PGlite + Mock + DOM | Two matrix cases (T01–T20): DB lifecycle, RLS, storage, versioned revisions, progression gate, multi-assignment, grandfathering; and frontend validators, UI gates, workspace, admin content/submissions pages, capstone regression |
| `migrations-static.test.mjs` | 6 | 284 | static | Migrations 000001–000024 exist, ordered, non-destructive; role protection, RLS column locks, internal progression isolation, safe quiz grading; every SECURITY DEFINER function pins `search_path` and revokes PUBLIC/anon; standalone SQL + CLI config stay in sync; frontend has zero `service_role` keys / CASE-in-IF traps / direct internal RPC calls; storage hardening 000021 (draft-referenced delete protection, MIME pairing) |
| `password-reset-lifecycle.test.mjs` | 6 | 539 | DOM | Reset-form validation; PKCE `?code=` callback end-to-end; OTP `token_hash` callback; invalid/expired/reused/missing links block form and preserve existing session; duplicate-submit guard; typed passwords survive late `PASSWORD_RECOVERY` events/re-renders |
| `pdf-curriculum-alignment.test.mjs` | 3 | 111 | PGlite + static | PDF-alignment SQL/rollback non-destructive; Step-2 rollback idempotent twice restoring exact 92-phase/184-lesson state; alignment runs from Step 1, auto-recovers from Step 2, preserves blocks/history, verifies, rolls back |
| `postgres-hardening.test.mjs` | 9 | 1,862 | PGlite + static | Migrations 000001–000017 clean/idempotent/bootstrap-equal; auth/profiles role-escalation blocks; RLS/grants, anon blocks, column locks, cross-learner isolation, internal RPC locks; progression rules; quizzes (10 formats, answer hiding, max attempts, idempotency, manual grading); submissions/storage checks; `get_dashboard()` contract (7 cases + isolation); bulk import/snapshot recovery; curriculum reset 000017 backup isolation + history preservation |
| `review-policy.test.mjs` | 5 | 83 | unit + static | 3 attempts, unlock adds exactly one; business-day/queue-age (approaching/overdue) logic; migration attempt cap, unlock RPCs, oldest-first queue; workspace shows attempts/turnaround/unlock request; challenge rejection requires feedback client-side |
| `sec03-content-gating.test.mjs` | 4 | 187 | unit + static | Course-content count normalisation; progress denominators from counts; locked phase is neither complete nor empty; frontend gating invariants in source |
| `security-audit.test.mjs` | 8 | 550 | Mock | Scenarios 1–10: learner cannot self-promote, private queries user-scoped/unconfigured-blocked, cannot self-award progression, cannot approve own submission, cannot reach answer keys or manipulate scores, capstone approval unlocks verified, required vs optional handling, storage filename sanitisation + magic-byte inspection |
| `security-remediation-sec06-13.test.mjs` | 7 | 346 | unit + static | SEC-06 password minimum 10 (signup/reset, not login) + MFA delegation + captcha passthrough; SEC-10 `safeHref` scheme allowlist, video embed rebuild + iframe sandbox; SEC-11 no answer-bearing block renderer; SEC-09 `vercel.json` headers and CSP inline-script hash |
| `turnstile-captcha.test.mjs` | 4 | 61 | unit + static | Site-key default + env override; labelled field markup (a11y); auth forms mount Turnstile and pass `captchaToken`; CSP allows Turnstile script/frame/connect origins |

Notable shape: coverage is deepest exactly where the risk is (auth/session,
RLS/progression/grading, content gating, employer publishing) and several
files are regression suites named after the incident/audit that produced
them (`audit-fixes-20261223`, `forgot-password-audit`, `sec03-*`,
`security-remediation-sec06-13`). Gaps: no browser-level E2E (real
Chromium/Playwright), no visual/accessibility automation beyond markup
assertions, no performance/bundle-size budget, no test of the deployed
site, email delivery, or Supabase dashboard configuration, and no coverage
measurement to show which `src/` modules are untested.

## 4. Root configuration

### 4.1 `package.json`

- `name: kord`, `private: true`, `version: 1.0.0`, `type: module` (all
  `.js`/`.mjs` are ESM).
- Scripts: `dev` (`vite --port=3000 --host=0.0.0.0`), `build`
  (`vite build`), `preview`, `clean` (`rm -rf dist`), `lint`
  (`eslint . && tsc --noEmit`), `test` (above). No `start`, `format`,
  `coverage`, `typecheck`-only or curriculum scripts — curriculum tooling
  (§7) is run by hand with `node curriculum/scripts/...`.
- Runtime dependencies (2): `@supabase/supabase-js ^2.119.2` and
  **`vite ^8.3.0` listed as a runtime dependency**, not a devDependency
  (harmless for Vercel builds, but it means production installs carry the
  bundler). There is no UI framework — the SPA is vanilla JS.
- DevDependencies (6): `@electric-sql/pglite` (tests), `eslint` +
  `@eslint/js` + `globals`, `typescript`, `@types/node`.
- **Two lockfiles** are tracked: `package-lock.json` (lockfile v3) and
  `bun.lock`. CI uses `npm ci`, so npm is authoritative; the bun lockfile
  can silently drift and should either be maintained or removed.
- No `engines`, no `packageManager` pin.

### 4.2 `vite.config.ts` (1,118 bytes)

- One custom build-only plugin, `copy-unbundled-src-assets`: on
  `closeBundle` (skipped on build error) it copies `src/assets/` verbatim
  to `dist/src/assets/` — i.e. some assets are referenced by stable
  `/src/assets/...` URLs and deliberately bypass bundling/hashing. Anything
  placed there ships unminified and unhashed (cache-busting is manual).
- Alias `@` → repo root (mirrored in `tsconfig` paths).
- Dev server: `host 0.0.0.0`, port 3000, **`allowedHosts: true`** (any Host
  header accepted — convenient for tunnels/previews, a DNS-rebinding
  exposure if the dev server is ever reachable by others), HMR and file
  watching disabled when `DISABLE_HMR=true`.
- No build options: default output `dist/`, default (hashed) asset names,
  no sourcemaps, no manual chunking, no `define` — env exposure is Vite's
  default `VITE_*` only.

### 4.3 `tsconfig.json`

Type-checking only (`noEmit`), used via `npm run lint`'s `tsc --noEmit`
over plain JS: `allowJs` + `checkJs` (JSDoc types are enforced),
`target/lib ES2022 + DOM`, `module ESNext`, `moduleResolution: bundler`,
`isolatedModules`, `moduleDetection: force`, `allowImportingTsExtensions`,
`skipLibCheck: true`, `types: [vite/client, node]`, path alias `@/*`.
Includes `src/**/*.js`, `src/**/*.ts`, `tests/**/*.mjs`, `vite.config.ts`;
excludes `dist`, `node_modules`, `supabase`.

- **`strict` is not enabled** (nor any `noImplicitAny`/`strictNullChecks`
  individually): JSDoc annotations are checked for consistency, but
  unannotated code is largely unchecked. This is the biggest static-analysis
  gap.
- `curriculum/**` scripts and data are **not** type-checked (and, per
  §4.4, not linted either).
- `experimentalDecorators: true` / `useDefineForClassFields: false` look
  like template leftovers; nothing in scope uses decorators.

### 4.4 `eslint.config.mjs` (flat config)

- Ignores `dist/**`, `node_modules/**`, `supabase/**`, `public/**`.
- Base: `@eslint/js` recommended rules for everything linted.
- `src/**/*.js`: ES2022 modules, browser globals; `no-unused-vars` error
  (with `^_` exemptions for args/vars/caught errors), `no-undef` error,
  `no-constant-condition` error with `checkLoops: false`.
- `tests/**/*.mjs` + `eslint.config.mjs`: Node + browser globals, same
  unused-vars/undef rules.
- Not covered by any block: `vite.config.ts` (TypeScript — ESLint would
  need a TS parser; it is only `tsc`-checked), `curriculum/**/*.mjs`,
  `docs/` example JSON. No formatter (Prettier) or import-order rules;
  style consistency is by convention. `eslint .` with no file arguments
  relies on flat-config `files` matching, so new directories are silently
  unlinted until a block is added — exactly what happened to `curriculum/`.

### 4.5 `vercel.json` — SPA rewrite + security headers

- Rewrite: `/(.*)` → `/index.html` (SPA fallback for every path; Vercel
  still serves real static files first).
- Headers on `/(.*)`:
  - **CSP**: `default-src 'self'`; `script-src 'self'
    https://challenges.cloudflare.com` plus one `sha256-…` hash for the
    inline theme script in `index.html` (changing that script without
    updating the hash breaks theming — a test pins the pair);
    `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com`;
    `font-src 'self' https://fonts.gstatic.com data:`;
    `img-src 'self' data: blob: https:` and `media-src 'self' blob:
    https:` (any HTTPS image/media — needed for external lesson media, but
    broad); `connect-src 'self' https://challenges.cloudflare.com
    https://*.supabase.co wss://*.supabase.co` (wildcard Supabase
    subdomain); `frame-src https://www.youtube-nocookie.com
    https://challenges.cloudflare.com`; `frame-ancestors 'none'`,
    `base-uri 'self'`, `form-action 'self'`, `object-src 'none'`,
    `worker-src 'self' blob:`, `manifest-src 'self'`. No
    `upgrade-insecure-requests`, no `report-uri`/`report-to` (CSP
    violations are invisible in production).
  - **HSTS** `max-age=63072000; includeSubDomains` (2 years; no `preload`).
  - `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`
    (belt-and-braces with `frame-ancestors`), `Referrer-Policy:
    strict-origin-when-cross-origin`, `Permissions-Policy` disabling
    camera/microphone/geolocation/payment/usb and allowing fullscreen only
    for self + YouTube-nocookie, `Cross-Origin-Opener-Policy: same-origin`.
  - No `Cross-Origin-Resource-Policy`/`-Embedder-Policy`, and no
    cache-control rules (hashed Vite assets get Vercel defaults; the
    unhashed `dist/src/assets/` copies and `index.html` rely on defaults
    too).
- No `buildCommand`/`outputDirectory`/`framework` keys — Vercel
  auto-detection (Vite preset) is assumed; no env vars are declared here,
  they live in the Vercel dashboard (plus the tracked `.env.production`,
  see §4.8).

### 4.6 `index.html`

Single-page shell: `<div id="root">`, module script `/src/main.js`,
`<title>Kord — Learn. Practise. Demonstrate.</title>`, description +
OpenGraph/Twitter meta (no `og:image`), SVG favicon, Google Fonts
(DM Sans, IBM Plex Mono, Plus Jakarta Sans) with preconnect, and a small
inline pre-paint theme script (reads `kord_theme_preference` from
localStorage, falls back to `prefers-color-scheme`, sets
`data-theme`/`.dark`/`color-scheme`/`theme-color`) — this is the script
whose hash is pinned in the CSP. No `<noscript>` fallback, no manifest
link (despite `manifest-src` in the CSP), no service worker registration.

### 4.7 `public/`, `metadata.json`, `.gitignore`, `.gitleaks.toml`

- `public/favicon.svg` — 32×32 navy rounded square with a white/blue "K"
  mark; referenced as `/favicon.svg`.
- `public/manus-routes.json` — a flat list of 18 routes (`/`, `/login`,
  `/signup`, `/forgot-password`, `/dashboard`, `/explore`, `/skills`,
  `/skills/:slug`, `/roadmap/:slug`, `/quiz/:quizId`,
  `/challenge/:challengeId`, `/opportunities`, `/opportunities/:id`,
  `/admin`, `/admin/submissions`, `/admin/content`, `/admin/quizzes`,
  `/admin/opportunities`). Nothing in `src/`, `index.html`, `vite.config.ts`
  or `package.json` references it — it is a leftover manifest for an
  external tool ("Manus") and is **stale**: no employer routes, no
  `/auth/callback`, `/reset-password`, admin governance/MFA or course
  routes. It is copied to `dist/` and publicly served.
- `metadata.json` — `{name, description, requestFramePermissions: [],
  majorCapabilities: []}`; also unreferenced by the build (AI-studio style
  project metadata). Harmless but dead weight at the root.
- `.gitignore` — `node_modules/`, `build/`, `dist/`, `coverage/`,
  `.DS_Store`, `*.log`, `.env*` with `!.env.example`. Note `build/` is
  ignored but the actual output is `dist/`.
- `.gitleaks.toml` — extends gitleaks defaults with one allowlist: lines
  assigning `VITE_SUPABASE_ANON_KEY=` (the public anon/publishable key,
  governed by RLS) don't fail the scan; the regex targets the whole line,
  so anything else credential-shaped **on that same line** would also be
  allowlisted — keep that assignment alone on its line.

### 4.8 Env files (names only)

- `.env.example` (tracked): `VITE_SUPABASE_ANON_KEY`, `VITE_SUPABASE_URL`,
  `VITE_TURNSTILE_SITE_KEY`.
- `.env.production` (**tracked in git**, despite `.env*` in `.gitignore` —
  ignore rules don't apply to already-tracked files):
  `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_ALLOW_DEMO_MODE`
  (with explanatory comments). Values were not read for this chapter.
  Risks: (1) a production env file in history is one careless edit away
  from committing a real secret — the gitleaks allowlist only covers the
  anon-key line; (2) `VITE_ALLOW_DEMO_MODE` in a *production* env file is
  exactly the flag `DECISIONS.md` says must be explicit and local-only —
  its value should be confirmed absent/false in production; (3) Vite loads
  `.env.production` for `vite build`, so local builds silently use
  production endpoints. Removing it from tracking (after confirming Vercel
  env vars) is the known pending step.

## 5. CI — `.github/workflows/`

### 5.1 `ci.yml` — "Kord Verification & Regression Suite"

Triggers: push to `main`, PRs to `main`. One job (`verify`, ubuntu-latest):
checkout v4 → setup-node v4 (Node 22, npm cache) → `npm ci` →
`npm run lint` → `npm test` → `npm run build`. That is the whole gate: no
coverage upload, no artefact retention, no deploy step (Vercel deploys
from `main` independently, so a red CI does not by itself block a Vercel
production deploy unless branch protection / Vercel checks are configured
outside the repo), no `permissions:` block (defaults apply), actions pinned
by major tag only (`@v4`), no concurrency cancellation, no matrix.

### 5.2 `secret-scan.yml` — present locally, **not tracked**

A gitleaks workflow exists in the working tree but is untracked
(`git status` shows `?? .github/workflows/secret-scan.yml`), so it does
**not** run in GitHub yet. Content: push/PR to `main`,
`permissions: contents: read`, checkout with `fetch-depth: 0` (full
history), `gitleaks/gitleaks-action@v2` with the default `GITHUB_TOKEN`.
Until it is committed (previously blocked on GitHub App Workflows
permission), secret scanning is config-only (`.gitleaks.toml` with nothing
invoking it in CI).

## 6. Root documents

### 6.1 `DECISIONS.md` (7 bullets)

- Production builds require valid `VITE_SUPABASE_URL` /
  `VITE_SUPABASE_ANON_KEY` and fail closed; Demo Mode only when
  `VITE_ALLOW_DEMO_MODE=true` is explicitly set locally.
- With Supabase configured, repositories use Auth/Postgres/Storage/RPCs;
  page components don't change between modes.
- Sign-up unconditionally creates an active `learner` profile; admins are
  provisioned only via `admin_assign_profile_role(...)` from a trusted
  `service_role`/`postgres` context — never email triggers, shared
  passwords or client flags.
- Visual direction: "Civic skills lab" (references a `plan.md` that is not
  in the repo root), blue token palette, evidence-first hierarchy.
- Seed resources are stable public sources; replacements tracked in
  `CONTENT_TODO.md`.
- Dashboard renders one data shape in both modes (demo: browser state via
  `dashboardData.js`; live: `get_dashboard()` RPC); time-learned is
  estimated from `est_minutes` unless `minutes_spent` exists.
- Demo mode stores per-activity `completedAt`; "Fill with sample history"
  fabricates nine weeks for demos.

Staleness: it predates employer publishing, MFA, Turnstile, confirm-email
and the flagship restructure; the demo-mode/dashboard bullets describe an
earlier architecture and should be re-verified before being relied on.

### 6.2 `CONTENT_TODO.md` (3 lines)

One standing instruction: before production launch, open every seeded
resource URL and replace unavailable sources, keeping `verified` flags
accurate. It lists no actual items — as a tracker it is effectively empty,
and "before production launch" has arguably already passed.

## 7. `docs/`

| File | Lines | Summary |
|---|---:|---|
| `docs/admin-mfa-enrollment.md` | 36 | SEC-06 runbook: AAL2 enforced for admins (UI challenge + DB `is_admin()` requires aal2 JWT); no-factor admins get an enrol-first screen; removing the only factor locks admin access until re-enrolment; lost authenticator = break-glass via Supabase dashboard (no self-service recovery). Steps: sign in → Governance & Audit (`/admin/governance`) → enrol TOTP (QR/manual secret) → verify 6-digit code → confirm Verified before removing old factor → back up secret offline. Abandoned enrolment leaves an unverified factor to remove; Cancel removes it best-effort. |
| `docs/content-package-schema.md` | 119 | Canonical `kord-course-content` v1.0 JSON package for Admin Import/Export (max 5 MB, 200 lessons/import). Envelope (`schemaVersion`, `packageType`, `course` id/slug must match target, `phases` targeting existing modules — never creates/moves modules). Lesson matching: update-in-place by `id` (preserves UUID, progress, published/draft status) or create with `isNew: true` (title-only matching rejected; new lessons always draft). Field table + guards: ≥35 instructional characters, XSS/URL validation (raw HTML/event handlers/`javascript:` rejected outside code blocks; http/https URLs, root-relative images), 15 supported block types enumerated. Dry-run classifications + error report, atomic commit via `admin_bulk_import_course_content`, automatic `pre_import` snapshot, `admin_restore_course_snapshot` with `pre_restore` backup and archived-not-deleted preservation of learner-referenced lessons. |
| `docs/examples/kord-course-content.example.json` | ~8 KB | Worked example of the above: schema 1.0 package for `frontend-development-foundations`, one phase (`ph-fe-1`), one new draft lesson ("Accessible Landmarks & Keyboard Navigation Audit", 25 min, 2 objectives, 7 blocks, 1 YouTube video entry, summary/takeaways/further reading/completion criteria). Exercised by `content-import-export.test.mjs` (must parse and dry-run cleanly), so it cannot silently rot. Note the example video is a well-known placeholder-style YouTube ID — fine for a dry-run fixture, not a real lesson video. |

## 8. `curriculum/` — planning registers & tooling (17 files)

This directory is the Stage-2 curriculum-planning workspace from
2026-12-21. It is **not** imported by the app, not linted/type-checked, and
has no npm scripts. Its baseline is the pre-restructure catalogue
(7 categories · 14 skills · **14 courses · 92 phases · 184 lessons**), so
it is stale relative to the later live catalogue (15 courses / 196
lessons, Active Listening as its own course) — treat it as a dated
planning artefact, not current truth.

### 8.1 Pipeline overview

```
scripts/data/cat1..cat7_*.mjs  (authored per-lesson plans)
supabase/proposals/20261221_pdf_92p_184l_curriculum_alignment.sql (titles/slugs)
 /tmp/kord_audit_dump.json       (DB audit dump — NOT in repo)
        │  build_stage2_register.mjs
        ▼
stage2_register.json + STAGE2_CONTENT_PLANNING_REGISTER.md
        │  build_research_and_video_register.mjs
        │    (+ hard-coded PLATFORM_REFERENCES & VERIFIED_VIDEOS in the script)
        ▼
research_source_register.json + embedded_video_mapping.json
        + CURRICULUM_RESEARCH_AND_VIDEO_REPORT.md
validate_stage2_register.mjs / validate_research_register.mjs  (checks)
verify_youtube_candidates.mjs  (live oEmbed/embed checker, used by hand)
```

All scripts assume they are run from the repo root (`process.cwd()`).

### 8.2 Scripts (`curriculum/scripts/*.mjs`)

| Script | Lines | Purpose | Inputs | Outputs / exit behaviour |
|---|---:|---|---|---|
| `build_stage2_register.mjs` | 427 | Builds the Stage-2 content-planning register: merges authored lesson plans with DB identity (phase/lesson/quiz/challenge IDs) and computes portfolio totals (assessment complexity 20/30/40-question tiers at 20 s/question, practical levels 1–3, video slots, question-bank targets, writing models) | `data/cat1–cat7` modules; Section 3 of `supabase/proposals/20261221_pdf_92p_184l_curriculum_alignment.sql` (parsed by regex for course titles/slugs); **`/tmp/kord_audit_dump.json`** | Writes `curriculum/stage2_register.json` + `STAGE2_CONTENT_PLANNING_REGISTER.md`; prints stats JSON. Throws on missing course/phase/lesson/authored data. **Not reproducible from the repo alone** — the `/tmp` dump does not exist in a fresh checkout (verified absent) |
| `build_research_and_video_register.mjs` | 696 | Builds research-source mappings and the verified-video map. Most of the file is data: `PLATFORM_REFERENCES` (39 references across 14 courses, honestly marked `verified`/`partially_verified` with access limitations, dated 2026-12-21), `VERIFIED_VIDEOS` (23 live-checked YouTube videos), `REJECTED_VIDEOS` (1 unofficial reupload, audit trail) | `stage2_register.json` + the hard-coded tables | Writes `research_source_register.json`, `embedded_video_mapping.json`, `CURRICULUM_RESEARCH_AND_VIDEO_REPORT.md`; prints stats. `CHECK_DATE` is hard-coded `2026-12-21` — re-running does not refresh verification dates |
| `validate_stage2_register.mjs` | 160 | Validates the Stage-2 register: exact totals (14/92/184, 7 categories, 2 lessons/phase), ID parity against the audit dump, no duplicate lesson titles/objectives, objectives start with observable verbs (vague verbs = warnings), 3–7 topics, assessment-spec arithmetic, practical-field completeness (Level-3 requires formal submission + progression block + ≥3 rubric criteria + revision conditions), **zero pre-populated video IDs**, no external-redirection text, 14 capstones reconciled, course exams 50 Q/1000 s | `stage2_register.json` + `/tmp/kord_audit_dump.json` | Console summary; exit 1 with error list on failure. Same `/tmp` reproducibility problem |
| `validate_research_register.mjs` | 55 | Validates research/video registers: all 184 lessons have ≥1 source mapping; every embedded video is YouTube with 11-char ID, `youtube-nocookie` embed URL, `dateChecked`, no duplicate video IDs; gap register reconciles to 184; the rejected reupload ID must not appear | The three JSON registers | Console summary; exit 1 on failure. Fully repo-contained — this one can be run any time |
| `verify_youtube_candidates.mjs` | 100 | Live YouTube embeddability checker (no API key): oEmbed endpoint (401/403 = embedding disabled) + embed-page HTML scan for `playableInEmbed:false`/`UNPLAYABLE`/`LOGIN_REQUIRED`, 8 s timeouts. Exports `verifyYouTubeVideo(id)` and is also a CLI | CLI args: video IDs or URLs | Prints JSON results (`ok`, `embeddable`, `verification_status`, title/channel from oEmbed, `date_checked`); exit 1 on usage error. Network-dependent; results are point-in-time |

### 8.3 Data modules (`curriculum/scripts/data/cat*.mjs`, 7 files, 5,903 lines)

Authored Stage-2 plans, one export each (`cat1Courses` … `cat7Courses`),
keyed by course slug. Each course: optional `course_role_note`, `batch`
(1–7 execution batch), `phase_challenges` (per-phase challenge or `null`;
title/type/deadline window/submission formats/summary/
`existing_challenge_id`), and `lessons` keyed by code (`'1.1'`, `'1.2'`, …)
with `complexity` (foundational/intermediate/advanced), 4–5 measurable
`objectives`, 3–7 `topics`, a `practical` block (level 1–3, title, task,
instructions, expected output, evaluation focus, submission formats,
deadline days, writing model A/B/C, word target, optional topic choices /
rubric focus) and a `video` requirement (`recommended`/`optional`/
`not_needed` + topic focus — never a video ID at this stage).

| File | Lines | Category | Courses (lessons) |
|---|---:|---|---|
| `cat1_communication.mjs` | 579 | Communication & Interpersonal | communication-and-public-speaking (16) |
| `cat2_writing.mjs` | 813 | Writing & Content Creation | creative-writing-foundations (12), technical-writing-documentation (12) |
| `cat3_business.mjs` | 780 | Entrepreneurship & Business | entrepreneurship-foundations (12), business-planning-operating-models (12) |
| `cat4_marketing.mjs` | 919 | Digital Marketing & Social Media | digital-marketing-foundations (16), social-media-community-growth (12) |
| `cat5_design.mjs` | 867 | Creative & Design | graphic-design-foundations (16), ui-ux-digital-product-design (12) |
| `cat6_tech.mjs` | 1,203 | Technology & Digital | web-development-and-git (12), frontend-development-foundations (16), data-analysis-ai-machine-learning (12) |
| `cat7_career.mjs` | 742 | Career & Professional Development | cv-interviews-and-portfolio (12), freelancing-clients-and-personal-finance (12) |

Total authored lesson plans: 184 (matches the register baseline).

### 8.4 JSON registers (generated; do not hand-edit)

- **`stage2_register.json`** (~928 KB, schema 1.0.0, generated
  2026-12-21): `baseline_source`/`policy_source` provenance (the latter
  points at a `public/assets/aistudio/...` paste file), `totals`, and 14
  `courses[]` (slug, PDF/DB titles, category, skill links, difficulty,
  batch, `course_exam`, `phases[]` → `lessons[]` with IDs, objectives,
  topics, word targets, assessment, practical, video slot). Totals:
  complexity 39 foundational / 99 intermediate / 46 advanced; planned
  question bank 11,180 lesson + 1,400 exam = 12,580; practical levels
  38/98/48; 44 phase challenges (30 + 14 capstones); video slots
  92 recommended / 75 optional / 17 not-needed, 0 verified at Stage 2.
- **`research_source_register.json`** (~584 KB): internal-only note
  (never learner-facing), `totals`, 6-level `source_credibility_hierarchy`,
  `platform_references_by_course` (39 references), 325
  `lesson_source_mappings` rows (lesson → platform/title/creator/URL,
  relevant topics, objective match, embeddable, verification status —
  93 `verified`, 232 `partially_verified` — recommendation, date checked,
  notes), and a `gap_register` (20 lessons with verified primary video,
  3 with multiple, 148 pending, 16 not-needed, 1 rejected candidate,
  31 platform access limitations).
- **`embedded_video_mapping.json`** (~24 KB): `compatible_with:
  src/lib/videoProvider.js`, youtube-nocookie embed host template,
  `verified_count: 23`, `lessons_covered: 20`, `date_verified:
  2026-12-21`, and `by_lesson_id` mapping lesson UUID → videos[]
  (id/provider/videoId/role/title/creator/url/embedUrl/description/
  duration/viewingInstructions/transcript/embedRestricted/dateChecked).
  Durations were left to be confirmed in player QA.

### 8.5 Markdown reports (generated)

- **`STAGE2_CONTENT_PLANNING_REGISTER.md`** (387 lines): portfolio totals
  table, 7-batch execution plan (28/12/24/28/28/40/24 lessons), then a
  per-course register — structure, final-exam target (50 Q presented,
  100-question bank), scope notes, and a lesson table (code, title,
  objective count, KC tier/bank, practical level, formats, deadline,
  writing model, video slot) with phase-challenge rows interleaved.
- **`CURRICULUM_RESEARCH_AND_VIDEO_REPORT.md`** (119 lines): verification
  totals (184/184 lessons source-mapped, 39 platform references, 325
  mapping rows, 23 verified videos over 20 lessons, 148 pending, 16
  not-needed, 1 rejected), the 23-video table (course/lesson/role/title/
  creator/ID), rejected-candidate log, the 39-row platform reference
  register with verification status and access caveats, and the gap
  summary with per-course pending-video counts. Its "next batch"
  recommendation (Batch 1, 900–1,600-word lessons) is dated planning
  context, superseded by later curriculum work.

## 9. Gaps & risks (consolidated)

1. **`.env.production` is tracked in git** despite `.env*` gitignore;
   contains a `VITE_ALLOW_DEMO_MODE` entry whose production value should be
   verified, and local builds pick up production endpoints. Untrack it
   once Vercel env vars are confirmed; treat any future secret added there
   as published. (Values not inspected for this chapter.)
2. **Secret-scan workflow is untracked** — `.gitleaks.toml` exists but
   nothing runs it in CI until `secret-scan.yml` is committed. The
   allowlist regex covers the whole anon-key line.
3. **CI does not gate deployment**: Vercel deploys from `main`
   independently of `ci.yml`; no branch-protection evidence in-repo, no
   `permissions:` in `ci.yml`, actions pinned by tag not SHA.
4. **TypeScript `strict` off**; `curriculum/**` neither linted nor
   type-checked; ESLint covers only `src/**/*.js` + `tests/**/*.mjs`, so
   new directories are silently unlinted. No formatter.
5. **Dual lockfiles** (`package-lock.json` + `bun.lock`); CI uses npm.
   `vite` is a runtime dependency. No `engines`/`packageManager` pin
   (CI Node 22 vs unconstrained local).
6. **Test blind spots**: no real-browser E2E, no coverage measurement, no
   deployed-site/email/Supabase-dashboard verification; 16 files lean on
   static source regexes; the 3,439-line MockSupabase re-implements the
   backend contract and can drift from SQL; PGlite bootstrap approximates
   Supabase Auth/Storage; tests must run from repo root (cwd-relative
   paths); `asActor` defaults to aal2, masking aal1 denials unless
   explicitly tested.
7. **CSP breadth**: `img-src`/`media-src https:`, `style-src
   'unsafe-inline'`, `connect-src https://*.supabase.co`; no CSP reporting,
   so violations are invisible. Inline-theme-script hash must be updated
   in lockstep with `index.html` (a test pins this). Dev server
   `allowedHosts: true` + `host 0.0.0.0`.
8. **Stale/dead artefacts**: `public/manus-routes.json` (unreferenced,
   missing newer routes, publicly served), `metadata.json`
   (unreferenced), `DECISIONS.md` (pre-employer/MFA/Turnstile, references
   missing `plan.md`), `CONTENT_TODO.md` (no items), and the whole
   `curriculum/` register set (2026-12-21 baseline: 14 courses/184
   lessons vs later 15/196; 148 videos still "pending" on paper).
9. **Curriculum pipeline not reproducible**: `build_stage2_register.mjs`
   and `validate_stage2_register.mjs` require `/tmp/kord_audit_dump.json`,
   which is not in the repo (absent in this checkout); verification dates
   in the research builder are hard-coded. Only
   `validate_research_register.mjs` and `verify_youtube_candidates.mjs`
   are runnable as-is (the latter needs network).
10. **Count discrepancy in the brief**: 28 test files / 148 cases exist,
    not 29 files. `docs/` has 3 files; `public/` 2; workflows 2 (1
    untracked); `curriculum/` 17 as stated.

## 10. Inventory counts

| Area | Files | Notes |
|---|---:|---|
| `tests/*.test.mjs` | 28 | 148 cases, 11,294 lines, ~1,579 assertions |
| `tests/helpers/*.mjs` + `tests/loader.mjs` | 4 | 4,283 lines (mock 3,439; DOM 471; PGlite 261; loader 112) |
| Root config/docs in scope | 11 | package.json, vite.config.ts, tsconfig.json, eslint.config.mjs, vercel.json, index.html, metadata.json, .gitignore, .gitleaks.toml, CONTENT_TODO.md, DECISIONS.md (+ 2 env files, names only) |
| `public/` | 2 | favicon.svg, manus-routes.json |
| `.github/workflows/` | 2 | ci.yml tracked; secret-scan.yml untracked |
| `docs/` | 3 | 2 Markdown + 1 example JSON |
| `curriculum/` | 17 | 5 scripts + 7 data modules + 3 JSON registers + 2 Markdown reports |
