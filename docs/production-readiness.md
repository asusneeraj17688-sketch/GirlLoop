# GirlLoop production readiness

**Status: not approved for public production launch.** The repository has substantial application and database work in place, but several launch-critical controls, operational tests, and a correctly configured production host are still missing.

Last reviewed: 5 December 2026.

## Product safety scope

GirlLoop is being hardened as a moderated community and accepted-friend app. Random stranger chat and random stranger video remain disabled at the server API boundary (HTTP 410). Friend requests and direct messages require an accepted friendship in the same declared age space, and account blocks and persistent bans are checked by the server/database. Wallet funding is an administrator-reviewed credit request only; online checkout, UPI, QR and bank-transfer flows are disabled.

Teen and adult groups are separated in the database by a declared age-space value. **The current age gate is self-declared; it is not proof of age.** Do not represent the product as having verified age separation, and do not launch it publicly for teens until an appropriate age-assurance, parental-consent, privacy and child-safety design has been reviewed and implemented.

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

# Stage 20 implementation addendum — referral input validation

Date: 6 December 2026  
Branch: `stage-20-referral-input-validation`

## Change

- Signup now validates `referralCode` at runtime as a string before account creation or persistence.
- Referral codes are trimmed and rejected when longer than 64 characters.
- The persistent referral helper receives only the validated, normalized code.
- Regression tests verify object-valued and oversized referral codes receive HTTP 400 `INVALID_REFERRAL` and do not persist a new account or referral claim.
- Existing referral claim creation and history reading remain unchanged. No reward issuance, wallet credit, payment flow, or schema migration was added.

## Verification

- GitHub Actions CI run #462 (`47663699106`) passed on commit `1015d62fd81f6b0800946f278bb1b3de48ec066a`.
- Formatting, lint, production build, production-server smoke test and unit tests all succeeded.
- The Render Blueprint file now targets the Stage 20 branch, but the live staging service has not yet been synced to it. Stage 19 remains the deployed staging version until a reviewed Render sync is approved.

## Release decision

This is input validation hardening only. Public registration remains closed by the production launch hold. Random stranger chat/video and online payment routes remain disabled. Referral claims are not paid rewards. Provider-backed age assurance, independent teen-safety review, and privacy/jurisdiction review remain mandatory launch blockers.


# Stage 26 — atomic friendship, block and direct-message safety

Date: 6 December 2026  
Branch: `stage-26-atomic-social-safety-guards`

## Change

- Friend-request acceptance re-reads both accounts after acquiring ordered row locks and rechecks that both accounts remain active, neither is banned, both remain in the same declared age space, and neither has blocked the other.
- Blocking now serializes against friend requests, acceptances and message sends, records the block, and removes any existing friendship or pending request between the two accounts.
- Unblocking uses the same deterministic account-lock ordering.
- Direct-message sends lock both account rows before reading policy state, so a concurrent block cannot commit and still be bypassed by a message operation that read stale block state.
- Existing message history is retained; an accepted friendship is still required for further message access and sends.
- Sensitive RPCs remain `SECURITY INVOKER`, with execution revoked from browser roles and granted only to `service_role`.

## Verification and limits

- Stage 25 public-launch-hold regression CI passed before this work began.
- Migration `20261206165526_atomic_friendship_block_message_safety` was applied to the separate staging project only.
- Transaction-scoped SQL checks passed: age-space changes prevent acceptance; a block added after a pending request prevents acceptance; valid same-space acceptance succeeds; blocking removes the relationship; message sending is denied after the block; unblocking removes the block. The test transaction was rolled back.
- Post-migration privilege checks confirmed all four changed RPCs remain `SECURITY INVOKER`, are not executable by `anon` or `authenticated`, and are executable by `service_role`.
- The staging account, friendship, block and direct-message tables remain at zero rows after rollback. No production database, account, wallet or user data was changed.
- The declared age group is still self-entered; these checks enforce separation of declared spaces, not verified age assurance.
- Public registration, random stranger chat/video and online checkout remain disabled. This change is not a public-launch approval.


# Stage 27 — persistent user safety reports and moderator review

Date: 6 December 2026  
Branch: `stage-27-persistent-user-safety-reports`

## Change

- Member safety reports now write through a dedicated Supabase RPC into `girlloop_user_reports`, rather than relying on one process's in-memory report map.
- The existing report form is preserved. The report endpoint remains available to authenticated existing members during the public launch hold, while public signup and social access remain closed.
- Admin overview reads the persistent report queue; moderator review updates status and notes, writes an audit entry, and can apply call restrictions, random-video restrictions, or an account ban.
- Report snapshots retain usernames if an account is later deleted. The reporter and target account IDs become nullable via `ON DELETE SET NULL`.
- Report storage has RLS enabled, table access revoked from browser roles, and server-only RPC execution granted to `service_role`. Both RPCs use `SECURITY INVOKER`.

## Verification

- Stage 27 CI passed formatting, lint, production build, production server smoke test and unit tests.
- Migration `20261206171128_persistent_user_safety_reports` was applied to the separate staging project only.
- A transaction-scoped post-migration test passed report submission, moderator review, restrictions, ban synchronization and audit logging. It was rolled back; `girlloop_user_reports` contains zero test rows.
- Post-migration privilege verification confirmed RLS is enabled, browser roles cannot read the report table or execute either report RPC, and `service_role` retains the required access.
- Supabase still reports leaked-password protection disabled. No change was made to that Auth setting.

## Release decision

No production database or production deployment was changed. Age groups remain self-declared, not verified. Provider-backed age assurance, independent adult-led teen-safety approval, privacy/jurisdiction review and staffed moderation operations remain outstanding. Public signup, random stranger chat/video and online payments remain disabled.


# Stage 29 — account-scoped login rate limits

Date: 6 December 2026  
Branch: `stage-29-account-scoped-login-rate-limits`

## Change

- Login attempts now consume both the existing per-IP rate-limit bucket and a second bucket keyed by the normalized email address.
- Email identifiers are trimmed and lowercased before bucket selection, so casing and surrounding whitespace do not create separate buckets.
- The shared rate-limit helper HMACs the identifier using the configured server-side service-role secret before persistence. The raw email is not written to the rate-limit table.
- The response remains generic and uses the same `429 RATE_LIMITED` response and `Retry-After` header, avoiding account-existence disclosure.

## Verification

- Added a regression test where the IP bucket allows the request but the normalized email bucket denies it, proving a distributed attempt can be stopped by the account-scoped limit.
- Existing per-IP rate-limit and health-check bypass tests remain in place.
- This stage has no schema migration or environment-variable changes.

## Limits and release decision

Rate limiting is defense-in-depth, not account takeover prevention or production launch approval. The production launch hold, stranger chat/video disablement, and payment gateway removal must remain active. Provider-backed age assurance, independent teen-safety approval, and privacy/jurisdiction review remain outstanding. Staging and CI validation do not authorize public release.


# Stage 30 — privacy data inventory and account-deletion risk audit

Date: 6 December 2026  
Branch: `stage-30-privacy-retention-deletion-audit`

## Change

- Added a staging-schema inventory of account-linked data and foreign-key delete behavior.
- Documented destructive cascades, restrictive references, identifier snapshots, and moderation-evidence retention risks.
- Defined a safe implementation sequence: reviewed privacy-request intake first, scoped data export second, and approved transactional deletion/anonymization only after a retention policy exists.
- No application route, migration, database object, secret, or user record was changed.

## Verification

- Read-only foreign-key inventory was queried against the separate staging Supabase project.
- No production project was queried or modified.
- The inventory did not inspect user message contents or other row-level personal data.
- CI workflow is updated to validate this stage branch and format-check the new audit document.

## Release decision

This is an engineering inventory, not a privacy legal sign-off. Public signup, stranger chat/video, and online payments remain disabled. Do not add an irreversible account-delete route until the adult accountable operator and qualified privacy counsel approve a jurisdiction-specific retention and deletion policy.


# Stage 31 — canonical authentication and password-recovery boundary

Date: 6 December 2026  
Branch: `stage-31-canonical-auth-and-recovery-boundary`

## Change

- Removed the browser-side Supabase Auth signup and password-login calls that ran in parallel with GirlLoop's custom account API and silently ignored errors.
- The server-side GirlLoop account store remains the single credential authority: its stored scrypt password hash is what the login endpoint verifies.
- Added a regression test to prevent reintroducing duplicate Supabase Auth signup/login or a Supabase-only password-reset implementation.
- Added an auth/recovery assessment documenting the safe recovery requirements and the provider dependency.

## Verification and limits

- Full CI is required for formatting, lint, production build, launch-hold smoke checks and unit tests.
- No password-reset route, reset-token store, email sender, SMTP configuration, or recovery screen was added. A Supabase Auth recovery link by itself changes the Supabase Auth identity, not GirlLoop's independent app password hash.
- Existing Supabase Auth identities, if any, were not inspected, enumerated, changed, or deleted.
- No Supabase database, production service, environment variable, or deployed service was changed.

## Release decision

Secure account recovery remains incomplete until the canonical app account store is reset through a verified email-delivery flow and the full flow is tested. Public signup remains held. Provider-backed age assurance, independent adult-led teen-safety review, privacy/jurisdiction approval, and staffed moderation remain launch blockers. Random stranger chat/video and online payments remain disabled.


# Stage 32 — privacy requests and basic account export

Date: 6 December 2026  
Branch: `stage-32-privacy-requests-and-account-export`

## Change

- Added an authenticated privacy request intake for full data-access/export review and account-deletion review.
- Requests are stored in a private RLS-enabled table; the account reference uses `ON DELETE SET NULL`, and a partial unique index prevents duplicate active requests of the same type.
- Added a basic JSON export limited to the signed-in account's own profile and preferences, with private/no-store headers and an account-scoped rate limit.
- Added settings controls for downloading the basic export, submitting access/deletion review requests, and viewing the user's own request status.
- The new privacy request table is included in the operational readiness probe.

## Verification and limitations

- This stage implements intake and member-visible request history only; it does not provide the staffed moderator review queue or response delivery. Requests remain pending until an adult accountable operator and approved handling process are in place.
- Migration `20261206174641_privacy_requests_and_account_export` was applied to staging only. RLS and service-role-only access were verified; no test or production data was inserted.
- The basic export excludes messages, group content, safety reports, moderation notes, financial records, referrals, operational logs, and other members' information. It is not a complete legal export of all records.
- Deletion intake does not delete or anonymize accounts or linked data. A reviewed jurisdiction-specific retention policy, legal-hold process, and adult accountable operator are required first.
- No Render deploy, production database change, or environment-variable change was made.

## Release decision

This implementation does not satisfy the outstanding privacy/jurisdiction sign-off. Public signup remains held; stranger chat/video and payments remain disabled. Provider-backed age assurance, independent teen-safety review, privacy/jurisdiction approval, staffed moderation, secure account recovery, and approved deletion handling remain mandatory release gates.


# Stage 33 — supervised privacy-request triage

Date: 6 December 2026  
Branch: `stage-33-privacy-request-triage-workflow`

## Change

- Added an administrator-only privacy queue with controlled claim, release, resume, and external-review pause actions.
- Queue access is limited to active `admin` and `super_admin` accounts; moderators and support agents are denied.
- The database independently verifies the current actor role, account status, request state, and reviewer assignment under row locks.
- Each triage state transition writes an audit event in the same transaction using fixed reason codes only.
- Added member-visible status support for `awaiting_external_action`.
- No completion, rejection, export expansion, user response, deletion approval, erasure, or anonymization capability was introduced.

## Verification and limitations

- Migrations `20261206180512_privacy_request_staff_review_workflow` and `20261206180536_privacy_request_review_fk_indexes` were applied to staging Supabase only.
- A rollback-only SQL rehearsal confirmed claim, assignment enforcement, escalation, resume, release, and four audit events. The transaction rolled back; both privacy tables remained empty.
- Browser roles cannot select event rows or execute the review RPC. Server-side `service_role` access remains private.
- The admin UI and authenticated endpoints are covered by Stage 33 unit tests and production launch-hold smoke tests in CI.
- Requests remain pending/in review/awaiting external action until a separately approved and staffed response process exists.
- No Render deploy, production database change, or environment-variable change was made.

## Release decision

This stage does not deliver a staffed privacy response service and does not satisfy the outstanding privacy/jurisdiction sign-off. Public signup remains held; stranger chat/video and payments remain disabled. Provider-backed age assurance, independent teen-safety review, privacy/jurisdiction approval, adult accountable moderation and privacy operations, secure account recovery, approved deletion handling, monitoring/restore, and final release verification remain required.
