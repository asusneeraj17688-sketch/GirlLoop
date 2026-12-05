# GirlLoop production readiness

## Scope of the safe-hardening branch

This branch intentionally changes the live product direction to a moderated friendship and community service. It does not enable dating-style stranger discovery or random stranger video for an app that accepts teen accounts.

Changes in this branch:
- Removes random stranger chat and random stranger video from the app's primary navigation.
- Replaces those screens with community/friend guidance.
- Rejects random-chat and random-video API paths at the server boundary.
- Prevents wallet, premium purchase, manual top-up, webhook, refund, wallet-adjustment, and payment-approval mutations while their implementation is process-memory based.
- Restricts staff access to community messages to messages associated with a report; staff retain access to the report queue.
- Adds the six missing foreign-key indexes found by the database advisor.
- Adds a CI workflow that runs lint, tests, and a production build.

## Current launch status

**Do not call the current deployment production-ready yet.** The repository still has important work remaining:

1. `src/server/store.ts` holds user, session, message, wallet, premium, group, referral, and notification state in JavaScript Maps/arrays. That state is not durable or shared between multiple server instances.
2. The connected Supabase project currently has only the five base public tables (`profiles`, `rooms`, `messages`, `reports`, `blocks`). The repository contains additional schema files for wallets, groups, premium, referrals, ads, notifications, and admin settings, but the deployed project does not yet have those tables.
3. The deployed database's migration history does not match the migration files checked into this repository. Reconcile this with the Lovable-managed database workflow before applying the missing schema. Do not blindly replay the repository migrations against the live database.
4. The current login flow requires an email address. Username-only login and the proposed password-recovery flow are not implemented. Prefer single-use recovery codes or verified recovery channels over guessable security-question answers.
5. The age gate currently relies on self-declared age. It is not proof of age. Do not re-enable stranger discovery/video on this age model.
6. Payments are deliberately paused in this branch. A verified payment-provider integration, signed webhook verification, durable idempotent INR ledger, refund handling, reconciliation, and production credentials must be completed before taking money.
7. The existing UPI ID is placeholder content. Do not display it as a live payee until the account owner confirms the correct merchant/payee details.
8. Telegram support, announcement management, notification expiry, and seven-day/three-day retention need durable database-backed settings and scheduled cleanup before they can be promised to users.
9. The active-user number must come from real, deduplicated presence data across all deployed instances. Never generate or randomize user counts.
10. Configure leaked-password protection, review Supabase security/performance advisors, verify backups/restore, and test abuse reports, blocks, account deletion, rate limits, and incident response.

## Environment variables

Keep all privileged values server-side. Never expose `SUPABASE_SERVICE_ROLE_KEY`, payment secrets, TURN credentials, or webhook secrets through a `VITE_*` variable.

`.env.example` is a variable-name template only. Populate production secrets in the hosting provider's secret manager; do not commit secret values.

## Verification required before launch

- CI passes on the exact commit intended for release.
- Database schema and app code are in sync.
- RLS and grants are tested with anon, regular-user, and staff accounts.
- Restart and multi-instance tests prove user data and wallet balances persist.
- Payment webhook replay, duplicate requests, failed settlements, refunds, and concurrent wallet debits are tested.
- Real-device tests cover sign-up, logout, account recovery, reports, blocks, mobile navigation, and calling with accepted friends.
- Privacy policy, terms, community rules, age handling, data deletion, and retention are reviewed for the countries where the service will operate.
