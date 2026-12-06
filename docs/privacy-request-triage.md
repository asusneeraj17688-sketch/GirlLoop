# Supervised privacy-request triage

**Stage:** 33  
**Date:** 6 December 2026  
**Branch:** `stage-33-privacy-request-triage-workflow`

## Scope

This stage adds an administrator-only triage queue for the privacy request intake introduced in Stage 32. It records assignment, escalation, and review history. It is an internal workflow, not a user-facing legal response service and not a deletion fulfillment system.

Only active `admin` and `super_admin` accounts can list the queue, read event history, or change triage state. Moderators and support agents cannot access this queue. The database function independently re-checks the actor's current role and active/banned state before each state change.

## Allowed transitions

- `pending_review` → `in_review`: an administrator claims an unassigned request.
- `in_review` → `pending_review`: only the assigned administrator releases a request.
- `in_review` → `awaiting_external_action`: only the assigned administrator pauses it with one fixed reason code.
- `awaiting_external_action` → `in_review`: only the assigned administrator resumes the request.

The four permitted reason codes are identity verification required, retention-policy review required, legal-hold review required, or external fulfillment required.

A unique partial index permits only one active request per account and request type across all active queue states. Request updates and event insertion occur within the same database transaction. Row locking and assignment checks prevent two operators from claiming or releasing the same case concurrently.

## Audit and data access

- Each state change creates a separate event row with request ID snapshot, request type, action, from/to status, actor reference, fixed reason code, and timestamp.
- The event table has RLS enabled; browser roles have no table privileges or RPC execution permission. The trusted application server accesses it with its service role.
- The browser only communicates with authenticated application-server endpoints. No service key is exposed to the client.
- The admin screen shows a request reference and a short requester-ID prefix, not their profile or private data.
- Event history is served with private/no-store headers.
- Free-text moderator notes are not collected in this queue.

## Explicit non-capabilities

This stage intentionally does not include:

- Marking a request completed or rejected.
- Full data export, extra message disclosure, or account-content access for triage.
- User notification, identity proofing, case response, appeals, or operational response-time guarantees.
- Approval or execution of account deletion or anonymization.
- A way for one administrator to reassign another administrator's case.

A request remains pending, in review, or awaiting external action until a separately approved and staffed process exists. Claiming or escalating a deletion request does not approve deletion and never deletes, suspends, or anonymizes an account or linked records.

## Staging changes and verification

Migrations applied only to Supabase staging project `suciwzjforsnhklfwcvm`:

- `20261206180512_privacy_request_staff_review_workflow`
- `20261206180536_privacy_request_review_fk_indexes`

The database security rehearsal used synthetic accounts inside a transaction, confirmed that a second administrator could not release the first administrator's assignment, exercised claim → external pause → resume → release, and verified four event rows. The transaction was rolled back and both privacy tables returned to zero rows.

The new event table and review RPC deny `anon` and `authenticated`. The service role can read/insert events and execute the review RPC. No Render deployment, production database change, or production environment change was made.

## Release limitation

This is not production privacy-request operations approval. An adult accountable operator, trained and staffed review coverage, identity/retention/legal-hold policies, secure response delivery, and jurisdiction-specific privacy sign-off are still required. Public signup stays held; random stranger chat/video and payment flows remain disabled.
