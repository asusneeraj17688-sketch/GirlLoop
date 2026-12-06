# Privacy requests and basic account export

**Implementation scope:** Stage 32 on 6 December 2026. The migration was applied to staging
Supabase project `suciwzjforsnhklfwcvm` only. No production project, user data, or production
environment values were accessed or changed.

## Privacy request intake

- Registered users can submit a full data-access/export review or account-deletion review.
- Requests are bound to the authenticated server session. A client cannot nominate another account ID.
- The table stores only the account reference, request type, status, and timestamps. It does not
  collect free-form reasons, addresses, or documents.
- One active request per account and request type is enforced by a partial unique index. Duplicate
  submissions return the existing open request.
- The account reference uses `ON DELETE SET NULL`, so deleting an account does not cascade-delete
  the request record.
- RLS is enabled. Direct table privileges are revoked from `public`, `anon`, and
  `authenticated`; the trusted server-side `service_role` can select, insert, and update.
- Request submissions are rate limited to three per account per 24 hours. A status-history
  endpoint returns only the signed-in account's own requests.

## Immediate basic export

The user can download a JSON export with only their own account email and ID, profile fields,
declared age group/year, voluntary identity settings, interests, language and match preferences,
appearance preferences, privacy settings, notification preferences, and account creation date.

The export:

- Is generated from the authenticated in-memory account snapshot.
- Is rate limited to three exports per account per 24 hours.
- Uses private/no-store response headers and an attachment filename.
- Does not include password hashes, session tokens, other members' data, direct/group message
  content, safety reports, moderation notes, financial or wallet data, referral identities,
  operational logs, or admin data.
- States clearly that the displayed age group is self-declared and is not provider-verified.

A broader access request is recorded for subsequent handling. The immediate export is not a full
database export or legal completeness certification.

This stage adds intake and account-visible history only. It does not provide a staff review queue,
case assignment, response/notification delivery, identity re-verification, appeal handling, or service
time targets. Requests remain pending until an adult accountable operator has a staffed and approved
review process in place; a saved request must not be treated as a completed response.

## Deletion handling

A deletion request only creates a pending-review record. It does not delete, suspend, anonymize, or
modify the account or any linked data. An approved retention schedule, legal-hold rules, adult
accountable operator, and review workflow are still required before implementing deletion.

## Verification

- A rollback-only staging SQL rehearsal created a synthetic app account and deletion request,
  confirmed the partial unique index rejects a second active request, deleted the synthetic account,
  and verified the request remained with a null account reference.
- The entire rehearsal was rolled back; the post-check returned zero privacy-request rows.
- Supabase advisor still reports the previously known leaked-password-protection warning. This Auth
  setting was not changed. The new table's RLS-without-policy informational finding is intentional:
  browser roles have no table privileges.
- Staging migration `20261206174641_privacy_requests_and_account_export` applied successfully.
- Staging table verified with RLS enabled and zero rows.
- Privilege check: `anon` and `authenticated` cannot select; `service_role` can select and insert.
- API-level regression tests, production launch-hold smoke tests, lint, formatting, and production
  build are required in CI.
- No Render deploy or production database change is part of this stage.

## Remaining release gates

This stage is not a privacy legal opinion or production launch approval. Public signup remains held;
random stranger chat/video and payment flows remain disabled. Provider-backed age assurance,
independent teen-safety review, privacy/jurisdiction approval, staffed moderation, account recovery,
approved deletion handling, monitoring/restore, and full release validation remain outstanding.
