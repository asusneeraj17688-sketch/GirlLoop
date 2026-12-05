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
