# Kord — Pages and Routes

Reference for the vanilla-JS SPA's routing shell and every file under `src/pages/**`.
Written from the code in `src/main.js`, `src/app/router.js`, `src/app/app.js`, and all
21 page files (admin 6, employer 1, learner 12, public 2). Repository/table/RPC
internals are out of scope here: pages never call Supabase tables or RPCs directly
(no `.from(...)` / `.rpc(...)` in `src/pages/**`); all data access goes through
`src/lib/repositories/*`, `src/lib/courseNavigation.js`, or
`src/dashboard/dashboardData.js`, so this document names those call sites.

## 1. How routing and rendering work

### Entry point — `src/main.js` (24 lines)
- Imports global CSS (`styles/tokens.css`, `styles/globals.css`), then calls
  `mountApp(rootEl)` on `#root` if present.
- Installs one capture-phase delegated `error` listener (SEC-09): an `<img>` with
  `data-img-fallback` that fails to load is hidden and its next sibling shown
  (`display:flex`). This replaces inline `onerror`, which the CSP blocks.

### Pattern matching — `src/app/router.js` (52 lines)
- Single export: `matchRoute(routes, pathname)`.
- Strips trailing slashes (except root `/`), splits pattern and path into segments,
  and requires **equal segment counts** — there are no wildcards, optional segments,
  or nested routes. `:param` segments capture one segment, decoded with
  `decodeURIComponent` inside a try/catch (`safeDecodeSegment`): malformed
  percent-encoding (e.g. `/skills/%E0%A4%A`) makes the route not match instead of
  throwing. First matching route in array order wins; returns
  `{ route, params, path }` or `null`.
- Query strings are not parsed by the router; pages that need them (auth callback,
  recovery) get state resolved by the auth repository in `app.js` instead.

### App shell — `src/app/app.js` (1,049 lines)
- Single export: `mountApp(rootEl, options?)`, where `options` may inject `auth`,
  `configError`, and `supabaseClient` (used by tests). Returns
  `{ ready, navigate, verifyActiveSession, renderCurrentRoute, destroy }`.
- Holds the `ROUTES` table (32 entries, §3) mapping `pattern` + `access` + page
  render function.
- **Page contract:** every page render function receives one context object
  `{ params, session, auth, recoveryState, oauthCallbackState, signOut,
  currentPath, navigate, rerender, supabaseClient }` and returns (or resolves to)
  a *PageView* `{ html, bind(root) }`. `app.js` wraps `html` in
  `renderAppLayout(...)` (plus a `view-enter` animation div on navigation), injects
  it, binds shell events (sign-out, theme toggle, profile popover), then calls
  `view.bind(rootEl)`. Pages therefore render as template strings and attach
  listeners imperatively in `bind`; there is no component framework or VDOM.
- **Navigation:** delegated click handler intercepts `a[data-link]` inside the root
  (or a modal backdrop), ignores modified clicks (meta/ctrl/shift/alt) and external
  `http…` hrefs, then `history.pushState` + re-render. `popstate` re-renders.
  `navigate(path)` also closes any modal and smooth-scrolls to top.
  `rerender({ silent: true })` re-runs the current route without the loading state;
  pages use it after mutations and for in-page tab/filter state.
- **Render sequencing:** a monotonically increasing `renderSeq` discards stale
  async renders; render errors render a "Something went wrong" error state with a
  retry button. If `supabaseConfigError` is set (and no injected `auth`), every
  route renders a "Supabase Configuration Required" error instead of the page.
- **Session handling:** before each render, the session is resolved via
  `auth.getCurrentSessionResult()` (falling back to `getCurrentSession()`), with
  one retry after 600 ms on error. A persistent error is treated as *unknown*, not
  signed out (SEC-14): the last known session/UI is kept and a throttled
  "could not verify your session" toast shows. A null session where one existed is
  re-verified after 700 ms (`confirmSessionEnded`) before declaring sign-out, so
  cross-tab races don't toast over a fresh sign-in. Account switches and role
  changes detected on render or via `auth.subscribeAuthChanges` clear the DOM, run
  `runSessionCleanup()`, toast, and redirect to the role home. Focus and
  `visibilitychange` schedule a debounced (250 ms, coalesced) session re-verify.
- **Clock skew:** if `getDetectedClockSkewSeconds()` reports the device clock
  >120 s ahead, a one-time toast tells the user to sync device time (the
  2026-12-23 session-ending cause); storage-side correction is in the supabase lib.
- **Theme:** `initTheme()` at mount; per-user preference synced on each render via
  `syncUserThemePreference` / `auth.saveThemePreference`.
- **Password recovery:** a `PASSWORD_RECOVERY` auth event routes to
  `/reset-password`, unless the reset form is already on screen (re-rendering would
  wipe typed passwords). As defence in depth, re-renders on `/reset-password`
  preserve typed `#new-password` / `#confirm-new-password` values and focus.
- **Module-level page state:** several pages keep tab/filter/selection state in
  module variables so it survives `rerender()`, and register
  `registerSessionCleanup(...)` callbacks to reset it on sign-out/account change
  (AdminContent, AdminGovernance, AdminQuizzes, AdminSubmissions, Opportunities
  filters, QuizPage result/order caches).

## 2. Access control / guard logic

Access is enforced in `app.js` before the page renders, based on the route's
`access` value and `session.user.role` (`'admin'` vs anything else). This is the
UI half only; comments note the database (RLS / `is_admin()`) enforces the same
rules, so bypassing a screen gains no data.

| `access` | Who may render | Guard behaviour in `app.js` |
|---|---|---|
| `public` | Anyone (`/` only) | Signed-in **admin** is redirected to `/admin` (admins never see the landing page). Learners/guests render it. |
| `auth_page` | Guests (`/login`, `/signup`, `/forgot-password`) | Signed-in user is redirected to role home (`/admin` or `/dashboard`); if in password-recovery mode, redirected to `/reset-password` instead. |
| `recovery` | `/reset-password` | Session resolved via `auth.resolvePasswordRecoverySession()`; the resulting `recoveryState` is passed to the page, which renders invalid-link / missing-session / form states. No role redirect. |
| `oauth_callback` | `/auth/callback` | Resolved via `auth.resolveOAuthCallback()`; on `authenticated`, redirects to role home without rendering; otherwise the page renders the error/loading state from `oauthCallbackState`. |
| `learner` | Authenticated non-admin | Guest → toast + redirect `/login`. Admin → "Administrator workspace isolation" error page with link to `/admin` (admins cannot view learner pages). |
| `employer` | Authenticated non-admin | Same as `learner` (guest → `/login`; admin → isolation error). Organisation membership/role is *not* checked here — it is database-enforced and checked inside the employer pages/repositories. There is no separate employer login or role; it is the learner account plus organisation membership. |
| `admin` | Authenticated admin at AAL2 | Guest → `/login`. Non-admin → "Administrator access required" error with link to `/dashboard`. Admin must then pass the MFA gate below before any admin page renders. |

Unmatched paths: guests are redirected to `/login`; signed-in users get a
"Page not found" error state with a role-appropriate home link.

### Admin MFA gate (SEC-06, in `app.js`, not a page)
For `admin` routes, `renderAdminMfaChallengeIfNeeded` checks
`auth.mfaAssuranceLevel()`:
- `currentLevel === 'aal2'` → proceed.
- `nextLevel === 'aal2'` (verified TOTP factor exists, session is aal1) → renders
  a "Verify it's you" 6-digit code screen in place of the page;
  `auth.mfaListFactors()` + `auth.mfaChallengeAndVerify({ factorId, code })`,
  then re-render. Sign-out button included.
- Explicit `aal1`/`aal1` (no factor enrolled) → renders a "Set up a second factor"
  enrolment screen embedding `AdminMfaSettings`
  (`renderAdminMfaSettingsHtml` / `bindAdminMfaSettings`) with Continue/Sign out;
  the DB denies admin data at aal1, so the admin is not admitted to a broken shell.
- MFA API unavailable / null levels (mock/test) → pass-through.

## 3. Route table (32 routes)

Order below is declaration order in `ROUTES` (first match wins; note
`/employer/opportunities/new` is declared before `/employer/opportunities/:id/edit`,
and `/skills` vs `/skills/:slug` differ by segment count so they cannot collide).

| # | Path pattern | Page export (file) | Access |
|---|---|---|---|
| 1 | `/` | `renderLandingPage` (public/LandingPage.js) | public |
| 2 | `/login` | `renderLoginPage` (public/AuthPages.js) | auth_page |
| 3 | `/signup` | `renderSignupPage` (public/AuthPages.js) | auth_page |
| 4 | `/forgot-password` | `renderForgotPasswordPage` (public/AuthPages.js) | auth_page |
| 5 | `/reset-password` | `renderResetPasswordPage` (public/AuthPages.js) | recovery |
| 6 | `/auth/callback` | `renderAuthCallbackPage` (public/AuthPages.js) | oauth_callback |
| 7 | `/explore` | `renderExplorePage` (learner/ExplorePage.js) | learner |
| 8 | `/skills/:slug` | `renderSkillDetailPage` (learner/SkillDetailPage.js) | learner |
| 9 | `/courses/:slug` | `renderCourseDetailsPage` (learner/CourseDetailsPage.js) | learner |
| 10 | `/courses/:slug/phases/:phaseId` | `renderCoursePhasePage` (learner/CoursePhasePage.js) | learner |
| 11 | `/courses/:slug/phases/:phaseId/lessons/:lessonId` | `renderCourseLessonPage` (learner/CourseLessonPage.js) | learner |
| 12 | `/courses/:slug/assessments/:assessmentId` | `renderQuizPage` (learner/QuizPage.js) | learner |
| 13 | `/courses/:slug/challenges/:challengeId` | `renderChallengePage` (learner/ChallengePage.js) | learner |
| 14 | `/opportunities` | `renderOpportunitiesPage` (learner/OpportunitiesPage.js) | learner |
| 15 | `/opportunities/:id` | `renderOpportunityDetailPage` (learner/OpportunityDetailPage.js) | learner |
| 16 | `/dashboard` | `renderDashboardPage` (learner/DashboardPage.js) | learner |
| 17 | `/skills` | `renderMySkillsPage` (learner/MySkillsPage.js) | learner |
| 18 | `/roadmap/:slug` | `renderRoadmapPage` (learner/RoadmapPage.js) | learner |
| 19 | `/quiz/:quizId` | `renderQuizPage` (learner/QuizPage.js) | learner |
| 20 | `/challenge/:challengeId` | `renderChallengePage` (learner/ChallengePage.js) | learner |
| 21 | `/admin` | `renderAdminOverviewPage` (admin/AdminOverviewPage.js) | admin |
| 22 | `/admin/submissions` | `renderAdminSubmissionsPage` (admin/AdminSubmissionsPage.js) | admin |
| 23 | `/admin/content` | `renderAdminContentPage` (admin/AdminContentPage.js) | admin |
| 24 | `/admin/quizzes` | `renderAdminQuizzesPage` (admin/AdminQuizzesPage.js) | admin |
| 25 | `/admin/opportunities` | `renderAdminOpportunitiesPage` (admin/AdminOpportunitiesPage.js) | admin |
| 26 | `/admin/governance` | `renderAdminGovernancePage` (admin/AdminGovernancePage.js) | admin |
| 27 | `/employer` | `renderEmployerDashboardPage` (employer/EmployerPages.js) | employer |
| 28 | `/employer/register` | `renderEmployerRegisterPage` (employer/EmployerPages.js) | employer |
| 29 | `/employer/organisation` | `renderEmployerOrganisationPage` (employer/EmployerPages.js) | employer |
| 30 | `/employer/opportunities` | `renderEmployerOpportunitiesPage` (employer/EmployerPages.js) | employer |
| 31 | `/employer/opportunities/new` | `renderEmployerOpportunityNewPage` (employer/EmployerPages.js) | employer |
| 32 | `/employer/opportunities/:id/edit` | `renderEmployerOpportunityEditPage` (employer/EmployerPages.js) | employer |

Notes:
- `renderQuizPage` and `renderChallengePage` each serve two patterns: the
  course-scoped form (canonical, carries course context) and the legacy bare
  `/quiz/:quizId` / `/challenge/:challengeId` form, which resolves the owning
  course from the fetched row and applies the same enrolment gating.
- `/roadmap/:slug` is a legacy resolver, not a page of its own (§5.12).
- Admin pages additionally wrap their HTML in `renderAdminLayout({ currentPath })`
  for the admin sub-navigation; learner/employer/public pages rely on the shell's
  `AppLayout` only.

## 4. Public pages

### 4.1 `src/pages/public/LandingPage.js` (198 lines) — `/`
- **Purpose:** marketing landing page; the only truly public content page. The
  catalogue itself is behind sign-in, and the copy says so.
- **Exports:** `renderLandingPage({ session })` (async, but does no I/O).
  Internal constants `STAGES`, `FEATURED_PREVIEWS` (hard-coded marketing content —
  no catalogue data is fetched).
- **Blocks:** hero ("Build evidence, not just intentions.") with session-aware CTAs
  (guest: Create free account / Sign in; signed-in learner: Open dashboard /
  Explore); interactive "3-Stage Proof Engine" card (Learning → Understanding →
  Demonstrating, defaulting to stage 3/Verified) whose preview pane updates on
  click; "How Kord tracks your mastery" section with three static feature cards
  (`renderSkillCoverHtml` covers).
- **Data:** none read or written.
- **Actions:** stage buttons (local DOM update + `pop-in` re-animation); CTA links.
- **Key logic:** admins never reach it (redirected to `/admin` by the guard).

### 4.2 `src/pages/public/AuthPages.js` (857 lines) — login / signup / forgot / reset / callback
- **Purpose:** all authentication screens. Synchronous render functions (no data
  fetch on render); each accepts an optional injected `auth` service and falls back
  to `authRepository` functions, which is how tests drive them.
- **Exports:** `renderLoginPage`, `renderSignupPage`, `renderForgotPasswordPage`,
  `renderResetPasswordPage`, `renderAuthCallbackPage`.
  Internal helpers: `renderPasswordField` / `bindPasswordToggles` (show/hide
  password with eye icon, `aria-pressed`), `renderGoogleSignInBlock` /
  `bindGoogleSignInButton`, `renderResendConfirmationBlock` /
  `bindResendConfirmation`.
- **Shared logic:**
  - **Captcha:** Cloudflare Turnstile via `lib/turnstile.js`
    (`renderTurnstileField`, `bindTurnstileToSubmit`) on login (`action:'login'`),
    signup (`'signup'`), forgot-password (`'password_reset'`), and every
    resend-confirmation block (`'resend_confirmation'`). The submit button stays
    disabled until a token exists; tokens are single-use, so `captcha.reset()` runs
    after every attempt (success or failure) and the token is passed as
    `captchaToken` to the repository call. Reset-password and Google sign-in have
    no captcha field.
  - **Validation:** client-side via `lib/validators.js`
    (`validateLoginForm`, `validateSignupForm`, `validateForgotPasswordForm`,
    `validateResetPasswordForm`); per-field errors render into
    `[data-error-for]` slots. Password placeholder states "At least 10 characters".
  - **Confirm-email:** signup handles both modes. If `signUp` returns
    `confirmationRequired`, the card is replaced in place with a "Check your email"
    screen (address shown, spam/promotions hint) plus a resend block; otherwise it
    navigates straight to the role home. Login detects an unconfirmed account
    (`err.code === 'email_not_confirmed'` or message match) and unhides a resend
    block pre-filled with the typed email. Resend is rate-limited client-side with
    a 60-second cooldown and shows the repository's non-enumerating note
    ("If that email needs confirmation…"). The auth-callback error state also
    offers resend when signed out.
  - **Google:** "Continue with Google" on login and signup; disables itself,
    shows "Redirecting to Google…", restores on error. The return leg is
    `/auth/callback`.
- **Per page:**
  - `renderLoginPage({ navigate, auth })` — email/password form; "Forgot
    password?" opens `ForgotPasswordModal` pre-filled with the typed email (the
    standalone `/forgot-password` page also exists); on success toasts and
    navigates to `/admin` or `/dashboard` by role. Data: `signIn({email,
    password, captchaToken})`, `resendConfirmation`, `signInWithGoogle`.
  - `renderSignupPage({ navigate, auth })` — first/last name, email, password +
    confirm; confirm-email flow above. Data: `signUp({...payload, captchaToken})`.
  - `renderForgotPasswordPage({ auth })` — email + captcha; always shows the
    non-enumerating "If an account exists…" feedback (or repository `note`).
    Data: `recoverPassword(email, { captchaToken })` (accepts legacy
    `auth.requestPasswordReset` alias).
  - `renderResetPasswordPage({ navigate, session, auth, recoveryState, signOut })`
    — three states from `recoveryState.status`: `invalid_link` (error card;
    preserves and names any existing session, offers new-link modal and
    return-to-workspace), `missing_session`/no session and not in recovery mode
    ("link required" card), otherwise the new-password form. On
    `updatePassword(password)` success it swaps to a success card offering
    "Return to sign in" (signs out first if a session exists) or "Continue to
    workspace". Typing clears field errors; inputs disable while submitting.
  - `renderAuthCallbackPage({ session, oauthCallbackState, auth })` — renders only
    the failure states (`error` / `missing_callback`, with a distinct
    "Confirmation link invalid or expired" title when `kind === 'confirmation'`,
    preserved-session note, back-to-login/signup/workspace links, resend block)
    or a "Completing sign-in…" loading card. Successful callbacks never render
    here — `app.js` redirects first.

## 5. Learner pages

Common pattern: course-scoped pages resolve everything through
`resolveCourseHierarchy(...)` (`lib/courseNavigation.js`) and, when it returns a
non-`ok` status, render `renderHierarchyGuard(...)` (not-enrolled / paused /
locked / not-found states, with enrol-then-return to the target URL). Gated
content is absent rows (SEC-03): locked lessons/assessments/challenges are shown
only as counts-only placeholders, never titles. Breadcrumbs + outline drawer come
from `components/CourseOutlineDrawer.js`.

### 5.1 `src/pages/learner/DashboardPage.js` (380 lines) — `/dashboard`
- **Purpose:** learner home: progress summary, study-time charts, opportunity
  recommendations, skill levels, archived history.
- **Exports:** `renderDashboardPage({ session, supabaseClient })`. Returns empty
  view if no session (guard normally prevents this).
- **Blocks:** greeting header; "1. Learning" KPI strip (active/completed/paused
  courses, completed lessons, assessments passed + average, minutes learned),
  up to 4 enrolled-course cards with progress rails and projected completion,
  weekly-minutes bar chart (last 9 weeks) and time-of-day distribution chart
  (click/hover a bar to update the callout; latest week / top hour preselected);
  "2. Understanding" (average mastery rail, passed/total attempts, average score)
  and "3. Demonstrating" (approved/pending/needs-revision submission counts);
  top opportunity recommendations (`renderOpportunityCard`, save/unsave);
  skill-levels list; archived courses/skills (read-only, max 4 each) when present.
- **Data read:** one aggregate call, `getDashboardData(userId, { supabaseClient })`
  (`src/dashboard/dashboardData.js`); saved-opportunity ids from localStorage via
  `getSavedOpportunityIds`. **Written:** saved shortlist only
  (`toggleSavedOpportunity`, localStorage).
- **Key logic — greeting:** `buildUserGreeting(user)` is computed synchronously
  from the user's own device timezone/clock (comment: must never block on a
  network/IP lookup) and `bindLiveGreeting(root, user)` keeps it current. Same
  pattern on the admin overview. Legacy field fallbacks are tolerated
  (`activeCourses ?? activeRoadmaps`, `completedLessons ?? completedActivities`).

### 5.2 `src/pages/learner/ExplorePage.js` (332 lines) — `/explore`
- **Purpose:** catalogue browse: all active skills grouped by category, with
  per-skill course progress.
- **Exports:** `renderExplorePage({ session, supabaseClient })`.
- **Blocks:** header with live "N of M skills" count; filter card (search input,
  category select, level segmented control from `SKILL_LEVELS`, course-availability
  segmented control: all / courses available / awaiting course); results grouped
  into per-category sections of `renderSkillCard`s; empty states for "curriculum
  in preparation" (zero skills) vs "no matching skills" (with Clear filters).
- **Data read (parallel):** `listCategories`, `listSkills`,
  `listAllCourses({ includeDrafts:false })` (metadata + counts only, SEC-03),
  `getCourseEnrollments`, `getLessonProgress`, `getActivityProgress`,
  `getUserAllQuizAttempts`, `getUserSubmissions`, `getUserSkills`, then
  `getLearnerCourseAssignmentSubmissions` per enrolled course. Progress computed
  client-side with `computeCourseProgress` / `computeOverallSkillCourseProgress`
  (assessments/challenges passed as `[]`; denominators come from content counts).
  **Written:** none.
- **Actions:** filters re-render only the results region in place (no route
  rerender); search also matches linked course titles/descriptions and surfaces
  matched course titles on the card. Category resolution tolerates
  id/slug/name forms of `skill.category`.

### 5.3 `src/pages/learner/SkillDetailPage.js` (400 lines) — `/skills/:slug`
- **Purpose:** skill hub: competency overview, its structured courses with
  enrol/continue, mastery status, related opportunities.
- **Exports:** `renderSkillDetailPage({ params, session, navigate, rerender })`.
  Unknown slug → "Skill not found" error state.
- **Blocks:** cover banner, category/level/course-count meta, level badge
  (defaults to `declared` badge when untracked), summary, competency expectation,
  target outcomes; course cards (thumbnail, difficulty, weeks/hours, module and
  lesson counts — "Lessons unlock on enrolment" when gated — instructor/version,
  enrolment status, progress rail or enrol-to-unlock notice, pace, Course details
  + Enroll/Continue); no-course fallbacks ("Covered via flagship foundational
  pathway" when `supportedByCourseSlug`, else "Awaiting course development");
  sidebar mastery card (courses-completed-toward-Verified rail, verification-rule
  explainer, Declare skill interest button, legacy skill-check quiz / challenge
  links when `skillCheckQuizId` / `challengeId` exist); up to 3 related
  opportunities with match %.
- **Data read:** `getSkillBySlug` (includes courses), then parallel
  `getCourseEnrollments`, `getLessonProgress`, `getActivityProgress`,
  `getUserAllQuizAttempts`, `getUserSubmissions`, `getUserSkills`,
  `listRankedOpportunities`, plus per-enrolled-course assignment submissions.
  **Written:** `enrollInCourse(userId, courseId)` (then navigate to course),
  `declareUserSkill(userId, skill.id)` (then silent rerender).
- **Key logic:** Verified requires completing **all** published courses for the
  skill with admin-approved practical work — stated in the UI; a skill with no
  published courses cannot be verified. Shared-pathway courses (primary skill
  elsewhere) are labelled.

### 5.4 `src/pages/learner/CourseDetailsPage.js` (486 lines) — `/courses/:slug`
- **Purpose:** course overview and enrolment entry point. The only course page
  readable without enrolment (`requireEnrollment: false`); content itself stays
  gated.
- **Exports:** `renderCourseDetailsPage({ params, session, navigate, rerender,
  supabaseClient })`.
- **Blocks:** breadcrumbs + outline drawer (enrolled only); hero card (thumbnail,
  skill/difficulty/duration/module-lesson-activity-assessment-challenge counts,
  instructor, version, updated date; Enroll button, or status badge +
  Continue/Start + Pause/Resume); paused banner or enrol banner; progress section
  (earned-completion rail, modules, lessons+activities,
  checks+assignments+capstone, pace/projection + minutes logged); phase directory
  cards (counts-only for gated items, objectives preview, per-phase progress,
  Open phase vs Enroll/Resume-to-open prompt); sidebar (learning objectives;
  audience/schedule/connected competencies/prerequisites; completion criteria;
  Final Course Assessment & Capstone links with question count, timer, pass %,
  latest/passed state — or counts-only locked rows).
- **Data read:** `resolveCourseHierarchy` only. **Written:**
  `enrollInCourse(userId, course.id, supabaseClient)`,
  `setCourseEnrollmentStatus(userId, course.id, 'paused'|'active', supabaseClient)`.
- **Key logic:** resume target = first incomplete unlocked lesson, else first
  unlocked, else first lesson. Paused enrolment locks phases/lessons/assessments/
  challenges in the UI (progress preserved); archived courses don't show paused
  state. Course-level assessments = non-draft/non-archived, no lesson, and
  (no phase or `course_exam`); passing quizzes alone leaves status at
  "Awaiting practical assessment".

### 5.5 `src/pages/learner/CoursePhasePage.js` (416 lines) — `/courses/:slug/phases/:phaseId`
- **Purpose:** module overview: lesson list, practical activities, phase
  requirements. Requires enrolment.
- **Exports:** `renderCoursePhasePage({ params, session, navigate, rerender,
  supabaseClient })`.
- **Blocks:** breadcrumbs/drawer; header (phase N of M, difficulty, est. hours,
  status); module progress rail with lesson/activity/assessment/assignment
  fractions; lesson rows (numbering `phase.lesson`, minutes, required/optional,
  assignment count, lesson-assessment link with passed state, video flag,
  completed/locked badge, Open/Review lesson) plus a counts-only locked-lessons
  placeholder row; prev/next phase footer; practical activity cards (instructions,
  expected output, practice-log textarea, mark complete/undo) plus locked-activity
  placeholder; sidebar objectives and completion-requirements checklist with
  phase assessment/challenge links (and locked-challenge placeholder).
- **Data read:** `resolveCourseHierarchy` (with `phaseId`). **Written:**
  `togglePhaseActivityComplete(userId, course.id, activityId, estMinutes,
  nextDone, notes, supabaseClient)` — notes are saved with the toggle.
- **Key logic — gating:** a lesson whose prerequisite required assignment is not
  yet approved renders locked with the blocking lesson named
  ("Locked until prerequisite assignment in … is approved"); wholly absent
  (SEC-03) lessons collapse into the placeholder. Opening the page completes
  nothing.

### 5.6 `src/pages/learner/CourseLessonPage.js` (351 lines) — `/courses/:slug/phases/:phaseId/lessons/:lessonId`
- **Purpose:** the lesson reader: article, inline knowledge check, linked lesson
  assessment, lesson assignments workspace, study notes, completion control.
  Requires enrolment.
- **Exports:** `renderCourseLessonPage({ params, session, navigate, rerender,
  supabaseClient })`.
- **Blocks:** breadcrumbs/drawer; context bar (course, phase, lesson N of phase
  total, course progress rail); article rendered by `renderSimplifiedLessonView`
  (`lib/lessonArticle.js`) with linked-assessment cards injected (questions,
  timer at 20 s/question, pass %, latest score, Begin/Retake/Review);
  `renderLessonAssignmentWorkspace` for published assignments on this lesson;
  study-notes footer (word count + save status, autosave); completion gate notice
  and Mark complete/incomplete button; prev/next lesson navigation (next may be a
  locked placeholder, including when the next lesson is an absent gated row
  inferred from counts).
- **Data read:** `resolveCourseHierarchy` (with `phaseId` + `lessonId`);
  `getAttemptStatus('lesson_assignment', assignmentId, supabaseClient)` per
  assignment (advisory; failures swallowed — DB enforces the cap).
  **Written:** `saveLessonNotes(...)` debounced 300 ms on input;
  `toggleLessonComplete(userId, course.id, lesson.id, estMinutes, nextDone,
  supabaseClient)`; assignment submissions via
  `bindLessonAssignmentWorkspace` (component-owned).
- **Key logic — gating:** Mark complete is disabled while any required assignment
  on the lesson is unapproved (`unapprovedAssignmentsByLessonId`), with the
  remaining count named; next lesson stays locked until approval. Inline
  knowledge-check interaction is bound by `bindSimplifiedLessonAssessment`.

### 5.7 `src/pages/learner/QuizPage.js` (907 lines) — `/courses/:slug/assessments/:assessmentId`, `/quiz/:quizId`
- **Purpose:** timed assessment taking and result review (lesson assessments,
  phase/course exams, legacy skill checks).
- **Exports:** `renderQuizPage({ params, session, navigate, rerender,
  supabaseClient })`. Internal: `renderQuestionInput`, `canonicalToDisplayIndex`;
  module caches `lastResultByQuiz`, `activeOrderByQuizQuestion`,
  `restartRequestedByQuiz`, `newAttemptRequestedByQuiz` (session-cleanup reset).
- **Blocks:** breadcrumbs/drawer or back link; sticky header (assessment type,
  pass %, question count, live timer badge, attempts remaining, answered rail,
  question-number navigator colour-coded answered/correct/wrong/unanswered);
  expired-session banner (Submit Saved Answers / Start New Timed Session); result
  banner (attempt #, manual vs auto-timeout, score/total/%, correct/incorrect/
  unanswered, pending-review/passed/failed badge, Start New Randomized Attempt);
  question cards; attempt-history sidebar (scores, status, auto-submit flag,
  manual feedback).
- **Question types rendered:** `multiple_choice`, `true_false`, `scenario`,
  `case_study` (radio; scenario context box), `multiple_select` (checkboxes),
  `fill_blank` (text; accepted answers shown after grading), `ordering`
  (Up/Down reordering), `short_answer` / `long_form` / `practical_submission`
  (textarea, flagged manually graded). Marks and type shown per question;
  post-submission explanations, or "Answer key withheld" until pass/attempts
  exhausted, or pending-review notice.
- **Data read:** hierarchy (when slug present, enrolment required);
  `getQuizForLearner(quizId, { userId, client })`; `getQuizAttempts`;
  `canAccessLesson(quiz.lessonId)` for lesson assessments;
  `startQuizSession(userId, quizId, { restartExpired, forceNew, client })`
  (server-issued questions, shuffled option orders, draft answers, expiry).
  **Written:** `saveQuizDraftAnswers(sessionId, answers, client)` debounced
  200 ms on any change; `submitQuiz(userId, quizId, answers, idempotencyKey,
  client, { sessionId, submissionMode })` with `buildIdempotencyKey(...)`.
- **Key logic:**
  - **Gating:** a null quiz row means locked/not-enrolled/paused/unpublished
    (SEC-03) and renders "Assessment locked" / "Enroll to unlock" without
    revealing title/course; course mismatch renders not-found; bare `/quiz/:id`
    re-resolves the owning course and applies enrolment + lesson-access gates.
  - **Timer:** duration from the server session (fallback
    `computeAssessmentDurationSeconds(count, secondsPerQuestion || 20)`);
    remaining time computed against `serverNow`; 1 s countdown, red at ≤60 s,
    auto-submit (`auto_timeout`) at zero. Expired sessions can submit saved
    draft answers or restart fresh.
  - **Attempts:** `attemptsLeft = maxAttempts − attempts.length`; at zero the
    submit button disables ("Attempt limit reached") and no new session starts.
    Manual submit requires every question answered (missing numbers listed);
    ordering questions always count as answered. Shuffled options are mapped
    back to canonical indices for result display (`canonicalToDisplayIndex`).
  - Result view is served from the in-memory `lastResultByQuiz` cache on
    rerender, so explanations/option order match the submitted attempt.

### 5.8 `src/pages/learner/ChallengePage.js` (496 lines) — `/courses/:slug/challenges/:challengeId`, `/challenge/:challengeId`
- **Purpose:** practical challenge brief, rubric, evidence submission, submission
  history.
- **Exports:** `renderChallengePage({ params, session, navigate, rerender })`
  (no `supabaseClient` — repositories use their default client).
- **Blocks:** breadcrumbs/drawer or back link; brief card (skill/course,
  passing score `passingScore || ceil(rubricMax × 0.7)`, brief, instructions,
  expected deliverables, accepted formats, permitted evidence types + max upload
  MB); evaluation rubric sheet; submission form or archived read-only notice;
  submission-history sidebar (status, explanation, direct text, project/repo
  links via `safeHref`, file name, rubric score + feedback).
- **Submission form:** project URL, repository URL, file dropzone (click/Enter/
  Space, drag-and-drop, remove), direct deliverable text, required explanation
  (≥20 chars with live counter), readiness checklist (deliverable attached via
  valid URL/file/≥20-char text; explanation ready), attempt label +
  `TURNAROUND_TEXT` from `lib/reviewPolicy.js`, and — when attempts are exhausted
  and latest status is `needs_revision` — an unlock-request box (note, ≥20 chars
  per placeholder) or "Unlock requested" notice.
- **Data read:** hierarchy when slug present (enrolment required);
  `getChallengeById`; `getUserSubmissions(userId, challengeId)`;
  `getAttemptStatus('challenge', challengeId)` (advisory). **Written:**
  `submitChallengeEvidence({ userId, challengeId, courseId, evidenceUrl, repoUrl,
  file, submissionText, explanation, rubricMax, challenge })` after
  `validateSubmissionForm` + `validateEvidenceFileContent` (content sniffing);
  `requestAttemptUnlock('challenge', challengeId, note)`.
- **Key logic — gating:** null challenge row → locked/enrol prompt (SEC-03, no
  title revealed); course mismatch → not-found; bare route re-resolves owning
  course unless the challenge is archived, in which case it renders read-only
  with history and no form (legacy access). Submit disables when attempts are
  exhausted (`attemptSummary` from `reviewPolicy`).

### 5.9 `src/pages/learner/MySkillsPage.js` (367 lines) — `/skills`
- **Purpose:** "My Learning & Skill Progression": enrolled courses, tracked
  skills, declare-a-skill, archived history.
- **Exports:** `renderMySkillsPage({ session, rerender, supabaseClient })`.
- **Blocks:** progression-ladder explainer (`PROGRESSION_LADDER` cards);
  enrolled-course cards (thumbnail, skill link, difficulty/version, status incl.
  paused/awaiting-practical, progress rail with lessons/activities/checks
  fractions, projected target, Continue/Resume); tracked-skill cards (category,
  courses completed fraction, updated date, level badge, mastery rail from
  `PROGRESSION_WEIGHT`); declare-skill form (select of undeclared skills);
  archived legacy courses/skills (read-only) when present; empty states.
- **Data read:** parallel `listSkills`, `listAllCourses({ includeDrafts:false })`,
  `getCourseEnrollments`, `getLessonProgress`, `getActivityProgress`,
  `getUserAllQuizAttempts`, `getUserSubmissions`, `getUserSkills`,
  `listArchivedLearnerHistory`, plus per-enrolled-course assignment submissions;
  progress via progression engine. **Written:**
  `declareUserSkill(userId, skillId, supabaseClient)`.
- **Key logic:** active vs archived split is by membership in the live
  skill/course id sets; archived records render only in the history section.

### 5.10 `src/pages/learner/OpportunitiesPage.js` (211 lines) — `/opportunities`
- **Purpose:** ranked opportunity catalogue with filters and a local shortlist.
- **Exports:** `renderOpportunitiesPage({ session })`, plus the shortlist helpers
  `getSavedOpportunityIds(userId)` and `toggleSavedOpportunity(userId, oppId)`
  (reused by Dashboard and OpportunityDetail). Internal `getStorageKey`.
- **Blocks:** header (ranking explainer, discreet "For employers: publish an
  opportunity" link to `/employer`, showing-count); filter bar (search, type
  segmented control from `OPPORTUNITY_TYPES`, work-mode from `WORK_MODES`,
  Saved-only toggle); `renderOpportunityCard` grid; empty states (none published
  vs none matching filters).
- **Data read:** `listRankedOpportunities(userId)` (ranking/match computed in the
  repository). **Written:** shortlist in `localStorage` under
  `kord_saved_opps_v2_<userId|guest>` — deliberately not server-side.
- **Key logic:** filter state is module-level (`oppFilters`) so it survives
  navigation within the session, reset on session cleanup; filtering is
  client-side over title/organisation/summary; unsaving while Saved-only is on
  refreshes the list.

### 5.11 `src/pages/learner/OpportunityDetailPage.js` (344 lines) — `/opportunities/:id`
- **Purpose:** single listing with transparent match-score breakdown and apply
  route. Unknown id → not-found error + back link.
- **Exports:** `renderOpportunityDetailPage({ params, session })`.
- **Blocks:** header (title, Sample badge when `isSample`, organisation, type and
  location/work-mode tags, Save button, match % + tier); "How the N% is
  calculated" table per required skill (needed level, your level/missing, level
  part, evidence part, skill score, average row) with the formula spelled out
  (level = 70% of level weight Declared 0.3 / Practising 0.6 / Demonstrated 0.8 /
  Verified 1.0; evidence = 30% of best quiz + best reviewed work average; below
  needed level scores 0); "Your evidence" (best quiz / best reviewed per skill,
  or sign-in prompt); about role, responsibilities, requirements; other-info
  tiles (compensation, duration, schedule, application deadline) and org tips
  (about org, how to apply, tips); sidebar "Get closer to this role" next steps
  with projected match lift, skill-check/roadmap links; "About this role" with
  external apply link (`safeHref`, new tab, "Never pay anyone to get a job") or
  no-link notice.
- **Data read:** `getOpportunityByIdForUser(id, userId)` (breakdown, focus skill,
  projection computed in repository). **Written:** shortlist toggle only.
- **Key logic:** next-step copy is generated from `focusSkill`
  (`skillCheckQuizId` / `challengeId` presence; 70% thresholds named). Applying
  is external-only; Kord collects no applications.

### 5.12 `src/pages/learner/RoadmapPage.js` (25 lines) — `/roadmap/:slug`
- **Purpose:** legacy-link resolver; renders no UI of its own.
- **Exports:** `renderRoadmapPage(ctx)`.
- **Logic:** `getCourseBySlug(slug)` hit → `renderCourseDetailsPage(ctx)`;
  else `getSkillBySlug(slug)` with a first course → course details for that
  course's slug; else `renderSkillDetailPage(ctx)` (which renders its own
  not-found state). Still behind the `learner` guard.

## 6. Employer pages — `src/pages/employer/EmployerPages.js` (677 lines)

One file, six routes. Access is `employer` (authenticated non-admin); the pages
then work off organisation membership returned by the repositories — there is no
employer role on the account. Selected organisation persists in `sessionStorage`
(`kord_employer_org_id`); an org switcher renders when the user belongs to 2+
organisations. Registration is open via direct link (discreet "For employers"
links from learner opportunities), hidden from learner navigation.

- **Exports:** `renderEmployerDashboardPage`, `renderEmployerRegisterPage`,
  `renderEmployerOrganisationPage`, `renderEmployerOpportunitiesPage`,
  `renderEmployerOpportunityNewPage`, `renderEmployerOpportunityEditPage`, plus
  pure message helpers `organisationStatusMessage(org)` and
  `listingStatusMessage(opp)` (exported for tests; also used internally).
  Internal: `orgBlocksListingWrites`, `canEditListing`, `pickOrganisation`,
  `rememberOrganisation`, `orgSwitcher`/`bindOrgSwitcher`,
  `renderOpportunityFormPage` (shared create/edit).
- **Status model (UI copy is explicit about it):** organisation
  `verificationStatus` ∈ pending / verified / rejected / suspended, plus
  `directPublishingUnlocked`. Registration ≠ verification; verification alone
  does **not** unlock direct publishing — the first listing must be submitted for
  review and approved, which publishes it and unlocks direct publishing.
  Rejected/suspended organisations cannot submit/publish (existing drafts remain
  editable; closing survives); suspended listings are admin-only. Private admin
  notes are never shown; employer-facing feedback is.

### 6.1 Dashboard — `/employer`
- No organisation → empty state with Register CTA. Load failure → error state
  with retry. Otherwise: org name + member role, New opportunity button (hidden
  when writes blocked), status card (verification badge, direct-publishing
  locked/unlocked tag, status message, computed "Next step", links to profile /
  listings / register another), listings-by-status counts across
  draft/pending_review/published/rejected/closed/suspended, first 5 listings with
  status message and Edit when `canEditListing` allows; listings-load error is
  shown inline with retry rather than failing the page.
- Data: `getMyOrganisations()`, `listMyOpportunities(org.id)`.

### 6.2 Register — `/employer/register`
- Form: name (≤160), official website URL, contact email, country, optional
  https logo URL, description (≤4000). Copy stresses website/contact review and
  that a matching name does not prove legal identity.
- Data written: `registerOrganisation({...})`; on success remembers the new org
  id, toasts (with duplicate-name warning variant when
  `result.duplicateNameWarning`), navigates to `/employer`. Creates a *pending*
  organisation with the registrant as owner.

### 6.3 Organisation profile — `/employer/organisation`
- Status card (badges, role, verified/first-listing-approved dates, website link,
  contact email marked not shown to learners) and, for owners only, the update
  form (same fields as registration). Non-owners see "Only the organisation
  owner can update this profile."
- Data: `getMyOrganisations()`; `updateOrganisationProfile(org.id, {...})`.

### 6.4 Listings — `/employer/opportunities`
- All listings for the selected org: title/status/type/mode/location, status
  message, public-listing link when published, and role/status-gated actions —
  Edit (`canEditListing`), Submit for review (owner/recruiter + verified org +
  draft/rejected), Publish (owner/recruiter + direct publishing unlocked +
  draft), Close (owner/recruiter, not already closed/suspended).
- Data: `getMyOrganisations()`, `listMyOpportunities(org.id)`;
  `submitOpportunityForReview(id)`, `publishOpportunity(id)`,
  `closeOpportunity(id)` via a shared `wire()` helper (disable, toast, rerender).

### 6.5 New / Edit listing — `/employer/opportunities/new`, `/employer/opportunities/:id/edit`
- Shared `renderOpportunityFormPage(ctx, editingId)`. Guards first: no org →
  register prompt; edit id not in the selected org's listings → not-found;
  new listing for suspended/rejected org → blocked; suspended listing →
  admin-only message; non-editable state → blocked with explanation.
- Form fields: title (≤200), type/work-mode selects (constants minus "All"),
  location (default Remote), summary (≤2000), about role (≤10000),
  responsibilities/requirements (one per line), required Kord skills from the
  live catalogue (`listSkills()`) each with needed level
  (declared/practising/demonstrated/verified, default practising), compensation,
  duration, application deadline (date; stored end-of-day UTC, listing hides
  after), about-org / how-to-apply / tips, external https apply URL ("Kord does
  not collect applications").
- **Save actions are state-machine aware:** Save draft (label varies — "Save
  changes (stays published)", "Save as draft (withdraw from review)", etc.);
  Submit for review only when verified **and** direct publishing still locked
  and status ∈ new/draft/rejected/pending_review ("Save changes (stays in
  review)" when already pending); Publish directly only when unlocked and
  new/draft. Rejected/pending/closed cannot jump straight to published. Pending
  orgs may save drafts only. First-listing and pending-org explainer notes render
  contextually.
- Data written: single `saveEmployerOpportunity({...})` with
  `organisationId`, `requiredSkills` + `requiredSkillSlugs`, `status` derived
  from the clicked button (published listings stay published), `otherInfo` and
  `orgTips` mirrors; then navigate to the listings page.

## 7. Admin pages

All admin pages assume the `admin` guard + AAL2 MFA gate (§2) have passed and
wrap content in `renderAdminLayout`. Several keep tab/filter/selection state in
module variables with session-cleanup resets.

### 7.1 `src/pages/admin/AdminOverviewPage.js` (116 lines) — `/admin`
- **Purpose:** console home: greeting, pending-work totals, catalogue counts,
  links into each admin area.
- **Exports:** `renderAdminOverviewPage({ session, currentPath, supabaseClient })`;
  internal `kpi()` (number or "—").
- **Blocks:** greeting header + "Review pending queue (N)"; partial-failure banner
  ("Some overview counts could not be loaded (X of 15)…"); KPI strip — Pending
  reviews (lesson assignments + challenges + written + unlock requests +
  organisation verifications + listing reviews), Skills & categories (active,
  archived-legacy delta), Courses & assessments (published, total, assessments,
  archived delta), Opportunities (+ registered learners); two explainer/link
  cards (reviews; course engine/assessments/opportunities/governance).
- **Data read:** `getAdminOverviewStats(supabaseClient)` — independent count
  queries, not full-table downloads; total failure degrades to empty stats +
  banner. **Written:** none.
- **Key logic:** pending total is only summed when **all six** queue counts
  loaded (a partial sum would understate); greeting is synchronous from the
  admin's device timezone (`buildUserGreeting`/`bindLiveGreeting`), as on the
  learner dashboard.

### 7.2 `src/pages/admin/AdminSubmissionsPage.js` (1,185 lines) — `/admin/submissions`
- **Purpose:** the review queue: challenge submissions, lesson-assignment
  submissions, written assessment attempts, and attempt-unlock requests. Queues
  are oldest-first; header states the turnaround target (2 business days,
  max 5). Pending items show a queue-age badge (`queueAge` from
  `lib/reviewPolicy.js`: approaching/overdue colouring).
- **Exports:** `renderAdminSubmissionsPage({ currentPath, session, rerender,
  supabaseClient })`; internal `ageBadge`, `FEEDBACK_SNIPPETS`. Module state:
  active tab, challenge status filter, selected ids per queue, lesson-assignment
  filters (status/course/phase/lesson/search/date range/page, pageSize 20),
  signed-URL cache.
- **Data read (parallel):** `adminListSubmissions`,
  `adminListPendingAssessmentAttempts`, `adminListLessonAssignmentSubmissions`
  (filtered page + a separate submitted-count query),
  `listAllCourses({ includeDrafts:true })` for filter dropdowns,
  `adminListAttemptUnlocks`, and `adminGetLessonAssignmentSubmissionDetail` for
  the selected assignment. Queue failures are collected into a banner ("empty
  queues below may not mean all clear") with retry, instead of silently showing
  empty — except the two un-wrapped calls (challenges, written), whose failure
  fails the whole render.
- **Blocks / actions:**
  - **Unlock requests** (when any `requested`): learner, target, note;
    Grant one attempt / Deny → `adminDecideAttemptUnlock(id, grant, client)`.
  - **Practical Challenges tab:** status filter (pending/approved/
    needs_revision/all), queue list, detail panel (explanation, direct text,
    project/repo links, Inspect file → `getSignedEvidenceUrl(path)` shown in a
    toast), rubric sliders + number inputs synced both ways with live total/rail,
    feedback box with insertable snippets, Approve / Request revision →
    `adminReviewSubmission({ submissionId, reviewerId, status, rubricScores,
    rubricTotal, rubricMax, feedback })`. Feedback is required; note there is
    **no pass-mark block on challenge approval** in this page (contrast lesson
    assignments below) — the decision is the admin's. Fallback rubric
    (Clarity 5 + Evidence 5) if the challenge has none.
  - **Lesson Assignments tab:** cascading filters (status, course → phase →
    lesson, search, submitted-from/to, Apply/Reset, pagination), queue list
    (version, required/optional, age), detail (prompt snapshot, written response,
    explanation, external links, attached files with on-demand signed download
    links via `getSignedLessonAssignmentFileUrl`, full version history),
    rubric scoring (per-criterion or single overall score; default max 20 from
    the snapshot), feedback with snippets, Approve & Unlock Progression /
    Request Revision → `adminReviewLessonAssignment({ submissionId, status,
    rubricScores, feedback }, client)`.
    **14/20 approval rule:** approval is blocked below
    `ceil(maxScore × 0.7)` — i.e. **14/20** at the default max score of 20 —
    with an explanatory toast; revision requests require ≥10 chars of feedback.
  - **Written Assessments tab:** attempt queue; detail lists only manual question
    types (`isManualQuestionType`: short-answer/long-form/practical) with the
    learner's answer and a marks input per question (0–marks), feedback required,
    Publish Grade → `adminGradeAttempt({ attemptId, reviewerId, manualScores,
    feedback })`.

### 7.3 `src/pages/admin/AdminContentPage.js` (3,293 lines) — `/admin/content`
- **Purpose:** curriculum authoring console ("Course Engine"): courses/modules/
  activities, the lesson editor with assignment authoring, bulk JSON
  import/export with snapshot recovery, and categories/skills. Four tabs
  (`courses` default, `lessons`, `import_export`, `catalog`) plus a
  "Show retired & archived legacy curriculum" toggle that re-scopes every query.
- **Exports:** `renderAdminContentPage({ currentPath, rerender, supabaseClient })`
  only. Internal helpers: assignment-draft builders
  (`createEmptyAssignmentDraft`, `resetAssignmentBuilder`,
  `loadAssignmentIntoBuilder`), `resetImportExportState`, `resetLessonBuilder`,
  `buildAssembledDraftLesson`, `loadLessonIntoBuilder`, `downloadJsonFile`,
  `formatDiffValue`, `buildStarterPackageTemplate`. Extensive module state
  (selection ids, lesson draft, draft videos/resources/questions, assignment
  draft, import/export/recovery state), all session-cleanup reset.
- **Data read on every render:** `listCategories`, `listSkills({ includeDrafts,
  includeArchived/includeRetired per toggle })`, `listAllCourses({ includeDrafts,
  includeArchived })`, `getCourseById` for the selected course (full phases/
  lessons/versions), `validateCourseForPublish(activeCourse)`; conditionally
  `getLessonAssignments(editingLessonId, { includeDrafts })` (lessons tab) and
  `adminListCourseImportHistory({ courseId, limit:25 })` (import tab).
- **Tab 1 — Courses & Modules:** skill filter + course selector; course header
  (meta, status badge, Preview course modal, Publish/Unpublish/Archive via
  `adminSetCourseStatus`); version-snapshot bar (`adminCreateCourseVersion` with
  release notes, latest 3 snapshots listed); publish-readiness panel (errors
  from `validateCourseForPublish`); module cards with reorder up/down
  (`adminReorderPhases`), publish/draft toggle (`adminUpsertPhase`), lesson rows
  with reorder (`adminReorderLessons`), Edit Lesson (jumps to lesson editor),
  Delete (`adminDeleteLesson`), "+ New Lesson" per module, activity titles;
  right rail: create/edit course form (`adminUpsertCourse` — title, slug,
  author, description, audience, thumbnail URL, difficulty, status, weeks/hours,
  schedule, associated competencies M2M checkboxes capped at 30 shown,
  prerequisites/outcomes one-per-line, completion-rule checkboxes), add-module
  form (`adminUpsertPhase`), add-activity form (`adminUpsertActivity`); course
  preview modal rendering any lesson through `renderSimplifiedLessonView` with
  its inline assessment bound.
- **Tab 2 — Lesson Editor:** course/phase/lesson selectors; the 8-section lesson
  form — 1 title/minutes/required, 2 introduction, 3 objectives, 4 main content
  rich-text editor (contenteditable; P/H2/H3, bold/italic, lists, link popover
  with `isSafeContentUrl` check, comparison table + add row/col, code block;
  paste is sanitized via `sanitizeRichTextHtml`; live word count against the
  ~800–1,200 target; preserved image blocks carried through), 5 practical
  application, 6 summary/takeaways, 7 pointer to Assessments for the dedicated
  lesson assessment (20–40 questions, authored in AdminQuizzes — inline
  knowledge-check questions from an existing lesson are preserved through
  `assembleLessonFromEditor` but have no editor UI here), 8 publication status;
  optional YouTube videos (`normalizeVideoEntry` validation: URL/title/duration/
  viewing guide/transcript) and further-reading links (https-checked);
  publish-readiness checklist (`validateLessonPublishReadiness` — publishing is
  blocked with the first error; drafts save regardless); live learner preview
  pane. Save → `adminUpsertLesson`. Below, the **Lesson Assignments panel**
  (only for a saved lesson): list with required/methods/max-points/rubric count,
  create/edit form (title, status, due date, required + require-explanation
  flags, instructions, deliverables, guidance, allow text/files/links with
  min/max text length, max file MB ≤50, max attachments ≤10, MIME category
  presets, rubric criteria rows whose points sum to the max score, default
  10+10=20) validated by `validateLessonAssignmentConfig` →
  `adminUpsertLessonAssignment`; Delete/Archive →
  `adminDeleteOrArchiveLessonAssignment`. Required published assignments gate
  next-lesson progression until approved (see §5.5/§5.6).
- **Tab 3 — Import / Export:** target-course selector; export
  (`adminExportCourseContent` → download JSON package / load into inspector /
  preview JSON; schema version from `CONTENT_PACKAGE_SCHEMA_VERSION`); bulk
  import — starter template, file upload (`.json`, max 5 MB) or paste, **Step 1
  dry-run** (`adminPreviewCourseContentImport`: parse errors, per-item
  new/updated/unchanged with field-level before/after diffs, downloadable error
  report via `buildImportErrorReport`; editing the JSON after preview
  invalidates the plan), **Step 2 commit** (change notes + explicit confirmation
  checkbox naming the counts; `adminCommitCourseContentImport` — atomic, creates
  a `pre_import` backup snapshot first, new lessons stage as Draft, learner
  progress untouched; result summary with import id and snapshot version);
  snapshot recovery list (versions with snapshot data; restore requires inline
  confirmation + optional notes; `adminRestoreCourseSnapshot` backs up current
  state as `pre_restore` first); import/recovery audit history (25 records).
- **Tab 4 — Categories & Skills:** skills directory with category and
  course-state filters (published/draft/no courses); per-skill Edit, + Course
  (jumps to course creation under that skill), publish/draft toggle
  (`adminUpsertSkill`), retire/restore catalogue visibility
  (`adminSetSkillCatalogueActive`); add-category form (`adminUpsertCategory`);
  create/edit skill form (`adminUpsertSkill` — title, category, level, status,
  summary, competency expectations, outcomes).

### 7.4 `src/pages/admin/AdminQuizzesPage.js` (870 lines) — `/admin/quizzes`
- **Purpose:** assessment and question-bank studio ("Assessments & Question
  Bank"): lesson assessments (20–40 questions) and final course assessments
  (50 questions), 20 s/question timer.
- **Exports:** `renderAdminQuizzesPage({ currentPath, rerender, supabaseClient })`.
  Module state: selected quiz/question type/editing question, draft choice
  options + correct index, preview open, create-form course/phase, archived
  toggle.
- **Data read:** `adminListAllQuizzes`, `listSkills({ includeDrafts })`,
  `listAllCourses({ includeDrafts })` (archived per toggle),
  `adminGetQuizQuestions(selectedQuizId)`, `getCourseById` for the active quiz's
  course and the create-form course (phase/lesson pickers). Bank readiness via
  `resolveAssessmentBankReadiness` (configured vs published counts, shortfall,
  policy note).
- **Blocks:** archived-legacy toggle; assessment selector with status/type/
  drawn-vs-published/timer/pass-% meta; bank-readiness alert (cannot publish
  short of published questions) and guideline note; learner preview (randomized
  sample via `selectAttemptQuestions` + `shuffleQuestionOptions`, first 10 shown,
  Reshuffle); question bank list (status/type/marks/difficulty, context, options
  with correct marked, accepted answers, explanation; Edit, Set Draft/Publish,
  Remove); add/edit question form; edit-assessment-settings form; create-assessment
  form.
- **Question authoring:** format select from `QUESTION_TYPES` (manual types
  labelled "Admin review"), status, marks 1–50, difficulty, prompt, scenario/
  case-study context, then format-specific answer config — visual option editor
  for single-choice (2–6 options, radio-marked correct), true/false select,
  fill-blank accepted answers (comma-separated), multiple-select options +
  correct 0-based indices, ordering steps in correct sequence, manual types
  (routed to submission review) — plus required post-submission explanation.
  Save/toggle-status → `adminUpsertQuestion`; Remove → `adminDeleteQuestion`
  (no confirmation prompt).
- **Assessment settings:** title, type (`ASSESSMENT_TYPES`), status, questions
  presented per attempt, max attempts (policy maximum 3), optional pass %
  (checkbox + value, default 70), linked lesson picker (phase derived from the
  lesson; `course_exam` forces phase/lesson null) → `adminUpsertAssessment`
  (shuffle always true, seconds-per-question preserved). Create form: parent
  skill, optional course/phase/lesson, type (question count defaults 50 exam /
  25 knowledge check / 20 other), title, pass %, max attempts; creates as
  **draft** and selects it.

### 7.5 `src/pages/admin/AdminOpportunitiesPage.js` (321 lines) — `/admin/opportunities`
- **Purpose:** employer governance + legacy listings. Header states the core
  rule: organisation verification and first-listing approval are separate
  decisions; verification alone never unlocks direct publishing.
- **Exports:** `renderAdminOpportunitiesPage({ currentPath, rerender })`.
  Internal row builders `orgProfileDetail`, `orgRow`, `listingRow`.
- **Data read:** `adminListOrganisations()`, `adminListOpportunities()`,
  `listSkills()` in parallel.
- **Blocks:** Pending organisation verification queue; Listings awaiting review
  queue; All organisations; All listings + Add legacy admin-managed opportunity
  form (title, organization, type/mode, location, required-skill checkboxes,
  summary, apply URL, compensation, duration, deadline → `adminUpsertOpportunity`,
  published immediately, no organisation attached).
- **Organisation rows:** status + direct-publishing tag, country/contact/member
  and listing counts, website, description, private notes, verified/first-listing
  dates, expandable **full employer profile** (logo, registered name/slug, owner,
  registered/updated dates, country, contact email, website, description,
  verification + direct-publishing state, employer-facing feedback, private
  notes, members with roles/status/joined dates, listings with status/dates) so
  the admin can inspect before verifying; private-notes and employer-feedback
  inputs; actions by status — Verify (pending/rejected), Reject
  (pending/verified, confirm), Suspend (verified, confirm), Restore
  (suspended/rejected) → `adminSetOrganisationVerification(id, action, { notes,
  feedback })`.
- **Listing rows:** status, Sample / Legacy admin-managed / direct-publishing
  tags, organisation + verification status, type/mode, required skills, apply
  destination, employer feedback + internal notes, feedback/internal inputs;
  actions — **Approve & unlock** (pending_review →
  `adminApproveFirstListing(id, feedback)`: publishes and unlocks direct
  publishing), Reject (feedback required in UI →
  `adminRejectListing(id, feedback, internal)`; direct publishing stays locked),
  Suspend (published/pending), Close (not closed), Restore
  (suspended/closed/rejected) → `adminModerateListing`, Delete (confirm,
  "Prefer Close") → `adminDeleteOpportunity`.
- **Key logic:** pending orgs/listings render twice (queue + all), so feedback
  inputs are read scoped to the clicked row (`inputValue` via
  `closest('.divider-row')`) — a root-wide lookup would read the first copy and
  drop feedback typed into the second.

### 7.6 `src/pages/admin/AdminGovernancePage.js` (387 lines) — `/admin/governance`
- **Purpose:** account governance, audit history, and the admin's own MFA
  settings.
- **Exports:** `renderAdminGovernancePage({ currentPath, session, rerender })`;
  internal `formatAuditDiff`. Module state: tab, status filter, search, audit
  table filter, reason note, inspected user.
- **Data read:** `adminListUsers()`, `adminListAuditLogs({ limit: 120 })`.
- **Blocks:** Accounts/Audit Logs tabs; KPI strip (registered accounts with
  admin/learner split, suspended count, audit events); `AdminMfaSettings`
  panel (enrol/manage TOTP — same component used by the AAL2 enrolment gate);
  Accounts tab — search (name/email), status filter, optional audit reason note,
  inspect-user detail panel (name, email, status, role, user id, joined), user
  rows with Suspend/Reactivate; Audit tab — target-table filter and immutable
  log rows (action, table, target id, actor role/id, before/after diffs).
- **Actions / logic:** suspend/reactivate → `adminSetAccountStatus({
  targetUserId, newStatus, reason, actorId })` (reason note cleared after use);
  the current session and other admin accounts are locked in the UI
  ("Current session (protected)" / "Admin role (service-role managed)") — no
  role editing here. Search/filter/tab changes rerender silently (search
  rerenders on every keystroke). Audit rows are read-only ("cannot be modified
  or deleted via authenticated sessions").

## 8. Cross-cutting logic index

- **Enrolment + progression gating:** course pages require enrolment except
  CourseDetails; paused enrolment locks content; required lesson assignments
  must be admin-approved (≥14/20 at default max) to complete a lesson and unlock
  the next; gated rows are absent and shown as counts only (SEC-03). Verified
  skill status requires all published courses complete with approved practical
  work.
- **Attempts:** quizzes cap at `maxAttempts` (policy max 3 in admin UI);
  challenge/assignment attempts are capped with admin unlock requests
  (`attemptUnlockRepository`) decided in AdminSubmissions; turnaround target
  2 business days / max 5 (`reviewPolicy`).
- **Employer flow:** register (pending, owner) → admin verifies organisation →
  first listing submitted → admin approves (publishes + unlocks direct
  publishing) or rejects with feedback (stays locked) → direct publish
  thereafter; suspension hides/blocks, closing preserves history; external
  apply URLs only, no applicant tracking.
- **Auth hardening:** Turnstile captcha on login/signup/forgot/resend,
  confirm-email with resend + cooldown, Google OAuth via `/auth/callback`,
  recovery-state-aware reset page, admin AAL2 MFA gate + enrolment, session
  race/clock-skew handling in the shell.
- **Greeting:** device-timezone, synchronous, live-updating
  (`buildUserGreeting`/`bindLiveGreeting`) on learner dashboard and admin
  overview.
- **Shortlist:** saved opportunities are localStorage-only, keyed per user.

## 9. Dead / unused exports and other findings

Checked every exported function in `src/pages/**` against the rest of `src/` and
`tests/`:

- **No dead page exports.** All 34 exported functions are used: 30 distinct route
  renderers are wired in `app.js` `ROUTES` (32 patterns; Quiz/Challenge each serve
  two); `renderCourseDetailsPage` /
  `renderSkillDetailPage` are additionally reused by `RoadmapPage`;
  `getSavedOpportunityIds` / `toggleSavedOpportunity` are reused by Dashboard and
  OpportunityDetail.
- **Test-only exports:** `organisationStatusMessage` and `listingStatusMessage`
  (EmployerPages) are referenced outside their file only by
  `tests/employer-frontend.test.mjs`; internally they are used throughout the
  employer pages, so they are not dead — just exported for testability.
- **No unused imports or unused top-level functions** were found in the page
  files by static scan.
- Notable observations (not defects per se):
  - `AdminSubmissionsPage`: challenge approval has no pass-mark floor, unlike
    lesson assignments (14/20 rule). Feedback is required for both.
  - `EmployerPages` listings page shows "Submit for review" for verified orgs
    even after direct publishing is unlocked (draft/rejected), while the
    create/edit form only offers submit-for-review before unlock — the list-page
    path presumably relies on repository transition rules.
  - `AdminContentPage`: inline lesson knowledge-check questions are preserved on
    save but have no editing UI (section 7 directs admins to AdminQuizzes);
    associated-competency checkboxes in the course form are capped at 30 shown.
  - `AdminGovernancePage`: user search rerenders the whole page on each
    keystroke.
  - `AdminSubmissionsPage`: challenge/written queue load failures fail the whole
    page render, while assignment/unlock/course-filter failures degrade to a
    banner.
  - `ChallengePage` and several employer/admin pages call repositories without
    the injected `supabaseClient` (default client), unlike pages that thread it
    through — relevant when testing with a mock client.
  - `QuizPage` result review depends on the in-memory `lastResultByQuiz` cache;
    a full page reload after submitting shows attempt history but not the
    per-question result view.
