# Administrator MFA (TOTP) enrollment — SEC-06

Kord now has TOTP multi-factor **enrollment** capability for the
administrator account. Enrollment is deliberately **not enforced**:
nothing in the app requires AAL2, so enrolling, abandoning enrollment,
or removing a factor can never lock the admin out of sign-in.
Enforcement (requiring a code at sign-in, and ideally RLS policies
that require `aal2` for admin writes) is a separate follow-up decision
to take only after enrollment is verified working.

## Enrol (Ibrahim, once)

1. Sign in to Kord as the administrator.
2. Open **Governance & Audit** (`/admin/governance`).
3. In **Multi-factor authentication (authenticator app)**, choose
   **Enrol authenticator app**.
4. Scan the QR code with an authenticator app (or enter the secret
   manually), then type the app's current 6-digit code and choose
   **Verify and enrol**.
5. Confirm the factor now shows as **Verified** in the list.
6. Store a backup of the secret / authenticator recovery codes offline.
   Losing the authenticator after future AAL2 enforcement would require
   Supabase dashboard recovery.

If enrollment is abandoned halfway, an unverified factor remains
listed; remove it with **Remove factor** and enrol again for a fresh
QR code. **Cancel** during enrollment removes the unverified factor
automatically (best effort).

## Also do in the Supabase dashboard (not code)

- Auth → Passwords: set minimum length to **10** (matches the client),
  enable **leaked-password protection**.
- Consider a second break-glass admin stored offline.
- Auth → Bot protection / captcha (SEC-13): only enable **after** a
  Turnstile/hCaptcha widget is wired into the sign-in/sign-up/reset
  forms. The repository already passes `captchaToken` through when a
  caller supplies one (`signIn`, `signUp`, `recoverPassword`), but no
  widget is rendered yet, so enabling captcha in the dashboard today
  would block all email/password auth. Wiring the widget also needs
  CSP additions (`script-src`/`frame-src`/`connect-src` for
  `https://challenges.cloudflare.com` if Turnstile is chosen).

## Follow-up: enforcing AAL2

When ready, enforcement needs, in order:

1. A sign-in step-up UI: after password sign-in, if
   `mfaAssuranceLevel()` reports `nextLevel: 'aal2'` and
   `currentLevel: 'aal1'`, challenge + verify before entering `/admin`.
2. RLS/RPC checks requiring `aal2` for admin mutations, so a stolen
   AAL1 session cannot act as admin even bypassing the UI.
3. A tested recovery path (dashboard factor removal) rehearsed before
   enforcement goes live.
