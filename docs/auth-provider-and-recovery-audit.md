# Authentication provider and recovery readiness audit

**Scope:** source-code review of the Stage 30 application branch on 6 December 2026. No Supabase user rows, credential values, database contents, production resources, or environment-variable values were read or changed.

## Findings

GirlLoop currently has a custom application authentication authority:

- The browser sends signup and login requests to `/api/auth/signup` and `/api/auth/login`.
- The server stores the app password hash in `girlloop_app_accounts.password_hash` and verifies it through the app's scrypt-based password verification in `src/server/store.ts`.
- The browser also called Supabase Auth `signUp()` and `signInWithPassword()`, but ignored errors and continued with the custom app API. This could create a second, unsynchronized identity/session when Supabase Auth is configured.
- Supabase Auth password recovery is not a valid reset mechanism for the custom app password store by itself. Supabase documents that `resetPasswordForEmail()` sends a reset link and that the resulting recovery session must call `updateUser({ password })`; that changes the Supabase Auth user's password, not the independent password hash GirlLoop verifies. See [Supabase password-based Auth](https://supabase.com/docs/guides/auth/passwords).

## Stage 31 changes

- Signup and login now use only the server-side GirlLoop account API as the credential authority.
- Removed the ignored parallel Supabase Auth signup and password-login calls.
- Added a regression test that rejects reintroduction of those duplicate credential paths or a Supabase-only password reset call.
- Supabase client usage remains available for the app's non-auth integrations; this change does not alter database access or schema.

## Recovery decision and remaining work

A secure recovery flow is **not implemented**. Do not display a success message or claim that a reset email was sent. Before enabling recovery, choose and verify a mail-delivery provider and sender domain, then implement the reset flow against the canonical GirlLoop account store. The design must include:

- A generic response that does not reveal whether an email belongs to an account.
- A short-lived, single-use recovery credential stored only as a cryptographic hash and bound to one account.
- Server-side rate limits by source and privacy-preserving account identifier.
- Strictly allowlisted HTTPS callback origins; no user-controlled redirect destination.
- Atomic password-hash replacement and invalidation of every existing app session after successful reset.
- Delivery, expiry, replay, enumeration, throttling, and failure tests using synthetic staging accounts.

No reset token table, endpoint, email sender, SMTP configuration, or recovery screen was added in this stage. The next recovery implementation depends on a verified delivery provider and end-to-end tests.

## Verification limits and release decision

- This is an application code and architecture audit, not evidence of SMTP deliverability or email ownership verification.
- Existing Supabase Auth users from any earlier signups, if present, were not enumerated, changed, or deleted.
- No database migration or Supabase project change was made.
- Public signup remains under the production launch hold. Random stranger chat/video and online payments remain disabled.
- This stage does not satisfy provider-backed age assurance, independent teen-safety review, privacy/jurisdiction approval, or launch authorization.
