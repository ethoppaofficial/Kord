# Kord — `src/lib/**` Services, Repositories, Curriculum Seed & Types

Scope: all **67 files** under `src/lib/**` (21 core lib + 14 repositories + 32 curriculum)
plus `src/types/kord.d.ts` (1,513 lines). There are no React-style hooks — the app is
vanilla JS; "services" are plain modules, most returning HTML strings or promises.
Line counts are as read. `.env.production` was not read; env var **names** below come
from code only.

## Conventions that apply everywhere

- **Client injection:** nearly every repository function takes a trailing
  `clientOverride = supabase` (written `[client]` in the tables below) and calls
  `requireSupabaseClient(clientOverride)`, which throws the config error if no client
  exists. Tests pass a mock client this way. A few functions instead take
  `{ …, client }` in an options object, or an overloaded `optsOrClient`
  (options object *or* a client, detected by absence of `.from`).
- **Error style is inconsistent:** some functions `throw error` (raw PostgREST error
  object), others `throw new Error(error.message)`. Callers generally just read
  `.message`. Reads that mean "not found" usually return `null`/`[]` instead of throwing.
- **Mapping:** repositories map snake_case rows → camelCase domain objects (the shapes
  in `kord.d.ts`). RPC results are often returned raw or lightly mapped.
- **Idempotency:** many writes wrap in `runIdempotent(buildIdempotencyKey(...), fn)`
  (in-flight de-duplication only, unless noted). Several admin writes include
  `Date.now()` in the key, which defeats de-duplication across clicks — they only
  collapse truly simultaneous identical calls.
- **The database is the authority.** Client validators mirror DB checks; RLS, guard
  triggers and RPCs re-verify role/membership/status. Admin RPCs require AAL2
  `is_admin()` server-side (per code comments).
- **Env vars referenced in lib code (names only):** `VITE_SUPABASE_URL`,
  `VITE_SUPABASE_ANON_KEY`, `VITE_SITE_URL`, `VITE_TURNSTILE_SITE_KEY`, plus Vite's
  `PROD`. (`VITE_ADMIN_KEY` / `VITE_ALLOW_DEMO_MODE` appear only inside seed lesson
  *text* in `catalog/techCourses.js` as cautionary examples — no code reads them.)

---

# (a) Core lib (21 files)

## `supabase.js` (385) — client, auth storage, clock-skew guard, redirect allowlist

Exports: `supabase`, `hasSupabaseEnv`, `isProdBuild`, `supabaseConfigError`,
`resolveSupabaseRuntimeConfig({env})`, `normalizeApprovedOrigin(rawOrigin)`,
`getAllowedAuthOrigins({env})`, `resolveAuthRedirectUrl(targetPath, {env, currentOrigin})`,
`getDetectedClockSkewSeconds()`, `createAuthStorage({persistentStore, legacyStore})`,
`requireSupabaseClient(clientOverride = supabase)`.

- Reads `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` from `import.meta.env`.
  If either is missing, `supabase` is `null` and `supabaseConfigError` carries a
  user-facing message (different wording in prod vs dev); the app shell shows a
  configuration screen instead of crashing.
- Client options: PKCE flow, `persistSession`, `autoRefreshToken`,
  `detectSessionInUrl`, storage key **`kord-auth-v2`**, custom storage adapter.
- **Auth storage adapter** (`createAuthStorage`): session + PKCE verifier live in
  `localStorage` (survives tab/browser close, shared across tabs), falling back to
  `sessionStorage` if localStorage throws (private mode). The v2 key isolates new
  bundles from pre-persistence tabs whose per-tab `SIGNED_OUT` broadcasts revoked
  fresh sessions. The legacy `kord-auth` *session* is deliberately **not** migrated
  (shared refresh-token family = the bug); legacy PKCE *verifiers* are migrated so
  in-flight reset/OAuth links keep working. `removeItem`/`clear` purge both keys
  from both stores (clear only removes `kord-auth*` keys).
- **Clock-skew guard** (`correctSessionClockSkew`, internal, applied on every
  storage `setItem`): if a freshly issued session's server `expires_at` leaves less
  than half of `expires_in` (and skew > 120s, `expires_in ≥ 300`), the device clock
  is assumed ahead; `expires_at` is rewritten to device-now + `expires_in` and the
  skew recorded for `getDetectedClockSkewSeconds()` so the app can tell the user to
  sync their clock. This stopped a self-sustaining refresh storm (~4 refreshes/sec
  until rate-limited → "session ended" right after sign-in). JWT `exp` is untouched;
  PostgREST still validates server-side. Note: skew is only ever corrected in the
  "device ahead" direction, and `detectedClockSkewSeconds` never resets to 0.
- **Redirect allowlist:** only `/reset-password` and `/auth/callback` paths are
  accepted (anything else throws). Origins: localhost:3000, two hard-coded AI Studio
  origins, `https://kord-lcec.vercel.app`, plus `VITE_SITE_URL` if it normalizes
  (https, or http on localhost; no credentials/path/query/hash). Resolution order:
  current dev origin → configured `VITE_SITE_URL` → current allowlisted origin →
  prod default → localhost. This prevents open-redirect via a hostile origin.
- Side effects: creates the singleton client at import time; console warning on skew.

## `sessionLifecycle.js` (23) — session-transition cleanup registry

`registerSessionCleanup(fn) → unregister`, `runSessionCleanup()`,
`clearSessionCleanupCallbacks()`. A `Set` of callbacks run (each try/caught) on
sign-in/sign-up/sign-out/OAuth start and cross-tab `SIGNED_OUT`, so per-user caches
(idempotency cache, page-level caches) never leak across accounts. Non-function
registrations are ignored. `clearSessionCleanupCallbacks` is test-only in practice.

## `turnstile.js` (254) — Cloudflare Turnstile captcha (SEC-13)

`resolveTurnstileSiteKey({env})`, `renderTurnstileField({id}) → html`,
`mountTurnstile({container, action, onStateChange, siteKey}) → {getToken, getState, reset, destroy}`,
`bindTurnstileToSubmit({container, submitBtn, action}) → captcha handle`.

- Site key from `VITE_TURNSTILE_SITE_KEY`, else a hard-coded built-in default
  (public by design; the secret lives only in Supabase Auth settings).
- Lazily injects `challenges.cloudflare.com/turnstile/v0/api.js?render=explicit`
  once (10s timeout, shared promise, resets on failure so retry works).
- Widget states `loading | ready | error`; tokens are single-use — callers must
  `reset()` after each auth attempt. Expired token → back to `loading`.
- `bindTurnstileToSubmit` disables submit while loading, re-enables on token **or
  on widget error** (fail-open client-side so blocked third-party scripts don't lock
  users out; Supabase Auth rejects token-less requests once dashboard enforcement
  is on, so this is not a bypass). It won't fight the form's own pending state
  (respects `data-captcha-idle="false"`).
- Error UI is built with DOM APIs/`textContent` (no innerHTML injection) with a
  "Retry verification" button. Tokens are passed to auth calls as `captchaToken`.

## `theme.js` (244) — light/dark theme

Exports: `THEME_STORAGE_KEY` (`kord_theme_preference`), `USER_THEME_STORAGE_PREFIX`
(`kord_theme_preference:`), `normalizeTheme`, `getSystemTheme`,
`resolvePreferredTheme({user})`, `applyThemeToDocument(theme)`, `initTheme(opts)`,
`setTheme(nextTheme, {userId, persistAccount})`, `toggleTheme(opts)`,
`syncUserThemePreference(user, {persistAccount})`, `getTheme()`, `getThemeSource()`.

- Precedence: manual browser choice → account profile preference
  (`user.themePreference`, from Supabase user_metadata) → per-user cached
  preference → OS `prefers-color-scheme`. Source tracked as `manual|account|system`.
- `applyThemeToDocument` sets `<html data-theme>`, `.dark` class, `color-scheme`,
  `meta[name=theme-color]`, and aria labels on `[data-theme-toggle]` buttons.
- A one-time `matchMedia` listener follows OS changes only while source is `system`
  and no manual choice is saved.
- `setTheme` throws on invalid value, persists to localStorage (global + per-user
  key), applies immediately, and fire-and-forget calls `persistAccount` (network
  failure never breaks the toggle). `syncUserThemePreference` on login: manual
  choice wins and is pushed to the account if different; otherwise the account
  preference is adopted and cached. All storage access is try/caught.
- `getThemeSource` has no caller outside this file (see Dead exports).

## `greeting.js` (158) — dashboard greeting by device timezone

`extractFirstName(fullName, fallback='there')`, `getLocalTimezone()`,
`periodForHour(hour)`, `getTimePeriodForTimezone(timezone, date)`,
`buildUserGreeting(user, date)`, `bindLiveGreeting(root, user)`.

- Deliberately uses the browser/device timezone + local clock, **not** IP
  geolocation (VPN/ISP exit points made it wrong and blocked rendering).
- Periods: 05–11 morning, 12–16 afternoon, 17–21 evening, 22–04 "night" but still
  greets "Good evening" (good night is a farewell).
- `extractFirstName` keeps honorifics (`Dr`, `Engr`, `Chief`, …) with the next word.
- `buildUserGreeting` → `{text, greeting, firstName, period, timezone, localTime, source:'browser'}`;
  name falls back firstName → fullName → email prefix → "there".
- `bindLiveGreeting` updates `[data-user-greeting]` every 30s and self-clears when
  the element leaves the DOM. Synchronous, no network.

## `validators.js` (760) — form, file and employer validation

All pure; return error maps / `{valid, errors}` / `string|null` (file checks).
The DB re-validates everything.

- **Auth:** `MIN_PASSWORD_LENGTH = 10` (new passwords only; sign-in doesn't enforce
  it so legacy accounts aren't locked out), `isValidEmail`, `isValidUrl` (http/https),
  `validateLoginForm`, `validateForgotPasswordForm` (≤254 chars),
  `validateResetPasswordForm` (10–128 chars + match), `validateSignupForm`
  (first name ≥2, last name ≥1, email, password ≥10, match).
- **Evidence files:** `DEFAULT_ALLOWED_MIME_TYPES` (17 types: PDF, PNG/JPEG/WebP,
  txt/md/csv, zip, docx, mp3/wav/m4a/webm/ogg audio, mp4/webm/mov video),
  `MIME_EXTENSION_MAP`, `BLOCKED_EXTENSIONS` (exe/bat/sh/js/html/svg/php/…),
  `EVIDENCE_ALLOWED_MIME_TYPES/EXTENSIONS` (aliases of the defaults),
  `getFileExtension`, `validateEvidenceFile(file, challenge)` (non-empty, size ≤
  `challenge.maxFileSizeMb` default 25MB, extension allowlist + blocklist, MIME
  allowlist, extension↔MIME match), `sanitizeEvidenceFilename` (basename, slugified
  stem ≤64 chars, ext ≤12), `inspectEvidenceFileSignature(file)` (async; reads first
  512 bytes and checks magic bytes per extension — PDF/PNG/JPEG/WebP/ZIP-DOCX/WAV/
  OGG/MP3/MP4-MOV/WebM — and rejects NUL bytes, MZ/ELF headers and
  `<script`/`<html`/`<svg` in text files), `validateEvidenceFileContent` (metadata +
  signature).
- **Challenge submissions:** `validateRubricWeights(rubric)` → `{valid,totalWeight,totalPoints,error}`
  (≥1 criterion, labels, maxPoints>0, weights sum to 100),
  `validateSubmissionForm({evidenceUrl, repoUrl, file, submissionText, explanation, challenge})`
  (at least one permitted deliverable; written ≥20 chars; explanation ≥20 chars;
  evidence-type gating incl. screenshot/audio/video MIME subtypes).
- **Lesson assignments:** caps `LESSON_ASSIGNMENT_MAX_FILE_SIZE_CAP_BYTES` = 50MiB,
  `LESSON_ASSIGNMENT_MAX_ATTACHMENTS_CAP` = 10. `validateLessonAssignmentConfig`
  (title ≥3, status enum, published needs instructions ≥10, ≥1 submission method,
  size/attachment/text-length bounds, extension/MIME must be inside the private
  bucket allowlist, rubric ids/labels/positive integer points or positive maxScore),
  `validateLessonAssignmentFile` / `…FileContent` (per-assignment allowlists,
  default 25MiB), `validateLessonAssignmentSubmission` (enabled-method gating,
  text min/max, ≤10 links all http(s), attachment count, ≥1 deliverable,
  explanation ≥20 if required).
- **Employer:** `OPPORTUNITY_TYPE_VALUES` (10 types), `WORK_MODE_VALUES`
  (`Remote|Hybrid|On-site`), `validateOrganisationForm` (name 2–160, website http(s),
  logo https-only, contact email, country ≤120, description ≤4000),
  `validateOpportunityForm(input, {requireApplyUrl})` (title 3–200, type/mode enums,
  summary ≤2000 required, aboutRole ≤10000, apply URL https when required else
  http(s), compensation/duration ≤200, parseable deadline, ≤20 skill slugs matching
  `^[a-z0-9]+(-[a-z0-9]+)*$`).

## `formatters.js` (96) — escaping + display formatting

`escapeHtml(value)` (&<>"'), `safeHref(value)` (SEC-10 render-time URL allowlist:
only http/https with host, or mailto with a plain address; rejects
whitespace/control chars, `<>\"'\`` and backslash — returns `''` so callers omit
the link), `formatMinutes` (`45m`, `2h 15m`), `formatDate` / `formatDateTime`
(en-GB, `—` for invalid), `slugify`, `formatFileSize` (B/KB/MB/GB).
`escapeHtml` is the most-imported lib function (38 files); every HTML-string
renderer in lib depends on it.

## `icons.js` (49) — inline SVG icons

`kordLogoSvg()` (30×30 logo) and `icon(name, size=16)` over a 25-icon stroke set
(compass, layout, award, briefcase, shield, check, checkCircle, clock, alert,
arrows, externalLink, book, fileText, upload, search, plus, x, pause, play, trash,
sun, moon, user, chevronDown). Unknown name → empty `<svg>` (no throw).
`aria-hidden="true"`; colour via `currentColor`.

## `constants.js` (109) — shared enums/catalogue constants

- `DEFAULT_CATEGORIES`: the 7 categories (`cat-communication`, `cat-writing`,
  `cat-business`, `cat-marketing`, `cat-creative`, `cat-tech`, `cat-career`) with
  slug/name/description/position. Used by the skills seed and test mock.
- `SKILL_LEVELS` (All/Beginner/Intermediate/Advanced), `DIFFICULTY_LEVELS`,
  `PUBLICATION_STATUSES` (**unused**), `SECONDS_PER_QUESTION = 20` (duplicated in
  `assessmentEngine.js` — see Findings).
- `ASSESSMENT_TYPES`: knowledge_check (20–40 q), phase (20–35), skill_check (20–40),
  course_exam (50) with labels/recommended ranges.
- `QUESTION_TYPES`: 10 types with `autoGraded` flags (manual: short_answer,
  long_form, practical_submission).
- Progression ladder: `PROGRESSION_LADDER` + `PROGRESSION_RANK` / `_WEIGHT` /
  `_LABEL` maps — declared (1, 0.3), practising (2, 0.6), demonstrated (3, 0.8),
  verified (4, 1.0).
- `OPPORTUNITY_TYPES` (All + 10), `OPPORTUNITY_STATUSES` (**unused** — duplicates
  the DB status set), `WORK_MODES` (All/Remote/Hybrid/On-site).

## `idempotency.js` (75) — in-flight de-duplication

`buildIdempotencyKey(namespace, ...parts)` (lowercased, trimmed, `|`-joined),
`runIdempotent(key, fn, {cacheResult=false})`, `clearIdempotencyCache(prefix='')`.

- Same key while in flight → same promise returned (double-click / double-submit
  collapse). With `cacheResult`, the resolved value is cached for the session.
  Failures are not cached; the in-flight entry always clears on settle.
- Empty key → runs `fn` directly. Cache is cleared on session cleanup
  (registered at import). This is a client-side guard only; server RPCs that need
  real idempotency also receive a `p_idempotency_key`.
- Caveat: keys built from payload text (e.g. lesson notes content) mean re-saving
  identical content after a *successful* save re-runs (no result cache by default),
  while two *different* intents that normalize to the same key collide.

## `videoProvider.js` (241) — YouTube-only video registry

`VIDEO_PROVIDERS` (registry with one adapter: youtube), `listSupportedVideoProviders()`
(**unused**), `normalizeVideoEntry(input)`, `renderVideoPlayerHtml(video, index)`.

- Stores metadata + validated 11-char video IDs only; never raw iframe HTML.
  Host allowlist: youtube.com/www/m, youtu.be, youtube-nocookie.com (www optional).
  Parses `/watch?v=`, `/embed/`, `/shorts/`, `/live/`, youtu.be paths; rejects
  HTML brackets and non-http(s).
- `normalizeVideoEntry` → `{valid:true, video:{id,provider,videoId,title,url,embedUrl,description,duration,transcript,viewingInstructions,embedRestricted}}`
  or `{valid:false, error}`. Embed URL is always rebuilt as
  `youtube-nocookie.com/embed/<id>?rel=0&modestbranding=1`.
- `renderVideoPlayerHtml` never trusts stored URLs at render time (SEC-10): it
  re-validates the ID (or extracts it from stored url/embedUrl/originalUrl) and
  rebuilds both URLs. Restricted/invalid → fallback card with watch link.
  Iframe is lazy, sandboxed (`allow-scripts allow-same-origin allow-presentation
  allow-popups`), with transcript `<details>` and viewing-guide callout.
  Adding a provider = adding an adapter; nothing else changes.

## `skillCovers.js` (1,234) — generated SVG skill covers

`resolveSkillCoverSpec(skill) → {slug, catId, palette, scene}`,
`buildSkillCoverSvgDataUri(skill)`, `resolveSkillCover(skill)`,
`renderSkillCoverHtml(skill, {variant:'card'|'banner', alt})`.

- 7 category palettes + a slug→scene map covering ~99 legacy skill slugs, each with
  a hand-drawn SVG scene (the bulk of the file is scene artwork in a big switch;
  unknown slugs get an inferred category/scene, default palette business).
- `resolveSkillCover` prefers a custom `coverUrl`/`thumbnailUrl` only if https or
  `data:image/`; otherwise returns the generated 640×280 SVG data URI.
- Render emits `<img referrerpolicy="no-referrer" loading="lazy" data-img-fallback>`
  over a gradient fallback block. No network, no storage.

## `courseThumbnails.js` (179) — course cover art

`COURSE_THUMBNAILS` (4 pre-built SVG data URIs for the flagship course slugs:
frontend, graphic design, digital marketing, communication),
`resolveCourseThumbnail(course)`, `renderCourseThumbnailHtml(course, {height, alt})`.

- Resolution: flagship slug map → `course.thumbnailUrl` if https/`data:image/` →
  `''`. Render falls back to a category-gradient block (theme inferred from
  `categoryId`, else slug keyword regexes) with difficulty • category eyebrow.
  Same img-fallback pattern as skill covers.

## `courseNavigation.js` (460) — course/phase/lesson resolution + guards

Not pure: imports repositories + `components/Common.js`/`Toast.js` (the only core
lib file that reaches into components).

- `resolveCourseHierarchy({courseSlug, phaseId, lessonId, userId, requireEnrollment=true, includeDrafts=false, client})`
  → discriminated result. Statuses: `not_found`, `enrollment_required`,
  `enrollment_paused`, `invalid_phase`, `invalid_lesson`, `lesson_locked`, `ok`.
  Flow: load course by slug → sort phases/lessons/activities by position → decide
  enrolment **before** fetching gated content (paused = no content access, except
  archived-course history) → parallel-fetch lesson/activity progress, challenge
  submissions, lesson assignments + learner submissions → fetch quiz attempts per
  assessment → `computeCourseProgress` + `computeLessonLockState` → flatten lessons
  across phases (prev/next navigation crosses phase boundaries) → validate
  phase/lesson ownership. For a lesson deep link it asks the authoritative
  `can_access_lesson` RPC (locked rows are *absent* under RLS, so absence alone
  can't distinguish locked from nonexistent) and maps the reason to
  invalid/paused/locked. `ok` result carries course, orderedPhases,
  flattenedLessons, phase/lesson + prev/next, enrollment, courseProgress,
  phaseProgressById, progress maps, assessments, challenges, attempts, submissions,
  assignments, lock maps, contentCounts.
- `renderHierarchyGuard({ctx, userId, targetUrlAfterEnroll, navigate}) → {html, bind}`
  renders the guard screen per status (enrol-and-continue, resume-paused,
  invalid phase/lesson, lesson-locked naming the blocking lesson/assignment,
  generic error) and binds the enrol/resume buttons (calls
  `enrollInCourse`/`setCourseEnrollmentStatus`, toasts on failure, navigates on success).

## `lessonBlocks.js` (66) — block catalogue

`BLOCK_TYPE_CATALOG` (15 types: heading, paragraph, steps, bullets, definition,
example, case_study, table, callout, demonstration, code, image, video,
resource_download, knowledge_check) and `createEmptyBlock(type)` (blank block
factory per type, paragraph default). The legacy `renderLessonBlocks` renderer was
removed (SEC-11) because it embedded knowledge-check answers in DOM attributes.
Note: `createEmptyBlock` currently has **no caller** despite the header comment
claiming it is imported; only `BLOCK_TYPE_CATALOG` is used (by `contentPackage`).

## `lessonArticle.js` (1,065) — editorial lesson model, editor round-trip, publish gate

Exports: `renderFormattedInlineText`, `sanitizeRichTextHtml`,
`richTextHtmlToMainBlocks(html, {preservedImageBlocks})`,
`mainBlocksToHtml(blocks, {forEditor})`, `countMainLessonWords`,
`extractLessonArticle(lesson)`, `renderSimplifiedLessonView(lesson, opts)`,
`bindSimplifiedLessonAssessment(root, questions, scopeId)`,
`assembleLessonFromEditor(editorDraft)`, `validateLessonPublishReadiness(payload)`.

- Inline formatting is escape-first, then allowlisted tokens only: `` `code` ``,
  `[label](https://…)`, `**bold**`, `*italic*`. No raw HTML ever renders.
- `sanitizeRichTextHtml` / `richTextHtmlToMainBlocks` convert admin rich-text editor
  HTML into main blocks (preserving image blocks); `mainBlocksToHtml` converts back
  (editor vs learner rendering). This pair is the admin editor's storage format.
- `extractLessonArticle` normalizes any legacy/unified lesson into the 5-section
  model: mainBlocks (+preserved images), practicalApplication (from demonstration
  blocks, extras merged), assessmentQuestions (from inline knowledge_check blocks —
  **including correctIndex/explanation in the returned object**, though the rendered
  HTML never embeds them), videos (deduped, normalized), furtherReading (deduped),
  summary/takeaways/objectives, mainWordCount.
- `renderSimplifiedLessonView` → `{html, assessmentQuestions}`: title/intro,
  main body, practical, summary, supplementary (videos/resources), optional linked
  quizzes HTML and status badge. `bindSimplifiedLessonAssessment` wires the inline
  check form + video fallback toggles; answers/explanations are revealed only after
  submit, from JS memory — not DOM attributes.
- `assembleLessonFromEditor` turns an editor draft back into a lesson payload.
- `validateLessonPublishReadiness` → `{valid, errors, warnings, checks[6]}`:
  hard errors for title ≥3/no placeholder, intro ≥20, ≥2 objectives (each ≥6),
  main content ≥120 chars/≥20 words/no placeholder, practical instructions ≥20,
  summary ≥15; warnings for objectives ≠3–4 and main <600 words ("aim for
  ~800–1,200"). Placeholder-snippet detection included.

## `richTextLesson.js` (645) — learner reader rendering (newer path)

`renderInlineProseHtml` (escape-first `` `code` ``/`**bold**`/`*italic*`, no links),
`splitLessonSections(lesson)`, `renderEditorialLectureHtml(blocks)`,
`renderEditorialPracticalHtml(practicalBlocks)`, `lessonToEditorFields(lesson)`,
`richTextToLessonBlocks({mainContentText, practicalTitle, practicalBody, practicalOutcome})`.

- `splitLessonSections` partitions blocks into lecture / practical
  (example, case_study, demonstration) / inlineChecks / videos / resources.
- Lecture/practical renderers produce the editorial reader HTML used by
  `components/LessonReader.js`.
- `lessonToEditorFields` + `richTextToLessonBlocks` are the text↔blocks round-trip;
  both are currently exercised **only by tests** (the admin editor uses
  `lessonArticle.js` instead) — two parallel lesson-format implementations exist.
- Imports `isSafeContentUrl`/`normalizeLessonBlock`/`validateNoUnsafeHtmlOrScript`
  from `contentPackage.js`, so stored blocks are re-validated at render.

## `assessmentEngine.js` (390) — selection, shuffling, grading (pure)

`SECONDS_PER_QUESTION = 20`, `isManualQuestionType`, `computeAssessmentDurationSeconds`,
`formatTimerSeconds`, `resolveAssessmentBankReadiness(quiz, questions)`,
`shuffleArray`, `selectAttemptQuestions`, `shuffleQuestionOptions`,
`unmapSubmittedAnswer`, `isAnswerProvided`, `gradeAssessmentAttempt`.

- Manual types: short_answer, long_form, practical_submission.
- Timer: count × seconds-per-question (floors: ≥1 question, ≥5s each), `MM:SS`.
- `resolveAssessmentBankReadiness` → `{configuredCount, totalBankCount, publishedCount, draftCount, shortfall, canPublish, meetsPolicyCount, policyNote}`;
  policy: course_exam must present exactly 50, lesson knowledge_check 20–40.
  Never shrinks/duplicates to fill a short bank.
- `selectAttemptQuestions({publishedQuestions, targetCount, priorAttemptQuestionIds})`:
  unseen questions first, then previously seen, shuffled (crypto-backed
  Fisher-Yates); **throws** if the published bank is smaller than `targetCount`.
- `shuffleQuestionOptions` returns display options + `optionOrder` permutation
  (identity for true_false / ≤1 option); `unmapSubmittedAnswer` maps display
  indices back to canonical (invalid → -1).
- `gradeAssessmentAttempt({quiz, questions, answerKeysByQuestionId, answersMap, optionOrders})`
  → `{score,total,percentage,passed,correctCount,incorrectCount,unansweredCount,reviewStatus,hasManualItems,results[]}`.
  All-or-nothing per question (marks ≥1). multiple_select = exact set match;
  fill_blank = normalized-text match against accepted answers; ordering = exact
  sequence; single-choice family = index match. Manual items score 0 with
  `pendingReview:true` and force `reviewStatus:'pending_review'` and
  `passed:false`. Nullable `passPercent` → `passed:null` (never fabricates 70%).
  Per-question results include correctIndex/answerConfig/explanation — this is a
  **post-submit / server-side** shape; in production grading happens in the
  `submit_quiz` RPC, and this engine's live uses are admin preview + tests/mock.
  Answer keys must never be shipped to learners pre-submit.

## `progressionEngine.js` (644) — locks + phase/course/skill progress (pure)

`computeProjectedCompletionDate`, `isGrandfatheredLessonAssignment`,
`computeLessonLockState`, `computePhaseProgress`, `computeCourseProgress`,
`computeOverallSkillCourseProgress`.

- Rules: viewing never completes anything; quizzes never award practical/verified
  status; a skill is `verified` only when **all** its published courses are
  completed with practical approval (0-course skills never auto-verify).
- `computeLessonLockState({orderedPhases, lessonAssignments, lessonAssignmentSubmissions, enrollment})`:
  sequential gating — the first lesson with an unapproved required published
  assignment blocks every later lesson. Returns `lessonLockById` (with blocking
  lesson/phase/assignment ids), `unapprovedAssignmentsByLessonId`,
  `assignmentsByLessonId`, `approvedAssignmentIds`. Grandfathering: assignments
  created after the learner completed the course don't re-lock them
  (`isGrandfatheredLessonAssignment`).
- `computePhaseProgress` / `computeCourseProgress`: unit counting over required
  lessons + activities + assessments passed + approved lesson assignments +
  approved challenges. Denominators prefer counts-only totals (`contentCounts`
  from `course_content_counts` RPC) because gated rows are absent under RLS —
  visible rows are only the unlocked subset (SEC-03); numerators also credit
  evidence rows (attempts/submissions) for content the learner can no longer see.
  Course completion honours `course.completionRules`
  (requireAllRequiredLessons/Activities/Assessments, requireChallengeSubmission/
  Approval; lesson assignments always required) and yields `in_progress |
  awaiting_practical_assessment | completed | completed_verified`, plus
  progressPercent, remaining/projected minutes and per-phase summaries.
  Passed-assessment counting ignores `pending_review` attempts and treats
  null-passPercent quizzes as passed on any non-pending attempt.
- `computeOverallSkillCourseProgress({publishedCourses, courseProgressById})` →
  averages + completed/verified counts + `allCoursesVerified`.
- `computeProjectedCompletionDate` ignores `enrolledAt` in effect (base is always
  now) and assumes ≥1h/week (default 4).

## `reviewPolicy.js` (82) — attempts + turnaround policy

Constants: `MAX_ATTEMPTS = 3` (initial + 2 resubmits; each admin unlock grant adds
exactly one), `TURNAROUND_TARGET_BUSINESS_DAYS = 2`, `TURNAROUND_MAX_BUSINESS_DAYS = 5`,
`TURNAROUND_TEXT`. Functions: `businessDaysBetween(from, to)` (Mon–Fri, whole days),
`queueAge(submittedAt, now) → {businessDays, level:'ok'|'approaching'|'overdue', label}`
(approaching at ≥4, overdue at >5), `attemptSummary(used, allowance=3) →
{used, allowance, remaining, exhausted, label}` (allowance is floored at 3).
Note: there is **no 14/20 constant here** — 14/20 is the challenge/lesson-assignment
score default living in repositories (see Findings). Enforcement of attempts is in
the DB (`get_attempt_status` / unlock RPCs); this module is display/policy only.

## `contentPackage.js` (1,509) — course content import/export package format

Constants: `CONTENT_PACKAGE_SCHEMA_VERSION = '1.0'`,
`CONTENT_PACKAGE_TYPE = 'kord-course-content'`, `MAX_PACKAGE_BYTES = 5MiB`,
`MAX_PACKAGE_LESSONS = 200`, `MIN_INSTRUCTIONAL_TEXT_CHARS = 35`,
`ALLOWED_BLOCK_TYPES_LIST` / `ALLOWED_BLOCK_TYPES` (from `BLOCK_TYPE_CATALOG`).

Exports: `isSafeContentUrl`, `validateNoUnsafeHtmlOrScript`,
`normalizeLessonBlock`, `validateLessonBlock`, `normalizeLessonForPackage`,
`validateLessonInstructionalContent`, `parseContentPackageJson`,
`compareNormalizedLessons`, `buildDryRunImportPlan`, `buildImportErrorReport`,
`buildCourseExportPackage`, `buildCourseCurriculumSnapshot` (**unused**).

- Security core: dangerous-HTML pattern set (script/iframe/object/embed/svg/style,
  img src/on*, javascript:/vbscript:/data: hrefs, `on*=` handlers, srcdoc,
  data:text/html) applied field-by-field with `{field, message}` issues; code
  blocks get a relaxed pass. `isSafeContentUrl` → `{valid, error?, url?}` (http/https,
  optional relative `/…` but never protocol-relative; rejects control chars/brackets
  and javascript/vbscript/data/file schemes).
- `normalizeLessonBlock` canonicalizes any raw block into the stored shape per type;
  `validateLessonBlock(raw, index)` checks type allowlist + per-type required
  fields/URLs/videos. `validateLessonInstructionalContent(lesson)` validates a
  whole lesson (title 3–200, objectives/takeaways arrays, blocks, videos via
  `normalizeVideoEntry`, further-reading URLs, minimum instructional text) →
  `{valid, errors[]}`. Also used as the publish gate for every published lesson.
- `parseContentPackageJson(rawText)` → `{valid:true, packageData}` or
  `{valid:false, errors}`: size cap, JSON parse, schemaVersion/packageType exact
  match, `phases[].lessons[]` (or top-level `lessons[]` with phaseId), 1–200 lessons.
- `buildDryRunImportPlan({packageData, targetCourse})` classifies each incoming
  lesson new/updated/unchanged/rejected with field-level diffs
  (`compareNormalizedLessons`), counts, package errors, `valid`, `canCommit`
  (valid and ≥1 new/updated). `buildImportErrorReport(plan)` shapes errors for
  download/display. `buildCourseExportPackage(course)` emits the v1.0 envelope
  (phases→lessons) that round-trips through parse+plan. Pure; persistence is in
  `contentRepository` admin import functions.

---

# (b) Repositories (14 files)

All functions are `async` unless noted. `[client]` = trailing
`clientOverride = supabase`. "Throws" = propagates PostgREST/RPC error (raw or
re-wrapped as `Error(message)`) unless a null/empty return is stated.
Storage bucket for all evidence files is the private **`evidence`** bucket;
signed URLs expire after **120 seconds**.

## `authRepository.js` (1,262) — auth service + admin governance

`createAuthService({supabaseClient = supabase}) → AuthService`; the module also
exports a default instance's methods as top-level consts (`signIn`, `signUp`, …).
Internal state per instance: `recoveryMode`, `localAuthPendingCount` (distinguishes
locally initiated auth events from cross-tab ones), processed-callback caches
(recovery/OAuth/confirmation links are single-use; re-entry returns the cached
outcome instead of re-exchanging a spent code).

Session shape: `{user:{id,email,firstName,fullName,role:'learner'|'admin',accountStatus,themePreference}}`,
built by joining the auth user to `profiles` (id/email/first_name/full_name/role/
account_status). Missing profile row (PGRST116) or non-learner/admin role →
signed_out; transient profile/network errors → `status:'error'` (SEC-14: must
never be treated as sign-out). Suspended account → local sign-out + signed_out
(or throw where noted).

| Function | Purpose / returns | Touches |
|---|---|---|
| `getCurrentSessionResult()` | `{status:'authenticated'\|'signed_out'\|'error', session, error}`; no client → signed_out; sets recoveryMode if URL is a recovery callback | `auth.getSession`, `profiles` |
| `getCurrentSession()` | session or null (compat wrapper) | as above |
| `signIn({email,password,captchaToken})` | session; unconfirmed email throws Error with `code='email_not_confirmed'` + `email`; suspended throws; runs session cleanup first | `auth.signInWithPassword` (+captcha), `profiles` |
| `signUp({firstName,lastName,fullName,email,password,captchaToken})` | session if confirmation off; else `{confirmationRequired:true,email,session:null,user:null}` (also covers already-registered obfuscation); password ≥10 enforced | `auth.signUp` (metadata first/last/full name, redirect `/auth/callback`, captcha) |
| `resendConfirmation(email,{captchaToken})` | `{sent:true,email,note}` enumeration-safe; mapped captcha/rate-limit errors | `auth.resend({type:'signup'})` |
| `recoverPassword(email,{captchaToken})` | `{sent:true,email,note}` always neutral ("if an account exists…"); only captcha/rate-limit/invalid-email errors surface | `auth.resetPasswordForEmail` → `/reset-password` |
| `requestPasswordReset(email,opts)` | alias of `recoverPassword` | — |
| `signInWithGoogle()` | `{provider:'google',url,redirectTo}`; `prompt=select_account`; cleanup first; throws if OAuth unavailable/no URL | `auth.signInWithOAuth` → `/auth/callback` |
| `resolveOAuthCallback()` | `{status:'authenticated'\|'error'\|'missing_callback',session,error,kind?}`; handles Google PKCE code exchange **and** email-confirmation `token_hash` verifyOtp; strips auth params from URL; cached per callback; suspended → error + local sign-out | `auth.exchangeCodeForSession`, `auth.verifyOtp`, `profiles` |
| `resolvePasswordRecoverySession()` | `{status:'ready'\|'invalid_link'\|'missing_session',session,error}`; handles token_hash, PKCE code (with flow_id), and implicit access-token hash; sets recoveryMode; cached; user-safe mapped errors (expired/used/code-verifier) | `auth.verifyOtp`, `auth.exchangeCodeForSession`, `profiles` |
| `updatePassword(newPassword)` | 10–128 chars, active session required; maps same-password/weak errors; clears recoveryMode; signs out **other** sessions (`scope:'others'`); returns fresh session | `auth.getSession`, `auth.updateUser({password})`, `auth.signOut` |
| `updateOwnProfile({firstName,fullName,role})` | updates own names; any `role` key throws; returns mapped profile. **No UI caller** (test-only) | `profiles` update |
| `saveThemePreference(theme)` | persists `theme_preference` in user_metadata; returns theme or null (never throws) | `auth.getSession`, `auth.updateUser({data})` |
| `signOut()` | cleanup + **local-scope** sign-out only (other tabs/devices keep sessions) | `auth.signOut({scope:'local'})` |
| `isPasswordRecoveryMode()` | boolean (sync) | — |
| `subscribeAuthChanges(listener) → unsubscribe` | wraps `onAuthStateChange`; ignores `TOKEN_REFRESHED`/`INITIAL_SESSION` (refresh-storm / stale-null guards); hydrates profile outside the auth lock; sequence-guards stale events; transient hydration error → no notification; payload `{event,rawEvent,session,crossTab}`; `SIGNED_OUT` runs cleanup | `auth.onAuthStateChange`, `profiles` |
| `mfaListFactors()` | TOTP factors `[{id,friendlyName,status,…}]` | `auth.mfa.listFactors` |
| `mfaEnrollTotp({friendlyName='Kord admin'})` | `{factorId, qrCode, secret, uri}`; throws if no secret returned | `auth.mfa.enroll` |
| `mfaChallenge({factorId})` | `{challengeId}` — no direct UI caller (used via challengeAndVerify fallback) | `auth.mfa.challenge` |
| `mfaVerify({factorId,challengeId,code})` | 6-digit code validated; returns MFA data — no direct UI caller | `auth.mfa.verify` |
| `mfaChallengeAndVerify({factorId,code})` | one-step if available, else challenge+verify; elevates session to AAL2 | `auth.mfa.challengeAndVerify` |
| `mfaUnenroll({factorId})` | removes factor | `auth.mfa.unenroll` |
| `mfaAssuranceLevel()` | `{currentLevel,nextLevel}`; nulls if API unavailable | `auth.mfa.getAuthenticatorAssuranceLevel` |
| `adminListUsers([client])` | mapped user list (role/accountStatus coerced) | RPC `admin_list_users` |
| `adminSetAccountStatus({targetUserId,newStatus,reason},[client])` | validates active\|suspended; returns RPC data | RPC `admin_set_account_status` |
| `adminListAuditLogs({limit=100,supabaseClient})` | newest-first, limit clamped 1–250, mapped entries incl. before/after data | `admin_audit_logs` |

## `contentRepository.js` (2,014) — catalogue reads + admin content CRUD + import/export

Read paths are SEC-03-aware: gated tables (lessons/activities/quizzes/challenges)
return only RLS-visible rows; permission errors (42501) on optional embeds degrade
to empty instead of failing the page; counts come from the counts-only RPC.

| Function | Purpose / returns | Touches |
|---|---|---|
| `validateCourseForPublish(course,{assessments,challenges})` (sync) | `{valid,errors[]}`: title ≥3, description ≥15, primary skill, ≥1 outcome, ≥1 published phase/lesson, every published lesson passes `validateLessonInstructionalContent`, assessment/challenge presence + rubric weights per completionRules | — (pure) |
| `normalizeCourseContentCounts(raw)` (sync) | tolerant normalizer (object / 1-row array / per-phase rows, snake or camel keys) → counts + `perPhase`, or null | — |
| `getCourseContentCounts(courseId,[client])` | counts or **null, never throws** | RPC `course_content_counts` |
| `attachCourseContentCounts(courses,[client])` | mutates courses/phases in place with counts; returns same array. No external caller | RPC per course |
| `listCategories([client])` | raw category rows ordered by position | `categories` |
| `adminUpsertCategory({id,name,slug,description,position},[client])` | upsert, returns row; idempotent-wrapped | `categories` |
| `listSkills({includeDrafts,includeArchived,includeRetired,client})` | skills with embedded course summaries; retired (`is_catalogue_active=false`) hidden unless includeRetired/Archived; draft/coming_soon/archived filtered by flags | `skills`, `courses`, `course_skills` |
| `getSkillBySlug(slug,{includeDrafts,includeArchived,client})` | skill + full courses (primary + associated via course_skills), quizzes/challenges metadata; null if absent; counts attached when not admin | `skills` via listSkills, `course_skills`, `courses` (+phases/lessons/activities embed), `quizzes`, `challenges` |
| `listAllCourses({includeDrafts=true,includeArchived,client})` | full mapped courses + associatedSkills; learner mode (no drafts/archived) attaches counts | `courses` embed, `course_skills`, `skills` |
| `listAllChallenges(optsOrClient)` | mapped challenges filtered by flags. **Test-only** (a test asserts pages must not call it) | `challenges` |
| `getCourseBySlug(slug,{includeDrafts,includeArchived,client})` | full course or null; status gate; permission-error fallback to metadata-only select; adds associatedSkills, assessments, challenges, versions (admin only), contentCounts | `courses` embed, `quizzes`, `challenges`, `course_versions`, `course_skills`/`skills` |
| `getCourseById(courseId,opts)` | slug lookup then `getCourseBySlug`; null if absent | `courses` |
| `listArchivedLearnerHistory(userId,[client])` | `{archivedCourses, archivedSkillLevels}` from the learner's own enrolments/completions/user_skills joined to archived/retired catalogue rows; empty for no userId | `course_enrollments`, `course_completions`, `user_skills` (+joins) |
| `getChallengeById(challengeId,[client])` | mapped challenge + skill/course refs, or null | `challenges` (+joins) |
| `adminUpsertSkill(payload,[client])` | slugified upsert (defaults published/coming_soon), returns row | `skills` |
| `adminSetSkillCatalogueActive(skillId,isActive,[client])` | retire/restore via `is_catalogue_active`+`retired_at` without touching publication_status | `skills` update |
| `adminUpsertCourse(payload,[client])` | upsert; if publishing, validates candidate via `validateCourseForPublish` first; rewrites `course_skills` links (delete+insert, errors unchecked) | `courses`, `course_skills` |
| `adminSetCourseStatus(courseId,status,[client])` | status enum checked; publishing re-validates full course; updates status+updated_at | `courses` (+ full read) |
| `adminCreateCourseVersion(courseId,changeNotes,[client])` | snapshot version via RPC | RPC `admin_create_course_version` |
| `adminUpsertPhase({id,courseId,title,summary,objectives,difficulty,estHours,publicationStatus,position},[client])` | upsert phase | `phases` |
| `adminReorderPhases(courseId,orderedPhaseIds,[client])` | RPC reorder, returns nothing | RPC `admin_reorder_phases` |
| `adminUpsertActivity({id,phaseId,lessonId,title,description,instructions,expectedOutput,estMinutes,isRequired,position},[client])` | upsert activity | `activities` |
| `adminUpsertLesson({id,phaseId,position,title,introduction,objectives,estMinutes,blocks,videos,summary,takeaways,furtherReading,completionCriteria,publicationStatus,isRequired},[client])` | title ≥3; videos normalized (invalid throws); instructional-content check always, publish-readiness check when publishing; upsert; rewrites `lesson_resources` from furtherReading (delete+insert) | `lessons`, `lesson_resources` |
| `adminDeletePhase(courseId,phaseId,[client])` | refuses if linked quizzes or any learner lesson/activity progress; else deletes. **Test-only caller** | `lessons`,`activities`,`quizzes`,`lesson_progress`,`activity_progress`,`phases` |
| `adminReorderLessons(_courseId,phaseId,orderedLessonIds,[client])` | RPC reorder | RPC `admin_reorder_lessons` |
| `adminDeleteLesson(_courseId,_phaseId,lessonId,[client])` | hard delete (DB guards apply) | `lessons` delete |
| `adminUpsertChallenge(payload,[client])` | title ≥3, brief ≥15, rubric weights =100; `maxScore`=rubric points, `passingScore`=payload or round(72% of max); returns mapped challenge. **No caller anywhere** | `challenges` upsert |
| `adminExportCourseContent(courseId,[client])` | `{packageData,jsonString,filename}` v1.0 export of full course | full course read |
| `adminPreviewCourseContentImport({courseId,rawJsonText,logRejection,client})` | `{parsed,parseErrors,plan}` dry-run; optionally logs rejection to import history | course read, RPC `admin_log_content_import_event` |
| `adminCommitCourseContentImport({courseId,rawJsonText,changeNotes,idempotencyKey,client})` | re-previews with logging; throws first error / "no changes"; commits via RPC (pre-import snapshot taken server-side); returns commit result | RPC `admin_bulk_import_course_content` |
| `adminListCourseImportHistory({courseId,limit=30,client})` | mapped import/snapshot audit records | `content_imports` |
| `adminRestoreCourseSnapshot({courseId,versionId,restoreNotes,client})` | restores phases/lessons from snapshot; notes ≤2000 | RPC `admin_restore_course_snapshot` |

Internal mappers: `mapCourseSummary`, `mapFullCourse` (defaults completionRules all-true;
challenge defaults `maxScore 20`, `passingScore 14` when columns are null — the
14/20 default), `mapChallenge`, `mapContentImportRecord`.

## `quizRepository.js` (642) — assessments, sessions, attempts, admin grading

| Function | Purpose / returns | Touches |
|---|---|---|
| `listAssessmentsForCourse(courseId,[client])` | quiz metadata for a course. **No caller** | `quizzes` |
| `listAllQuizzes(optsOrClient)` | quiz metadata, draft/archived filtered. Test-only | `quizzes` |
| `getUserAllQuizAttempts(userId,[client])` | mapped attempts (summary columns); [] for no user | `quiz_attempts` |
| `getQuizForLearner(quizId,{includeDrafts,client})` | quiz + published questions **without** correctIndex/answerConfig/explanation; null if quiz/course not published (unless includeDrafts) | `quizzes` (+skill/course joins), `questions` |
| `getQuizAttempts(userId,quizId,[client])` | mapped attempts newest-first | `quiz_attempts` |
| `startQuizSession(_userId,quizId,{restartExpired,forceNew,client})` | server session (repeat-minimizing selection + option shuffling server-side) incl. `serverNow` | RPC `start_quiz_session` |
| `saveQuizDraftAnswers(sessionId,answersMap,[client])` | persists draft answers; null if no sessionId | RPC `save_quiz_draft_answers` |
| `submitQuiz(userId,quizId,answersMap,idempotencyKey,[client],{sessionId,submissionMode})` | graded result from RPC; in-flight de-dupe; key derived from answers if not supplied | RPC `submit_quiz` |
| `adminListAllQuizzes(optsOrClient)` | admin quiz list incl. drafts by default, skill/course titles | `quizzes` (+joins) |
| `adminUpsertAssessment(payload,[client])` | validates passPercent/questionCount numerics (nullable preserved); upsert, returns row | `quizzes` |
| `adminGetQuizQuestions(quizId,[client])` | questions **with** answer keys (admin only), mapped | RPC `admin_get_quiz_questions` |
| `adminUpsertQuestion({id,quizId,position,questionType,difficulty,marks,prompt,contextText,options,correctIndex,correctIndices,acceptedAnswers,correctOrder,explanation,publicationStatus},[client])` | upsert question + key via RPC | RPC `admin_upsert_question` |
| `adminDeleteQuestion(quizId,questionId,[client])` | delete via RPC | RPC `admin_delete_question` |
| `adminListPendingAssessmentAttempts([client])` | pending_review + reviewed attempts joined with quiz metadata/manual scores | `quiz_attempts`, `quizzes` |
| `adminGradeAttempt({attemptId,manualScores,feedback},[client])` | feedback required; returns graded attempt | RPC `admin_grade_attempt` |

## `lessonAssignmentRepository.js` (634) — mandatory lesson assignments

Sync mappers `mapLessonAssignment(r)`, `mapLessonAssignmentFile(f)`,
`mapLessonAssignmentSubmission(s, files)` (snake/camel tolerant; defaults:
maxScore 20, maxFileSizeBytes 25MiB, maxAttachments 5, text 20–20000).

| Function | Purpose / returns | Touches |
|---|---|---|
| `getLessonAssignments(lessonId,{includeDrafts,client})` | assignments for one lesson, position-ordered; [] if no id | `lesson_assignments` |
| `getCourseLessonAssignments(lessonIds,{includeDrafts,client})` | assignments across lessons (deduped ids); [] if none | `lesson_assignments` |
| `adminUpsertLessonAssignment(payload,[client])` | mapped assignment | RPC `admin_upsert_lesson_assignment` (`p_payload`) |
| `adminDeleteOrArchiveLessonAssignment(assignmentId,[client])` | `{action:'archived'\|'deleted',id}` (DB decides by submission history) | RPC `admin_delete_or_archive_lesson_assignment` |
| `getLearnerCourseAssignmentSubmissions(courseId,userId,[client])` | learner's submissions in course with files attached | `lesson_assignment_submissions`, `lesson_assignment_submission_files` |
| `getLearnerAssignmentState(assignmentId,userId,[client])` | `{draft,latestSubmission,versions}`. **No caller** | submissions + files tables |
| `saveLessonAssignmentDraft(payload,[client])` | mapped draft submission | RPC `save_lesson_assignment_draft` |
| `uploadLessonAssignmentFile({userId,assignment,file},[client])` | validates metadata+signature, uploads to `evidence` at `<userId>/lesson-assignments/<assignmentId>/<ts>-<safeName>`, attaches via RPC; deletes storage object if RPC rejects; returns mapped file | storage `evidence`, RPC `attach_lesson_assignment_file` |
| `removeLessonAssignmentDraftFile({fileId,storagePath},[client])` | RPC remove, then best-effort storage delete; boolean | RPC `remove_lesson_assignment_draft_file`, storage |
| `submitLessonAssignment({userId,assignmentId,responseText,externalLinks,explanation,idempotencyKey},[client])` | mapped submitted version; in-flight de-dupe | RPC `submit_lesson_assignment` |
| `getSignedLessonAssignmentFileUrl(storagePath,[client])` | 120s signed URL or null | storage `evidence` |
| `adminListLessonAssignmentSubmissions(filters,[client])` | `{items,…}` grading queue with filters/pagination passthrough | RPC `admin_list_lesson_assignment_submissions` |
| `adminGetLessonAssignmentSubmissionDetail(submissionId,[client])` | detail result (submission, versions, learner/assignment context) | RPC `admin_get_lesson_assignment_submission_detail` |
| `adminReviewLessonAssignment({submissionId,status:'approved'\|'needs_revision',rubricScores,feedback},[client])` | mapped reviewed submission; feedback trimmed/required by RPC | RPC `admin_review_lesson_assignment` |
| `canAccessLesson(lessonId,[client])` | `{allowed,reason,blockingLessonId,blockingLessonTitle,blockingPhaseId,blockingAssignmentIds}` — authoritative enrolment+progression gate | RPC `can_access_lesson` |

## `submissionRepository.js` (258) — capstone challenge evidence

| Function | Purpose / returns | Touches |
|---|---|---|
| `getUserSubmissions(userId,challengeId,[client])` | mapped submissions newest-first | `submissions` |
| `submitChallengeEvidence({userId,challengeId,evidenceUrl,repoUrl,file,submissionText,explanation,challenge,idempotencyKey},[client])` | explanation ≥20, ≥1 deliverable, URL checks, form+file-signature validation when challenge supplied; uploads file to `evidence/<userId>/<challengeId>/<ts>-<safeName>`, submits via RPC with idempotency key, deletes upload on RPC failure; mapped submission | storage `evidence`, RPC `submit_challenge_evidence` |
| `getSignedEvidenceUrl(filePath,[client])` | 120s signed URL or null | storage `evidence` |
| `adminListSubmissions([client])` | all submissions oldest-first + learnerName/email + challenge (title/rubric/ids) | `submissions` (+profiles/challenges joins) |
| `adminReviewSubmission({submissionId,status,rubricScores,rubricTotal,rubricMax,feedback},[client])` | feedback required (≥10 chars for needs_revision); mapped submission | RPC `review_submission` |

## `progressRepository.js` (203) — enrolment + lesson/activity progress

| Function | Purpose / returns | Touches |
|---|---|---|
| `getCourseEnrollments(userId,[client])` | mapped enrolments (status, completionState, dates) | `course_enrollments` |
| `enrollInCourse(userId,courseId,[client])` | RPC result; de-duped | RPC `enroll_in_course` |
| `setCourseEnrollmentStatus(userId,courseId,status,[client])` | active\|paused only | RPC `set_course_enrollment_status` |
| `getLessonProgress(userId,courseId,[client])` | mapped progress (notes/completed/minutes) | `lesson_progress` |
| `getActivityProgress(userId,courseId,[client])` | mapped progress; courseId resolved via activity→phase join, filtered client-side | `activity_progress` (+join) |
| `saveLessonNotes(userId,lessonId,_courseId,notes,[client])` | RPC result; key includes note text | RPC `save_lesson_notes` |
| `toggleLessonComplete(userId,_courseId,lessonId,_estMinutes,completed,[client])` | RPC result (DB enforces assignment gating) | RPC `set_lesson_completion` |
| `togglePhaseActivityComplete(userId,_courseId,activityId,_estMinutes,completed,notes,[client])` | RPC result; notes undefined → null (preserve) | RPC `set_activity_completion` |

Underscored params are legacy signature ballast, ignored.

## `skillsRepository.js` (34)

`getUserSkills(userId,[client])` → `[{id,userId,skillId,level,updatedAt}]`
(`user_skills`); `declareUserSkill(_userId,skillId,[client])` → RPC
`declare_user_skill` result (sets level `declared` server-side).

## `attemptUnlockRepository.js` (70) — resubmission unlocks

| Function | Purpose / returns | Touches |
|---|---|---|
| `getAttemptStatus(kind,targetId,[client])` | `{kind,targetId,attemptsUsed,allowance,attemptsRemaining,latestStatus,unlockPending,exhausted}`; kind = `lesson_assignment`\|`challenge` | RPC `get_attempt_status` |
| `requestAttemptUnlock(kind,targetId,note,[client])` | note ≥20 chars enforced client-side; RPC result | RPC `request_attempt_unlock` |
| `adminListAttemptUnlocks([client])` | request rows array | RPC `admin_list_attempt_unlocks` |
| `adminDecideAttemptUnlock(requestId,grant,[client])` | grant adds exactly one attempt (DB) | RPC `admin_decide_attempt_unlock` |

## `opportunityRepository.js` (401) — public listings + match ranking + admin legacy CRUD

`getMatchTier(pct)` (sync): ≥80 Strong, ≥60 Good, ≥35 Developing, else Early.

| Function | Purpose / returns | Touches |
|---|---|---|
| `listOpportunities([client])` | published+unexpired listings mapped (incl. organisation snapshot, compensation/deadline fallbacks from otherInfo); client-side status/expiry filter is defence-in-depth over the view | view `public_opportunities` |
| `listRankedOpportunities(userId,[client])` | listings + `matchPercent, matchTier, breakdown[], matchedSkills, missingSkills, focusSkill, projectedMatchPercent, projectedTargetLabel`, sorted desc. Per required skill: below needed level → score 0/missing; else score = round((levelWeight×0.7 + evidenceAvg×0.3)×100) where evidence = best quiz % and best approved-challenge rubric % in that skill's courses. Projection simulates lowest skill at Demonstrated (Verified if already ≥demonstrated) with floored evidence. Anonymous → all-zero matches | `public_opportunities`, `skills`/`courses` via listSkills, `user_skills`, own `quiz_attempts`, own `submissions` |
| `getOpportunityByIdForUser(oppId,userId,[client])` | ranked listing or null (full ranking recomputed) | as above |
| `adminUpsertOpportunity(payload,[client])` | validates form + organization required; legacy/admin listing (no organisation) via RPC `p_payload`; de-duped | RPC `admin_upsert_opportunity` |
| `adminDeleteOpportunity(id,[client])` | hard delete, returns nothing | `opportunities` delete |

## `employerOpportunityRepository.js` (137) — employer listing lifecycle

`normaliseRequiredSkills(requiredSkills, requiredSkillSlugs)` (sync) →
`{requiredSkills:[{slug,neededLevel}], requiredSkillSlugs}` (invalid level →
`practising`, deduped by slug).

| Function | Purpose / returns | Touches |
|---|---|---|
| `listMyOpportunities(organisationId,[client])` | org's listings (all statuses) | RPC `list_my_opportunities` |
| `saveEmployerOpportunity(payload,[client])` | create/update content; status draft\|pending_review\|published (DB enforces verification + first-listing unlock); apply URL https required unless draft; deadline doubles as `expires_at`; returns `{id,status}` | `opportunities` insert/update (RLS + guard triggers) |
| `submitOpportunityForReview(id,[client])` | RPC result | RPC `submit_opportunity_for_review` |
| `publishOpportunity(id,[client])` | direct publish (unlocked orgs only, DB-enforced) | RPC `publish_opportunity` |
| `closeOpportunity(id,[client])` | RPC result | RPC `close_opportunity` |

## `organisationRepository.js` (63)

`registerOrganisation(payload,[client])` and
`updateOrganisationProfile(organisationId,payload,[client])` validate via
`validateOrganisationForm` (first error thrown) then RPC
`register_organisation` / `update_organisation_profile`; return RPC data.
`getMyOrganisations([client])` → organisations the user actively belongs to
(no admin notes) via RPC `get_my_organisations`.

## `organisationMemberRepository.js` (50) — **entirely unused**

`listOrganisationMembers(organisationId,[client])` (mapped rows from
`organisation_members`) and
`manageOrganisationMember(organisationId,userId,memberRole,membershipStatus,[client])`
(RPC `manage_organisation_member`; roles owner\|recruiter\|editor, statuses
active\|invited\|revoked). Neither has any caller — v1 UI is owner-only, so this
file is dead code today (the DB capability exists ahead of the UI).

## `adminOrganisationRepository.js` (99) — admin verification + moderation

All RPCs, all return RPC data (lists coerced to arrays):
`adminListOrganisations(status,[client])` (`admin_list_organisations`),
`adminSetOrganisationVerification(organisationId,action,{notes,feedback},[client])`
(action verify\|reject\|suspend\|restore),
`adminListOpportunities([client])` (`admin_list_opportunities`, full admin view),
`adminApproveFirstListing(opportunityId,notes,[client])` (atomically publishes +
unlocks direct publishing), `adminRejectListing(opportunityId,feedback,internalNotes,[client])`
(feedback is employer-visible and required; rejection does not unlock),
`adminModerateListing(opportunityId,action,{feedback,internalNotes},[client])`
(suspend\|close\|restore). Verification and first-listing approval are separate
actions by design.

## `adminOverviewRepository.js` (96)

`getAdminOverviewStats(clientOverride)` → `{stats:{key:number|null}, failures:string[]}`.
15 head-only exact-count queries settled independently (`Promise.allSettled`) so one
failure nulls one KPI instead of blanking the page: categories, skillsActive
(non-archived + catalogue-active), skillsTotal, coursesPublished,
coursesNonArchived, coursesTotal, quizzesNonArchived, opportunities
(`public_opportunities`), learners (`profiles` role=learner), pendingChallenges
(`submissions` pending), pendingWritten (`quiz_attempts` pending_review),
pendingLessonAssignments (status submitted), pendingUnlockRequests (requested),
pendingOrganisationVerifications (pending), pendingListingReviews
(`opportunities` pending_review). Note: no default client — caller must pass one
(`requireSupabaseClient(undefined)` falls back to the singleton).

---

# (c) Curriculum seed/catalog data (32 files)

## Status: legacy seed, not live app data

**Nothing in `src/` outside `src/lib/curriculum/` imports this tree.** The only
importers are `tests/helpers/mockSupabase.mjs` and three test files. So the seed is
not in the production bundle, does not seed the live database at runtime, and
editing it changes only tests/mock behaviour. Live content lives in Supabase and is
managed through the admin UI / content-package import; whatever originally loaded
this seed into the DB happened outside this code path. Treat the whole tree as a
**legacy/archived catalogue fixture** (it predates the current flagship catalogue:
it describes 99 skills / 63 courses, all marked `published` in-file, which does not
match the live catalogue). Header comments are stale (e.g. `flagshipCoursesSeed.js`
claims "four flagship courses"; it actually builds 63).

## Pipeline

```
catalogSkillsSeed.createCatalogSkills() ──────────────► 99 Skill objects
flagshipCoursesSeed.createFlagshipCurriculumSeed()
  ├─ 4 hand-written courses (courses/*.js)
  ├─ 59 domain courses (catalog/*.js via courseBuilder.buildDomainCourse
  │     └─ curriculumExpander.expandDomainLessonSpec per lesson)
  └─ assessmentBankBuilder.enrichCurriculumAssessments (mutates in place)
  → { courses, quizzes, privateQuizAnswers, challenges, courseVersions }
```

Verified by executing the seed: **63 courses, 386 phases, 772 lessons,
386 activities, 899 quizzes** (772 knowledge_check + 64 phase + 63 course_exam),
**34,345 questions** with 34,345 private answer keys, **63 challenges**,
63 courseVersions; **99 skills**. The 4 flagship courses are 8 phases/16 lessons
each; the 59 catalog courses are 6 phases/12 lessons each.

### `flagshipCoursesSeed.js` (199)
Defines the builder helpers injected into every course builder:
`buildLesson({...})` / `buildActivity({...})` (shape + defaults) and
`addAssessment({...})`, which splits questions into public question objects and a
separate `privateQuizAnswers` map (correctIndex/Indices/acceptedAnswers/
correctOrder/explanation) — answer keys never sit on the quiz object.
`createFlagshipCurriculumSeed()` runs all 63 builders, enriches assessments,
synthesizes one `courseVersions` entry per course, returns the bundle above.

### `catalogSkillsSeed.js` (200)
`createCatalogSkills()` → 99 skills across the 7 categories (Communication 14,
Writing 15, Business 15, Marketing 17, Creative 10, Tech 16, Career 12), each
`{id, categoryId, slug, title, category, level, summary, competencyExpectations,
prerequisites, supportedByCourseSlug, publicationStatus:'published',
roadmapStatus:'full', estHours (8/14/24 by level), outcomes}`. Many skills share a
supporting course slug (99 skills → 63 courses). Categories come from
`constants.DEFAULT_CATEGORIES`.

### `courseBuilder.js` (372)
- `buildCoursePackage(spec, helpers)` — full spec → `{course, challenge}`:
  deterministic ids (`course-<slug>`, `ph-<code>-<n>`, `les-<code>-<m>-<l>`,
  `act-…`, `quiz-<code>-mod/-final`, `ch-<code>`), default lesson blocks when a
  lesson supplies none, one required activity per phase (attached to its last
  lesson), optional mid-course phase quiz (pass 70, maxAttempts 5) and final exam
  (pass 75, maxAttempts 3), challenge with rubric (default points 7/6…, weights
  28/24…), `maxScore` = rubric total, `passingScore` = spec or round(72%),
  completionRules all-true, `publicationStatus:'published'`, version 1.
  (Contains a harmless duplicate `outcomes:` key.)
- `buildDomainCourse(cfg, helpers)` — adapts the compact catalog config
  (see below): expands each lesson via the expander, maps question tuples
  `[prompt, options, correctIndex, explanation, type?]` (alternating
  multiple_choice/scenario, difficulty medium→hard), synthesizes mid-course quiz
  + final exam from `cfg.mq`/`cfg.fq`, maps challenge rubric tuples
  `[label, description, maxPoints, weightPercent]`.

### `curriculumExpander.js` (661)
`expandDomainLessonSpec(ctx)` — template synthesis that inflates a compact lesson
spec into a full lesson: intro/objectives/estMinutes, blocks (headings, paragraphs,
worked-example steps, decision table, case study, demonstration/practical,
knowledge_check), summary, takeaways, further reading, completion criteria.
Driven by per-domain knowledge tables (7 domains: principles, diagnostic
questions, pitfall patterns, quality lens) keyed by course code, with hash-based
rotation so lessons don't all read identically, and correct-option rotation to
avoid positional bias. Header claims ~800–1,100 words/lesson. This is generated
filler-grade prose around the authored spec fields — the authored content is the
compact tuple data in `catalog/*`.

### `assessmentBankBuilder.js` (1,125)
`computeLessonQuestionCount(course, phase, lesson, phaseIndex)` → 20–40 by
difficulty/objectives/word count/phase depth/estMinutes.
`enrichCurriculumAssessments({courses, quizzes, privateQuizAnswers, challenges})`
**mutates** the seed: guarantees every lesson a `knowledge_check` quiz
(passPercent 70, questionCount 20–40, bank = count+8 synthesized questions,
20s/question) and every course a `course_exam` (50 presented from a 64-question
bank, passPercent 75), synthesizing questions from lesson definitions/steps/
examples/case studies/objectives and cross-phase integration templates, deduped by
normalized prompt, with keys written into `privateQuizAnswers`. Existing lesson
quizzes are kept and normalized. This is why the seed has 34k questions: they are
mostly machine-generated from lesson text, not hand-authored.

## `catalog/` (21 files) — 59 compact domain courses

Each data file exports `<X>_BUILDERS`: an array of builder functions
`(helpers) => buildDomainCourse(SPEC, helpers)`. A spec is
`{code, skillId, associatedSkillIds?, categoryId, slug, title, description,
targetAudience, outcomes, difficulty, resources[3], modules[6]{t,s,o,act[4],l[2]},
mq[], fq[], ch{title,brief,instructions,deliverables,rubric[]}}` where each lesson
is built by a local `L(t, intro, h, exp, def, ex, steps, cs, tip, chk, sum, tk, o)`
tuple helper (title, intro, heading, explanation, definition pair, example pair,
3 steps, case-study triple, callout pair, inline-check tuple, summary, takeaways,
objectives). Resources are 3 external references per file, rotated into lessons as
further reading. Three aggregator files just concatenate builder arrays.

| File | Lines | Courses (slugs) |
|---|---|---|
| `commA.js` | 819 | effective-communication-foundations, business-communication-essentials, professional-workplace-communication |
| `commB.js` | 821 | negotiation-skills-deal-craft, ethical-persuasion-stakeholder-influence, active-listening-diagnostic-inquiry |
| `commC.js` | 488 | workplace-conflict-resolution-mediation, emotional-intelligence-in-teams, collaborative-leadership-teamwork, structured-critical-thinking-reasoning |
| `commD.js` | 356 | root-cause-problem-solving, slide-visual-presentation-skills, authentic-networking-relationship-building |
| `communicationCourses.js` | 12 | aggregator → `COMMUNICATION_COURSE_BUILDERS` (13) |
| `writingA.js` | 802 | general-writing-foundations, professional-writing-essentials, business-writing-bluf-mastery |
| `writingB.js` | 802 | creative-writing-foundations, storytelling-narrative-craft, copywriting-conversion-craft |
| `writingC.js` | 802 | technical-writing-documentation, academic-writing-evidence-synthesis, report-writing-analytical-briefs |
| `writingD.js` | 802 | email-writing-workplace-outcomes, blogging-editorial-publishing, scriptwriting-audio-video |
| `writingE.js` | 802 | content-strategy-editorial-systems, editing-proofreading-standards, seo-writing-search-intent |
| `writingCourses.js` | 13 | aggregator → `WRITING_COURSE_BUILDERS` (15) |
| `businessA.js` | 802 | entrepreneurship-foundations, business-development-partnerships, business-planning-operating-models |
| `businessB.js` | 802 | startup-fundamentals-mvp-traction, business-model-development-economics, market-research-customer-validation |
| `businessC.js` | 802 | financial-literacy-cashflow-margins, small-business-management-operations, sales-fundamentals-consultative-closing |
| `businessD.js` | 802 | customer-relationship-management-retention, branding-positioning-identity, product-management-specs-launches |
| `businessE.js` | 802 | project-management-delivery, strategic-thinking-decision-making, business-negotiation-dealmaking |
| `businessCourses.js` | 13 | aggregator → `BUSINESS_COURSE_BUILDERS` (15) |
| `marketingCourses.js` | 1,350 | social-media-community-growth, paid-social-meta-ads-mastery, search-marketing-google-ads-sem, email-content-lead-generation, marketing-analytics-cro-strategy |
| `creativeCourses.js` | 820 | ui-ux-digital-product-design, canva-and-brand-identity-design, photography-video-motion-production |
| `techCourses.js` | 1,375 | web-development-and-git, backend-databases-full-stack, mobile-apps-and-software-testing, cloud-devops-and-cybersecurity, data-analysis-ai-machine-learning |
| `careerCourses.js` | 843 | cv-interviews-and-portfolio, remote-work-time-and-productivity, freelancing-clients-and-personal-finance |

Note the uniformity: most files are exactly 802 lines / 3 courses — they were
generated to a template. `commC`/`commD` split 4+3 courses unevenly.

## `courses/` (6 files) — 4 hand-written flagship courses

Full explicit course objects (8 phases, 16 lessons, 8 activities each), using
`COURSE_THUMBNAILS` for cover art, completionRules all-true, challenge
`maxScore 25 / passingScore 18` with rubric, 1–2 phase assessments + final exam
(added via `addAssessment`, then replaced/enriched by the bank builder):

| File | Lines | Export / content |
|---|---|---|
| `frontendCourse.js` | 227 | `buildFrontendCourse` — frontend-development-foundations; phases from the two lesson files; 3 assessments + capstone |
| `frontendLessons1.js` | 833 | `buildFrontendPhasesPart1(buildLesson, buildActivity)` — phases 1–4 |
| `frontendLessons2.js` | 745 | `buildFrontendPhasesPart2(buildLesson, buildActivity)` — phases 5–8 |
| `graphicDesignCourse.js` | 687 | `buildGraphicDesignCourse` — graphic-design-foundations |
| `digitalMarketingCourse.js` | 681 | `buildDigitalMarketingCourse` — digital-marketing-foundations |
| `communicationCourse.js` | 675 | `buildCommunicationCourse` — communication-and-public-speaking |

These are the most "authored" seed content, but still seed-only: the live versions
of these courses have since been refined in the database and will have diverged.

---

# (d) `src/types/kord.d.ts` (1,513 lines, 99 exports)

Pure type declarations (no runtime code), consumed via JSDoc
`import('../types/kord.d.ts').X` annotations across `src/**/*.js`; `tsconfig`
has `checkJs:true, noEmit:true`, so `npm run lint` type-checks the JS against it.
It is the canonical domain-model reference. Groups:

- **Enums:** `UserRole`, `AccountStatus`, `PublicationStatus`, `SkillLevel`
  (declared/practising/demonstrated/verified), `CourseCompletionState`,
  `SubmissionStatus`, `LessonAssignmentStatus`, `AssessmentReviewStatus`, `ThemeMode`.
- **Auth:** `KordUser`, `AuthSession`, `SessionResolution`, `AuthChangePayload`,
  `RecoveryState`, `OAuthCallbackState`, `MfaFactor`, `MfaEnrollment`,
  `AuthService` (the full service interface), plus structural Supabase-like types
  (`SupabaseAuthLike`, `SupabaseClientLike`, `SupabaseFromBuilderLike`,
  `SupabaseQueryResultLike`, `AppSupabaseClient = SupabaseClient | SupabaseClientLike`)
  that let tests inject a mock client type-safely.
- **Catalogue/content:** `Category`, `Skill`, `UserSkill`, `FurtherReadingItem`,
  `VideoEntry`, `LessonBlock` (one wide interface for all 15 block types),
  `Lesson`, `PhaseActivity`, `Phase`, `PhaseContentCounts`, `CourseContentCounts`,
  `CompletionRules`, `Course`, `CourseVersion`, `CourseCurriculumSnapshot`.
- **Content package:** `ContentPackageLessonInput`, `ContentPackagePhaseInput`,
  `ContentPackage`, `DryRunValidationIssue`, `DryRunLessonDiff`,
  `DryRunLessonResult`, `DryRunImportPlan`, `ImportErrorReport`,
  `ContentImportRecord`, `BulkImportCommitResult`, `RestoreSnapshotResult`.
- **Assessment:** `QuizQuestion` (no answer key), `QuizAnswerKey` (separate —
  the split is the security boundary), `Quiz`, `QuizAttemptResultItem`,
  `QuizAttempt`, `QuizSession`.
- **Practical work:** `RubricCriterion`, `Challenge`, `Submission`,
  `LessonAssignment`, `LessonAssignmentSnapshot`,
  `LessonAssignmentSubmissionFile`, `LessonAssignmentSubmission`,
  `LessonAccessResult`, `LessonAssignmentAdminItem`, `LessonAssignmentDetailResult`.
- **Opportunities/employers:** `RequiredSkillRef`, `OpportunityMatchSkill`,
  `OpportunityStatus`, `VerificationStatus`, `MemberRole`, `Organisation`,
  `OrganisationMember`, `Opportunity`.
- **Progress/dashboard:** `CourseEnrollment`, `LessonProgressEntry`,
  `ActivityProgressEntry`, `PhaseProgressSummary`, `CourseProgressSummary`,
  `AdminAuditLogEntry`, `DashboardWeeklyMinute/HourlyBucket/EnrolledCourse/
  ArchivedCourse/ArchivedSkill/Data`.
- **App shell + seed builders:** `PageView`, `RouteContext`, `RouteDefinition`,
  `CourseBuilderHelpers`, `CourseBuilderFn`, `DomainLessonItem`,
  `DomainLessonHelper`, `DomainQuestionTuple`, `DomainCourseModule`,
  `DomainCourseConfig`, `CoursePackageSpec`.

Caveats: types describe the *mapped camelCase* shapes, not DB rows; several
interfaces are permissive (optional fields, index-friendly) so runtime mapping
bugs won't always be caught; `LessonBlock` being one bag-of-optional-fields type
means block-shape errors surface at validation time, not type-check time.

---

# Dead / unused exports (grep-verified across `src/` + `tests/`)

**No caller anywhere (safe to delete, or wire up):**

| Export | File | Note |
|---|---|---|
| `PUBLICATION_STATUSES`, `OPPORTUNITY_STATUSES` | constants.js | enums duplicated inline elsewhere |
| `createEmptyBlock` | lessonBlocks.js | header comment wrongly claims it's imported |
| `buildCourseCurriculumSnapshot` | contentPackage.js | snapshot building happens server-side |
| `getThemeSource` | theme.js | source tracked but never read externally |
| `listSupportedVideoProviders` | videoProvider.js | registry has one provider |
| `TURNAROUND_TARGET_BUSINESS_DAYS` | reviewPolicy.js | value only in `TURNAROUND_TEXT` |
| `adminUpsertChallenge` | contentRepository.js | challenges not editable via UI currently |
| `getLearnerAssignmentState` | lessonAssignmentRepository.js | workspace uses course-level fetch |
| `listAssessmentsForCourse` | quizRepository.js | course payload already carries assessments |
| `listOrganisationMembers`, `manageOrganisationMember` | organisationMemberRepository.js | whole file dead; DB supports team members, UI doesn't |

**Used only by tests / mock (not by the app):** the entire `curriculum/` tree
(`createFlagshipCurriculumSeed`, `createCatalogSkills` and everything under them),
`gradeAssessmentAttempt` + `selectAttemptQuestions`/`shuffleQuestionOptions`
(mock Supabase grading), `listAllChallenges`, `listAllQuizzes`,
`adminDeletePhase`, `updateOwnProfile`, `lessonToEditorFields`,
`richTextToLessonBlocks`, `clearSessionCleanupCallbacks`,
`EVIDENCE_ALLOWED_MIME_TYPES/EXTENSIONS`, `validateLessonBlock`,
`ALLOWED_BLOCK_TYPES_LIST`, `resolveSkillCoverSpec`/`resolveSkillCover`.

**Exported but only used internally** (could be un-exported): `shuffleArray`,
`unmapSubmittedAnswer`, `normalizeLessonForPackage`, `compareNormalizedLessons`,
`MAX_PACKAGE_*`, `MIN_INSTRUCTIONAL_TEXT_CHARS`, `ALLOWED_BLOCK_TYPES`,
`resolveCourseThumbnail`, `computeLessonQuestionCount`, `buildCoursePackage`,
`clearIdempotencyCache`, `renderFormattedInlineText`, `mainBlocksToHtml`,
`computeProjectedCompletionDate`, `getCourseContentCounts`,
`attachCourseContentCounts`, `mapLessonAssignment*`, `getMatchTier`,
`getAllowedAuthOrigins`, `isProdBuild`, theme helpers
(`normalizeTheme`/`getSystemTheme`/`resolvePreferredTheme`/`setTheme` +
storage-key constants), `mountTurnstile`, validators' `getFileExtension`/
`validateEvidenceFile`/`inspectEvidenceFileSignature`/`validateLessonAssignmentFile`
+ cap/enum constants, `VIDEO_PROVIDERS`, `buildSkillCoverSvgDataUri`,
`mfaChallenge`/`mfaVerify` (internal fallback path), `businessDaysBetween`,
`MAX_ATTEMPTS`/`TURNAROUND_MAX_BUSINESS_DAYS`.

# Findings

1. **14/20 is not in `reviewPolicy.js`.** It's the challenge score default in
   `contentRepository.mapChallenge` (`max_score||20`, `passing_score||14`) and the
   lesson-assignment `maxScore` default of 20 in `lessonAssignmentRepository`.
   New challenges default to `round(72% of rubric max)` in `adminUpsertChallenge`
   (dead code) and in the seed's `courseBuilder`; flagship seed challenges are
   18/25. There is no single named constant for the pass mark.
2. **`SECONDS_PER_QUESTION = 20` is defined twice** (`constants.js` and
   `assessmentEngine.js`); curriculum imports from constants, pages from the
   engine. They agree today; nothing enforces that.
3. **Two lesson-format implementations:** `lessonArticle.js` (admin editor +
   simplified view) and `richTextLesson.js` (learner reader), with overlapping
   inline-formatting/sanitizing logic. The rich-text editor round-trip functions
   are test-only.
4. **Inline knowledge-check answers travel in JS objects**
   (`extractLessonArticle().assessmentQuestions[].correctIndex`) though never in
   rendered HTML. Safe only as long as lesson blocks reaching learners don't
   contain `knowledge_check` blocks with real keys — the graded path is the
   backend quiz RPC.
5. **Idempotency keys containing `Date.now()`** (course status, course version,
   phase/lesson reorder) only collapse simultaneous calls, not retries.
   `adminUpsertCourse`'s `course_skills` rewrite and `adminUpsertLesson`'s
   `lesson_resources` rewrite ignore delete/insert errors.
6. **Error-shape inconsistency:** raw PostgREST errors vs `Error(message)` across
   repositories; `getAdminOverviewStats` is the only function with no default client.
7. **Seed/live divergence risk:** the 63-course/99-skill seed looks authoritative
   but is test-fixture only; its generated question banks (34,345) and expander
   prose should not be mistaken for live catalogue content. Stale headers
   ("four flagship courses", "59 catalog courses") confirm it isn't maintained.
8. **Turnstile fail-open + hard-coded default site key** are deliberate and
   documented in-file; enforcement depends on the Supabase dashboard setting.
9. **`courseNavigation.js` breaks the layering** (lib importing components) — the
   only core-lib file that does; repositories otherwise depend only on lib.
10. **Clock-skew guard is one-directional** (device-ahead only) and the detected
    skew value never resets within a page lifetime.
