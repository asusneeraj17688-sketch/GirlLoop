# GirlLoop production readiness

**Status: not approved for public production launch.** The repository has substantial application and database work in place, but several launch-critical controls, operational tests, and a correctly configured production host are still missing.

Last reviewed: 5 December 2026.

## Product safety scope

GirlLoop is being hardened as a moderated community and accepted-friend app. Random stranger chat and random stranger video remain disabled at the server API boundary (HTTP 410). Friend requests and direct messages require an accepted friendship in the same declared age space, and account blocks and persistent bans are checked by the server/database. Wallet funding is an administrator-reviewed credit request only; online checkout, UPI, QR and bank-transfer flows are disabled.

Teen and adult groups are separated in the database by a declared age-space value. **The current age gate is self-declared; it is not proof of age.** Do not represent the product as having verified age separation, and do not launch it publicly for teens until an appropriate age-assurance, parental-consent, privacy and child-safety design has been reviewed and implemented.

## Feature preservation and current release gate

Random chat and random video are core GirlLoop product features and are **retained, not deleted**. The repository still contains the random-video queue/matching domain logic and related automated tests. The `/chat` and `/video-chat` pages explain the temporary gate. At the server boundary, `/api/random-chat/*` and `/api/random-video/*` return `410 SAFE_MODE_DISABLED` in the current release; this is an intentional safety gate, not a removal of the product requirement.

The current age input is self-declared and cannot establish that someone is an adult. Do not enable stranger matching for a user based on a typed age or a client-side flag. Any future stranger chat/video rollout requires a real provider-backed age-assurance system, verified-adult-only eligibility, server-enforced access control, operational moderation/report response, and independent safety, privacy, and jurisdiction review. Teen accounts must remain in age-appropriate moderated experiences and must not enter stranger-matching queues.

Live production counters must use measured presence/session data. Do not display invented active-user or active-video counts as real traffic. Synthetic counts may appear only in a non-production demo clearly marked **DEMO DATA**, and must never be mixed into production analytics or admin reports.

## Work completed and verified

- The initial six stacked draft PRs implement safety hardening, admin-approved wallet credits and persistent bans, persistent app accounts/sessions, durable same-age friendships/blocks/direct messages, durable age-separated groups, and production startup/readiness gates. Later stacked draft PRs add durable notification storage, polling/reconnect recovery and shared rate limits.
- GitHub Actions CI run #193 passed on the Stage 9 PR head. This proves the checks configured in that workflow only; it is not a launch sign-off.
- Supabase project `bobrhaixjifhxjsxeabj` is active in Singapore. Eleven migrations are currently recorded through `20261205113445_durable_age_separated_groups`. The Stage 7 notification/outbox migration is proposed in GitHub and has not been applied to the live database.
- The live schema includes private account/session, wallet/moderation, friendship/block/DM, and group tables. All are configured for server-side access rather than direct browser-role access.
- Ten official group rows are seeded: five community categories in each of the teen and adult declared spaces.
- Live transaction QA covered group membership, private join approval, posting, reporting, moderation, same-space checks and rejection of an unverified-age test account. QA data was rolled back.
- The groups transaction QA left 10 official groups and zero test memberships, group messages, group reports or QA accounts.
- Random stranger chat/video and real-money checkout are disabled rather than shipped in an unfinished state.

## Current database observations

The most recent table listing showed:

| Data area | Current live rows |
| --- | ---: |
| Legacy profiles | 1 |
| Legacy rooms | 4 |
| Legacy messages / reports / blocks | 0 / 0 / 0 |
| Persistent app accounts / sessions | 0 / 0 |
| Wallet accounts / credit requests / ledger | 0 / 0 / 0 |
| Friendship links / user blocks / DMs | 0 / 0 / 0 |
| Official seeded groups | 10 |
| Group memberships / messages / reports | 0 / 0 / 0 |

The legacy profile/room rows have **not** been migrated into the new custom app-account and social model. Do not claim that existing users, relationships, messages or group data have been imported. Plan and rehearse any required migration before switching real users to the new auth path.

Supabase's current security scan still reports **Leaked Password Protection Disabled**. The scan also reports informational RLS-without-policy findings on private tables and unindexed foreign keys. Private service-only tables intentionally have no browser-role access; review each advisory rather than adding broad user policies. Add indexes through the Lovable-managed schema workflow after checking the live migration history.

## Stage 7: durable notifications (backend integration in review)

The branch `stage-7-durable-notifications-schema` now includes:
- `girlloop_notifications`: persistent user notification history, read state, bounded content and recipient ownership.
- `girlloop_notification_outbox`: deduplicated delivery events with retry state, availability time, lease timestamp and delivery state.
- An atomic, retry-idempotent SQL RPC that creates a notification and its outbox event in one database transaction.
- Server-side list/read APIs for persistent accounts, with recipient-scoped updates.
- Persistent direct-message notification creation, respecting the recipient's direct-message notification preference and preview setting.
- RLS enabled and browser-role privileges revoked; only the trusted server-side `service_role` receives access.
- CI branch filters updated so this development branch can run the repository validation workflow.

**Stage 7D Supabase Cron reconciliation:** the staging project now has `pg_cron` enabled and an active one-minute job named `girlloop-notification-outbox-reconcile`. The job calls a narrowly scoped `SECURITY DEFINER` function as the `postgres` database role. It claims up to 25 outbox rows with 300-second leases, verifies that the notification exists for the same recipient, then acknowledges it or schedules a bounded retry. The cron-only function is not executable by `anon`, `authenticated`, or `service_role`; the existing claim/ack/retry RPCs remain service-role-only. This removes the need for a paid always-on Render worker for the current reconciliation-only behavior.

**Important limitation:** neither the Cron job nor the old Node worker sends push/email or provides instant cross-instance realtime delivery. Users receive persisted notifications through the authenticated notification API. Client-side 30-second polling, focus/online/visibility resync, and cursor-based older-history loading are implemented. This is eventual delivery while the client is active, not background push. Push/email adapters and durable fan-out for announcements and other notification categories remain future work. The notification schema and Cron migration are applied to staging only; the live Supabase project remains unchanged.
## Stage 7E notification replay API

Persistent accounts request the first page with `GET /api/notifications?limit=50`, then pass `nextCursor` as the `cursor` query parameter to fetch older pages. Page size is restricted to 1–100. The server derives the recipient from the authenticated session; clients cannot choose another recipient ID. The versioned cursor is validated, and ordering uses `(created_at DESC, id DESC)` for deterministic pagination. Requests without `limit` or `cursor` retain the legacy list response for compatibility. This is history/replay, not instant push delivery.

## Stage 7G shared API rate limits

The API now uses a database-backed fixed-window limiter so counters are shared across app instances rather than reset on each Render process. The migration creates a private RLS-enabled counter table and a narrowly scoped service_role RPC. Bucket identifiers are keyed HMAC-SHA-256 digests using the server-only Supabase service-role secret; raw IP addresses and account IDs are not stored. If the limiter database call fails, protected requests fail closed with HTTP 503 rather than silently disabling abuse controls.

Initial limits:
- Login: 10 attempts per IP per 15 minutes.
- Signup: 5 attempts per IP per hour.
- Age-gate submissions: 10 per IP per hour.
- Authenticated message writes: 15 per account per minute.
- Abuse reports: 5 per account per hour.
- Wallet credit requests: 3 per account per hour.
- Other authenticated write operations: 60 per account per minute.

HTTP 429 responses include Retry-After. The IP identity uses the final address in the proxy-appended X-Forwarded-For chain (or X-Real-IP); this assumption must be checked against the actual hosting proxy before launch. These are initial operational thresholds, not a substitute for CAPTCHA/risk scoring, spam detection, moderator response, or account-level abuse investigation. Monitor table size and tune cleanup under real traffic.

**Deployment gate:** migration `20261205140000_api_rate_limits.sql` and the full current server persistence migration chain have now been applied to the separate staging project `suciwzjforsnhklfwcvm`. Table/RPC privileges, RLS, migration history and clean test-data state were verified there. The live project `bobrhaixjifhxjsxeabj` was not changed. End-to-end API and multi-instance validation is still pending.

## Stage 8 production safety gates and request hardening

- Production user-facing APIs are held closed with HTTP 503 until age assurance is integrated and teen-safety and privacy/jurisdiction reviews are signed off. The hold is deliberately code-level and cannot be bypassed with an environment variable. Health, readiness, public site configuration, download settings and logout remain available.
- The current name/age screen still accepts a self-entered age. That is not verification. Do not enable public registration or teen/adult social access until a provider-backed age-assurance flow, age-appropriate consent process where required, escalation/moderation procedures and independent review are complete.
- API JSON bodies are capped at 128 KiB. Both the declared Content-Length and streamed byte count are checked; oversize requests return HTTP 413.
- Every API, sitemap, SSR and error response receives baseline security headers: nosniff, frame denial, strict-origin referrer policy and a restrictive camera/microphone/geolocation/payment/USB Permissions Policy. HTTPS production responses also receive HSTS for the serving host (without forcing unverified subdomains).
- The readiness probe now verifies the account/session tables plus durable notification, outbox and shared rate-limit tables. Production readiness additionally reports the hard-coded age-assurance and review blockers.
- Migration `20261205150000_index_uncovered_foreign_keys.sql` adds indexes for the six foreign keys identified by the live Supabase performance advisor. It has been applied and verified in staging only; it has not been applied to the live project.

## Stage 9: account-session revocation

- Registered users can use **Sign out everywhere** from their profile to revoke all active sessions, including the current device.
- The API derives the account identity from the authenticated server-side session; clients cannot supply another account ID.
- The server deletes all durable session rows for that account through the service-role client and clears same-process in-memory sessions. Other app instances reject the deleted durable sessions on their next authenticated request.
- Guest accounts cannot call the endpoint. The operation is protected by the authenticated mutation rate limit and the existing cookie CSRF check.
- The session-revocation endpoint remains on the safe allowlist during the public production launch hold, so users can revoke access even while signup and social APIs are closed.
- This stage requires no database migration. CI verifies the authenticated and unauthenticated API paths; multi-instance behavior still requires staging verification.

## Verified infrastructure snapshot — 5 December 2026

- Live Supabase project `bobrhaixjifhxjsxeabj` remains active in Singapore with its original 11 applied migrations. It was not modified during this staging setup.
- Separate staging Supabase project `suciwzjforsnhklfwcvm` is active in Singapore. Fourteen current server migrations were applied in dependency order, through `20261205160000_notification_outbox_supabase_cron`. RLS and privilege checks confirmed that all 17 application tables deny direct `anon` and `authenticated` table access and grant access to `service_role`; all 22 app RPC functions are service-role-only. No legacy random-video or old payment-wallet tables were installed.
- Staging contains no copied production accounts, sessions, wallet records, friendships, DMs, group memberships, group messages, reports or notifications. Ten default age-separated group rows were seeded by the group migration.
- The staging security advisor reports 17 informational RLS-enabled/no-policy findings on private service-only tables. These are intentional defense-in-depth controls, not a reason to add browser policies. The staging performance advisor reports unused indexes on an empty, unexercised database; do not remove those indexes based on that finding.
- The Render workspace contains the unrelated `chance-circle-community` static site and `chance-meetup-circle` web service, plus the dedicated GirlLoop staging web service `girlloop-staging-web-sd96`. The GirlLoop service is on the Stage 11 branch in Singapore, Free plan, with automatic deploys disabled and `/api/ready` configured. At the latest check, the Stage 10 deploy was still reported `update_in_progress` and the Stage 11 deploy `queued`; the Stage 11 health check has not yet been verified. Do not reuse the unrelated services. No public-production Render service has been created.
- PRs #1–#14 remain stacked draft PRs and unmerged. CI run #193 passed on the Stage 9 head. A green CI run validates the configured automated checks only; it does not replace staging, security, safety or legal review.
- The staging migration and schema/privilege rehearsal is complete. Production data import, backup restore rehearsal, monitoring/alerting drill, live multi-instance API deployment test and rollback drill remain outstanding.

## Stage 7F client reconnect and polling

The authenticated client now requests the newest 50 persisted notifications, polls every 30 seconds while the page is visible, and immediately resynchronizes on browser focus, visibility restoration, or network reconnection. Results are merged by notification ID so polling does not discard older history already loaded. The Notifications page exposes cursor-based loading for older records. The existing SSE stream remains a low-latency same-process hint; polling is the cross-instance recovery path. Delivery is eventual and requires the client to be active/online; this is not background push.

## Stage 7D Cron operations

Use the Supabase-managed `pg_cron` job for the current outbox reconciliation scope; no paid Render worker is needed. The staging job runs once per minute, claims at most 25 rows per run with a 300-second lease, and uses the existing ten-attempt bounded retry policy. It runs entirely inside Postgres and requires no service-role key, Vault secret, Edge Function, `pg_net`, or inbound endpoint. Monitor it in [Supabase Cron Jobs](https://supabase.com/dashboard/project/suciwzjforsnhklfwcvm/integrations/cron/jobs) and inspect `cron.job_run_details` for failures. Do not describe this as push/email delivery; it only validates and acknowledges the durable in-app notification rows. Keep the Node worker as an optional local/alternate-host implementation, not a Render Free service.

## Application limitations still to resolve

1. **Age assurance and teen safeguarding.** Age is self-declared. Define an appropriate age-assurance and parental-consent path, report escalation process, community moderation coverage, age-appropriate defaults, privacy/data-minimization policy and applicable legal review before a teen-facing launch.
2. **Durable events and notifications.** Notification history and read state are persisted. The authenticated endpoint supports bounded keyset pagination scoped to the signed-in account. The client polls every 30 seconds while visible and resyncs on focus, visibility restoration and network reconnect; older history loads by cursor. The SSE event relay remains process-local, so delivery is eventual rather than instant. Validate multi-instance behavior and notification preference enforcement in staging.
3. **Remaining application persistence.** Presence, calls/signalling state, referrals, announcements, website/admin configuration and some user/admin views still rely on local state or have incomplete persistence. Inventory each API route and choose a database source of truth before adding instances.
4. **Authentication lifecycle.** Email/password sign-in is present; username-only login and a complete verified account-recovery flow are not. Implement single-use recovery tokens and verified delivery/identity checks before public use.
5. **Migration and data integrity.** Rehearse export, mapping, import, duplicate handling, password/session reset policy, referential checks and rollback using a staging copy. No production account import has occurred.
6. **Abuse and capacity controls.** Add/test rate limiting, spam controls, upload validation, report triage, block enforcement, administrator audit review and concurrent wallet-operation tests. Confirm staff privileges are least-privilege and auditable.
7. **Operations.** Complete a staging restart and multi-instance test, monitoring/alerting, log review, backup and restore rehearsal, incident-response runbook, retention/deletion jobs and documented ownership.
8. **Client quality.** Test signup/login/logout, account lock/ban, groups, reports, blocks, notification reconnect, mobile layouts and accessibility on supported real devices/browsers.
9. **Policies and disclosures.** Review privacy policy, terms, community standards, account/data deletion, retention, moderation appeals and age-related disclosures for every launch jurisdiction with an appropriately qualified adult/legal reviewer.

## Supabase security actions

- Enable Supabase Auth's leaked-password protection in the Supabase Dashboard under Auth password/security settings. The current connector can inspect the warning but cannot change this Auth dashboard setting.
- Review current findings: [Supabase leaked-password protection guidance](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).
- Review the informational RLS and foreign-key index advisories without granting browser access to tables intended to be server-only.
- Verify scheduled backups, point-in-time recovery availability for the chosen plan, and perform a restore rehearsal. Do not assume the free project tier supplies the production recovery objectives required by the service.

## Hosting configuration prepared for Render

A dedicated GirlLoop staging Blueprint is applied to one Render Free web service in Singapore. The service exists as `girlloop-staging-web-sd96`, points to the Stage 11 branch, and has automatic deploys disabled. The Stage 10 deploy remained `update_in_progress` while the Stage 11 deploy was queued at the last verification; do not mark staging healthy until the Stage 11 deployment reaches `live` and `GET /api/ready` returns HTTP 2xx. The available Render services `chance-circle-community` and `chance-meetup-circle` belong to the unrelated older project; **do not reuse either service**. The paid notification worker has been removed from the Blueprint because Supabase Cron covers the current reconciliation-only task.

The app uses the Nitro `node-server` preset. The current GirlLoop staging service uses:

- Runtime: Node
- Build command: `bun install --frozen-lockfile && bun run build`
- Start command: `bun run start`
- Health-check path: `/api/ready`
- Region: Singapore is the closest offered Render region to the connected Supabase database in `ap-southeast-1`.

Required server-side environment variables:
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `ADMIN_EMAILS`
- `SUPER_ADMIN_EMAILS`

Set both admin allowlists privately in Render before enabling any account onboarding. Do not commit admin email values. The API now rejects admin bootstrap for an unlisted account when neither an allowlist nor the optional server-side `ADMIN_PASSCODE` is configured; an empty database must never make the first arbitrary registrant an administrator.

Only add other provider secrets (for example, TURN credentials) once those features are configured and tested. Never expose the Supabase service-role key or TURN credentials in a `VITE_*` variable, browser bundle, screenshot, chat message or source-control file. Enter secrets directly in the Render Dashboard's secret/environment settings; do not paste them into chat.

The release-gates branch adds a production start script and a database-backed readiness endpoint. `GET /api/health` is a liveness check; `GET /api/ready` returns 200 only when persistent auth is configured and the core account/session tables respond. Configure Render's health check to `/api/ready` after secrets are set. This readiness probe is not a substitute for the full launch checklist.

## Release sequence

1. Review and merge the stacked PRs in dependency order: #1, #2, #3, #4, #5, then the release-gates PR based on #5. Resolve review feedback and re-run CI on the actual release commit.
2. Finish the age-assurance / teen-safety design and privacy/legal review.
3. Complete durable notifications, remaining persistence, account recovery and admin operations.
4. Complete Supabase Auth configuration, migration rehearsal, backups/restore and staging security/abuse tests.
5. Apply the reviewed Render Free staging web service only after entering `SUPABASE_SERVICE_ROLE_KEY` privately in Render. Keep auto-deploy disabled and deploy to staging—not public production.
6. Validate health/readiness, signup/login, storage, moderation, reconnect across at least two instances, logs/alerts, backups and device behavior. Run a rollback rehearsal.
7. Only after all gates pass, authorize a controlled production release and monitor it.

## Local/CI commands

```sh
bun install --frozen-lockfile
bun run lint
bun run test
bun run build
bun run start
```

A green CI run is necessary, not sufficient. A public production launch remains blocked until all launch-critical controls above are implemented and verified.

## Stage 11: separate infrastructure readiness from public launch eligibility

The Render health check uses `GET /api/ready`. Its HTTP status now reflects only whether persistent authentication is configured and the required account/session storage can respond. In production mode, the response separately reports `launchEligible` and `launchBlockers`; the current age-assurance, teen-safety and privacy-review blockers keep public launch ineligible without forcing a healthy staging process to fail its host health check.

The public launch hold remains enforced at the API boundary. Signup and other user-facing social APIs continue returning HTTP 503 with `PUBLIC_LAUNCH_HOLD` until the required age-assurance integration and independent reviews are complete. A healthy Render status is an infrastructure signal only, not permission to open the service to the public.

The production-safety test now verifies both conditions: the health check returns HTTP 200 when persistent storage responds, while the public signup API remains closed. The database-unavailable and missing-configuration paths continue returning HTTP 503.


## Stage 12: administrator bootstrap hardening and staging deployment — 5 December 2026

This section supersedes earlier Stage 10/11 hosting snapshots above where their deployment status differs from the current state.

### Verified in GitHub

- Stage 12 branch: `stage-12-admin-bootstrap-hardening`.
- Commit deployed to staging: `db69340fd3a9d957e25c29dd2bc780de67d80534`.
- Draft PR #17 remains open and unmerged.
- GitHub Actions CI run #224 completed with conclusion `success` for the Stage 12 head. This covers the configured CI jobs only; it is not production approval.
- Admin bootstrap now requires an explicit server-side email allowlist or a configured server-side admin passcode. An arbitrary first account cannot become an administrator. `ADMIN_EMAILS` and `SUPER_ADMIN_EMAILS` are separate Render settings; never commit their values.

### Staging database and hosting observations

- Staging Supabase project `suciwzjforsnhklfwcvm` was `ACTIVE_HEALTHY` at verification.
- The five readiness dependencies—`girlloop_app_accounts`, `girlloop_app_sessions`, `girlloop_notifications`, `girlloop_notification_outbox`, and `girlloop_api_rate_limits`—exist in `public` and have RLS enabled.
- Supabase warning-level issue scan returned no issues; the security, performance and health checks completed.
- Dedicated Render staging service `girlloop-staging-web-sd96` now points at `stage-12-admin-bootstrap-hardening`. Its service plan remains Free, region Singapore, automatic deploys off, and health-check path `/api/ready`.
- Render confirmed the Stage 12 build succeeded and the server process started, listening on port 10000. However, the deployment API still reported `update_in_progress` at the latest check. A terminal `live` state and successful HTTP readiness response have **not** been confirmed; do not mark staging deployment complete.
- The Render service environment currently includes the key names `NODE_ENV`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_SUPABASE_URL`. The `ADMIN_EMAILS` and `SUPER_ADMIN_EMAILS` keys are not yet present. Presence of a secret key name does not prove its value is valid.
- No request-log evidence for a successful `GET /api/ready` response was available during this check. Runtime logs showed startup and no error-level entries in the queried interval; that is not a substitute for the readiness response.

### Next staging gate

1. In the Render Dashboard, set `ADMIN_EMAILS` and `SUPER_ADMIN_EMAILS` privately to the designated administrator address(es). Do not paste email allowlists or secrets into chat or source control.
2. Confirm the queued deployment reaches `live` and that `GET /api/ready` returns HTTP 200 with `ready: true`. Confirm that `launchEligible` remains false while the public launch blockers are unresolved.
3. Verify administrator bootstrap only for the explicitly allowlisted account, then verify an unlisted test account cannot claim administrator privileges. Use staging test accounts only.
4. Keep public signup and stranger chat/video disabled. Do not merge or release to a public production environment based on a successful build or staging health check alone.

### Public launch remains blocked

The hard-coded production launch blockers remain:
- Provider-backed age assurance is not integrated.
- Independent teen-safety review is not signed off.
- Privacy and jurisdictional review is not signed off.

The app currently uses self-declared age, which is not verified age assurance. A successful staging deployment does not establish that teen/adult spaces are reliably age-separated. Public launch also still requires operational recovery/restore, monitoring and alerting, abuse/moderation operations, remaining persistence and account-recovery work, device QA, and a documented rollback rehearsal. Do not remove the production launch hold until these gates have been independently completed and verified.


## Stage 21 — backend persistence and release-gate audit (6 December 2026)

A read-only inspection of the staging schema and current API routes found durable storage for app accounts, sessions, moderation bans, wallet accounts/credit requests/ledger, friendships, blocks, direct messages, age-separated groups/members/messages/reports, notifications/outbox and API rate limits.

The following still rely on process-local state or are not yet backed by a matching durable application table: friend-call state/signalling/history and call reports; referral records/reward state; admin announcements; and admin/site settings such as calling, moderation, download and website configuration. Server-stream presence is transient by design, while the browser also uses Supabase Realtime Presence for connected-user snapshots. Random stranger chat/video remains a retained product requirement in the codebase but is disabled at the API boundary and has no production-approved release path.

The current staging inventory has no copied real user accounts or session data; its application account/session, wallet and social tables are empty. The staging group seed is present. This is expected for a clean staging environment, but it does not demonstrate migration of real user data.

The production launch gate now includes explicit blockers for backend persistence, account recovery, backup/restore/rollback, monitoring/incident response, multi-instance/client QA and production-host configuration. These remain hard-coded release blockers; environment variables cannot bypass them. Do not remove a blocker until its implementation and verification evidence are reviewed.

## Stage 22 — self-declared age is not age assurance (6 December 2026)

The onboarding age and date-of-birth fields now determine only a **declared** age space. They do not set `ageVerified` or `ageVerifiedAt`. New guests and new accounts created from a typed age remain unverified. A support/admin age-category correction also remains unverified. Normal onboarding/signup cannot silently change an already locked declared age; the user must submit a support request. A mismatched value cannot overwrite a provider-verified age record.

The random-video engine now requires `ageVerified === true` and an adult age group; self-declared adults cannot join. The unit test simulates a trusted provider result only in an isolated test fixture to exercise queue matching. There is still no provider integration in production. Teen accounts remain excluded from stranger video. The public random-chat and random-video APIs remain held at `410 SAFE_MODE_DISABLED`, and the global production launch hold remains in place.

**Migration note:** no application accounts exist in the inspected staging account table, and the live older project does not yet contain the new custom account table. Before any future cutover that includes existing custom account rows, a tracked migration must clear any legacy `profile_data.ageVerified=true` values that came from self-declaration. The connected desktop required to generate the repository migration with the Supabase CLI was offline during this work, so no untracked remote database change was made.

## Stage 23 — durable administrator announcements (6 December 2026)

The production-configured admin announcement endpoint now reads recipients from the durable `girlloop_app_accounts` table and writes each in-app notification through the existing `gl_notification_create` RPC, which atomically inserts the notification and its outbox event. It pages account records, uses bounded delivery concurrency, applies per-account announcement preferences, excludes banned/inactive/operations accounts, writes a durable admin audit entry, and reports partial delivery failures. The UI supplies an idempotency key so a retry does not duplicate already-created notifications.

Age-specific announcement audiences now require provider-verified age group, not a self-declared age. Until the age-assurance provider exists, self-declared accounts receive only general announcements. This change uses the existing database schema and RPC; no new migration or public database grants were added.

The eight global website settings sections are now covered by Stage 24. Moderation, calling, referral/reward, app download configuration and call state remain separate persistence tasks. This stage does not change the public launch hold, enable public signup, or activate stranger chat/video.

## Stage 24 — durable global website settings (6 December 2026)

The eight website configuration sections now persist in `girlloop_website_settings`, with versioned rollback snapshots in `girlloop_website_settings_history`. The server hydrates them before serving public/admin configuration. Admin changes are validated by the existing store, saved through the atomic `gl_website_settings_update` RPC, and published only after the database write succeeds. Optimistic version checks reject stale multi-instance updates with `409 SETTINGS_VERSION_CONFLICT`; failed writes restore the prior in-memory section.

The migration is committed as `supabase/migrations/20261206133409_website_settings_persistence.sql` and was applied to the **GirlLoop-Staging** project only. The two tables have RLS enabled with no browser policies or grants; the update RPC is `SECURITY INVOKER`, uses an empty search path, and is executable only by `service_role`. No settings rows were seeded; defaults remain in code until an administrator makes the first persisted change. `/api/ready` now probes both settings tables.

Supabase advisors now report two additional informational `rls_enabled_no_policy` entries for these server-only tables. Those are expected because access is exclusively through the trusted server. The existing leaked-password-protection warning remains unresolved and must be handled by the adult project owner.

This stage does not include referral/reward persistence, call/session signalling persistence, account recovery, backups/restore rehearsals, monitoring/incident response, independent reviews, or a production deploy. The PR remains draft/unmerged and Render remains on its older Stage 12 branch. Public signup and stranger chat/video remain disabled.

## Stage 25 — durable referral claims and reward ledger (6 December 2026)

Registered signup now attempts to create a referral claim through the server-only `gl_referral_create_claim` RPC after the account and session are safely persisted. Referral history and finance-admin overview read from `girlloop_referrals`, not process-local maps. Referral codes are unique across registered accounts, one referred account can have only one claim, and self-referrals, operations accounts, banned/inactive accounts, guests and same-email claims are rejected.

The schema adds a private `girlloop_referrals` table and extends the wallet-ledger source constraint for future `premium_purchase`, `referral_reward` and `referral_reversal` entries. The reward RPC requires both a real persisted Premium debit ledger entry and a currently active Premium account with a future expiry; it locks the referral and wallet, issues at most one reward, and writes the ledger and audit record atomically. The reversal RPC is idempotent, records its reason, and claws back no more than the current available wallet balance.

**Payment/reward activation remains deliberately blocked.** The existing `/api/premium/pay-wallet` endpoint still returns `503 PAYMENTS_NOT_READY`, because a fully durable Premium purchase/settlement path is not yet implemented or reconciled. The reward RPC is not called by any public purchase route in this stage; no referral payout can be triggered merely by signup or a client-supplied payment reference. The admin reversal route also remains behind the same payment-readiness hold. This stage prepares and verifies the server/database path without enabling payments or creating test balances.

The migration is committed as `supabase/migrations/20261206141511_durable_referral_claims_rewards.sql` and was applied to **GirlLoop-Staging only** (recorded version `20261206141511`). All new tables and RPCs are RLS-enabled/server-only, with no browser-role privileges and `SECURITY INVOKER` functions using an empty search path. Read-only checks confirmed anon/authenticated cannot execute the three RPCs and service_role can; all referral/wallet/ledger rows remained empty after migration. Helper-level tests cover claim, list, reward mapping and reversal mapping. A transaction-scoped live wallet credit/reversal smoke test was not performed, so end-to-end database settlement is not claimed. Supabase advisors now show 20 informational server-only RLS-without-policy entries plus the existing leaked-password-protection warning. No production database changes or deployment are included. Public signup and stranger chat/video remain disabled.

## Current engineering checkpoint — 5 December 2026 (Stages 13–16)

This checkpoint supersedes the older PR/deployment snapshots above wherever they conflict.

- Stage 13 private administrator bootstrap is in draft PR #18; Stage 14 operations-account isolation is in draft PR #19; Stage 15 discovery/presence/analytics exclusion is in draft PR #20; Stage 16 presence-leave ownership is in draft PR #21. These changes are **not merged**.
- Stage 16 head `5793c2cd475b2338836600b9995ad40331e5e3a1` has completed GitHub Actions validation successfully for both pull-request and push events. The validation job completed formatting, lint, production build, production-server smoke test and unit tests successfully. This is code-level CI evidence only.
- Stage 13's staging migration `20261205162447_secure_initial_admin_bootstrap` was applied to staging only. No production database migration or production deployment was performed for Stages 13–16.
- Render staging service remains `girlloop-staging-web-sd96` (`srv-dca1vh6k1f9s738gec9g`) and was last confirmed on Stage 12, with auto-deploy disabled. It has not been verified running the Stage 13–16 code. The presence of a configured `SUPABASE_SERVICE_ROLE_KEY` variable name does not prove the value is valid; earlier staging logs showed an invalid-key response. Re-check the value privately in Render and verify a real `GET /api/ready` response after a controlled staging deploy.
- Stage 13–16 add a private, token-protected and allowlisted one-time admin bootstrap; keep operations accounts out of member-facing discovery and presence; exclude them from member counts/announcements; and restrict presence-leave deletion to the caller's own identity. Do not expose bootstrap tokens or service-role secrets in chat, source control, client-side variables or screenshots.
- PR #21 remains open, draft and unmerged. Review and merge the stacked PRs only in dependency order after reviewing their complete diffs and required checks. Do not deploy unmerged code.

### Remaining launch gates

1. Adult accountable operator must own admin credentials, moderation decisions, production secrets and incident response; do not grant a minor broad production-admin or wallet-adjustment authority.
2. Complete provider-backed age assurance and appropriate consent/safeguarding design, then obtain independent teen-safety and privacy/jurisdiction reviews.
3. Resolve Supabase leaked-password protection; validate the service-role secret privately; verify staging readiness and admin bootstrap using adult-controlled test accounts.
4. Finish the route-by-route persistence and authorization audit, verified account recovery, abuse/report escalation, moderation staffing, data retention/deletion, and upload/spam protections.
5. Complete backup/restore and rollback rehearsals, monitoring/alerting and incident-response drills, multi-instance tests, load/capacity tests, and real-device/accessibility QA.
6. Review and merge the stacked PRs, deploy the reviewed commit to staging, verify `/api/ready` and the launch hold, then obtain independent release approval. Production remains blocked until all gates are documented as passed.

**Release decision:** CI is green for Stage 16, but GirlLoop is not production-approved. Keep public registration and stranger chat/video closed. A healthy build, passing CI, or staging health check is not public-launch authorization.


# Stage 20 — Cookie-session CSRF hardening

Date: 2026-12-05
Branch: `stage-16-presence-leave-ownership`

## Change

- Cookie-authenticated state-changing requests require a valid `Origin` exactly matching the expected scheme and host.
- The expected external host/protocol use the first forwarded values when supplied by the deployment proxy; otherwise the request Host header and request URL are used.
- Missing, malformed, opaque, or cross-origin Origin values are rejected with `403 CSRF_FORBIDDEN`.
- The former `X-Requested-With: GirlLoop` bypass is removed. A caller-controlled custom header is not an origin proof.
- Bearer-authenticated requests are not subjected to this cookie CSRF check.

## Regression coverage

Five isolated tests cover missing Origin, cross-origin plus the former custom-header bypass, exact same-origin, forwarded proxy host/protocol, and bearer-authenticated requests. The first CI attempt exposed that Fetch Request test objects do not necessarily include an explicit Host header; the guard now falls back to the parsed request URL host. The updated commit requires a fresh CI run before this stage can be marked verified.

## Limits and release decision

This is a focused CSRF control, not a complete browser security review. Proxy headers must only be trusted when the hosting platform overwrites them at the edge. Confirm the actual Render proxy behavior and test the deployed staging origin before relying on this check.

No production deployment, secret change, database migration, or public-feature enablement was performed. **NO-GO for public production launch remains in force.** Keep public registration and stranger matching/chat/video disabled pending provider-backed age assurance and independent adult-led teen-safety, privacy, and jurisdiction review.
