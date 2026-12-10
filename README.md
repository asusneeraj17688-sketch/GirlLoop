# Random Loop

Random Loop is a moderated community and accepted-friend web app. Random stranger chat/video and online payment checkout are intentionally disabled while the product is being hardened.

## Development

This repository uses Bun and a locked dependency file.

```sh
bun install --frozen-lockfile
bun run dev
```

## Validation and production build

```sh
bun run lint
bun run test
bun run build
bun run start
```

The production server uses the Nitro Node server output generated in `.output/`.

## Server configuration

Persistent account, session, moderation, wallet and community APIs require server-side Supabase configuration:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `ADMIN_EMAILS`
- `SUPER_ADMIN_EMAILS`

Set secrets in the hosting provider's secret manager. Never place the Supabase service-role key or TURN credentials in a `VITE_*` variable or commit secret values to this repository. See [`.env.example`](.env.example) for variable names.

## Safety and release status

- Random stranger chat/video routes return HTTP 410.
- Friend requests and direct messages are restricted to accepted friends in the same declared age space.
- Group data is persisted and separated by declared teen/adult spaces. Age is currently self-declared; this is not verified age assurance.
- Wallet funds can only be credited through administrator review. Online gateway, UPI, QR and bank checkout routes are disabled.
- In production, public account and social APIs remain closed until provider-backed age assurance and independent teen-safety/privacy reviews are completed. Self-entered ages are not verified ages.
- API JSON requests are limited to 128 KiB and server responses include baseline security headers.
- The app is not approved for public production launch yet. See [production readiness](docs/production-readiness.md) for infrastructure findings and the release checklist.

## Staging sign-in and admin setup

Regular test accounts use the existing `/auth` form and the app's persistent account/session API. On the **staging Render service only**, set:

- `STAGING_LOGIN_ENABLED=true`
- `STAGING_TEST_SIGNUP_ENABLED=true`
- `STAGING_LOGIN_EMAILS=tester1@example.com,tester2@example.com` (comma-separated exact email allowlist)
- `STAGING_TESTER_FEATURES_ENABLED=true` (enables the staging-only friend chat/call and test Premium path)
- `STAGING_TEST_CREDITS_ENABLED=true` (enables the isolated, non-cash wallet test queue)

Open `/auth?mode=signup` to create an account with an allowlisted email, then use `/auth` to sign in with the same email and password. Sign-up is limited to the allowlist; login is rate-limited. Leave all five switches disabled on production.

### Staging-only QA behavior

The tester feature flags are effective only when `NODE_ENV=production`, `STAGING_LOGIN_ENABLED=true`, and the account email is present in `STAGING_LOGIN_EMAILS`.

- Allowlisted tester accounts can use the existing friend request, same-age accepted-friend messaging, and WebRTC friend-call APIs. Random stranger chat/video remains unavailable.
- The existing Admin user Premium controls grant a clearly marked `Random Loop Premium (Staging Test)` entitlement to allowlisted tester accounts. This does not accept payment, create a paid UTR request, or record revenue. The Premium purchase page remains paused.
- Wallet testing uses the existing wallet form and admin approval queue, but only UTR-like references beginning with `TEST` are accepted. These credits are kept in a separate in-memory staging test ledger, carry no cash value, never call the persistent Supabase wallet RPCs, and are cleared when the staging process restarts.
- In this mode, paid UTR approvals and manual cash-wallet adjustments are blocked. The test wallet queue is shown in the existing Admin → Wallet & Orders panel; no frontend layout or copy is changed.
- Friend video connectivity can still depend on network NAT behavior. Configure the server-side TURN variables if reliable relay connectivity is required; never expose TURN credentials to the browser.

Do not copy these switches to production. They are test fixtures, not a payment or public-launch configuration.

### First Super Admin

On the staging Render service, set `SUPER_ADMIN_EMAILS=owner@example.com` and a private `ADMIN_BOOTSTRAP_TOKEN` of at least 32 characters. Then make this one-time HTTPS request, using the same allowlisted email:

```sh
curl -X POST "https://girlloop-staging-web-sd96.onrender.com/api/admin/bootstrap" \
  -H "content-type: application/json" \
  -H "x-girlloop-bootstrap-token: $ADMIN_BOOTSTRAP_TOKEN" \
  --data '{"email":"owner@example.com","password":"Use-a-unique-12+-character-password","username":"Owner"}'
```

After bootstrap, sign in at `/auth` and open `/admin`. Alternatively, an existing account allowlisted in `ADMIN_EMAILS` can use the existing Admin claim control with the server-side `ADMIN_PASSCODE`, where applicable. Keep all secrets in Render's secret settings, never in browser variables or source control.

### Existing /admin controls

- **Branding & Theme** — logo and branding settings.
- **Wallet Credit Policy** — UPI/payment settings can be saved as admin-only drafts; live UPI/gateway checkout remains disabled.
- **Premium & Tickets** — review and approve/reject pending Premium requests.
- **Wallet & Orders** — review and approve/reject wallet credit requests.
- **Users & Safety** — find, inspect, block, ban, and manage accounts.

The bootstrap Super Admin is an operations-only identity. These setup steps do not enable stranger chat/video or public checkout.
