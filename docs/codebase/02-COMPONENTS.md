# Kord Codebase — 02 · Components, App Shell & Styles

Scope read for this document (16 files, 7,111 lines): all 10 `src/components/*.js`,
`src/app/app.js`, `src/app/router.js`, `src/main.js`, `src/dashboard/dashboardData.js`,
`src/styles/globals.css`, `src/styles/tokens.css`. No env/secret files were read.
"Where used" was checked by grepping imports/references across `src/` (and `tests/`
for the dead-code section).

## Architecture pattern (applies everywhere)

- **Vanilla JS, no framework.** Components are plain functions returning HTML
  **strings** (`renderX(...) -> string`), interpolated into `innerHTML` by the caller.
  There is no virtual DOM, JSX, or component lifecycle.
- **Render/bind split.** Interactive components pair a `render*` function with a
  `bind*(root, handlers)` function that query-selects inside the rendered markup and
  attaches listeners. Pure presentational components have no bind step; their
  interactive hooks are `data-*` attributes the *page* binds (e.g. `data-save-opp`,
  `data-retry`, `data-sign-out`, `data-theme-toggle`).
- **SPA links** are `<a href data-link>`; `app.js` intercepts clicks document-wide.
- **Escaping:** user/content strings go through `escapeHtml` (`lib/formatters.js`);
  URLs additionally through `safeHref` where they come from data. Rich lesson HTML is
  produced by `lib/richTextLesson.js` helpers, not by components directly.
- **Types** are JSDoc annotations referencing `src/types/kord.d.ts`.
- **Styling** is global CSS classes from `globals.css` + a lot of inline `style="…"`
  (182 occurrences across components + `app.js`). No CSS modules/scoped styles.
- **Dependency injection for tests:** several bind/open functions accept an optional
  `auth`/repository adapter and fall back to the real repository import
  (`AdminMfaSettings`, `ForgotPasswordModal`, `app.js`, `dashboardData.js`).

---

## `src/main.js` (24 lines) — entry point

- Imports `tokens.css` then `globals.css` (order matters: tokens first), then
  `mountApp` from `app/app.js`.
- Installs one global capture-phase `error` listener (SEC-09): if an
  `<img data-img-fallback>` fails to load, hide it and show its next sibling as
  `display:flex` (the fallback block). Replaces inline `onerror`, which the CSP blocks.
  Error events don't bubble, hence capture phase.
- Mounts into `#root` if present. No exports, no state.
- Used by: `index.html` (the Vite entry). This is the only place CSS is imported.

## `src/app/router.js` (52 lines) — route matching

- Internal `safeDecodeSegment(segment)`: `decodeURIComponent` in try/catch, returns
  `null` on malformed percent-encoding so a bad URL 404s instead of throwing.
- **Export `matchRoute(routes, pathname)`** — `routes: RouteDefinition[]`
  (`{pattern, access, render}`), `pathname: string`. Strips trailing slashes
  (except root), splits both sides on `/`, requires equal segment counts, captures
  `:param` segments (decoded). Returns `{route, params, path}` for the first match,
  else `null`. First-match-wins, so route order in `app.js` is significant.
- No state, no DOM. Used only by `app.js` (initial render, auth-change handling).

## `src/app/app.js` (1,049 lines) — app shell, routing, auth gate

The single orchestrator. Defines the route table and `mountApp`; everything else is
closure-private.

### Route table (`ROUTES`, 32 routes)
Each entry: `{pattern, access, render}` where `access` is one of
`public | auth_page | recovery | oauth_callback | learner | admin | employer`.

| Group | Patterns |
|---|---|
| Public/auth (6) | `/`, `/login`, `/signup`, `/forgot-password`, `/reset-password` (recovery), `/auth/callback` (oauth_callback) |
| Learner (14) | `/explore`, `/skills/:slug`, `/courses/:slug`, `/courses/:slug/phases/:phaseId`, `…/lessons/:lessonId`, `/courses/:slug/assessments/:assessmentId`, `/courses/:slug/challenges/:challengeId`, `/opportunities`, `/opportunities/:id`, `/dashboard`, `/skills`, `/roadmap/:slug`, `/quiz/:quizId`, `/challenge/:challengeId` |
| Admin (6) | `/admin`, `/admin/submissions`, `/admin/content`, `/admin/quizzes`, `/admin/opportunities`, `/admin/governance` |
| Employer (6) | `/employer`, `/employer/register`, `/employer/organisation`, `/employer/opportunities`, `/employer/opportunities/new`, `/employer/opportunities/:id/edit` |

Page renderers are statically imported from `pages/public|learner|admin|employer`
(no code-splitting/lazy routes). Employer = authenticated non-admin; organisation
membership itself is DB-enforced.

### Export `mountApp(rootEl, options = {})`
- Params: `rootEl: HTMLElement`; `options.auth` (AuthService, defaults to
  `lib/repositories/authRepository.js`), `options.configError` (defaults to
  `supabaseConfigError`), `options.supabaseClient` (passed through to pages).
- Returns `{ready, navigate, verifyActiveSession, renderCurrentRoute, destroy}` —
  `ready` is the initial render promise; `destroy()` unsubscribes auth + removes all
  global listeners (mainly for tests).
- Used by `main.js` only.

### Internal state (closure)
`renderSeq` (stale-render guard), `destroyed`, `localSignOutInProgress`,
`lastKnownAuth {initialized,userId,role}`, `currentUser`, `lastKnownSession`,
`verifyInFlight` + `verifyDebounceTimer` (coalesced session re-verification),
`lastConnectionToastAt` (30s toast throttle), `clockSkewToastShown` (once-only).

### Key internal blocks
- `navigate(path)` — closes modal, `history.pushState`, smooth-scrolls top, re-renders
  with `animateRoute`. Passed to pages as `ctx.navigate`.
- `resolveSessionWithRetry()` — session check that distinguishes
  `authenticated | signed_out | error`; one retry after 600ms on error. A failed
  check is **never** treated as sign-out (SEC-14 false sign-out fix).
- `confirmSessionEnded()` — waits 700ms and re-verifies before believing a null
  session (post-sign-in races / refresh rotation); on `error` keeps last session.
- `handleAuthChange({event, session, crossTab})` — reacts to auth subscription:
  `PASSWORD_RECOVERY` (redirect to `/reset-password`, but does **not** re-render if
  the reset form is already on screen, to avoid wiping typed passwords);
  session-ended, account-changed, and role-changed transitions (each: close modal,
  `runSessionCleanup()`, clear root, toast, redirect to role home);
  cross-tab sign-in from an auth/public page.
- `verifyActiveSession()` / `scheduleVerifyActiveSession()` — debounced (250ms),
  coalesced re-check on window `focus` and `visibilitychange`→visible.
- `renderAdminMfaChallengeIfNeeded(session, pathname)` — SEC-06 AAL2 UI gate for
  admin routes: aal2 → pass; verified factor but aal1 → "Verify it's you" code form
  (`#admin-mfa-challenge-code`, Enter submits, error in `role="alert"` region);
  explicit aal1/aal1 (no factor) → enrol-first screen embedding
  `AdminMfaSettings` + Continue/Sign-out buttons. Mock/unavailable MFA APIs pass
  through. Returns `true` if it rendered a gate screen.
- `renderCurrentRoute({silent, animateRoute})` — the core render pipeline:
  1. Supabase config-error screen (unless a test `auth` was injected).
  2. `matchRoute`; resolve session via recovery/OAuth resolvers or the retrying
     session check; on check failure fall back to `lastKnownSession`.
  3. Reconcile with `lastKnownAuth` (ended/changed account handling as above).
  4. Sync theme preference (`lib/theme.js`, persisting via `auth.saveThemePreference`).
  5. Access gates: signed-in user on auth page → role home (or reset page in
     recovery mode); admin on `/` → `/admin`; guest on learner/admin/employer →
     toast + `/login`; learner on admin route → "Administrator access required"
     error state; admin MFA gate; admin on learner/employer route → "workspace
     isolation" error state. Unmatched path + no session → `/login`; unmatched +
     session → 404 error state with role-appropriate home link.
  6. Loading state (only if root is empty and not `silent`), then
     `await route.render(ctx)` where ctx =
     `{params, session, auth, recoveryState, oauthCallbackState, signOut, currentPath, navigate, rerender, supabaseClient}`.
     Pages return `{html, bind(root)}`. HTML is wrapped in `.view-enter` when
     animating, then in `renderAppLayout`, injected, `bindShellEvents()` runs, then
     `view.bind(rootEl)`.
  7. `/reset-password` defence-in-depth: typed password values + focus/selection are
     carried across a re-render.
  8. Render exceptions → error state with `data-retry` button wired to re-render.
  - Every await is followed by a `seq !== renderSeq || destroyed` staleness check.
- `performSignOut({redirectTo='/login', toastMessage='Signed out.'})` — close modal,
  clear root, session cleanup, `auth.signOut()`, toast, replaceState, re-render.
  Passed to pages as `ctx.signOut`.
- `bindShellEvents()` — after every shell render: apply theme; `[data-sign-out]`
  click; `[data-theme-toggle]` click (toggle + persist); profile popover toggle
  (`aria-expanded` synced). Note: re-binding is safe because `innerHTML` replacement
  discards old nodes.
- Global listeners: document `click` (close profile popover on outside click;
  intercept `a[data-link]` inside root/modal, ignoring modifier-key clicks and
  external hrefs, closing modal if `data-modal-close`), document `keydown`
  (Escape closes popover), `popstate` (close modal + re-render), `focus` /
  `visibilitychange` (session re-verify), auth-change subscription.
- Clock-skew toast: if detected skew > 120s, once-only toast telling the user to
  sync their device clock (the 2026-12-23 session-ending root cause).

### Accessibility notes
Error/loading states come from `Common.js` (live regions there); MFA code input has
a real `<label>`, `inputmode="numeric"`, `autocomplete="one-time-code"`, autofocus,
and `role="alert"` errors. Route changes do not move focus or announce the new page
(no focus management on navigation).

---

## Components

### `src/components/AppLayout.js` (169 lines) — outer shell chrome
- **Export `renderAppLayout({session, currentPath, contentHtml})`** → full shell HTML:
  header (brand, nav, theme toggle, profile popover, sign-out / Get started),
  `<main id="main-content">` wrapping `contentHtml`, footer, mobile bottom nav.
- Actor-separated nav: **admin** → no header/mobile nav at all (admin pages render
  `AdminLayout` tabs; avoids duplicate nav); **learner** → Explore / My Skills /
  Opportunities / Dashboard; **guest** → Home / Sign in. Brand link destination is
  role-dependent (`/admin`, `/dashboard`, `/`). Footer carries the discreet
  "For employers" link (hidden for admins); employer portal is deliberately absent
  from learner nav. Mobile nav = first 5 nav items with icons, only when signed in.
- Profile popover: name (`fullName || firstName || 'Account'`), email, role label.
  Pure render — all events (`data-theme-toggle`, `data-profile-toggle`,
  `data-sign-out`, `data-link`) are bound by `app.js`.
- No internal state. Used only by `app.js` (every screen, including gates/errors).
- A11y: `aria-label` on both navs; theme toggle `aria-label` + `aria-pressed`
  (rendered `false`; theme lib owns syncing); profile button `aria-haspopup`,
  `aria-expanded`, `aria-controls`, `.sr-only` text; decorative icons
  `aria-hidden`. Gaps: active nav link has only `.is-active` styling, no
  `aria-current="page"`; popover is `role="region"`, not a menu (fine as it's
  read-only).

### `src/components/AdminLayout.js` (34 lines) — admin tab bar
- **Export `renderAdminLayout({currentPath, innerHtml})`** → admin subnav + page HTML.
  Six tabs: Overview (exact match), Review Submissions, Content & Roadmaps,
  Quiz Questions, Opportunities, Governance & Audit; active = exact or path-prefix.
  Right side: "Administrator console" status tag.
- No state/events (links are `data-link`). Used by all 6 admin pages.
- A11y: `<nav aria-label="Admin navigation">`; gap: no `aria-current` on active tab.

### `src/components/Common.js` (372 lines) — shared presentational primitives
Eight exports, all pure string renderers, no state, no listeners (hooks are
`data-*` attributes for pages):

| Export | Params | Renders / notes |
|---|---|---|
| `renderProgressRail({label='Progress', value=0, max=100, detail='', id=''})` | object | Label + detail/% header, track/fill; pct clamped 0–100, `max<=0`→100. `data-rail-*` hooks let pages update it in place. |
| `renderStatusBadge(status)` | string | Maps 35 status keys → `{cls, icon, text}` (green/amber/red/blue/neutral); unknown status falls back to neutral badge showing the raw string. |
| `renderSkillCard(skill, {index, completedCoursesCount, totalCoursesCount, averageCoursePct, userLevel, matchedCourseTitles}={})` | Skill + opts | Cover (`lib/skillCovers`), category/level/course-count meta, summary (2-line clamp), optional matching-course line, progress rail or "no courses yet" note, badges, link to `/skills/:slug`. Verified level forces 100%. Staggered `view-enter` delay capped at index 6. |
| `renderCourseCard(course, {progress, enrollment, index}={})` | Course + opts | Thumbnail (`lib/courseThumbnails`), skill/category, difficulty, duration, phase/lesson counts, author/version, optional progress rail, status badge, link to `/courses/:slug`. Uses counts-only totals (SEC-03 gated lessons); "Lessons unlock on enrolment" instead of claiming 0. **Unused — see Dead code.** |
| `renderOpportunityCard(opp, {showDetailsButton=true, isSaved=false}={})` | Opportunity + opts | Org/type/work-mode meta, title link + Sample badge, match % + tier, match-strength rail, matched/missing skills, location, Save toggle (`data-save-opp`, `aria-pressed`), optional "View role & match" link. |
| `renderEmptyState({title, message, actionHtml=''})` | object | `.state-box` with heading/message + raw `actionHtml` slot (caller-trusted HTML). |
| `renderErrorState({title='Unable to load view', message, retryAction=false})` | object | Red `.state-box`, alert icon; optional `data-retry` button (page/app binds it). |
| `renderLoadingState(label='Loading workspace…')` | string | `.state-box` with `role="status" aria-live="polite"`. |

- Where used: `renderStatusBadge` is the most reused component in the app
  (17 other files: admin, learner, employer pages + 3 components);
  `renderProgressRail` 9 files; `renderEmptyState` 8; `renderErrorState` 7
  (incl. `app.js`, `lib/courseNavigation.js`); `renderOpportunityCard` Dashboard +
  Opportunities; `renderSkillCard` Explore only; `renderLoadingState` `app.js` only.
- A11y: progress rail has `role="progressbar"` + `aria-valuenow/min/max`, but the
  visible label is **not** programmatically associated (no `aria-label`/
  `aria-labelledby` on the track); status badges pair colour with icon + text
  (not colour-only); meta separators `aria-hidden`; Save is a real toggle button.

### `src/components/Modal.js` (74 lines) — singleton modal
- Module state: `activeBackdrop`, `activeCleanup` — only one modal at a time.
- **Export `openModal({title, bodyHtml, onMount, onClose})`** — closes any open
  modal, builds `.modal-backdrop > .modal-panel[role=dialog][aria-modal=true]`
  (header with escaped title + close button, `.modal-body` with raw `bodyHtml`),
  appends to `document.body`, calls `onMount(bodyEl, closeModal)`.
- **Export `closeModal()`** — runs cleanup (removes Escape listener, calls
  `onClose`), removes backdrop. Idempotent.
- Events: backdrop click (self or any `[data-modal-close]` descendant) closes;
  Escape closes.
- Used by: `ForgotPasswordModal` (open), `app.js` (close on navigate/auth change/
  popstate/sign-out). No other modal consumers — admin previews etc. don't use it.
- A11y: dialog role + `aria-labelledby` + labelled close button. Gaps: **no focus
  trap, no initial focus, no focus restore** on close; `.modal-body` class has no
  CSS rule (structural only).

### `src/components/Toast.js` (47 lines) — toast notifications
- Module state: lazily-created singleton `.toast-stack` container on `document.body`.
- **Export `showToast(message, variant='info', duration=3800)`** —
  `variant: 'info'|'success'|'error'`; escaped message, dismiss button, auto-remove
  after `duration` ms (`duration<=0` = sticky). Stacking, no queue limit.
- Used by 22 other files (app, 3 components, `lib/courseNavigation`, most pages) —
  the app's universal feedback channel.
- A11y: container `aria-live="polite"`, each toast `role="alert"` for errors /
  `role="status"` otherwise, labelled dismiss button. (Auto-dismiss can still cut
  off screen-reader announcement for long messages.)

### `src/components/ForgotPasswordModal.js` (256 lines) — password-reset modal
- Exports:
  - `renderForgotPasswordFormBody(initialEmail='')` — intro copy + form
    (`#forgot-password-modal-form`, email field, Turnstile field
    `lib/turnstile.js`, form-error region, Cancel/Send buttons).
  - `renderForgotPasswordSuccessBody({email, note=''})` — "Check your email"
    success panel + Try-a-different-email / Done buttons.
  - `openForgotPasswordModal({initialEmail='', auth=null, onSuccess=null, onClose=null}={})`
    — opens via `Modal.openModal`; `auth.recoverPassword|requestPasswordReset`
    adapter override for tests, else repository `recoverPassword`.
- Internal: `setInputInvalidState` (toggles `.is-invalid` + `aria-invalid`, with a
  className fallback for test doubles); `mountForm(bodyEl, seedEmail)` re-renders
  the form into the modal body (so "try another" can remount), binds Turnstile to
  the submit button, autofocuses email.
- State: per-mount `submitting` flag + captcha handle. Submit flow: validate
  (`validateForgotPasswordForm`) → inline field error + refocus; else disable
  inputs, lock captcha binder (`dataset.captchaIdle`), call recover with captcha
  token → success toast + swap body to success panel, focus Done, fire
  `onSuccess({email, result})`; failure → form-level error, re-enable, refocus.
  Typing clears errors. Captcha destroyed on success, reset if form still present.
- Used by `pages/public/AuthPages.js` only. The two `render*Body` exports have no
  external caller (internal + testability).
- A11y: real label, `aria-describedby` to `role="alert"` error, `aria-invalid`,
  success panel `role="status" aria-live="polite"`, focus moved on open/success/error.

### `src/components/AdminMfaSettings.js` (258 lines) — admin TOTP enrolment
- Exports:
  - `renderAdminMfaSettingsHtml()` — card shell (`#admin-mfa-settings`,
    `#admin-mfa-body` placeholder "Loading MFA factors…") + AAL2 explanation copy.
  - `bindAdminMfaSettings(root, {auth=null}={})` — no-ops if body element absent;
    `auth` adapter overrides (`mfaListFactors/mfaEnrollTotp/mfaChallengeAndVerify/
    mfaUnenroll`) else repository functions. Immediately `refresh()`es.
- State (closure): `pendingEnrollment {factorId, qrCode, secret} | null`, `busy`
  re-entrancy guard.
- Blocks: `renderError` (alert + Retry), `renderFactors` — factor rows with
  Remove buttons; verified/unverified guidance copy; pending-enrolment panel with
  QR `<img>` (Supabase SVG as encoded `data:` URI, never raw SVG injection),
  manual secret, 6-digit code input, Verify/Cancel; else Enrol button.
- Events: enrol → `enrollTotp({friendlyName:'Kord admin'})` → re-render with QR;
  verify → `challengeAndVerify` → toast + refresh (error inline, `role="alert"`);
  cancel → best-effort unenroll of the unverified factor; remove → `window.confirm`
  (stronger wording when it's the only verified factor) → unenroll → toast + refresh.
- Used by Admin Governance page and by `app.js` enrol-first gate.
- A11y: section `aria-label`, labelled code input (`autocomplete="one-time-code"`,
  `inputmode="numeric"`), QR `alt` text, alert regions. Note: TOTP secret is shown
  in plain text by design (manual entry); removal relies on native `confirm()`.

### `src/components/CourseOutlineDrawer.js` (229 lines) — breadcrumbs + outline drawer
- Exports:
  - `renderCourseBreadcrumbs({items=[], showOutlineToggle=true})` — items
    `{label, href?}`; last/href-less item is current-page text, others `data-link`
    anchors, `/` separators; optional "Course outline" toggle button
    (`#open-course-outline-btn`, `aria-expanded`, `aria-controls`).
  - `renderCourseOutlineDrawer({course, orderedPhases=[], phaseProgressById={},
    progressByLesson=new Map(), assessments=[], challenges=[], activePhaseId=null,
    activeLessonId=null, courseProgress=null, lessonLockById={}})` — hidden backdrop
    + `<aside role="dialog" aria-modal="true">`: header (course title, close btn),
    course progress rail + Course Details link, per-phase groups (phase link,
    completed badge or `x/y` count, lesson links numbered `phase.lesson` with
    Locked/Done/Reading/`{estMinutes}m` state), counts-only locked-lesson
    placeholder rows (SEC-03: never locked titles), Assessments & Capstone group
    with locked-remainder placeholder.
  - `bindCourseOutlineDrawer(root)` — open/close via toggle, close button, backdrop
    self-click, Escape; syncs `aria-expanded`; focuses close button on open,
    returns focus to toggle on Escape; any drawer `data-link` click closes it;
    document keydown listener self-removes once backdrop leaves the DOM.
- No module state (open state = `hidden` attribute). Used by 5 learner pages:
  CourseDetails, CoursePhase, CourseLesson, Quiz, Challenge.
- A11y: breadcrumb `nav aria-label`, separators hidden, dialog labelling, focus
  in/out on open/Escape. Gaps: `aria-modal` but no focus trap; locked lesson links
  keep a real `href` with only `aria-disabled="true"` (still focusable/clickable —
  the lock is enforced by the destination page, not the link); close button is a
  literal "✕" character (has `aria-label`, so fine).

### `src/components/LessonReader.js` (399 lines) — 8-section editorial lesson view
- Exports:
  - `renderLessonReaderHtml({lesson, courseTitle='', phasePosition=1, phaseTitle='',
    lessonNumber=1, totalLessonsInPhase=1, completed=false, notes='', lessonQuiz=null,
    quizAttempts=[], latestQuizResult=null, prevLesson=null, nextLesson=null,
    phaseUrl='#', courseUrl='#', previewMode=false})` → `<article>` with 8 sections:
    1 header/context meta (course, phase, lesson x of y, minutes, required/optional,
    draft badge in preview) + title; 2 introduction; 3 learning objectives;
    4 main lecture (`splitLessonSections` + `renderEditorialLectureHtml`);
    5 practical application; 6 summary/takeaways + collapsible supplementary
    videos (`renderVideoPlayerHtml`, open by default in preview) and references
    (`safeHref`-gated external links); 7 lesson-assessment CTA (only for a
    published DB quiz with questions: question count, computed timer, pass %,
    attempts left, best/latest result badge + score, Begin/Review link to
    `{courseUrl}/assessments/{id}`; hint text instead in preview); 8 completion
    status + criteria, mark complete/incomplete button (`#toggle-lesson-complete`),
    study-notes `<details>` with word count, prev/next + phase/course nav.
    `previewMode` hides completion button, notes, and nav (admin preview intent).
  - `bindLessonReader(root, {onSaveNotes, onToggleComplete, onError}={})` — video
    fallback help toggles (`[data-video-fallback-toggle]`); notes autosave
    (300ms debounce, word-count/save-status text, `onError` on failure);
    completion toggle (disables while pending, re-enables + `onError` on failure).
- No module state (save timer is closure-local).
- **Where used: nowhere in `src/`.** Only `tests/lesson-and-admin-redesign.test.mjs`
  imports `renderLessonReaderHtml`; `bindLessonReader` has no caller at all. The
  live lesson page and admin preview render their own markup (`.lesson-reader-shell`
  / `.lesson-article-*` classes in globals.css). See Dead code.
- A11y: each section `aria-label`led, result `aria-live="polite"`, native
  `<details>/<summary>` disclosures. Gaps: notes `<textarea>` has no `<label>`
  (summary text only); save-status is not a live region.

### `src/components/LessonAssignmentWorkspace.js` (944 lines) — assignment submission UI
Largest component. Renders and binds every published assignment on a lesson page.

- Module state: `workspaceStateByAssignment: Map<assignmentId, {responseText,
  externalLinks, explanation, revisionOpen, confirmSubmitOpen, busy,
  signedUrlByFileId, errorMsg}>` — transient per-assignment UI state that survives
  page re-renders; cleared via `registerSessionCleanup` on auth session change,
  and per-assignment on successful submit. `getUiState` seeds from the draft (or
  latest needs-revision submission) on first sight.
- Internal helpers: `formatFileConstraintsHint` (max count/size/extensions),
  `renderRubricAndFeedback(sub, rubric, signedUrlByFileId)` (status, version,
  reviewed date, score, reviewer feedback, per-criterion rubric breakdown —
  preferring the submission's assignment snapshot rubric — immutable attachment
  chips with signed-download/Get-link), `isNeedsRevisionExhausted`.
- **Export `renderLessonAssignmentWorkspace({assignments=[], submissions=[],
  enrollment=null, attemptStatuses={}})`** — filters to published, sorts by
  position, returns `''` if none. Per assignment card (`data-la-card`): meta line
  (number, required/optional/grandfathered, max score, attempts label from
  `lib/reviewPolicy.attemptSummary`, due date), title, status badge; instructions,
  expected deliverables, guidance, collapsible rubric preview; then state blocks:
  submitted-and-locked view (read-only text/links/files), approved review box,
  needs-revision review box + (Start Revision button | exhausted-attempts unlock
  request form with note textarea | "unlock requested" note); editor form when
  editable (`allowText` textarea with char counter min/max, `allowLinks` link list
  + add-link input, `allowFiles` draft file chips + multi file input disabled at
  cap, `requireExplanation` note textarea, inline `role="alert"` error,
  Save draft / Review & Submit → confirm box); collapsible version history
  (all non-draft versions with text, note, links, files, feedback).
  Header copy states the policy: admin review, approval unlocks next lesson,
  turnaround text, 3 attempts.
- **Export `bindLessonAssignmentWorkspace(root, {assignments=[], submissions=[],
  userId, supabaseClient, rerender})`** — binds by `data-la-*` hooks:
  text/explanation input (update state + char counter, no re-render);
  add-link (requires `http(s)://`, else error toast) / remove-link;
  start-revision (seeds editor from latest version); file input change (sequential
  `uploadLessonAssignmentFile` per file); remove draft file; get signed file URL
  (caches in state, re-renders to swap button→download link); save draft;
  request attempt unlock (`requestAttemptUnlock('lesson_assignment', …)`, full
  rerender); review-submit (client validation via
  `validateLessonAssignmentSubmission`, first error → inline + toast, else open
  confirm); cancel/confirm submit (`submitLessonAssignment`, clears state,
  success toast). Pattern: mutate state → repository call → toast →
  `rerender({silent:true})`; `busy` flags disable submit buttons.
- Used only by `pages/learner/CourseLessonPage.js` (render + bind).
- A11y: section `aria-label`, every field has a `<label for>`, inline error
  `role="alert"`, native details/summary for rubric + history. Gaps: file input
  has no `accept` attribute (constraints are text + server/repo validation);
  confirm-submit is an inline box, not a dialog (no focus move); busy state isn't
  announced beyond button text/disabled.

---

## `src/dashboard/dashboardData.js` (136 lines) — dashboard data shaping

Not a component: data layer for the learner dashboard.

- Internal `startOfIsoWeek(date)` — Monday 00:00 local of that week.
- **Export `buildTimeSeries(completedEntries=[])`** — entries `{completedAt, minutes}`;
  returns `{weeklyMinutes, hourlyDistribution}`: last 9 ISO weeks (key = week-start
  ISO date, label like "5 Jan", minutes summed) and six 3-hour buckets 06–09 …
  21–24 (entries at 00:00–05:59 fall in no bucket). Invalid/missing dates skipped.
- **Export `normalizeDashboardPayload(data={}, recommendations=[])`** — coerces the
  `get_dashboard` RPC payload into `DashboardData`: `learning` (active/paused/
  completed courses, legacy `*Roadmaps` aliases both read and re-emitted,
  completed lessons/activities, minutes), `understanding` (passed quizzes,
  attempts, average score), `demonstrating` (approved/pending/needs-revision/total
  submissions), enrolled/archived courses, skill levels (+archived), weekly/hourly
  series (falls back to empty `buildTimeSeries([])` defaults), recommendations.
  All numbers `Number(... ?? 0)`, arrays guarded.
- **Export `getDashboardData(userId, {supabaseClient=supabase}={})`** — parallel:
  `client.rpc('get_dashboard')` + `listRankedOpportunities(userId, client)`;
  throws on RPC error; returns normalized payload with top-3 recommendations.
- No state/events. Used by `pages/learner/DashboardPage.js` (`getDashboardData`
  only; the other two exports are internal-only — exported for testability).
- Note: week keys use `toISOString()` (UTC) on a local-midnight date, so in
  UTC+ timezones the key can be the previous day — consistent within the function
  since entries use the same derivation, but keys are not literally Mondays there.

---

## Styles

### `src/styles/tokens.css` (160 lines) — design tokens
69 unique custom properties, 120 declarations: a light `:root` block and a dark
override block (`:root[data-theme='dark'], :root.dark`) that redefines colours and
shadows only (type/radius/layout/motion are theme-invariant).

| Group | Tokens (light values) |
|---|---|
| Surfaces/ink | `--color-bg #f8fafc`, `--color-surface(-subtle/-elevated)`, `--color-ink`, `--color-navy(-900/-800)` |
| Text | `--color-text`, `-secondary`, `-muted`, `-inverse` |
| Accent | `--color-blue #1d4ed8`, `-hover`, `-soft`, `-tint`, `-border`, `--color-focus-ring` |
| Borders | `--color-border`, `-strong`, `-hover` (hairline slate) |
| Semantic status | green/amber/red each with `-bg` and `-border` (comment: always paired with text labels) |
| Media/code/hero/track | `--color-track-bg`, chart muted(+hover), code bg/text/border, hero bg/border/surface(+border)/kicker/muted/positive, `--color-media-bg`, `--color-backdrop`, toast bg/border/text |
| Typography | `--font-display` Plus Jakarta Sans, `--font-sans` DM Sans, `--font-mono` IBM Plex Mono (all with system fallbacks; font loading itself is outside this file) |
| Type scale | `--text-display/section/page` (clamp-fluid), `--text-card 1.125rem`, `--text-body .9375rem`, `--text-sm`, `--text-xs` |
| Radii/shadow | `--radius-sm/md/lg` 8/10/12px; `--shadow-card`, `-card-hover`, `-modal` (single-level soft elevation) |
| Layout | `--container-max 1180px`, `--header-height 64px`, `--mobile-nav-height 62px` |
| Motion | `--ease-out cubic-bezier(.16,1,.3,1)`, `--duration-fast 160ms` |

Dark theme: deep-slate surfaces (`--color-bg #0b1120`), brighter blue `#3b82f6`,
translucent status backgrounds, deeper shadows; hero/code/toast tokens adjusted so
components need no theme-specific rules (the one exception is the theme-toggle
sun/moon icon swap in globals.css).

### `src/styles/globals.css` (2,908 lines) — all component/page CSS
286 unique class names, 6 keyframe animations, 7 media queries, only 2
`!important`s. Organised in commented sections (line ranges approximate):

| Lines | Section |
|---|---|
| 1–86 | Reset/base: border-box, body type/colour from tokens, headings, links, `:focus-visible` outline, utilities (`.tabular-nums`, `.mono-num`, `.line-clamp-2`, `.sr-only`) |
| 87–139 | Motion: `viewEnter`, `modalIn`, `popIn`, `barRise` keyframes; `.view-enter`, `.pop-in` |
| 140–158 | Shell: `.container`, `.app-shell`, `.app-main` |
| 159–239 | Header: `.site-header` (sticky 3-zone), `.brand-*`, `.header-nav`, `.nav-link(.is-active)`, `.header-actions` |
| 240–279 | Mobile bottom nav (`.mobile-bottom-nav`, `.mobile-nav-item`) |
| 280–331 | Admin subnav/tabs |
| 332–424 | Buttons: `.btn` + `-sm/-lg`, `-primary/-navy/-secondary/-ghost/-danger`, disabled/hover/active |
| 425–544 | Cards: `.card(-interactive/-workspace/-navy)`, `.skill-card` + cover frame/fallback, hero `.stage-btn` switcher |
| 545–635 | Page headers, `.lab-split/-grid-2/-grid-3`, KPI strip/boxes |
| 636–725 | `.meta-line/-sep`, `.status-tag` + 5 variants, `.progress-rail-*` |
| 726–920 | Forms: `.form-stack`, `.field(-label/-hint/-error)`, `.input/.select/.textarea` (+focus/invalid), password show/hide, `.dropzone`, `.rubric-range`, filter bar + `.segmented` control |
| 921–1100 | Hairline lists (`.divider-list/-row`, `.activity-row-item`), rubric sheet, `.quiz-option` states, bar charts (`.chart-*`) |
| 1101–1223 | Toast stack/toast (+`toastIn`), modal backdrop/panel/header (+`fadeBackdrop`), `.state-box` |
| 1224–1287 | Auth card/OAuth divider/Google button, landing `.hero-grid`, `.site-footer` |
| 1288–1343 | Responsive: 1040/960/680/768px breakpoints + `prefers-reduced-motion` |
| 1344–1508 | Lesson content blocks (`.lesson-block/-callout/-definition/-case-study/-note/-table/-code/-resource/-kc`), video frame, order/builder rows |
| 1509–1643 | Breadcrumbs + outline drawer (`.drawer-backdrop/-panel/-header/-body/-phase-group/-lesson-link`, `.lesson-nav-footer`) |
| 1644–1822 | Course catalog grid/cards/thumbnails (820px breakpoint), checkbox grid, activity-check cards, `.link-btn`, modal feedback/action rows |
| 1823–2198 | Editorial lesson reader actually used by pages: `.lesson-context-bar`, `.lesson-reader-shell`, `.lesson-article-*`, objectives/takeaways/resources lists, `.lesson-main-section` prose (headings, tables, figures, inline code), practical/summary/assessment blocks, inline question options/feedback, supplementary details, study footer |
| 2199–2404 | Admin rich-text editor (`.rte-*`), admin question cards/options, readiness checklist |
| 2405–2545 | Theme toggle (+dark icon swap), profile popover |
| 2546–2621 | Admin governance user-detail panel |
| 2622–2697 | Dedicated assessment workspace: header bar, timer pill, question-nav chips, summary grid |
| 2698–2908 | Lesson assignments (`.la-*`: workspace, cards, instructions/guidance, rubric breakdown, review boxes, file chips, editor form, confirm box, version timeline, locked guard, admin filter/rubric rows) + 720px breakpoint |

Conventions: state classes are `.is-active/.is-selected/.is-locked/.is-done/
.is-correct/.is-wrong/.is-invalid/.is-dragover` etc.; colours/shadows/radii come
from tokens (hard-coded hex is rare and mostly in tokens.css); hover states are
guarded with `:not(:disabled)` on buttons.

A11y in CSS: visible `:focus-visible` ring, `.sr-only`, reduced-motion block,
status colours always paired with text in markup, dark theme maintains contrast
pairings via tokens. No `forced-colors`/high-contrast-mode rules.

---

## Dead / unused code (flagged separately)

Verified by grep across `src/` (+ `tests/` where noted). "Unused" = no importer/
caller found; some may be kept deliberately for tests or planned use.

1. **`src/components/LessonReader.js` is not used by the app.** Neither
   `renderLessonReaderHtml` nor `bindLessonReader` is imported anywhere in `src/`;
   only `tests/lesson-and-admin-redesign.test.mjs` imports the renderer. The live
   lesson page/admin preview use their own markup. Relatedly, **22 classes it emits
   have no rule in globals.css** (`lesson-reader*`, `lesson-prose*`, `lesson-lead`,
   `lesson-optional-*`, `lesson-completion-bar`, `lesson-assessment-head/-result`,
   `lesson-practical-surface`), so even if wired in it would render largely
   unstyled — the styled reader classes are the `.lesson-article-*` set.
   Its JSDoc also documents params that don't exist in the implementation
   (`orderState` on render; `lessonQuiz`, `orderState`, `onSubmitQuiz` on bind).
2. **`Common.renderCourseCard`** — exported, zero callers in `src/` or `tests/`.
   (Course cards in the UI are rendered elsewhere.)
3. **Exported-but-internal-only** (no external caller; plausibly for tests):
   `ForgotPasswordModal.renderForgotPasswordFormBody`,
   `renderForgotPasswordSuccessBody`; `dashboardData.buildTimeSeries`,
   `normalizeDashboardPayload`.
4. **Unstyled structural classes:** `.modal-body` (Modal.js) and `.lesson-kicker`
   (LessonAssignmentWorkspace.js) have no CSS rule.
5. **CSS classes with no literal occurrence in `src/` JS or `index.html`** (38 of
   286) — candidates for removal, with the caveat that some may match DB-stored
   lesson HTML or dynamically-built class names:
   `admin-option-row`, `admin-question-card(-head)`, `assessment-header-bar`,
   `assessment-q-chip`, `assessment-question-nav`, `assessment-summary-grid`,
   `assessment-timer-pill`, `builder-block-card`, `course-catalog-grid`,
   `field-hint`, `is-answered`, `is-incorrect`, `is-warning`,
   `lesson-assessment-actions/-block/-form/-heading/-score`, `lesson-block(-title)`,
   `lesson-bullets`, `lesson-callout(-kicker)`, `lesson-case-study`,
   `lesson-definition`, `lesson-kc`, `lesson-linked-assessments-row`,
   `lesson-ordered`, `lesson-paragraph`, `lesson-question-feedback/-item/-option(s)/-prompt`,
   `lesson-subheading`, `rte-footer-meta`, `tabular-nums`.
   The `lesson-block*`/`lesson-question*` groups look like a superseded lesson
   renderer; the `assessment-*` group may belong to a quiz-page variant.
6. Nothing else in scope is dead: every other export has at least one real caller,
   and `showToast`/`renderStatusBadge` are the most widely used (22 and 17
   importing files respectively).
