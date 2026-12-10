# Random Loop age-assurance provider architecture

Status: design only. No provider account, API credential, webhook secret, or production database change is present.

## Security invariants

- Age declaration and independent age assurance are separate facts.
- A browser redirect, query parameter, client-side flag, uploaded screenshot, or self-declaration must never set `ageVerified`.
- Only a server-validated provider result may satisfy the independent age-assurance requirement.
- Pending, unavailable, malformed, expired, rejected, revoked, or unverifiable results fail closed.
- Bind every provider session to the authenticated account on the server. Never accept an account ID from the browser as the authority.
- Store the minimum result needed to prove the threshold was met. Do not store document images, selfie images, document numbers, or raw identity payloads in Random Loop.
- Webhooks must be signature-verified, replay-protected, idempotent, and checked against the session/account binding.
- Keep provider credentials server-side in Render environment variables. Never use a `VITE_*` prefix for secrets.
- Keep stranger matching disabled independently of provider status until the legal, privacy, moderation, and safety reviews are signed off.

## Provider-neutral adapter contract

The application should depend on a small server-side interface rather than Yoti- or Veriff-specific types:

```ts
export type AgeAssuranceOutcome =
  | { status: "pending" }
  | { status: "approved"; threshold: 18; providerReference: string; checkedAt: string }
  | { status: "rejected"; reasonCode?: string }
  | { status: "expired" };

export interface AgeAssuranceProvider {
  createSession(input: {
    accountId: string;
    internalSessionId: string;
    requiredAge: 18;
    returnUrl: string;
  }): Promise<{ providerSessionId: string; redirectUrl: string }>;

  verifyWebhook(input: {
    rawBody: Uint8Array;
    headers: Headers;
  }): Promise<{ providerSessionId: string; eventId: string }>;

  fetchOutcome(providerSessionId: string): Promise<AgeAssuranceOutcome>;
}
```

Provider-specific adapters must normalize their responses into this contract. Do not expose provider SDK objects to the browser or general application services.

## Server-side flow

1. The authenticated user requests an age-assurance session.
2. The server checks that the request is for the dedicated Staging or approved production environment, confirms the account is eligible for the provider flow, and creates a random internal session ID.
3. The server persists a pending session bound to the account ID, provider name, internal session ID, creation time, and expiry. It sends only the minimum required data to the provider.
4. The browser is redirected to the provider-hosted flow. The return URL is informational only; it is not proof of success.
5. The provider sends a webhook. The server verifies its signature over the raw request body, validates timestamp/replay protection, checks the provider session binding, and records the event idempotently.
6. The server fetches or validates the authoritative provider outcome. It accepts only an explicit successful result that confirms the required threshold of 18 or older.
7. The server writes the verified state through the existing constrained persistence path. The write must include provider provenance and a timestamp; it must not overwrite the locked age declaration.
8. The client refreshes its own account state. It cannot submit or edit the verification result.
9. A scheduled cleanup expires stale pending sessions and removes temporary provider references according to the approved retention schedule.

## Minimum persisted evidence

Keep only what is needed for audit and enforcement, subject to legal/privacy review:

- Internal verification session ID
- Account ID
- Provider identifier
- Provider session/reference ID (or a one-way reference if the provider supports it)
- Outcome and threshold (18)
- Verification timestamp and expiry/revocation state
- Webhook event ID and processing timestamp
- Minimal audit metadata

Do not persist the document image, selfie, full date of birth, document number, or raw provider payload unless an approved legal basis and retention policy explicitly require it.

## Required fail-closed tests

- A forged browser return URL cannot verify an account.
- A missing or invalid webhook signature is rejected.
- A webhook for another account/session cannot change this account.
- Duplicate webhook events are idempotent.
- Pending, rejected, expired, revoked, timed-out, and provider-error results leave `ageVerified=false`.
- A result below the required age threshold is rejected.
- A successful result cannot alter the account's locked age declaration.
- Provider outage does not unlock the application.
- Staging credentials and callback URLs cannot be used by the Production service.
- Stranger text/video entry points remain closed even after a test verification result.

## Deployment configuration placeholders

Only add these after the adult legal/business owner approves the provider and the provider issues sandbox credentials:

- `AGE_ASSURANCE_PROVIDER`
- `AGE_ASSURANCE_API_KEY`
- `AGE_ASSURANCE_WEBHOOK_SECRET`
- `AGE_ASSURANCE_BASE_URL`
- `AGE_ASSURANCE_MIN_AGE=18`
- `AGE_ASSURANCE_RETURN_URL`

Use separate Staging and Production credentials, callback URLs, and provider projects. Store secrets in Render's service environment, not in Git, client bundles, screenshots, or chat.

## Approval gates before implementation

- Adult legal/business owner confirms the provider account and contract.
- Provider confirms the exact Indian document types and age-only methods available for the selected product.
- Legal/privacy review confirms purpose, lawful basis, consent/notice, retention, deletion, cross-border processing, and grievance/contact details.
- Security review approves webhook signature verification and session binding.
- Moderation/safety owner signs off on age-separated product behavior and operational response.
- Only after those approvals should a provider adapter be implemented. Stranger matching remains a separate launch decision and is not enabled by this design.

[executed on device: Neeraj-PC (219657e7-5196-4486-98c9-ee60c1241523)]