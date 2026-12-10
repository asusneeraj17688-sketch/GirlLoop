# Staging QA fixtures

The focused QA command runs Random Loop's existing in-memory API fixtures. It is safe to run from a developer workstation or CI and does not connect to Supabase.

## Run

```bash
bun install --frozen-lockfile
bun run qa:staging
```

The command covers:

- Initial administrator bootstrap, administrator role checks, and the public launch hold.
- Wallet credit requests, administrator reviews, wallet ledger behavior, and moderation authorization.
- Referral attribution and the configured referral/payment safeguards.
- Persistent friend and direct-message API contracts using mocked persistence, including age-group separation and accepted-friend requirements.
- Launch-gate and production-safety regression checks.

## Isolation guarantees

- Test accounts are synthetic and live only in the in-memory test store.
- Persistent Supabase calls are mocked by the test suites; no Supabase URL, API key, Auth user, app account, or session is required.
- No staging or production database rows are created or changed.
- No age-verification, launch-hold, or role checks are disabled for a deployed app.
- No frontend files, components, routes, layouts, buttons, or page text are modified.

This suite verifies application/API logic and mocked persistence contracts. It does not create a browser-login account or replace a live database integration test. A live member UI walkthrough still requires a legitimately age-verified member account; administrator UI access must be performed by the authorized project owner.
