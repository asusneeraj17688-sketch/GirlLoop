# Stage 18 — Notification outbox and SQL/RPC audit

Date: 2026-12-05
Branch: `stage-16-presence-leave-ownership`
Database: Supabase staging project `suciwzjforsnhklfwcvm`

## Scope and limits

Read-only inspection of staging function definitions and ACLs, notification-outbox aggregates, cron run history, and the Stage 17 CI result. No notification payloads, user records, credentials, or production systems were accessed or changed. This is not a penetration test, provider-delivery test, full database certification, or production approval.

## CI verification

The Stage 17 documentation commit `dffec3a5ff9947c6225a20ff68b451c2928879cb` has successful GitHub Actions runs for both push and pull_request events (runs 47547984654 and 47547987303).

## Notification worker observations

- The active staging cron job (job 1) is scheduled every minute and invokes `public.gl_notification_outbox_reconcile_cron(25, 300)`.
- The cron run history query returned 188 runs in the last 24 hours, all with status `succeeded`; latest observed run was 2026-12-05 17:29:00 UTC.
- The staging `girlloop_notification_outbox` table currently has no rows. Therefore there is no evidence from this snapshot that a queued notification was actually processed or delivered.
- The reconciler claims outbox rows with bounded batch/lease parameters, checks that a referenced notification exists and belongs to the same recipient, then acknowledges the outbox item. Invalid or missing references are retried with a bounded exponential delay and terminal handling after ten attempts.
- Claiming uses `FOR UPDATE SKIP LOCKED`, per-row lease tokens, and a bounded batch size. Ack/retry updates require the matching lease token. This is a useful concurrency/ownership pattern.
- This database worker reconciles notification records; the inspected function does not demonstrate delivery to an external push/email/SMS provider. Do not describe cron success as external notification delivery.

## SQL/RPC security observations

- `gl_api_rate_limit_consume` is SECURITY DEFINER, uses an empty search path, validates the 64-character lowercase hex bucket hash and bounded limit/window inputs, and performs an atomic per-bucket upsert. Its observed EXECUTE ACL excludes `anon` and `authenticated`, and permits `service_role`.
- `gl_notification_outbox_reconcile_cron` is SECURITY DEFINER with an empty search path. Its observed EXECUTE ACL excludes `anon`, `authenticated`, and `service_role`; the scheduled database job runs it under the database owner context.
- Outbox claim/ack/retry functions are not SECURITY DEFINER, use an empty search path, and their observed EXECUTE ACL excludes `anon` and `authenticated`, while permitting `service_role`.
- The inspected routines use schema-qualified table/function references. No change to grants, functions, or data was made.

## Remaining checks

1. Exercise the outbox lifecycle in an isolated staging test using synthetic non-user data: enqueue, claim, ack, retry, stale lease recovery, duplicate prevention, and max-attempt terminal behavior. Verify expected state transitions and concurrent-claim exclusion.
2. If product requirements include push/email/SMS delivery, separately implement and test an approved provider integration, secret handling, consent/preferences, suppression, bounce/error handling, and delivery observability. Do not infer this capability from the current cron.
3. Enable and verify Supabase Leaked Password Protection through the accountable adult project owner.
4. Keep the current launch hold. Public signup and stranger matching/chat/video remain disabled pending adult-led independent teen-safety, privacy/jurisdiction, and age-assurance review.

## Decision

**NO-GO for public production launch.** CI and cron scheduling/execution are healthy in the observed snapshot, but the outbox is empty, end-to-end delivery is unproven, and external safety/security gates remain outstanding. No production deployment or production database change is authorized by this audit.
