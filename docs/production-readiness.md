# GirlLoop production readiness

## Scope of the safe-hardening branch

This branch intentionally changes the live product direction to a moderated friendship and community service. It does not enable dating-style stranger discovery or random stranger video for an app that accepts teen accounts.

Changes in this branch:
- Removes random stranger chat and random stranger video from the app's primary navigation.
- Replaces those screens with community/friend guidance.
- Rejects random-chat and random-video API paths at the server boundary.
- Removes online payment gateway, UPI checkout, QR checkout, and bank checkout routes. Gateway routes return HTTP 410.
- Adds permanent Supabase wallet accounts, pending user credit requests, an append-only credit/debit ledger, administrator approval/rejection, and audit records.
- Allows administrator-only manual wallet credit/debit with a required reason, idempotency protection, a non-negative balance constraint, and a permanent ledger entry.
- Adds durable account ban/unban records keyed by normalized account email, with required ban reasons and server-side checks during sign-in, sign-up, and protected API access.
- Persists custom app account profiles and password hashes in a private Supabase table, and stores only SHA-256 hashes of session tokens in a separate private session table. Sign-up, login, session restoration, and authenticated account-profile updates use this server-only storage path when configured.
- Persists friendship requests/acceptances, directional user blocks, and accepted-friend direct messages in private Supabase tables. Database-side checks enforce same age space, active accounts, accepted-friend messaging, and both-direction block restrictions.
- Restricts staff access to community messages to messages associated with a report; staff retain access to the report queue.
- Adds the six missing foreign-key indexes found by the database advisor.
- Adds a CI workflow that runs lint, tests, and a production build.

## Current launch status

**Do not call the current deployment production-ready yet.** The repository still has important work remaining:

1. `src/server/store.ts` still uses JavaScript Maps as a process-local cache for users and sessions, and still holds groups, group messages, referrals, notifications, presence, calls, and several website/admin settings in memory. The source of truth for account profiles/sessions, wallet balances/ledger, registered-account bans, friendships, blocks, and direct messages is now in Supabase when the secure backend is configured. Direct-message rows persist, but the current SSE delivery and notification side effects are still local to the process; cross-instance live delivery needs Supabase Realtime or a durable event/outbox path. Group/community data, notifications, presence, calls, and other remaining domain state are not yet durable or shared across instances.
2. The connected Supabase project now has the five original app tables (`profiles`, `rooms`, `messages`, `reports`, `blocks`), five wallet/moderation tables, two private account/session tables, and three private friendship/block/direct-message tables. The additional repository migrations for calling, premium membership, groups, referrals, advertising, announcements, and other admin settings are not all deployed. Reconcile those remaining schemas with the Lovable-managed database workflow before applying them; do not blindly replay every repository migration against the live database.
3. The live database records ten applied migrations, including message-visibility hardening, wallet/ban tables, persistent app accounts/sessions, and durable friendships/blocks/direct messages. The repository migration files use the versions recorded by Supabase. Keep the live migration history and Git migration files synchronized in further database work.
4. The current login flow requires an email address. Username-only login and the proposed password-recovery flow are not implemented. Prefer single-use recovery codes or verified recovery channels over guessable security-question answers.
5. The age gate currently relies on self-declared age. It is not proof of age. Do not re-enable stranger discovery/video on this age model.
6. Online payments are removed. Users can only request a balance credit; an administrator must approve it before any balance is added. No payment gateway, UPI transfer, QR checkout, or bank checkout is accepted.
7. Wallet credit requests and administrator adjustments use Supabase-backed tables and server-only RPCs. They require SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the GirlLoop web service environment. The service-role key must never be added to a VITE_* variable or committed to GitHub.
8. Telegram support, announcement management, notification expiry, and seven-day/three-day retention need durable database-backed settings and scheduled cleanup before they can be promised to users.
9. The active-user number must come from real, deduplicated presence data across all deployed instances. Never generate or randomize user counts.
10. Configure leaked-password protection, review Supabase security/performance advisors, verify backups/restore, and test abuse reports, blocks, account deletion, rate limits, and incident response.

## Environment variables

Keep all privileged values server-side. Never expose `SUPABASE_SERVICE_ROLE_KEY` or TURN credentials through a `VITE_*` variable. Online payment gateway credentials are not used by this wallet workflow.

`.env.example` is a variable-name template only. Populate production secrets in the hosting provider's secret manager; do not commit secret values.

## Verification required before launch

- CI must pass on the exact commit intended for release. Run #63 completed formatting, lint, production build and unit tests successfully after the durable-social changes were applied; any later change must be revalidated on the final head.
- Database schema and app code are in sync.
- RLS and grants are tested with anon, regular-user, and staff accounts. The account/session and friendship/messaging tables have RLS enabled, no browser-role grants, and service_role-only access.
- Database transactions enforce same-age-space relationships, mutual friend acceptance, block rules, active-account checks, persistent bans, and message-length limits.
- CI tests account hydration/session restoration plus durable friend-list, request, block, and direct-message routes. A real staging restart and multi-instance test still must be performed for the full app.
- Confirm the Render web service points to `asusneeraj17688-sketch/GirlLoop` and the intended release branch. Do not deploy the `chance-meetup-circle` service until its repository link is corrected.
- Wallet requests, admin approval/rejection, manual credit/debit, duplicate adjustment retries, concurrent wallet debits, and audit history are tested against a staging database before launch.
- Real-device tests cover sign-up, logout, account recovery, reports, blocks, mobile navigation, and calling with accepted friends.
- Privacy policy, terms, community rules, age handling, data deletion, and retention are reviewed for the countries where the service will operate.


## Wallet credit and account moderation

- User requests are limited to whole-number INR amounts from ₹1 to ₹50,000 and require a 3–160 character reason.
- Only one pending credit request per normalized account email is allowed.
- Submitting a request does not change the wallet balance.
- An authenticated admin or super admin can approve or reject the request. Approval, balance update, ledger insertion, and audit insertion happen in one Postgres transaction.
- Admin manual credit/debit is limited to ₹1–₹50,000 and requires a reason. Debits cannot make the balance negative. Idempotency keys prevent duplicate adjustments on retries.
- Moderator/admin ban actions require a reason. Permanent account bans apply to registered accounts and are checked against the server-side moderation table during login, signup, and protected API requests.
- The five wallet/moderation tables, two account/session tables, and three friendship/block/message tables have RLS enabled and no grants for anon or authenticated; only the server's service-role client can query them.
- Password hashes are stored separately from the profile JSON; the profile JSON does not contain the password hash. Session tokens are hashed with SHA-256 before storage.
- Private messages are sent only between accepted friends in the same age space. Requests, account bans, and block restrictions are enforced server-side.

## Current deployment blocker

The Render web service inspected during this work is chance-meetup-circle, and it points to a different repository (asusneeraj17688-sketch/chance-meetup-circle) on main. It is not connected to this GirlLoop repository. It also does not currently list SUPABASE_SERVICE_ROLE_KEY. Do not deploy these commits to that service. Create or correct a Render service linked to asusneeraj17688-sketch/GirlLoop, then configure SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY as server-side secrets before testing the wallet or ban endpoints.


## Payment display shutdown

The legacy payment summary is disabled in both public and administrator settings responses. UPI identifiers, QR images, bank information, transfer instructions, and top-up presets are blanked before returning settings to clients. The old admin payment-setting mutation endpoints return HTTP 410. Wallet funding is exclusively an administrator-reviewed credit request; no user payment or gateway transaction is accepted.
