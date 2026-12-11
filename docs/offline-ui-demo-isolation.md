# Random Loop Offline UI Demo

The public `/demo` route is a disconnected visual demonstration. It contains only locally defined sample identities, sample messages, and ephemeral component state.

- It does not call application APIs, read profiles, access cookies or browser storage, or use database/auth clients.
- It does not request camera/microphone permissions or establish presence, realtime, WebRTC, matchmaking, messaging, friend-request, wallet, payment, or account-creation operations.
- All controls modify temporary component state in the current page only.
- The 18+ declaration, Guest ID, messages, friend-request and Premium screens are illustrative UI, not declarations, verification, user identity, communication or transactions.
- The root route skips AuthProvider, CallProvider and CallOverlay on `/demo`.

This route does not modify or replace the restricted authenticated Staging preview. That route continues to enforce the existing server-side Staging service, tester allowlist, regular-user role, and age-eligibility controls.
