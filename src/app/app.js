/**
 * App shell: app.js. Exports: mountApp.
 * Full documentation: docs/codebase/02-COMPONENTS.md
 */
import { matchRoute } from './router.js';
import { supabaseConfigError, getDetectedClockSkewSeconds } from '../lib/supabase.js';
import * as defaultAuthRepository from '../lib/repositories/authRepository.js';
import { runSessionCleanup } from '../lib/sessionLifecycle.js';
import { renderAppLayout } from '../components/AppLayout.js';
import { renderErrorState, renderLoadingState } from '../components/Common.js';
import { showToast } from '../components/Toast.js';
import { closeModal } from '../components/Modal.js';
import {
  renderAdminMfaSettingsHtml,
  bindAdminMfaSettings,
} from '../components/AdminMfaSettings.js';
import {
  applyThemeToDocument,
  getTheme,
  initTheme,
  syncUserThemePreference,
  toggleTheme,
} from '../lib/theme.js';

import { renderLandingPage } from '../pages/public/LandingPage.js';
import {
  renderLoginPage,
  renderSignupPage,
  renderForgotPasswordPage,
  renderResetPasswordPage,
  renderAuthCallbackPage,
} from '../pages/public/AuthPages.js';
import { renderDashboardPage } from '../pages/learner/DashboardPage.js';
import { renderExplorePage } from '../pages/learner/ExplorePage.js';
import { renderSkillDetailPage } from '../pages/learner/SkillDetailPage.js';
import { renderCourseDetailsPage } from '../pages/learner/CourseDetailsPage.js';
import { renderCoursePhasePage } from '../pages/learner/CoursePhasePage.js';
import { renderCourseLessonPage } from '../pages/learner/CourseLessonPage.js';
import { renderRoadmapPage } from '../pages/learner/RoadmapPage.js';
import { renderQuizPage } from '../pages/learner/QuizPage.js';
import { renderChallengePage } from '../pages/learner/ChallengePage.js';
import { renderMySkillsPage } from '../pages/learner/MySkillsPage.js';
import { renderOpportunitiesPage } from '../pages/learner/OpportunitiesPage.js';
import { renderOpportunityDetailPage } from '../pages/learner/OpportunityDetailPage.js';
import { renderAdminOverviewPage } from '../pages/admin/AdminOverviewPage.js';
import { renderAdminSubmissionsPage } from '../pages/admin/AdminSubmissionsPage.js';
import { renderAdminContentPage } from '../pages/admin/AdminContentPage.js';
import { renderAdminQuizzesPage } from '../pages/admin/AdminQuizzesPage.js';
import { renderAdminOpportunitiesPage } from '../pages/admin/AdminOpportunitiesPage.js';
import { renderAdminGovernancePage } from '../pages/admin/AdminGovernancePage.js';
import {
  renderEmployerDashboardPage,
  renderEmployerRegisterPage,
  renderEmployerOrganisationPage,
  renderEmployerOpportunitiesPage,
  renderEmployerOpportunityNewPage,
  renderEmployerOpportunityEditPage,
} from '../pages/employer/EmployerPages.js';

// Strict Access Policies:
// - 'public': '/' landing page (authenticated admins automatically stay in /admin)
// - 'auth_page': '/login', '/signup', '/forgot-password'
// - 'recovery': '/reset-password' (accessible during PASSWORD_RECOVERY or active session)
// - 'oauth_callback': '/auth/callback' (handles Google OAuth PKCE code exchange & errors)
// - 'learner': strictly authenticated learner only (guests redirected to /login; admins isolated)
// - 'admin': strictly authenticated admin only (guests redirected to /login; learners blocked)
// - 'employer': authenticated non-admin (learner account + organisation
//   membership; membership itself is database-enforced, admins isolated)
/** @type {import('../types/kord.d.ts').RouteDefinition[]} */
const ROUTES = [
  { pattern: '/', access: 'public', render: renderLandingPage },
  { pattern: '/login', access: 'auth_page', render: renderLoginPage },
  { pattern: '/signup', access: 'auth_page', render: renderSignupPage },
  { pattern: '/forgot-password', access: 'auth_page', render: renderForgotPasswordPage },
  { pattern: '/reset-password', access: 'recovery', render: renderResetPasswordPage },
  { pattern: '/auth/callback', access: 'oauth_callback', render: renderAuthCallbackPage },

  { pattern: '/explore', access: 'learner', render: renderExplorePage },
  { pattern: '/skills/:slug', access: 'learner', render: renderSkillDetailPage },
  { pattern: '/courses/:slug', access: 'learner', render: renderCourseDetailsPage },
  { pattern: '/courses/:slug/phases/:phaseId', access: 'learner', render: renderCoursePhasePage },
  { pattern: '/courses/:slug/phases/:phaseId/lessons/:lessonId', access: 'learner', render: renderCourseLessonPage },
  { pattern: '/courses/:slug/assessments/:assessmentId', access: 'learner', render: renderQuizPage },
  { pattern: '/courses/:slug/challenges/:challengeId', access: 'learner', render: renderChallengePage },
  { pattern: '/opportunities', access: 'learner', render: renderOpportunitiesPage },
  { pattern: '/opportunities/:id', access: 'learner', render: renderOpportunityDetailPage },
  { pattern: '/dashboard', access: 'learner', render: renderDashboardPage },
  { pattern: '/skills', access: 'learner', render: renderMySkillsPage },
  { pattern: '/roadmap/:slug', access: 'learner', render: renderRoadmapPage },
  { pattern: '/quiz/:quizId', access: 'learner', render: renderQuizPage },
  { pattern: '/challenge/:challengeId', access: 'learner', render: renderChallengePage },

  { pattern: '/admin', access: 'admin', render: renderAdminOverviewPage },
  { pattern: '/admin/submissions', access: 'admin', render: renderAdminSubmissionsPage },
  { pattern: '/admin/content', access: 'admin', render: renderAdminContentPage },
  { pattern: '/admin/quizzes', access: 'admin', render: renderAdminQuizzesPage },
  { pattern: '/admin/opportunities', access: 'admin', render: renderAdminOpportunitiesPage },
  { pattern: '/admin/governance', access: 'admin', render: renderAdminGovernancePage },

  { pattern: '/employer', access: 'employer', render: renderEmployerDashboardPage },
  { pattern: '/employer/register', access: 'employer', render: renderEmployerRegisterPage },
  { pattern: '/employer/organisation', access: 'employer', render: renderEmployerOrganisationPage },
  { pattern: '/employer/opportunities', access: 'employer', render: renderEmployerOpportunitiesPage },
  { pattern: '/employer/opportunities/new', access: 'employer', render: renderEmployerOpportunityNewPage },
  { pattern: '/employer/opportunities/:id/edit', access: 'employer', render: renderEmployerOpportunityEditPage },
];

/**
 * @param {HTMLElement} rootEl
 * @param {{
 *   auth?: import('../types/kord.d.ts').AuthService;
 *   configError?: string | null;
 *   supabaseClient?: import('../types/kord.d.ts').AppSupabaseClient | null;
 * }} [options]
 */
export function mountApp(rootEl, options = {}) {
  const auth = options.auth || defaultAuthRepository;

  let renderSeq = 0;
  let destroyed = false;
  let localSignOutInProgress = false;
  /** @type {{ initialized: boolean; userId: string | null; role: string | null }} */
  let lastKnownAuth = {
    initialized: false,
    userId: null,
    role: null,
  };
  /** @type {import('../types/kord.d.ts').KordUser | null} */
  let currentUser = null;
  /** @type {import('../types/kord.d.ts').AuthSession | null} */
  let lastKnownSession = null;
  /** @type {Promise<void> | null} */
  let verifyInFlight = null;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let verifyDebounceTimer = null;
  let lastConnectionToastAt = 0;
  let clockSkewToastShown = false;

  // A device clock running ahead of the server made fresh sessions
  // look expired and refresh-looped until sign-out (2026-12-23).
  // Storage now corrects expiry locally; tell the user once so they
  // can sync the device clock, which is the real fix.
  function showClockSkewToastIfNeeded() {
    if (clockSkewToastShown) return;
    const skewSeconds =
      typeof getDetectedClockSkewSeconds === 'function'
        ? getDetectedClockSkewSeconds()
        : 0;
    if (!skewSeconds || skewSeconds <= 120) return;
    clockSkewToastShown = true;
    const minutes = Math.round(skewSeconds / 60);
    showToast(
      `Your device clock looks about ${minutes} minutes ahead of our server, which was ending your session. We have protected this sign-in — please sync your device time (Windows Settings → Time & language → Date & time → Sync now).`,
      'info'
    );
  }

  initTheme();

  /** @param {string | null | undefined} role */
  function getHomePathForRole(role) {
    return role === 'admin' ? '/admin' : '/dashboard';
  }

  /** @param {string} path */
  function navigate(path) {
    if (destroyed) return Promise.resolve();
    closeModal();
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    if (typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    return renderCurrentRoute({ animateRoute: true });
  }

  /**
   * Verify the session without conflating a failed check with a
   * sign-out. Transient errors are retried once after a short delay;
   * a persistent error is reported as 'error' so callers keep the
   * last known UI instead of kicking the user to /login (SEC-14).
   *
   * @returns {Promise<import('../types/kord.d.ts').SessionResolution>}
   */
  async function resolveSessionWithRetry() {
    /** @returns {Promise<import('../types/kord.d.ts').SessionResolution>} */
    const attempt = async () => {
      if (typeof auth.getCurrentSessionResult === 'function') {
        return auth.getCurrentSessionResult();
      }
      try {
        const session = await auth.getCurrentSession();
        return session
          ? { status: 'authenticated', session, error: null }
          : { status: 'signed_out', session: null, error: null };
      } catch (err) {
        return {
          status: 'error',
          session: null,
          error: err instanceof Error ? err : new Error('Unable to verify session.'),
        };
      }
    };

    /** @type {import('../types/kord.d.ts').SessionResolution} */
    let result;
    try {
      result = await attempt();
    } catch (err) {
      result = {
        status: 'error',
        session: null,
        error: err instanceof Error ? err : new Error('Unable to verify session.'),
      };
    }
    if (result.status !== 'error' || destroyed) return result;

    await new Promise((resolve) => setTimeout(resolve, 600));
    if (destroyed) return result;
    try {
      return await attempt();
    } catch (err) {
      return {
        status: 'error',
        session: null,
        error: err instanceof Error ? err : new Error('Unable to verify session.'),
      };
    }
  }

  /**
   * A null session right after sign-in is often a race (stale tab
   * broadcast, refresh rotation settling), not a real sign-out.
   * Before declaring the session ended, wait briefly and re-verify;
   * return the live session if one exists so callers keep the UI
   * and never toast over a successful sign-in.
   *
   * @returns {Promise<import('../types/kord.d.ts').AuthSession | null>}
   */
  async function confirmSessionEnded() {
    await new Promise((resolve) => setTimeout(resolve, 700));
    if (destroyed || localSignOutInProgress) return null;
    const result = await resolveSessionWithRetry();
    if (result.status === 'authenticated' && result.session?.user?.id) {
      return result.session;
    }
    // 'error' is unknown, not signed out: keep last known session.
    if (result.status === 'error') return lastKnownSession;
    return null;
  }

  function showConnectionProblemToast() {
    const now = Date.now();
    if (now - lastConnectionToastAt < 30000) return;
    lastConnectionToastAt = now;
    showToast(
      'We could not verify your session just now. You are still signed in here; check your connection if this keeps happening.',
      'info'
    );
  }

  /** @param {{ event?: string; session?: import('../types/kord.d.ts').AuthSession | null; crossTab?: boolean }} [payload] */
  async function handleAuthChange({ event, session: incomingSession, crossTab = true } = {}) {
    if (destroyed || localSignOutInProgress) return;

    if (event === 'PASSWORD_RECOVERY') {
      lastKnownAuth = {
        initialized: true,
        userId: incomingSession?.user?.id || null,
        role: incomingSession?.user?.role || null,
      };
      if (incomingSession) {
        lastKnownSession = incomingSession;
      }
      closeModal();
      // Supabase can deliver PASSWORD_RECOVERY after the reset page
      // has already rendered its form (the callback was resolved
      // during routing). Re-rendering then would wipe whatever the
      // user has typed and steal focus, making the password boxes
      // look dead. If the form is already on screen, keep it.
      const alreadyOnResetForm =
        window.location.pathname === '/reset-password' &&
        rootEl.querySelector('#update-password-form');
      if (alreadyOnResetForm) {
        return;
      }
      window.history.replaceState({}, '', '/reset-password');
      await renderCurrentRoute({ animateRoute: true });
      return;
    }

    if (!lastKnownAuth.initialized) {
      return;
    }

    const prevUserId = lastKnownAuth.userId;
    const prevRole = lastKnownAuth.role;
    const nextUserId = incomingSession?.user?.id || null;
    const nextRole = incomingSession?.user?.role || null;
    if (nextUserId && incomingSession) {
      lastKnownSession = incomingSession;
    }

    if (prevUserId && !nextUserId) {
      const stillSignedIn = await confirmSessionEnded();
      if (destroyed || localSignOutInProgress) return;
      if (stillSignedIn?.user?.id) {
        lastKnownAuth = {
          initialized: true,
          userId: stillSignedIn.user.id,
          role: stillSignedIn.user.role || null,
        };
        lastKnownSession = stillSignedIn;
        return;
      }
      lastKnownAuth = { initialized: true, userId: null, role: null };
      lastKnownSession = null;
      closeModal();
      runSessionCleanup();
      rootEl.innerHTML = '';
      // Honest wording: we cannot prove another tab ended this
      // session (it may have been revoked server-side or expired),
      // so do not claim that.
      showToast('Your session ended. Please sign in again.', 'info');
      if (window.location.pathname !== '/login') {
        window.history.replaceState({}, '', '/login');
      }
      await renderCurrentRoute({ animateRoute: true });
      return;
    }

    if (prevUserId && nextUserId && prevUserId !== nextUserId) {
      lastKnownAuth = { initialized: true, userId: nextUserId, role: nextRole };
      lastKnownSession = incomingSession || null;
      closeModal();
      runSessionCleanup();
      rootEl.innerHTML = '';
      showToast(
        'Active account changed. Updating view to match the current session.',
        'info'
      );
      const dest = getHomePathForRole(nextRole);
      window.history.replaceState({}, '', dest);
      await renderCurrentRoute({ animateRoute: true });
      return;
    }

    if (prevUserId && prevUserId === nextUserId && prevRole !== nextRole) {
      lastKnownAuth = { initialized: true, userId: nextUserId, role: nextRole };
      lastKnownSession = incomingSession || null;
      closeModal();
      runSessionCleanup();
      rootEl.innerHTML = '';
      showToast('Account role updated. Redirecting to your authorized workspace.', 'info');
      const dest = getHomePathForRole(nextRole);
      window.history.replaceState({}, '', dest);
      await renderCurrentRoute({ animateRoute: true });
      return;
    }

    if (!prevUserId && nextUserId) {
      lastKnownAuth = { initialized: true, userId: nextUserId, role: nextRole };
      lastKnownSession = incomingSession || null;
      showClockSkewToastIfNeeded();
      closeModal();
      runSessionCleanup();
      const pathname = window.location.pathname || '/';
      const matched = matchRoute(ROUTES, pathname);
      if (
        crossTab &&
        (matched?.route.access === 'auth_page' ||
          (matched?.route.access === 'public' && nextRole === 'admin'))
      ) {
        showToast('Signed in. Opening your workspace.', 'info');
        const dest = getHomePathForRole(nextRole);
        window.history.replaceState({}, '', dest);
        await renderCurrentRoute({ animateRoute: true });
      } else if (crossTab && matched?.route.access === 'public') {
        await renderCurrentRoute({ silent: true });
      }
    }
  }

  function verifyActiveSession() {
    if (destroyed || localSignOutInProgress || !lastKnownAuth.initialized) {
      return Promise.resolve();
    }
    // Coalesce concurrent verifications (focus + visibilitychange
    // often fire together) into a single in-flight check.
    if (verifyInFlight) return verifyInFlight;

    verifyInFlight = (async () => {
      const result = await resolveSessionWithRetry();
      if (destroyed || localSignOutInProgress) return;

      if (result.status === 'error') {
        // Unknown, not signed out: keep the current UI and last
        // known auth state. Never synthesise a cross-tab sign-out.
        if (lastKnownAuth.userId) {
          showConnectionProblemToast();
        }
        return;
      }

      const freshSession = result.session;
      const freshUserId = freshSession?.user?.id || null;
      const freshRole = freshSession?.user?.role || null;
      if (freshUserId && freshSession) {
        lastKnownSession = freshSession;
      }
      if (freshUserId !== lastKnownAuth.userId || freshRole !== lastKnownAuth.role) {
        await handleAuthChange({
          event: freshUserId ? 'SIGNED_IN' : 'SIGNED_OUT',
          session: freshSession,
          // Not initiated in this tab, so the view must resync.
          // (Wording no longer claims another tab was involved.)
          crossTab: true,
        });
      }
    })().finally(() => {
      verifyInFlight = null;
    });

    return verifyInFlight;
  }

  function scheduleVerifyActiveSession() {
    if (verifyDebounceTimer) {
      clearTimeout(verifyDebounceTimer);
    }
    verifyDebounceTimer = setTimeout(() => {
      verifyDebounceTimer = null;
      verifyActiveSession();
    }, 250);
  }

  /**
   * SEC-06 AAL2 enforcement (UI half): an admin session that has only
   * completed password/OAuth sign-in (aal1) but has a verified TOTP
   * factor (nextLevel aal2) must complete the MFA challenge before any
   * admin page renders. The database enforces the same rule in
   * is_admin(), so bypassing this screen gains no admin data.
   * Returns true when the challenge screen was rendered.
   * @param {import('../types/kord.d.ts').AuthSession} session
   * @param {string} pathname
   */
  async function renderAdminMfaChallengeIfNeeded(session, pathname) {
    if (typeof auth.mfaAssuranceLevel !== 'function') return false;
    let assurance;
    try {
      assurance = await auth.mfaAssuranceLevel();
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      // Mock/test environments without an MFA API: nothing to challenge.
      if (/unavailable/i.test(message)) return false;
      assurance = { currentLevel: 'aal1', nextLevel: 'aal2' };
    }
    if (assurance?.currentLevel === 'aal2') {
      return false;
    }
    if (assurance?.nextLevel !== 'aal2') {
      // No verified factor: DB is_admin() denies all admin data at aal1,
      // so admitting the admin would render a broken shell. Send them to
      // enrol-first instead. Only when the assurance levels are explicit
      // (aal1/aal1) — mock/unavailable environments report nulls and keep
      // the previous pass-through behaviour.
      if (
        assurance?.currentLevel !== 'aal1' ||
        assurance?.nextLevel !== 'aal1'
      ) {
        return false;
      }
      rootEl.innerHTML = renderAppLayout({
        session,
        currentPath: pathname,
        contentHtml: `
          <section class="card" aria-label="Administrator multi-factor enrollment required" style="max-width:640px;margin:40px auto;">
            <h1 style="margin-top:0;">Set up a second factor</h1>
            <p>Administrator access requires a verified authenticator factor (AAL2), and this account does not have one yet. Enrol and verify a factor below, then continue to the admin console.</p>
            ${renderAdminMfaSettingsHtml()}
            <div style="display:flex;gap:8px;margin-top:16px;">
              <button type="button" class="btn btn-primary" id="admin-mfa-enroll-continue">Continue to admin console</button>
              <button type="button" class="btn btn-ghost" id="admin-mfa-enroll-signout">Sign out</button>
            </div>
          </section>`,
      });
      bindShellEvents();
      bindAdminMfaSettings(rootEl, { auth });
      rootEl
        .querySelector('#admin-mfa-enroll-continue')
        ?.addEventListener('click', () => renderCurrentRoute({ animateRoute: true }));
      rootEl
        .querySelector('#admin-mfa-enroll-signout')
        ?.addEventListener('click', () => performSignOut());
      return true;
    }

    rootEl.innerHTML = renderAppLayout({
      session,
      currentPath: pathname,
      contentHtml: `
        <section class="card" aria-label="Administrator multi-factor verification" style="max-width:440px;margin:40px auto;">
          <h1 style="margin-top:0;">Verify it's you</h1>
          <p>Administrator access requires a second factor. Enter the 6-digit code from your authenticator app.</p>
          <label class="field-label" for="admin-mfa-challenge-code">Authenticator code</label>
          <input class="input" id="admin-mfa-challenge-code" inputmode="numeric" autocomplete="one-time-code"
            pattern="[0-9]{6}" maxlength="6" placeholder="123456" />
          <div class="field-error" id="admin-mfa-challenge-error" role="alert" style="margin-top:8px;"></div>
          <div style="display:flex;gap:8px;margin-top:16px;">
            <button type="button" class="btn btn-primary" id="admin-mfa-challenge-verify">Verify</button>
            <button type="button" class="btn btn-ghost" id="admin-mfa-challenge-signout">Sign out</button>
          </div>
        </section>`,
    });
    bindShellEvents();

    const codeInput = /** @type {HTMLInputElement | null} */ (
      rootEl.querySelector('#admin-mfa-challenge-code')
    );
    const errorEl = rootEl.querySelector('#admin-mfa-challenge-error');
    const verifyBtn = /** @type {HTMLButtonElement | null} */ (
      rootEl.querySelector('#admin-mfa-challenge-verify')
    );
    codeInput?.focus?.();

    const submit = async () => {
      const code = String(codeInput?.value || '').replace(/\s+/g, '');
      if (errorEl) errorEl.textContent = '';
      if (verifyBtn) verifyBtn.disabled = true;
      try {
        if (
          typeof auth.mfaListFactors !== 'function' ||
          typeof auth.mfaChallengeAndVerify !== 'function'
        ) {
          throw new Error('Multi-factor authentication is unavailable in this environment.');
        }
        const factors = await auth.mfaListFactors();
        const factor = factors.find((f) => f.status === 'verified');
        if (!factor) {
          throw new Error('No verified authenticator factor is enrolled for this account.');
        }
        await auth.mfaChallengeAndVerify({ factorId: factor.id, code });
        showToast('Identity verified.', 'success');
        await renderCurrentRoute({ animateRoute: true });
      } catch (err) {
        if (errorEl) {
          errorEl.textContent =
            err instanceof Error ? err.message : 'Verification failed. Try again.';
        }
        if (verifyBtn) verifyBtn.disabled = false;
        codeInput?.focus?.();
        codeInput?.select?.();
      }
    };

    verifyBtn?.addEventListener('click', submit);
    codeInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submit();
      }
    });
    rootEl
      .querySelector('#admin-mfa-challenge-signout')
      ?.addEventListener('click', () => performSignOut());
    return true;
  }

  async function renderCurrentRoute({ silent = false, animateRoute = false } = {}) {
    if (destroyed) return;
    const seq = ++renderSeq;
    const pathname = window.location.pathname || '/';
    const configErr = options.configError !== undefined ? options.configError : supabaseConfigError;
    if (configErr && !options.auth) {
      rootEl.innerHTML = renderAppLayout({
        session: null,
        currentPath: pathname,
        contentHtml: renderErrorState({
          title: 'Supabase Configuration Required',
          message: configErr,
        }),
      });
      return;
    }
    const matched = matchRoute(ROUTES, pathname);

    let session;
    let sessionCheckFailed = false;
    /** @type {import('../types/kord.d.ts').RecoveryState | null} */
    let recoveryState = null;
    /** @type {import('../types/kord.d.ts').OAuthCallbackState | null} */
    let oauthCallbackState = null;
    try {
      if (
        matched?.route.access === 'recovery' &&
        typeof auth.resolvePasswordRecoverySession === 'function'
      ) {
        recoveryState = await auth.resolvePasswordRecoverySession();
        session = recoveryState?.session || null;
      } else if (
        matched?.route.access === 'oauth_callback' &&
        typeof auth.resolveOAuthCallback === 'function'
      ) {
        oauthCallbackState = await auth.resolveOAuthCallback();
        session = oauthCallbackState?.session || null;
      } else {
        const result = await resolveSessionWithRetry();
        if (result.status === 'error') {
          // Transient failure: fall back to the last known session
          // instead of treating the user as signed out.
          sessionCheckFailed = true;
          session = lastKnownSession;
        } else {
          session = result.session;
        }
      }
    } catch {
      sessionCheckFailed = true;
      session =
        matched?.route.access === 'recovery' || matched?.route.access === 'oauth_callback'
          ? null
          : lastKnownSession;
      if (matched?.route.access === 'recovery') {
        recoveryState = {
          status: 'invalid_link',
          session: null,
          error: 'Unable to verify password recovery link. Please request a new reset link.',
        };
      } else if (matched?.route.access === 'oauth_callback') {
        oauthCallbackState = {
          status: 'error',
          session: null,
          error: 'Unable to verify Google sign-in callback. Please try again.',
        };
      }
    }

    if (seq !== renderSeq || destroyed) return;

    if (sessionCheckFailed && lastKnownAuth.userId) {
      showConnectionProblemToast();
    }

    let resolvedUserId = session?.user?.id || null;
    let resolvedRole = session?.user?.role || null;

    if (lastKnownAuth.initialized && !sessionCheckFailed) {
      if (lastKnownAuth.userId && !resolvedUserId) {
        const stillSignedIn = await confirmSessionEnded();
        if (seq !== renderSeq || destroyed) return;
        if (stillSignedIn?.user?.id) {
          session = stillSignedIn;
          resolvedUserId = stillSignedIn.user.id;
          resolvedRole = stillSignedIn.user.role || null;
        }
      }
      if (lastKnownAuth.userId && !resolvedUserId) {
        lastKnownAuth = { initialized: true, userId: null, role: null };
        lastKnownSession = null;
        closeModal();
        runSessionCleanup();
        rootEl.innerHTML = '';
        if (!localSignOutInProgress) {
          showToast('Your session ended. Please sign in again.', 'info');
        }
        if (pathname !== '/login') {
          window.history.replaceState({}, '', '/login');
          return renderCurrentRoute({ animateRoute: true });
        }
      } else if (
        lastKnownAuth.userId &&
        resolvedUserId &&
        (lastKnownAuth.userId !== resolvedUserId || lastKnownAuth.role !== resolvedRole)
      ) {
        lastKnownAuth = { initialized: true, userId: resolvedUserId, role: resolvedRole };
        closeModal();
        runSessionCleanup();
        rootEl.innerHTML = '';
        showToast(
          'Active account changed. Updating view to match the current session.',
          'info'
        );
        const dest = getHomePathForRole(resolvedRole);
        window.history.replaceState({}, '', dest);
        return renderCurrentRoute({ animateRoute: true });
      }
    }

    if (!sessionCheckFailed) {
      lastKnownAuth = {
        initialized: true,
        userId: resolvedUserId,
        role: resolvedRole,
      };
      lastKnownSession = session || null;
    } else if (!lastKnownAuth.initialized) {
      lastKnownAuth = { initialized: true, userId: null, role: null };
    }
    if (session) showClockSkewToastIfNeeded();
    currentUser = session?.user || null;
    const saveThemePref = typeof auth.saveThemePreference === 'function' ? auth.saveThemePreference : null;
    syncUserThemePreference(currentUser, {
      persistAccount:
        currentUser && saveThemePref
          ? (theme) => saveThemePref(theme)
          : null,
    });

    const role = resolvedRole;

    if (matched) {
      if (matched.route.access === 'oauth_callback') {
        if (oauthCallbackState?.status === 'authenticated' && session) {
          const dest = getHomePathForRole(role);
          window.history.replaceState({}, '', dest);
          return renderCurrentRoute({ animateRoute: true });
        }
      }

      if (matched.route.access === 'auth_page' && session) {
        if (auth.isPasswordRecoveryMode?.()) {
          window.history.replaceState({}, '', '/reset-password');
          return renderCurrentRoute({ animateRoute: true });
        }
        const dest = getHomePathForRole(role);
        window.history.replaceState({}, '', dest);
        return renderCurrentRoute({ animateRoute: true });
      }

      // Keep signed-in Admin strictly inside the /admin workspace even from '/'
      if (matched.route.access === 'public' && role === 'admin') {
        window.history.replaceState({}, '', '/admin');
        return renderCurrentRoute({ animateRoute: true });
      }

      // Guest user hitting ANY protected route (Explore, Opportunities, Skills, Dashboard, Admin)
      if ((matched.route.access === 'learner' || matched.route.access === 'admin' || matched.route.access === 'employer') && !session) {
        rootEl.innerHTML = '';
        showToast('Please sign in or create an account to continue.', 'info');
        window.history.replaceState({}, '', '/login');
        return renderCurrentRoute({ animateRoute: true });
      }

      // Learner attempting to access Admin route
      if (matched.route.access === 'admin' && role !== 'admin') {
        rootEl.innerHTML = renderAppLayout({
          session,
          currentPath: pathname,
          contentHtml:
            renderErrorState({
              title: 'Administrator access required',
              message: 'Learner accounts cannot view or access Administrator pages.',
            }) +
            `<div style="text-align:center; margin-top:16px;"><a href="/dashboard" data-link class="btn btn-primary btn-sm">Return to Learner Dashboard</a></div>`,
        });
        bindShellEvents();
        return;
      }

      // Admin at aal1 with a verified factor must complete MFA first.
      if (matched.route.access === 'admin' && role === 'admin' && session) {
        if (await renderAdminMfaChallengeIfNeeded(session, pathname)) {
          return;
        }
        if (seq !== renderSeq || destroyed) return;
      }

      // Admin attempting to access Learner-only routes (Explore, Opportunities, Dashboard, etc.)
      if ((matched.route.access === 'learner' || matched.route.access === 'employer') && role === 'admin') {
        rootEl.innerHTML = renderAppLayout({
          session,
          currentPath: pathname,
          contentHtml:
            renderErrorState({
              title: 'Administrator workspace isolation',
              message: 'Administrator accounts cannot view Learner accounts, Explore Skills, or Opportunities pages.',
            }) +
            `<div style="text-align:center; margin-top:16px;"><a href="/admin" data-link class="btn btn-primary btn-sm">Return to Admin Console</a></div>`,
        });
        bindShellEvents();
        return;
      }
    } else if (!session) {
      rootEl.innerHTML = '';
      window.history.replaceState({}, '', '/login');
      return renderCurrentRoute({ animateRoute: true });
    }

    if (!silent && !rootEl.innerHTML) {
      rootEl.innerHTML = renderAppLayout({
        session,
        currentPath: pathname,
        contentHtml: renderLoadingState(),
      });
    }

    try {
      let view;
      if (!matched) {
        view = {
          html:
            renderErrorState({
              title: 'Page not found',
              message: `No route matches "${pathname}".`,
            }) +
            `<div style="text-align:center; margin-top:16px;"><a href="${role === 'admin' ? '/admin' : session ? '/dashboard' : '/'}" data-link class="btn btn-primary btn-sm">Go home</a></div>`,
          bind() {},
        };
      } else {
        view = await matched.route.render({
          params: matched.params,
          session,
          auth,
          recoveryState,
          oauthCallbackState,
          signOut: performSignOut,
          currentPath: matched.path,
          navigate,
          rerender: (opts = { silent: true }) => renderCurrentRoute(opts),
          supabaseClient: options.supabaseClient,
        });
      }

      if (seq !== renderSeq || destroyed) return;

      const wrappedContent = animateRoute
        ? `<div class="view-enter">${view.html}</div>`
        : view.html;

      // Defence in depth for /reset-password: if a re-render happens
      // while the user is typing a new password (late auth event,
      // focus re-verification, …), carry the typed values and focus
      // across instead of silently clearing the boxes.
      /** @type {{ values: Record<string, string>; focusedId: string | null } | null} */
      let preservedResetInput = null;
      if (pathname === '/reset-password') {
        const values = /** @type {Record<string, string>} */ ({});
        for (const id of ['new-password', 'confirm-new-password']) {
          const el = /** @type {HTMLInputElement | null} */ (
            rootEl.querySelector(`#${id}`)
          );
          if (el && el.value) values[id] = el.value;
        }
        const activeId =
          typeof document !== 'undefined' ? document.activeElement?.id : null;
        if (Object.keys(values).length > 0) {
          preservedResetInput = {
            values,
            focusedId:
              activeId === 'new-password' || activeId === 'confirm-new-password'
                ? activeId
                : null,
          };
        }
      }

      rootEl.innerHTML = renderAppLayout({
        session,
        currentPath: matched?.path || pathname,
        contentHtml: wrappedContent,
      });

      bindShellEvents();
      if (typeof view.bind === 'function') {
        view.bind(rootEl);
      }

      if (preservedResetInput) {
        for (const [id, value] of Object.entries(preservedResetInput.values)) {
          const el = /** @type {HTMLInputElement | null} */ (
            rootEl.querySelector(`#${id}`)
          );
          if (el && !el.disabled) el.value = value;
        }
        if (preservedResetInput.focusedId) {
          const el = /** @type {HTMLInputElement | null} */ (
            rootEl.querySelector(`#${preservedResetInput.focusedId}`)
          );
          if (el && typeof el.focus === 'function') {
            el.focus();
            try {
              const end = el.value.length;
              el.setSelectionRange(end, end);
            } catch {
              // Selection APIs are unavailable in some environments.
            }
          }
        }
      }
    } catch (err) {
      if (seq !== renderSeq || destroyed) return;
      rootEl.innerHTML = renderAppLayout({
        session,
        currentPath: pathname,
        contentHtml: renderErrorState({
          title: 'Something went wrong',
          message: err instanceof Error ? err.message : 'An unexpected error occurred while rendering this view.',
          retryAction: true,
        }),
      });
      bindShellEvents();
      rootEl.querySelector('[data-retry]')?.addEventListener('click', () => renderCurrentRoute({ animateRoute: true }));
    }
  }

  async function performSignOut({
    redirectTo = '/login',
    toastMessage = 'Signed out.',
  } = {}) {
    if (localSignOutInProgress || destroyed) return;
    localSignOutInProgress = true;
    try {
      closeModal();
      rootEl.innerHTML = '';
      runSessionCleanup();
      await auth.signOut();
      lastKnownAuth = { initialized: true, userId: null, role: null };
      lastKnownSession = null;
      if (toastMessage) {
        showToast(toastMessage, 'info');
      }
      window.history.replaceState({}, '', redirectTo);
      await renderCurrentRoute({ animateRoute: true });
    } finally {
      localSignOutInProgress = false;
    }
  }

  function closeProfilePopover() {
    const popover = /** @type {HTMLElement | null} */ (
      rootEl.querySelector('#profile-preview-popover')
    );
    const toggle = /** @type {HTMLButtonElement | null} */ (
      rootEl.querySelector('[data-profile-toggle]')
    );
    if (popover) popover.hidden = true;
    if (toggle) toggle.setAttribute('aria-expanded', 'false');
  }

  function bindShellEvents() {
    applyThemeToDocument(getTheme());

    rootEl.querySelector('[data-sign-out]')?.addEventListener('click', () => {
      closeProfilePopover();
      performSignOut();
    });

    rootEl.querySelectorAll('[data-theme-toggle]').forEach((node) => {
      node.addEventListener('click', () => {
        const saveThemePref = typeof auth.saveThemePreference === 'function' ? auth.saveThemePreference : null;
        toggleTheme({
          userId: currentUser?.id || null,
          persistAccount:
            currentUser && saveThemePref
              ? (next) => saveThemePref(next)
              : null,
        });
      });
    });

    const profileToggle = /** @type {HTMLButtonElement | null} */ (
      rootEl.querySelector('[data-profile-toggle]')
    );
    const profilePopover = /** @type {HTMLElement | null} */ (
      rootEl.querySelector('#profile-preview-popover')
    );
    if (profileToggle && profilePopover) {
      profileToggle.addEventListener('click', (e) => {
        e.stopPropagation();
        const nextOpen = profilePopover.hidden;
        profilePopover.hidden = !nextOpen;
        profileToggle.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
      });
    }
  }

  /** @param {MouseEvent} e */
  const onDocumentClick = (e) => {
    const target = /** @type {Element | null} */ (e.target);
    if (target && !target.closest?.('[data-profile-menu]')) {
      closeProfilePopover();
    }
    const link = target?.closest?.('a[data-link]');
    if (!link) return;
    if (!rootEl.contains(link) && !link.closest?.('.modal-backdrop')) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const href = link.getAttribute('href');
    if (!href || href.startsWith('http')) return;
    e.preventDefault();
    if (link.hasAttribute('data-modal-close')) {
      closeModal();
    }
    navigate(href);
  };

  /** @param {KeyboardEvent} e */
  const onDocumentKeyDown = (e) => {
    if (e.key === 'Escape') {
      closeProfilePopover();
    }
  };

  const onPopState = () => {
    closeModal();
    renderCurrentRoute({ animateRoute: true });
  };

  const onWindowFocus = () => {
    scheduleVerifyActiveSession();
  };

  const onVisibilityChange = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      scheduleVerifyActiveSession();
    }
  };

  document.addEventListener('click', onDocumentClick);
  document.addEventListener('keydown', onDocumentKeyDown);
  window.addEventListener('popstate', onPopState);
  window.addEventListener('focus', onWindowFocus);
  document.addEventListener('visibilitychange', onVisibilityChange);

  const unsubscribeAuth =
    typeof auth.subscribeAuthChanges === 'function'
      ? auth.subscribeAuthChanges((payload) => {
          handleAuthChange(payload);
        })
      : () => {};

  const ready = renderCurrentRoute({ animateRoute: true });

  return {
    ready,
    navigate,
    verifyActiveSession,
    renderCurrentRoute,
    destroy() {
      destroyed = true;
      if (verifyDebounceTimer) {
        clearTimeout(verifyDebounceTimer);
        verifyDebounceTimer = null;
      }
      unsubscribeAuth();
      document.removeEventListener('click', onDocumentClick);
      document.removeEventListener('keydown', onDocumentKeyDown);
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('focus', onWindowFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    },
  };
}
