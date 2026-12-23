# Administrator MFA (TOTP) — SEC-06

AAL2 **is enforced** for the administrator account:

- After password/OAuth sign-in (aal1), an admin with a verified TOTP
  factor must complete the authenticator challenge before any admin
  page renders.
- The database `is_admin()` also requires an `aal2` JWT, so admin
  data and RPCs are unavailable at aal1 even if the UI is bypassed.
- An admin with **no verified factor** is sent to an enrol-first
  screen instead of a broken admin shell: enrol and verify a factor
  there, then continue.
- Removing the only verified factor blocks admin access at the next
  sign-in until a new factor is enrolled and verified. Losing the
  authenticator while a factor is enrolled requires break-glass
  recovery (Supabase dashboard factor removal) — Kord has no
  self-service recovery for that case.

## Enrol / replace a factor

1. Sign in to Kord as the administrator and complete the second-factor
   challenge if prompted.
2. Open **Governance & Audit** (`/admin/governance`).
3. In **Multi-factor authentication (authenticator app)**, choose
   **Enrol authenticator app**.
4. Scan the QR code with an authenticator app (or enter the secret
   manually), then type the app's current 6-digit code and choose
   **Verify and enrol**.
5. Confirm the factor shows as **Verified** before removing any older
   factor.
6. Store a backup of the secret / authenticator recovery codes offline.

If enrollment is abandoned halfway, an unverified factor remains
listed; remove it with **Remove factor** and enrol again for a fresh
QR code. **Cancel** during enrollment removes the unverified factor
automatically (best effort).
