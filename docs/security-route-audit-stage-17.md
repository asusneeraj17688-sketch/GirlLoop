# Stage 17 — Route authorization and staging database audit

Date: 2026-12-05
Reviewed code branch: `stage-16-presence-leave-ownership`
Code reviewed: `928e7648266e7e10b1d0f041b1e2e9cd48329683`
Database reviewed: Supabase staging project `suciwzjforsnhklfwcvm`

## Scope and limits

Read-only review of API route authorization, persistent account/session helpers, rate limiting, staging schema metadata, table grants, RLS policies, function ACLs, and scheduled jobs. This is not a penetration test, complete SQL/RPC semantic audit, data-protection assessment, or production certification. No user records or secret values were queried or written.

## Application safeguards verified in source

- The production launch hold is code-level and currently blocks public account/member APIs. Its declared blockers include a real age-assurance provider and independent teen-safety and privacy/jurisdiction sign-offs.
- Random stranger chat and random stranger video routes return `410 SAFE_MODE_DISABLED` at the API boundary.
- Payment gateway/top-up routes are disabled; wallet credits are intended to require administrator review.
- Protected API routes resolve a server session and check persistent ban state before dispatch.
- While the production launch hold is active, admin API paths require an administrator role before dispatch.
- The bootstrap Super Admin is excluded from member-facing routes, including discovery, friendships, messaging, calls and groups.
- Persistent sessions are looked up by a SHA-256 token hash and expiry; session revocation deletes by token hash or account ID.
- Persistent mutation rate limits use a shared Supabase RPC and fail closed with HTTP 503 if the limiter is unavailable.

## Staging database observations

- 17 public application tables were enumerated; all 17 have RLS enabled.
- No RLS policies were returned for those tables (0 policies). The Supabase security advisor reports this as 17 informational `rls_enabled_no_policy` findings.
- The checked table-level DML privileges (`SELECT, INSERT, UPDATE, DELETE`) were false for both `anon` and `authenticated` on all 17 tables. The same checks showed backend `service_role` DML access.
- The audited public RPCs had no `EXECUTE` privilege for `anon` or `authenticated`; service-role execution was explicitly present for application RPCs.
- Two public functions are `SECURITY DEFINER`: `gl_api_rate_limit_consume` and `gl_notification_outbox_reconcile_cron`. Both use an empty search path. The rate-limit function's ACL was limited to postgres and service_role; the cron reconciler's ACL was postgres-only. The scheduled cron job invokes the reconciler once per minute and is active.
- Supabase security advisor still reports **Leaked Password Protection disabled**. This is an actionable authentication hardening item.
- Performance advisor reports 32 unused indexes. On a low-traffic staging project, this is not proof that they should be dropped; preserve them until representative workload and query-plan evidence justify changes.
- Staging migration history includes the persistent-account/session, friendships, age-separated groups, notifications/outbox, API rate-limit and one-time admin-bootstrap migrations.

## Interpretation

The zero-policy result is not by itself a data leak: the checked public roles have no table DML grants, and the application currently accesses these tables through its server-side service-role backend. This architecture depends critically on server-side authorization being correct and on never exposing the service-role key. Keep RLS enabled. If direct browser access is ever introduced, add narrowly scoped policies and grants only after a separate design review.

The two `SECURITY DEFINER` routines are restricted by the observed ACLs and empty search paths, but their complete logic and operational behavior still require a dedicated SQL review and tests. The cron schedule being present does not prove successful job execution or reliable notification delivery.

## Release blockers / items not proven

1. The latest Stage 16 branch is not the code currently deployed to the Render staging service. Do not infer staging or production behavior from branch CI.
2. The Supabase service-role credential's validity and the actual deployed environment-variable values have not been verified. Never place secret values in this document, chat, logs or source control.
3. This audit did not validate all SQL/RPC invariants, all effective schema/function privileges, cron run history, notification delivery, backup restoration, or data recovery.
4. The router has a broad administrator gate specifically while the production launch hold is active. Before any future change to the launch-gate logic, every admin route must be independently verified to enforce role checks; do not remove the hold as a shortcut.
5. Age-group fields and self-declared age values are not age assurance. No teen/adult matching, stranger chat or video may be enabled on the basis of self-declaration.
6. Independent adult-led teen-safety, privacy/jurisdiction and operational reviews remain outstanding.
7. Leaked Password Protection must be enabled and verified by the accountable adult project owner.
8. The Stage 17 documentation commit has not yet had a new CI run observed; prior green CI applies to the earlier Stage 16 code commit, not this new documentation commit.

## Decision

**NO-GO for public production launch.** Keep public signup and stranger matching/chat/video closed. Do not merge stacked draft PRs or deploy this branch until an accountable adult reviewer has reviewed the changes and staging checks are complete.

## Next engineering milestone

Complete a staging-only SQL/RPC semantic review and verify the notification cron's execution/health, then resolve leaked-password protection under adult project-owner control. Keep all verification on staging and use non-production test accounts. This does not replace independent safety/privacy sign-off.
