/**
 * Repository (Supabase data access): authRepository.js. Exports: createAuthService, getCurrentSession, getCurrentSessionResult, signIn, signUp, resendConfirmation.
 * Full documentation: docs/codebase/03-LIB-SERVICES-HOOKS.md
 */
import { supabase, requireSupabaseClient, resolveAuthRedirectUrl } from '../supabase.js';
import { extractFirstName } from '../greeting.js';
import { runSessionCleanup } from '../sessionLifecycle.js';
import { isValidEmail, MIN_PASSWORD_LENGTH } from '../validators.js';

function parseRecoveryCallbackFromUrl() {
  try {
    if (typeof window === 'undefined' || !window.location) {
      return {
        error: null,
        errorCode: null,
        errorDescription: null,
        code: null,
        flowId: null,
        tokenHash: null,
        type: null,
        hasAccessToken: false,
      };
    }
    const searchParams = new URLSearchParams(String(window.location.search || ''));
    const rawHash = String(window.location.hash || '').replace(/^#/, '');
    const hashParams = new URLSearchParams(rawHash);
    return {
      error: searchParams.get('error') || hashParams.get('error') || null,
      errorCode: searchParams.get('error_code') || hashParams.get('error_code') || null,
      errorDescription:
        searchParams.get('error_description') || hashParams.get('error_description') || null,
      code: searchParams.get('code') || null,
      flowId: searchParams.get('flow_id') || null,
      tokenHash: searchParams.get('token_hash') || null,
      type: searchParams.get('type') || hashParams.get('type') || null,
      hasAccessToken: Boolean(hashParams.get('access_token')),
    };
  } catch {
    return {
      error: null,
      errorCode: null,
      errorDescription: null,
      code: null,
      flowId: null,
      tokenHash: null,
      type: null,
      hasAccessToken: false,
    };
  }
}

function stripRecoveryParamsFromUrl() {
  try {
    if (typeof window === 'undefined' || !window.location || !window.history?.replaceState) {
      return;
    }
    const searchParams = new URLSearchParams(String(window.location.search || ''));
    const keysToStrip = [
      'code',
      'state',
      'flow_id',
      'token_hash',
      'type',
      'error',
      'error_code',
      'error_description',
    ];
    let changed = false;
    for (const key of keysToStrip) {
      if (searchParams.has(key)) {
        searchParams.delete(key);
        changed = true;
      }
    }
    const rawHash = String(window.location.hash || '');
    const hasAuthHash =
      rawHash.includes('access_token=') ||
      rawHash.includes('refresh_token=') ||
      rawHash.includes('type=recovery') ||
      rawHash.includes('error=');
    if (hasAuthHash) changed = true;
    if (!changed) return;

    const remainingQuery = searchParams.toString();
    const cleanUrl = `${window.location.pathname || '/reset-password'}${remainingQuery ? `?${remainingQuery}` : ''}`;
    window.history.replaceState(window.history.state || {}, '', cleanUrl);
  } catch {
    // Ignore history cleanup failures in constrained environments
  }
}

/**
 * @param {{ errorCode?: string | null; errorDescription?: string | null; rawMessage?: string | null }} [opts]
 * @returns {string}
 */
function mapRecoveryErrorMessage({ errorCode = null, errorDescription = null, rawMessage = null } = {}) {
  const combined = [errorCode, errorDescription, rawMessage].filter(Boolean).join(' ');
  if (errorCode === 'otp_expired' || /expired/i.test(combined)) {
    return 'This password reset link has expired. Request a new reset link to continue.';
  }
  if (/code verifier/i.test(combined)) {
    return 'This recovery link could not be verified in this browser tab. Open it in the same tab where you requested it, or request a new reset link.';
  }
  if (/invalid|already|used|not found|pkce|exchange/i.test(combined)) {
    return 'This password reset link is invalid or has already been used. Request a new reset link to continue.';
  }
  if (errorDescription || rawMessage) {
    return String(errorDescription || rawMessage).trim().slice(0, 220);
  }
  return 'This password reset link is invalid or has expired. Request a new reset link to continue.';
}

/**
 * @param {{ error?: string | null; errorCode?: string | null; errorDescription?: string | null; rawMessage?: string | null }} [opts]
 * @returns {string}
 */
function mapOAuthErrorMessage({ error = null, errorCode = null, errorDescription = null, rawMessage = null } = {}) {
  const combined = [error, errorCode, errorDescription, rawMessage].filter(Boolean).join(' ');
  if (error === 'access_denied' || errorCode === 'access_denied' || /denied|cancel/i.test(combined)) {
    return 'Google sign-in was cancelled. You can try again whenever you are ready.';
  }
  if (errorCode === 'bad_oauth_callback' || /state parameter missing|oauth state/i.test(combined)) {
    return 'Google sign-in could not be verified because the session state expired or was missing. Please try signing in again.';
  }
  if (/code verifier/i.test(combined)) {
    return 'Google sign-in could not be verified in this browser tab. Please start Google sign-in again from this tab.';
  }
  if (/suspended/i.test(combined)) {
    return 'This account has been suspended. Contact an administrator.';
  }
  if (/invalid|expired|already|used|exchange/i.test(combined)) {
    return 'This Google sign-in callback is invalid or has expired. Please try signing in again.';
  }
  if (errorDescription || rawMessage) {
    return String(errorDescription || rawMessage).trim().slice(0, 220);
  }
  return 'Unable to complete Google sign-in. Please try again.';
}

/**
 * Map a resetPasswordForEmail error to a user-safe message, or null
 * when the outcome must look identical to success (enumeration-safe:
 * Supabase already returns success for unknown emails, but never let a
 * server message reveal whether an account exists). Raw server text
 * is never shown: it leaks internals and reads as gibberish.
 *
 * @param {{ message?: string; code?: string; status?: number } | null | undefined} error
 * @returns {string | null}
 */
function mapRecoverPasswordError(error) {
  const message = String(error?.message || '');
  const code = String(error?.code || '');
  if (/captcha/i.test(message) || /captcha/i.test(code)) {
    return 'Security verification failed. Complete the verification check and try again.';
  }
  const waitMatch = message.match(/after (\d+) seconds?/i);
  if (waitMatch || /rate limit|too many requests|over_email_send_rate_limit/i.test(`${message} ${code}`)) {
    return waitMatch
      ? `Please wait ${waitMatch[1]} seconds before requesting another reset link.`
      : 'Too many reset requests. Please wait a few minutes and try again.';
  }
  if (/user not found|no user|not registered|does not exist/i.test(message)) {
    return null;
  }
  if (/invalid.*email|email.*invalid|unable to validate email/i.test(message)) {
    return 'Enter a valid email address.';
  }
  return 'Unable to send reset instructions right now. Please try again in a few minutes.';
}

/**
 * @param {{message?:string,code?:string}|null|undefined} error
 * @returns {string}
 */
function mapConfirmationError(error) {
  const message=String(error?.message||''); const code=String(error?.code||'');
  if(/captcha/i.test(message+code)) return 'Security verification failed. Complete the verification check and try again.';
  const wait=message.match(/after (\d+) seconds?/i);
  if(wait||/rate limit|too many|over_email_send_rate_limit/i.test(message+' '+code)) return wait?`Please wait ${wait[1]} seconds before requesting another confirmation email.`:'Too many confirmation emails requested. Please wait a few minutes and try again.';
  if(/invalid.*email|email.*invalid/i.test(message)) return 'Enter a valid email address.';
  return 'Unable to send a confirmation email right now. Please try again in a few minutes.';
}
/** @param {{message?:string,code?:string}|null|undefined} error */
function isEmailNotConfirmed(error){return /email_not_confirmed/i.test(String(error?.code||''))||/email not confirmed|confirm your email/i.test(String(error?.message||''));}
/** @param {{supabaseClient?: import('../../types/kord.d.ts').AppSupabaseClient | null}} [opts] @returns {import('../../types/kord.d.ts').AuthService} */
export function createAuthService({ supabaseClient = supabase } = {}) {
  let recoveryMode = false;
  let localAuthPendingCount = 0;
  /** @type {Map<string, { status: 'ready' | 'invalid_link'; error: string | null }>} */
  const processedRecoveryCallbacks = new Map();
  /** @type {Map<string, { status: 'authenticated' | 'error'; error: string | null }>} */
  const processedOAuthCallbacks = new Map();

  function getSupabaseClient() {
    return requireSupabaseClient(supabaseClient);
  }

  /**
   * Resolve an auth user into a session, distinguishing a genuine
   * signed-out/unavailable account from a transient failure (network,
   * token-refresh race, momentary profile-query error). Callers that
   * verify an existing session must treat 'error' as "unknown — keep
   * the current UI", never as a sign-out (SEC-14).
   *
   * @param {import('../../types/kord.d.ts').SupabaseAuthUserLike | null | undefined} authUser
   * @param {{ throwOnSuspended?: boolean }} [opts]
   * @returns {Promise<import('../../types/kord.d.ts').SessionResolution>}
   */
  async function buildSupabaseSessionResult(authUser, { throwOnSuspended = false } = {}) {
    if (!authUser) return { status: 'signed_out', session: null, error: null };
    const client = getSupabaseClient();
    let profile;
    let profileError;
    try {
      ({ data: profile, error: profileError } = await client
        .from('profiles')
        .select('id, email, first_name, full_name, role, account_status')
        .eq('id', authUser.id)
        .single());
    } catch (err) {
      return {
        status: 'error',
        session: null,
        error: err instanceof Error ? err : new Error('Unable to load user profile.'),
      };
    }

    const profileRecord = /** @type {Record<string, unknown> | null} */ (profile);
    const profileRole = profileRecord?.role;
    if (profileError || !profileRecord || (profileRole !== 'learner' && profileRole !== 'admin')) {
      if (profileError) {
        console.warn('Unable to load user profile:', profileError.message);
        // PGRST116 = no profile row: deterministic, account unavailable.
        // Anything else may be transient and must not end the session.
        if (profileError.code !== 'PGRST116') {
          return {
            status: 'error',
            session: null,
            error: new Error(profileError.message || 'Unable to load user profile.'),
          };
        }
      }
      return { status: 'signed_out', session: null, error: null };
    }

    const accountStatus =
      String(profileRecord.account_status || 'active') === 'suspended' ? 'suspended' : 'active';
    if (accountStatus !== 'active') {
      try {
        // Local scope: end this tab's session only, not every device.
        await client.auth.signOut({ scope: 'local' });
      } catch {
        // Ignore secondary signOut failure
      }
      if (throwOnSuspended) {
        throw new Error('This account has been suspended. Contact an administrator.');
      }
      return { status: 'signed_out', session: null, error: null };
    }

    const emailPrefix = String(authUser.email || 'user').split('@')[0];
    const meta = authUser.user_metadata || {};
    const fullName = String(
      profileRecord.full_name || meta.full_name || meta.name || emailPrefix
    );
    const firstName = String(
      profileRecord.first_name ||
        meta.first_name ||
        meta.given_name ||
        extractFirstName(fullName, emailPrefix)
    );

    const rawThemePref = meta.theme_preference;
    const themePreference =
      rawThemePref === 'light' || rawThemePref === 'dark' ? rawThemePref : null;

    return {
      status: 'authenticated',
      session: {
        user: {
          id: authUser.id,
          email: String(profileRecord.email || authUser.email || ''),
          firstName,
          fullName,
          role: profileRole,
          accountStatus,
          themePreference,
        },
      },
      error: null,
    };
  }

  /**
   * Backwards-compatible wrapper: session or null. New verification
   * code should use the *Result variants so transient errors are not
   * mistaken for a sign-out.
   *
   * @param {import('../../types/kord.d.ts').SupabaseAuthUserLike | null | undefined} authUser
   * @param {{ throwOnSuspended?: boolean }} [opts]
   * @returns {Promise<import('../../types/kord.d.ts').AuthSession | null>}
   */
  async function buildSupabaseSession(authUser, opts = {}) {
    const result = await buildSupabaseSessionResult(authUser, opts);
    return result.session;
  }

  /**
   * @returns {Promise<import('../../types/kord.d.ts').SessionResolution>}
   */
  async function getCurrentSessionResult() {
    if (!supabaseClient) return { status: 'signed_out', session: null, error: null };
    let sessionData;
    let error;
    try {
      ({ data: sessionData, error } = await supabaseClient.auth.getSession());
    } catch (err) {
      return {
        status: 'error',
        session: null,
        error: err instanceof Error ? err : new Error('Unable to verify session.'),
      };
    }
    if (error) {
      // A getSession error (network, refresh race) is not proof the
      // user signed out; report it as unknown so callers keep the UI.
      return {
        status: 'error',
        session: null,
        error: new Error(error.message || 'Unable to verify session.'),
      };
    }
    if (!sessionData?.session?.user) {
      recoveryMode = false;
      return { status: 'signed_out', session: null, error: null };
    }
    const cb = parseRecoveryCallbackFromUrl();
    if (cb.hasAccessToken && cb.type === 'recovery') {
      recoveryMode = true;
    }
    const result = await buildSupabaseSessionResult(sessionData.session.user);
    if (result.status === 'signed_out') {
      recoveryMode = false;
    }
    return result;
  }

  async function getCurrentSession() {
    const result = await getCurrentSessionResult();
    return result.session;
  }

  /** @param {{ email: string; password: string; captchaToken?: string }} creds */
  async function signIn({ email, password, captchaToken }) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    recoveryMode = false;
    runSessionCleanup();

    const client = getSupabaseClient();
    localAuthPendingCount += 1;
    try {
      const { data, error } = await client.auth.signInWithPassword({
        email: cleanEmail,
        password,
        // SEC-13 hook: only sent when a captcha widget supplied a token.
        ...(captchaToken ? { options: { captchaToken } } : {}),
      });
      if (error) {
        if (isEmailNotConfirmed(error)) {
          const err = /** @type {Error & {code?:string,email?:string}} */ (new Error('Please confirm your email before signing in. Check your inbox for the confirmation link, or resend it below.'));
          err.code='email_not_confirmed'; err.email=cleanEmail; throw err;
        }
        throw new Error(error.message);
      }
      const authUser = data?.user || data?.session?.user;
      if (authUser) {
        return await buildSupabaseSession(authUser, { throwOnSuspended: true });
      }
      return await getCurrentSession();
    } finally {
      localAuthPendingCount = Math.max(0, localAuthPendingCount - 1);
    }
  }

  /** @param {{ firstName: string; lastName: string; fullName?: string; email: string; password: string; captchaToken?: string }} creds */
  async function signUp({ firstName, lastName, fullName, email, password, captchaToken }) {
    if (!password || String(password).length < MIN_PASSWORD_LENGTH) {
      throw new Error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
    }
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanFirst = String(firstName || '').trim();
    const cleanLast = String(lastName || '').trim();
    const cleanFull =
      String(fullName || '').trim() || `${cleanFirst} ${cleanLast}`.trim();
    const resolvedFirst = cleanFirst || extractFirstName(cleanFull, cleanEmail.split('@')[0]);

    recoveryMode = false;
    runSessionCleanup();

    const client = getSupabaseClient();
    localAuthPendingCount += 1;
    try {
      const { data, error } = await client.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: {
            first_name: resolvedFirst,
            last_name: cleanLast,
            full_name: cleanFull,
          },
          emailRedirectTo: resolveAuthRedirectUrl('/auth/callback'),
          ...(captchaToken ? { captchaToken } : {}),
        },
      });
      if (error) throw new Error(error.message);
      if (data?.session?.user) {
        return buildSupabaseSession(data.session.user);
      }
      // Confirm-email ON: user created, no session until link clicked.
      // Also covers already-registered email (Supabase returns obfuscated
      // user with no session) without revealing which case it is.
      return /** @type {{confirmationRequired:true,email:string,session:null,user:null}} */ ({ confirmationRequired: true, email: cleanEmail, session: null, user: null });
    } finally {
      localAuthPendingCount = Math.max(0, localAuthPendingCount - 1);
    }
  }

  /** @param {string} email @param {{captchaToken?:string}} [opts] */
  async function resendConfirmation(email, { captchaToken } = {}) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) throw new Error('Enter a valid email address.');
    const client = getSupabaseClient();
    const authApi = /** @type {any} */ (client.auth);
    if (typeof authApi?.resend !== 'function') throw new Error('Unable to send a confirmation email right now. Please try again in a few minutes.');
    const { error } = await authApi.resend({ type: 'signup', email: cleanEmail, options: { emailRedirectTo: resolveAuthRedirectUrl('/auth/callback'), ...(captchaToken ? { captchaToken } : {}) } });
    if (error) throw new Error(mapConfirmationError(error));
    return { sent: true, email: cleanEmail, note: 'If that email needs confirmation, a new confirmation link has been sent.' };
  }

  /**
   * @param {string} email
   * @param {{ captchaToken?: string }} [opts]
   */
  async function recoverPassword(email, { captchaToken } = {}) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) {
      throw new Error('Enter a valid email address.');
    }

    const neutralNote =
      'If an account exists for that email, reset instructions have been sent.';

    const client = getSupabaseClient();
    const redirectTo = resolveAuthRedirectUrl('/reset-password');
    const authApi = /** @type {import('../../types/kord.d.ts').SupabaseAuthLike} */ (
      /** @type {unknown} */ (client.auth)
    );
    const resetOptions = {
      redirectTo,
      ...(captchaToken ? { captchaToken } : {}),
    };
    const result =
      typeof authApi?.resetPasswordForEmail === 'function'
        ? await authApi.resetPasswordForEmail(cleanEmail, resetOptions)
        : typeof authApi?.recoverPassword === 'function'
          ? await authApi.recoverPassword(cleanEmail, resetOptions)
          : null;
    if (result?.error) {
      const mapped = mapRecoverPasswordError(result.error);
      // null = must be indistinguishable from success.
      if (mapped) throw new Error(mapped);
    }
    return { sent: true, email: cleanEmail, note: neutralNote };
  }

  /**
   * @param {string} email
   * @param {{ captchaToken?: string }} [opts]
   */
  async function requestPasswordReset(email, opts = {}) {
    return recoverPassword(email, opts);
  }

  async function signInWithGoogle() {
    recoveryMode = false;
    runSessionCleanup();

    const client = getSupabaseClient();
    if (typeof client.auth?.signInWithOAuth !== 'function') {
      throw new Error('Google Sign-In is unavailable in this environment.');
    }

    const redirectTo = resolveAuthRedirectUrl('/auth/callback');
    localAuthPendingCount += 1;
    try {
      const { data, error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          queryParams: {
            prompt: 'select_account',
          },
        },
      });
      if (error) {
        throw new Error(error.message || 'Unable to start Google Sign-In.');
      }
      if (!data?.url) {
        throw new Error('Google Sign-In did not return an authorization URL.');
      }
      return {
        provider: 'google',
        url: data.url,
        redirectTo,
      };
    } finally {
      localAuthPendingCount = Math.max(0, localAuthPendingCount - 1);
    }
  }

  /** @returns {Promise<import('../../types/kord.d.ts').OAuthCallbackState>} */
  async function resolveOAuthCallback() {
    const cb = parseRecoveryCallbackFromUrl();
    const isConfirmation = cb.type === 'signup' || cb.type === 'email';
    if (cb.tokenHash && isConfirmation) {
      const cacheKey = `confirm:${cb.tokenHash}`;
      stripRecoveryParamsFromUrl();
      const cached = processedOAuthCallbacks.get(cacheKey);
      if (cached) { const session = await getCurrentSession(); return cached.status==='authenticated'&&session?{status:'authenticated',session,error:null,kind:'confirmation'}:{status:'error',session,error:cached.error,kind:'confirmation'}; }
      const authApi = supabaseClient ? /** @type {any} */ (supabaseClient.auth) : null;
      if (!authApi || typeof authApi.verifyOtp !== 'function') { const msg='This confirmation link is invalid or cannot be verified. Request a new confirmation email below.'; processedOAuthCallbacks.set(cacheKey,{status:'error',error:msg}); return {status:'error',session:await getCurrentSession(),error:msg,kind:'confirmation'}; }
      const existingSession = await getCurrentSession();
      const { data, error } = await authApi.verifyOtp({ token_hash: cb.tokenHash, type: cb.type });
      if (error || !data?.session?.user) { const msg=/expired/i.test(String(error?.message||''))?'This confirmation link has expired. Request a new confirmation email below.':'This confirmation link is invalid or has already been used. Request a new confirmation email below, or sign in if you already confirmed.'; processedOAuthCallbacks.set(cacheKey,{status:'error',error:msg}); return {status:'error',session:existingSession,error:msg,kind:'confirmation'}; }
      let hydrated; try{hydrated=await buildSupabaseSession(data.session.user,{throwOnSuspended:true});}catch(err){const msg=err instanceof Error?err.message:'Unable to complete confirmation.';processedOAuthCallbacks.set(cacheKey,{status:'error',error:msg});return{status:'error',session:null,error:msg,kind:'confirmation'};}
      if(!hydrated){const msg='Your learner profile could not be initialized. Please try signing in again.';processedOAuthCallbacks.set(cacheKey,{status:'error',error:msg});return{status:'error',session:null,error:msg,kind:'confirmation'};}
      recoveryMode=false; processedOAuthCallbacks.set(cacheKey,{status:'authenticated',error:null});
      return {status:'authenticated',session:hydrated,error:null,kind:'confirmation'};
    }
    if (isConfirmation && cb.hasAccessToken && !cb.error) {
      stripRecoveryParamsFromUrl();
      const session = await getCurrentSession();
      if (session) return {status:'authenticated',session,error:null,kind:'confirmation'};
      return {status:'error',session:null,error:'This confirmation link is invalid or has expired. Request a new confirmation email below.',kind:'confirmation'};
    }

    if (cb.error || cb.errorCode || cb.errorDescription) {
      stripRecoveryParamsFromUrl();
      const existingSession = await getCurrentSession();
      return {
        status: 'error',
        session: existingSession,
        error: isConfirmation || cb.errorCode==='otp_expired' ? 'This confirmation link is invalid or has expired. Request a new confirmation email below.' : mapOAuthErrorMessage(cb),
        kind: isConfirmation || cb.errorCode==='otp_expired' ? 'confirmation' : 'oauth',
      };
    }

    if (cb.code) {
      const cacheKey = `oauth:${cb.code}`;
      const cached = processedOAuthCallbacks.get(cacheKey);
      if (cached) {
        stripRecoveryParamsFromUrl();
        const session = await getCurrentSession();
        if (cached.status === 'authenticated' && session) {
          return { status: 'authenticated', session, error: null };
        }
        return {
          status: 'error',
          session,
          error: cached.error || mapOAuthErrorMessage(),
        };
      }

      if (!supabaseClient) {
        stripRecoveryParamsFromUrl();
        const msg = 'Google Sign-In callback cannot be verified without Supabase configuration.';
        processedOAuthCallbacks.set(cacheKey, { status: 'error', error: msg });
        return { status: 'error', session: null, error: msg };
      }

      const preSession = await getCurrentSession();
      const stillHasCode = Boolean(parseRecoveryCallbackFromUrl().code);

      if (!stillHasCode && preSession) {
        recoveryMode = false;
        processedOAuthCallbacks.set(cacheKey, { status: 'authenticated', error: null });
        return { status: 'authenticated', session: preSession, error: null };
      }

      const authApi = /** @type {import('../../types/kord.d.ts').SupabaseAuthLike} */ (
        /** @type {unknown} */ (supabaseClient.auth)
      );
      if (typeof authApi?.exchangeCodeForSession !== 'function') {
        stripRecoveryParamsFromUrl();
        const msg = 'Google Sign-In code exchange is unavailable.';
        processedOAuthCallbacks.set(cacheKey, { status: 'error', error: msg });
        return { status: 'error', session: preSession, error: msg };
      }

      localAuthPendingCount += 1;
      try {
        const { data, error } = cb.flowId
          ? await authApi.exchangeCodeForSession(cb.code, { flowId: cb.flowId })
          : await authApi.exchangeCodeForSession(cb.code);
        stripRecoveryParamsFromUrl();

        if (error || !data?.session?.user) {
          const msg = mapOAuthErrorMessage({
            rawMessage: error?.message || 'Invalid or expired Google sign-in code.',
          });
          processedOAuthCallbacks.set(cacheKey, { status: 'error', error: msg });
          return { status: 'error', session: preSession, error: msg };
        }

        let hydrated = null;
        try {
          hydrated = await buildSupabaseSession(data.session.user, { throwOnSuspended: true });
        } catch (err) {
          const msg = mapOAuthErrorMessage({
            rawMessage: err instanceof Error ? err.message : null,
          });
          processedOAuthCallbacks.set(cacheKey, { status: 'error', error: msg });
          return { status: 'error', session: null, error: msg };
        }

        if (!hydrated) {
          try {
            await supabaseClient.auth.signOut({ scope: 'local' });
          } catch {
            // Ignore secondary signOut failure
          }
          const msg = 'Your learner profile could not be initialized. Please try signing in again.';
          processedOAuthCallbacks.set(cacheKey, { status: 'error', error: msg });
          return { status: 'error', session: null, error: msg };
        }

        recoveryMode = false;
        processedOAuthCallbacks.set(cacheKey, { status: 'authenticated', error: null });
        return { status: 'authenticated', session: hydrated, error: null };
      } finally {
        localAuthPendingCount = Math.max(0, localAuthPendingCount - 1);
      }
    }

    stripRecoveryParamsFromUrl();
    const session = await getCurrentSession();
    if (session) {
      recoveryMode = false;
      return { status: 'authenticated', session, error: null };
    }

    return {
      status: 'missing_callback',
      session: null,
      error: 'No Google sign-in response was found. Start sign-in again from the login page.',
    };
  }

  /** @returns {Promise<import('../../types/kord.d.ts').RecoveryState>} */
  async function resolvePasswordRecoverySession() {
    const cb = parseRecoveryCallbackFromUrl();

    if (cb.error || cb.errorCode || cb.errorDescription) {
      stripRecoveryParamsFromUrl();
      const existingSession = await getCurrentSession();
      return {
        status: 'invalid_link',
        session: existingSession,
        error: mapRecoveryErrorMessage(cb),
      };
    }

    if (cb.tokenHash) {
      const cacheKey = `token_hash:${cb.tokenHash}`;
      stripRecoveryParamsFromUrl();

      const cached = processedRecoveryCallbacks.get(cacheKey);
      if (cached) {
        const session = await getCurrentSession();
        if (cached.status === 'ready' && session) {
          return { status: 'ready', session, error: null };
        }
        return {
          status: 'invalid_link',
          session,
          error: cached.error || mapRecoveryErrorMessage(),
        };
      }

      if (cb.type && cb.type !== 'recovery') {
        const msg = 'This link is not a valid password recovery link.';
        processedRecoveryCallbacks.set(cacheKey, { status: 'invalid_link', error: msg });
        return { status: 'invalid_link', session: await getCurrentSession(), error: msg };
      }

      const authApi = supabaseClient
        ? /** @type {import('../../types/kord.d.ts').SupabaseAuthLike} */ (
            /** @type {unknown} */ (supabaseClient.auth)
          )
        : null;
      if (!supabaseClient || typeof authApi?.verifyOtp !== 'function') {
        const msg = 'This password reset link is invalid or cannot be verified in this environment.';
        processedRecoveryCallbacks.set(cacheKey, { status: 'invalid_link', error: msg });
        return { status: 'invalid_link', session: await getCurrentSession(), error: msg };
      }

      const existingSession = await getCurrentSession();
      const { data, error } = await authApi.verifyOtp({
        token_hash: cb.tokenHash,
        type: 'recovery',
      });
      if (error || !data?.session?.user) {
        const msg = mapRecoveryErrorMessage({ rawMessage: error?.message ?? null });
        processedRecoveryCallbacks.set(cacheKey, { status: 'invalid_link', error: msg });
        return { status: 'invalid_link', session: existingSession, error: msg };
      }

      recoveryMode = true;
      const hydrated = await buildSupabaseSession(data.session.user);
      if (!hydrated) {
        const msg = 'This account is unavailable or suspended. Contact an administrator.';
        processedRecoveryCallbacks.set(cacheKey, { status: 'invalid_link', error: msg });
        return { status: 'invalid_link', session: null, error: msg };
      }
      processedRecoveryCallbacks.set(cacheKey, { status: 'ready', error: null });
      return { status: 'ready', session: hydrated, error: null };
    }

    if (cb.code) {
      const cacheKey = `code:${cb.code}`;
      const cached = processedRecoveryCallbacks.get(cacheKey);
      if (cached) {
        stripRecoveryParamsFromUrl();
        const session = await getCurrentSession();
        if (cached.status === 'ready' && session) {
          return { status: 'ready', session, error: null };
        }
        return {
          status: 'invalid_link',
          session,
          error: cached.error || mapRecoveryErrorMessage(),
        };
      }

      if (!supabaseClient) {
        stripRecoveryParamsFromUrl();
        const msg = 'This password reset link cannot be verified without Supabase configuration.';
        processedRecoveryCallbacks.set(cacheKey, { status: 'invalid_link', error: msg });
        return { status: 'invalid_link', session: null, error: msg };
      }

      const preSession = await getCurrentSession();
      const stillHasCode = Boolean(parseRecoveryCallbackFromUrl().code);

      if (!stillHasCode && preSession) {
        recoveryMode = true;
        processedRecoveryCallbacks.set(cacheKey, { status: 'ready', error: null });
        return { status: 'ready', session: preSession, error: null };
      }

      const authApi = /** @type {import('../../types/kord.d.ts').SupabaseAuthLike} */ (
        /** @type {unknown} */ (supabaseClient.auth)
      );
      if (typeof authApi?.exchangeCodeForSession !== 'function') {
        stripRecoveryParamsFromUrl();
        const msg = 'Password recovery code exchange is unavailable.';
        processedRecoveryCallbacks.set(cacheKey, { status: 'invalid_link', error: msg });
        return { status: 'invalid_link', session: preSession, error: msg };
      }

      const { data, error } = cb.flowId
        ? await authApi.exchangeCodeForSession(cb.code, { flowId: cb.flowId })
        : await authApi.exchangeCodeForSession(cb.code);
      stripRecoveryParamsFromUrl();

      if (error || !data?.session?.user) {
        const msg = mapRecoveryErrorMessage({
          rawMessage: error?.message || 'Invalid or expired recovery code.',
        });
        processedRecoveryCallbacks.set(cacheKey, { status: 'invalid_link', error: msg });
        return { status: 'invalid_link', session: preSession, error: msg };
      }

      recoveryMode = true;
      const hydrated = await buildSupabaseSession(data.session.user);
      if (!hydrated) {
        const msg = 'This account is unavailable or suspended. Contact an administrator.';
        processedRecoveryCallbacks.set(cacheKey, { status: 'invalid_link', error: msg });
        return { status: 'invalid_link', session: null, error: msg };
      }

      processedRecoveryCallbacks.set(cacheKey, { status: 'ready', error: null });
      return { status: 'ready', session: hydrated, error: null };
    }

    const session = await getCurrentSession();
    if (cb.type === 'recovery') {
      stripRecoveryParamsFromUrl();
      if (session) {
        recoveryMode = true;
        return { status: 'ready', session, error: null };
      }
      return {
        status: 'invalid_link',
        session: null,
        error: 'This password reset link is invalid, expired, or incomplete. Request a new reset link.',
      };
    }

    if (session) {
      return { status: 'ready', session, error: null };
    }

    return { status: 'missing_session', session: null, error: null };
  }

  /** @param {string} newPassword */
  async function updatePassword(newPassword) {
    const cleanPassword = String(newPassword || '');
    if (cleanPassword.length < MIN_PASSWORD_LENGTH) {
      throw new Error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
    }
    if (cleanPassword.length > 128) {
      throw new Error('Password must be 128 characters or fewer.');
    }

    const client = getSupabaseClient();
    const { data: sessionData, error: sessionErr } = await client.auth.getSession();
    if (sessionErr || !sessionData?.session?.user) {
      throw new Error('Active password recovery or authenticated session required.');
    }
    const { error } = await client.auth.updateUser({ password: cleanPassword });
    if (error) {
      const raw = String(error.message || '');
      if (/same.*password|different from (the )?old/i.test(raw)) {
        throw new Error('Choose a password different from your current one.');
      }
      if (/session|jwt|token|not authenticated|auth session missing/i.test(raw)) {
        throw new Error(
          'Your reset session has expired. Request a new reset link and try again.'
        );
      }
      if (/weak|pwned|compromised/i.test(raw)) {
        throw new Error(
          'That password is too weak or has appeared in a data breach. Choose a stronger one.'
        );
      }
      throw new Error('Unable to update your password. Please try again.');
    }
    recoveryMode = false;
    stripRecoveryParamsFromUrl();
    // A reset may follow account compromise: revoke every OTHER
    // session so old sign-ins cannot outlive the password change.
    // This session stays signed in; MFA factors are untouched, so an
    // admin still needs AAL2 before admin pages/data unlock.
    try {
      if (typeof client.auth.signOut === 'function') {
        await client.auth.signOut({ scope: 'others' });
      }
    } catch {
      // Best-effort: the password change itself already succeeded.
    }
    return getCurrentSession();
  }

  /**
   * @param {{ firstName?: string; fullName?: string; role?: string }} profile
   * @returns {Promise<Omit<import('../../types/kord.d.ts').KordUser, 'accountStatus'> | null>}
   */
  async function updateOwnProfile({ firstName, fullName, role }) {
    if (role !== undefined) {
      throw new Error('Profile roles cannot be modified by users.');
    }

    const cleanFirst = String(firstName || '').trim();
    const cleanFull = String(fullName || '').trim();

    const client = getSupabaseClient();
    const { data: sessionData, error: sessionErr } = await client.auth.getSession();
    if (sessionErr || !sessionData.session) {
      throw new Error('Authentication required.');
    }
    const uid = sessionData.session.user.id;
    const { data, error } = await client
      .from('profiles')
      .update({
        first_name: cleanFirst,
        full_name: cleanFull,
      })
      .eq('id', uid)
      .select('id, email, first_name, full_name, role')
      .single();
    if (error) throw new Error(error.message);
    const updated = /** @type {Record<string, unknown>} */ (data || {});
    return {
      id: String(updated.id || uid),
      email: String(updated.email || ''),
      firstName: String(updated.first_name || ''),
      fullName: String(updated.full_name || ''),
      role: updated.role === 'admin' ? 'admin' : 'learner',
    };
  }

  async function signOut() {
    recoveryMode = false;
    runSessionCleanup();

    const client = getSupabaseClient();
    localAuthPendingCount += 1;
    try {
      // Explicit local scope: signing out here must not revoke the
      // user's sessions on other tabs/devices (supabase-js defaults
      // to global scope, which caused surprise sign-outs elsewhere).
      await client.auth.signOut({ scope: 'local' });
    } finally {
      localAuthPendingCount = Math.max(0, localAuthPendingCount - 1);
    }
  }

  function isPasswordRecoveryMode() {
    return recoveryMode;
  }

  /**
   * @param {(payload: import('../../types/kord.d.ts').AuthChangePayload) => void} listener
   * @returns {() => void}
   */
  function subscribeAuthChanges(listener) {
    if (typeof listener !== 'function' || !supabaseClient) return () => {};

    let active = true;
    let eventSeq = 0;

    const { data } = supabaseClient.auth.onAuthStateChange((event, rawSession) => {
      if (!active) return;
      // TOKEN_REFRESHED: same user, same role — nothing for the UI
      // to resync. Hydrating the profile here ran a REST query whose
      // getSession() could itself trigger the next refresh, making
      // refresh self-sustaining on a clock-skewed device (the
      // 2026-12-23 refresh storm). INITIAL_SESSION: the app's first
      // route render resolves the session itself; a stale null
      // INITIAL_SESSION landing after SIGNED_IN must never read as
      // a sign-out. Focus re-verification still catches real
      // cross-tab changes.
      if (event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION') return;
      const seq = ++eventSeq;
      const initiatedLocally = localAuthPendingCount > 0;

      // Schedule async profile hydration outside Supabase's internal auth lock
      Promise.resolve().then(async () => {
        if (!active || seq !== eventSeq) return;

        if (event === 'SIGNED_OUT') {
          recoveryMode = false;
          runSessionCleanup();
          listener({
            event: 'SIGNED_OUT',
            rawEvent: event,
            session: null,
            crossTab: !initiatedLocally,
          });
          return;
        }

        if (event === 'PASSWORD_RECOVERY') {
          recoveryMode = true;
        } else if (event === 'SIGNED_IN') {
          const cb = parseRecoveryCallbackFromUrl();
          if (!(cb.hasAccessToken && cb.type === 'recovery')) {
            recoveryMode = false;
          }
        }

        const resolved = rawSession?.user
          ? await buildSupabaseSessionResult(rawSession.user)
          : { status: 'signed_out', session: null, error: null };

        if (!active || seq !== eventSeq) return;

        if (resolved.status === 'error') {
          // Transient hydration failure: keep the current UI rather
          // than notifying a null session, which reads as sign-out.
          console.warn('Unable to verify session change:', resolved.error?.message);
          return;
        }

        listener({
          event,
          rawEvent: event,
          session: resolved.session,
          crossTab: !initiatedLocally,
        });
      });
    });

    return () => {
      active = false;
      data?.subscription?.unsubscribe?.();
    };
  }

  /**
   * Persist user's theme preference in Supabase Auth user_metadata without modifying DB schema.
   * @param {'light' | 'dark'} theme
   * @returns {Promise<'light' | 'dark' | null>}
   */
  async function saveThemePreference(theme) {
    if (theme !== 'light' && theme !== 'dark') return null;
    if (!supabaseClient) return null;
    const { data: sessionData, error: sessionErr } = await supabaseClient.auth.getSession();
    if (sessionErr || !sessionData?.session?.user) return null;
    const { error } = await supabaseClient.auth.updateUser({
      data: { theme_preference: theme },
    });
    if (error) {
      return null;
    }
    return theme;
  }

  // -------------------------------------------------------------------
  // SEC-06: TOTP MFA for the admin account. AAL2 is enforced in the
  // database (is_admin() requires auth.jwt aal='aal2') and the app
  // shell challenges an aal1 admin session before rendering admin
  // pages. Break-glass: project owner deletes the factor in the
  // Supabase dashboard (Authentication -> Users), then is_admin()
  // must be temporarily relaxed by SQL if access is still blocked.
  // -------------------------------------------------------------------
  function getMfaApi() {
    const client = getSupabaseClient();
    const mfa = client.auth?.mfa;
    if (!mfa || typeof mfa.enroll !== 'function' || typeof mfa.listFactors !== 'function') {
      throw new Error('Multi-factor authentication is unavailable in this environment.');
    }
    return mfa;
  }

  /** @returns {Promise<import('../../types/kord.d.ts').MfaFactor[]>} */
  async function mfaListFactors() {
    const { data, error } = await getMfaApi().listFactors();
    if (error) throw new Error(error.message);
    const factors = Array.isArray(data?.all) ? data.all : [];
    return factors.map((f) => ({
      id: String(f.id || ''),
      factorType: String(f.factor_type || /** @type {any} */ (f).factorType || 'totp'),
      friendlyName: String(f.friendly_name || /** @type {any} */ (f).friendlyName || ''),
      status: String(f.status || ''),
      createdAt: f.created_at ? String(f.created_at) : undefined,
    }));
  }

  /**
   * Starts TOTP enrollment. The returned factor is UNVERIFIED until
   * mfaChallengeAndVerify succeeds with a code from the authenticator.
   * @param {{ friendlyName?: string }} [opts]
   * @returns {Promise<import('../../types/kord.d.ts').MfaEnrollment>}
   */
  async function mfaEnrollTotp({ friendlyName = 'Kord admin' } = {}) {
    const { data, error } = await getMfaApi().enroll({
      factorType: 'totp',
      friendlyName,
    });
    if (error) throw new Error(error.message);
    if (!data?.id || !data?.totp?.secret) {
      throw new Error('MFA enrollment did not return a TOTP secret.');
    }
    return {
      factorId: String(data.id),
      qrCode: String(data.totp.qr_code || ''),
      secret: String(data.totp.secret),
      uri: String(data.totp.uri || ''),
    };
  }

  /** @param {{ factorId: string }} opts */
  async function mfaChallenge({ factorId }) {
    const { data, error } = await getMfaApi().challenge({ factorId });
    if (error) throw new Error(error.message);
    return { challengeId: String(data?.id || '') };
  }

  /** @param {{ factorId: string; challengeId: string; code: string }} opts */
  async function mfaVerify({ factorId, challengeId, code }) {
    const cleanCode = String(code || '').replace(/\s+/g, '');
    if (!/^\d{6}$/.test(cleanCode)) {
      throw new Error('Enter the 6-digit code from your authenticator app.');
    }
    const { data, error } = await getMfaApi().verify({
      factorId,
      challengeId,
      code: cleanCode,
    });
    if (error) throw new Error(error.message);
    return data || null;
  }

  /** @param {{ factorId: string; code: string }} opts */
  async function mfaChallengeAndVerify({ factorId, code }) {
    const cleanCode = String(code || '').replace(/\s+/g, '');
    if (!/^\d{6}$/.test(cleanCode)) {
      throw new Error('Enter the 6-digit code from your authenticator app.');
    }
    const mfa = getMfaApi();
    if (typeof mfa.challengeAndVerify === 'function') {
      const { data, error } = await mfa.challengeAndVerify({
        factorId,
        code: cleanCode,
      });
      if (error) throw new Error(error.message);
      return data || null;
    }
    const { challengeId } = await mfaChallenge({ factorId });
    return mfaVerify({ factorId, challengeId, code: cleanCode });
  }

  /** @param {{ factorId: string }} opts */
  async function mfaUnenroll({ factorId }) {
    const { data, error } = await getMfaApi().unenroll({ factorId });
    if (error) throw new Error(error.message);
    return data || null;
  }

  /** @returns {Promise<{ currentLevel: string | null; nextLevel: string | null }>} */
  async function mfaAssuranceLevel() {
    const mfa = getMfaApi();
    if (typeof mfa.getAuthenticatorAssuranceLevel !== 'function') {
      return { currentLevel: null, nextLevel: null };
    }
    const { data, error } = await mfa.getAuthenticatorAssuranceLevel();
    if (error) throw new Error(error.message);
    return {
      currentLevel: data?.currentLevel || null,
      nextLevel: data?.nextLevel || null,
    };
  }

  return {
    getCurrentSession,
    getCurrentSessionResult,
    signIn,
    signUp,
    resendConfirmation,
    mfaListFactors,
    mfaEnrollTotp,
    mfaChallenge,
    mfaVerify,
    mfaChallengeAndVerify,
    mfaUnenroll,
    mfaAssuranceLevel,
    signInWithGoogle,
    resolveOAuthCallback,
    recoverPassword,
    requestPasswordReset,
    resolvePasswordRecoverySession,
    updatePassword,
    updateOwnProfile,
    saveThemePreference,
    signOut,
    isPasswordRecoveryMode,
    subscribeAuthChanges,
  };
}

const defaultAuthService = createAuthService();

export const getCurrentSession = defaultAuthService.getCurrentSession;
export const getCurrentSessionResult = defaultAuthService.getCurrentSessionResult;
export const signIn = defaultAuthService.signIn;
export const signUp = defaultAuthService.signUp;
export const resendConfirmation = defaultAuthService.resendConfirmation;
export const signInWithGoogle = defaultAuthService.signInWithGoogle;
export const resolveOAuthCallback = defaultAuthService.resolveOAuthCallback;
export const recoverPassword = defaultAuthService.recoverPassword;
export const requestPasswordReset = defaultAuthService.requestPasswordReset;
export const resolvePasswordRecoverySession = defaultAuthService.resolvePasswordRecoverySession;
export const updatePassword = defaultAuthService.updatePassword;
export const updateOwnProfile = defaultAuthService.updateOwnProfile;
export const saveThemePreference = defaultAuthService.saveThemePreference;
export const signOut = defaultAuthService.signOut;
export const isPasswordRecoveryMode = defaultAuthService.isPasswordRecoveryMode;
export const subscribeAuthChanges = defaultAuthService.subscribeAuthChanges;
export const mfaListFactors = defaultAuthService.mfaListFactors;
export const mfaEnrollTotp = defaultAuthService.mfaEnrollTotp;
export const mfaChallenge = defaultAuthService.mfaChallenge;
export const mfaVerify = defaultAuthService.mfaVerify;
export const mfaChallengeAndVerify = defaultAuthService.mfaChallengeAndVerify;
export const mfaUnenroll = defaultAuthService.mfaUnenroll;
export const mfaAssuranceLevel = defaultAuthService.mfaAssuranceLevel;

// =========================================================================
// Protected Admin User Governance & Audit History APIs
// =========================================================================
/**
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 * @returns {Promise<Omit<import('../../types/kord.d.ts').KordUser, 'lastName'>[]>}
 */
export async function adminListUsers(clientOverride = supabase) {
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client.rpc('admin_list_users');
  if (error) throw new Error(error.message);
  return (/** @type {Record<string, unknown>[]} */ (data || [])).map((u) => ({
    id: String(u.id || ''),
    email: String(u.email || ''),
    firstName: String(u.first_name || ''),
    fullName: String(u.full_name || ''),
    role: u.role === 'admin' ? 'admin' : 'learner',
    accountStatus: u.account_status === 'suspended' ? 'suspended' : 'active',
    createdAt: u.created_at ? String(u.created_at) : undefined,
  }));
}

/**
 * @param {{
 *   targetUserId: string;
 *   newStatus: import('../../types/kord.d.ts').AccountStatus;
 *   reason?: string;
 *   actorId?: string | null;
 * }} opts
 * @param {import('../../types/kord.d.ts').AppSupabaseClient | null} [clientOverride]
 */
export async function adminSetAccountStatus(
  { targetUserId, newStatus, reason = '' },
  clientOverride = supabase
) {
  if (!['active', 'suspended'].includes(newStatus)) {
    throw new Error('Invalid account status: must be active or suspended.');
  }
  const cleanReason = String(reason || '').trim();
  const client = requireSupabaseClient(clientOverride);
  const { data, error } = await client.rpc('admin_set_account_status', {
    p_target_user_id: targetUserId,
    p_new_status: newStatus,
    p_reason: cleanReason,
  });
  if (error) throw new Error(error.message);
  return data;
}

/**
 * @param {{
 *   limit?: number;
 *   supabaseClient?: import('../../types/kord.d.ts').AppSupabaseClient | null;
 * }} [opts]
 */
export async function adminListAuditLogs({ limit = 100, supabaseClient = supabase } = {}) {
  const safeLimit = Math.max(1, Math.min(250, Number(limit || 100)));
  const client = requireSupabaseClient(supabaseClient);
  const { data, error } = await client
    .from('admin_audit_logs')
    .select('id, actor_id, actor_role, action, target_table, target_id, before_data, after_data, created_at')
    .order('created_at', { ascending: false })
    .limit(safeLimit);
  if (error) throw new Error(error.message);
  return (data || []).map((row) => ({
    id: row.id,
    actorId: row.actor_id,
    actorRole: row.actor_role,
    action: row.action,
    targetTable: row.target_table,
    targetId: row.target_id,
    beforeData: row.before_data,
    afterData: row.after_data,
    createdAt: row.created_at,
  }));
}
