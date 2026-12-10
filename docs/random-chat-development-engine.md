# GirlLoop Random Chat implementation

## Production launch state

Random stranger matching remains closed in production. `src/server/api-router.ts` returns `410 SAFE_MODE_DISABLED` for all `/api/random-chat/*` paths when `NODE_ENV=production`, and for all `/api/random-video/*` paths in every environment. The production launch blockers remain hard-coded and cannot be switched off with an environment variable:

- `AGE_ASSURANCE_PROVIDER_NOT_INTEGRATED`
- `TEEN_SAFETY_REVIEW_NOT_SIGNED_OFF`
- `PRIVACY_AND_JURISDICTION_REVIEW_NOT_SIGNED_OFF`

An adult self-declaration or consent checkbox never qualifies as independent age assurance. Eligible sessions must have provider-backed adult status, a valid verification timestamp, an active account and no chat restriction. The only provider-verified users created in tests are synthetic fixtures; no real account was changed.

## Persistent text matching implementation

The local-only migration `supabase/migrations/20261209000000_durable_random_chat_engine.sql` adds service-only storage using the current `girlloop_app_accounts.app_user_id` identity:

- `girlloop_random_chat_queue` — FIFO queue, stored preferences, search attempts and heartbeat timestamp.
- `girlloop_random_chat_sessions` — persistent session state, lifecycle timestamps and disconnect reason.
- `girlloop_random_chat_participants` — unique account membership row; the app-user primary key enforces no more than one active random session per user.
- `girlloop_random_chat_messages` — persisted, validated messages, with history retained to the most recent 200 per session.
- `girlloop_random_chat_skip_exclusions` — mutual ten-minute exclusion after Skip.
- `girlloop_random_chat_skip_events` — server-side rolling 24-hour free skip accounting.
- `girlloop_random_chat_events` — recipient-scoped durable events for delivery by the existing authenticated SSE transport.

All tables have RLS enabled, browser roles are revoked, and the server-side service role is granted access. Functions use the current application account IDs, not legacy Supabase Auth profile IDs.

The migration defines the RPC operations `gl_random_chat_join`, `gl_random_chat_try_match`, `gl_random_chat_heartbeat`, `gl_random_chat_active`, `gl_random_chat_leave`, `gl_random_chat_next`, `gl_random_chat_end`, `gl_random_chat_send_message`, and `gl_random_chat_cleanup`.

Matchmaking is serialized with a transaction-scoped advisory lock. Both account rows are rechecked and locked in stable account-ID order before matching; queue/session state is created in one transaction. The participant primary key is a second, database-enforced guard against duplicate active matching. Bilateral blocks are checked immediately before session creation. A database trigger terminates an active stranger session if either participant blocks the other or loses adult/provider eligibility.

The server adapter in `src/server/supabase-admin.ts` calls these RPCs and validates returned session/message data. The API router selects durable Random Chat storage only when both existing persistent app-account authentication is configured and the dedicated `RANDOM_CHAT_PERSISTENCE_ENABLED=true` setting is explicitly enabled. This flag is for isolated non-production integration only; it cannot bypass the production API kill switch. Otherwise, local non-production tests use the in-memory engine. The generic app readiness check deliberately does not require these optional Random Chat tables, preserving existing Friends/account readiness until the new schema is separately installed. Shared rate limiting uses the existing database-backed API rate limiter.

## Cross-instance delivery

The RPCs write one durable event for each authorized recipient on match, message, and end. The existing authenticated `GET /api/realtime/stream` SSE handler polls the recipient-scoped event log and publishes those events using the current session identity. This avoids a new authentication system and does not reuse Friends WebRTC signaling.

The `/chat` page now uses the existing `AppShell`, `useAuth`, API client and realtime subscription. It supports join/search/matched states, message send/receive, heartbeat recovery, Skip/Next, disconnect, launch/eligibility denial and reconnect status. The browser never sends trusted Premium or age-verification claims; saved account data and server-side entitlements govern matching.

## Premium matching behavior

Saved preferences are evaluated server-side. Premium gender preference is tried first and falls back to any eligible gender after two unsuccessful queue heartbeats. Premium expiry is rechecked at matching time; expired entitlements lose advanced filters. Free users are limited to ten skips in a rolling 24-hour window; Premium bypasses that daily cap. The UI receives a Premium promotion signal every tenth lifetime skip for a free account. API-level anti-abuse rate limits still apply to both tiers.

## Current verification and what has not been verified

Tests exercise the in-memory development engine, the authenticated API route path with synthetic fixtures, the persistent Supabase adapter's RPC names/arguments and mapping, and static invariants in the new migration. Existing launch-gate, stranger-route, Friends messaging/calling, and account-session regression tests remain part of the suite.

**The migration has not been applied and no Supabase database was accessed.** Therefore the SQL has not been executed against PostgreSQL, and real multi-process concurrency, database triggers, Supabase realtime polling, or live cross-Render matching have not been integration-tested. Those behaviors are implemented in the migration/adapter design but must not be reported as live verified functionality until the migration is reviewed and applied to an isolated non-production database and integration-tested there.

## Remaining external and launch dependencies

1. A real independent age-assurance provider integration and signed callback bound to the application account.
2. Independent teen-safety review and privacy/jurisdiction approval.
3. Review and application of the local migration to an isolated non-production Supabase database, followed by real two-instance concurrency and SSE tests. No production/staging database migration was run.
4. Once the above is complete, a controlled production launch review can consider removing the API hold. This implementation has not done so.
5. Random stranger audio/video remains disabled. No stranger-media WebRTC/signaling architecture was connected or claimed as working. Existing Friends WebRTC calling, direct messages, notifications, wallet, Premium purchase approval and referrals were not intentionally changed.
