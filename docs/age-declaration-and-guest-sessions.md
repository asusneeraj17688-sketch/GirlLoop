# Age declaration, consent evidence, and guest sessions

## Guest session flow

Visitors can reach the age gate and continue without email, password, phone number, or account registration. The existing server-side age-entry endpoint creates an anonymous guest profile and issues the existing 'gl_session' HttpOnly cookie. When persistent Supabase auth is configured, the guest account and hashed session are persisted in 'girlloop_app_accounts' and 'girlloop_app_sessions'; guests are converted into registered accounts by the existing signup flow.

## Separate age attributes

- 'ageGroup' and 'ageYears' are user-declared age category/detail used by the app's age-separated community partition.
- 'ageDeclarationAt' records when a user entered their age category.
- 'ageDeclarationConsentAt' and 'ageDeclarationConsentVersion' record the explicit "I confirm that I am 18 years of age or older" consent, when applicable.
- 'ageVerified' and 'ageVerifiedAt' are reserved for an independently verified result from an approved age-assurance provider. Self-declaration, date of birth, admin age-category editing, and a support correction must never set these fields.
- 'ageVerificationSource' is reserved for the provider integration; the current application does not set it.

Consent version in this implementation: 'age-declaration-v1'.

## Enforcement and persistence

The guest age endpoint requires the adult consent flag whenever the submitted age is 18 or above. The first-time signup endpoint does the same when it collects a new adult age declaration. The account age-correction support flow also requires the same checkbox when a user requests an adult age category; the consent timestamp and version are persisted on the user's profile at submission, and staff approval rechecks that evidence before changing the age category. Administrators cannot create consent on behalf of a user. The UI requires the checkbox in each applicable path. The existing IP rate-limit policy applies to POST /api/age/verify (10 attempts per hour when persistent storage is configured). Consent time/version are stored in the profile JSON, which is persisted with the existing guest account/session; no duplicate session table or second cookie namespace is introduced.

GET /api/auth/me can restore a guest session during production launch hold. This does not allow ordinary public account creation or open the account/social API surface.

## Random chat/video and calls

The shipped random text/video server architecture remains present in the repository, but stranger matching continues to fail closed with HTTP 410 SAFE_MODE_DISABLED. An 18+ self-declaration does not unlock either queue or WebRTC stranger signaling. The private WebRTC call architecture remains for accepted friends only, with same-age-space, block, account-status, and call permission checks.

## Production gate

Public launch remains blocked until all code-level gates are resolved:

- a real independent age-assurance provider is integrated where needed;
- an independent teen-safety review is signed off;
- privacy and jurisdiction review is signed off.

The declaration migration in this change is local-only and must be reviewed and applied to the intended non-production Supabase project before staging verification. It is not applied automatically and was not run against Production Supabase.

## Member application access policy

- A profile with a recorded teen age declaration may enter the teen-safe application area. Only the Staging/API routes explicitly allowlisted for that member category are available during the launch hold; teen/adult age-space separation, accepted-friend rules, blocking, and moderation remain enforced.
- An adult or unclassified profile with only a self-declaration remains outside the member application until an approved independent age-assurance provider records genuine verification evidence. Consent to an adult declaration is not provider verification.
- Existing age-locked accounts cannot change their stored age or age group through onboarding. A mismatched age submission is rejected with `AGE_DECLARATION_LOCKED`; corrections require the documented support process.
- Self-declaration never enables Random Text, Audio, or Video stranger matching. Those endpoints remain fail-closed until the independent provider and required safety/privacy approvals are complete.
