# Privacy data inventory and account-deletion risk audit

**Scope:** staging schema metadata for Supabase project `suciwzjforsnhklfwcvm`, inspected on 6 December 2026, plus the Stage 29 application routes. No production project was queried or changed. This audit reads schema metadata and foreign-key actions only; it does not inspect user message contents or change stored data.

## Findings

The application account is not the only place where personal or account-linked information is held. The inspected public schema contains account/session data, friendships and blocks, direct and group messages, group membership, notification delivery, user/group reports, referral records, website-setting history, wallet/credit records, moderation identifiers, and admin audit records.

The current API router has no self-service account-deletion route. A generic delete of `girlloop_app_accounts` would not be a complete or safe deletion workflow.

### Observed foreign-key behavior

| Related data | Observed delete behavior when an app account is deleted | Risk / decision required |
|---|---|---|
| Sessions | `girlloop_app_sessions.app_user_id` cascades | Appropriate to revoke; ensure session hashes are removed in the same transaction |
| Friendships and blocks | Both endpoint references cascade | Relationship data is removed automatically |
| Direct messages | Sender and recipient references both cascade | Deleting one account can erase both sides' persisted conversation history; decide whether to erase, retain, or anonymize per reviewed policy |
| Group memberships | User reference cascades | Membership history is removed |
| Group messages | Sender reference cascades; `deleted_by_user_id` is set null | Deleting a sender can erase group content and affect reports referencing that content |
| Group reports | Reporter reference cascades; reviewer reference is set null; message reference is set null | A reporter account deletion can erase a safety report; preserve only under an approved moderation-evidence policy |
| Groups | Owner reference is set null | Group remains without its former owner identity |
| Notifications and notification outbox | Recipient references cascade | Pending and delivered notification records are removed |
| User safety reports | Reporter, reported-user and reviewer references are set null | Username snapshots remain; define retention, access, and anonymization rules for report text |
| Referrals | Referrer and referred account references are restricted | Account deletion can fail until referral records are explicitly handled |
| Website settings and history | Updated-by and changed-by account references are restricted | Admin/operations identities cannot be deleted without a separate ownership-transfer or history-retention decision |
| Wallet records | Credit requests and ledger rows restrict deletion of their wallet account; wallet records key to email | Preserve financial audit evidence only under a documented legal/accounting schedule; do not drop balances or ledger references as a shortcut |

### Identifier copies outside account foreign keys

- `girlloop_account_moderation` stores an email-keyed moderation record.
- `girlloop_wallet_accounts`, `girlloop_wallet_credit_requests`, and `girlloop_wallet_ledger` store email and username snapshots.
- `girlloop_referrals` stores referrer/referred email and username snapshots.
- `girlloop_admin_audit` stores actor and target email as text, without an account foreign key.
- Group and user report rows store report text, moderation notes, and username snapshots.

These values will not necessarily disappear when an account row is deleted. The retention policy must specify which are erased, irreversibly anonymized, or retained with access restrictions and a documented lawful purpose. Do not assume that a foreign-key cascade anonymizes copied identifiers.

## Required policy decisions before implementation

1. Define separate rules for account profile data, private messages, group content, safety reports, audit records, wallet/ledger records, referrals, and operational logs.
2. Decide how to handle both sides of direct-message history, group posts, reports submitted by a deleting member, and reports about a deleting member.
3. Establish retention periods, legal holds, deletion verification, export format, request authentication, appeal/guardian handling where legally required, and an auditable completion record with an adult accountable operator.
4. Define a reversible request/review state machine. A submitted request must not immediately erase accounts, balances, moderation evidence, or records subject to a legal hold.
5. Have privacy counsel or the accountable organization approve the policy for every jurisdiction in which the app will operate before enabling self-service deletion or public registration.

## Safe implementation sequence

- First, implement a user-visible privacy request workflow that records access/export/deletion requests without performing irreversible erasure.
- Next, implement a reviewed export that excludes credentials, session secrets, internal security data, other people's private information, and privileged moderation-only notes.
- Only after the retention policy is approved, implement a transactional deletion/anonymization worker with explicit per-table actions, legal-hold handling, session revocation, retry safety, and an immutable audit outcome.
- Test the workflow using synthetic staging accounts and rollbackable transactions. Never use production user records for deletion tests.

## Verification limits

- The database inventory was performed against the separate staging project only.
- No user table contents were read as part of this inventory.
- No rows, policies, foreign keys, secrets, schemas, or production resources were modified.
- This document records database mechanics, not a legal retention schedule or a privacy compliance opinion.
- This work does not satisfy provider-backed age assurance, independent teen-safety review, privacy/jurisdiction approval, or production-launch authorization.

**Release decision:** keep public registration, random stranger chat/video, and online payments disabled. Do not implement hard account deletion until the ownership, retention, and moderation-evidence policies have been approved.
