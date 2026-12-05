# GirlLoop

GirlLoop is a moderated community and accepted-friend web app. Random stranger chat/video and online payment checkout are intentionally disabled while the product is being hardened.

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
