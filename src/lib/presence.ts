/**
 * Supabase Realtime Presence is keyed by the visitor/account identity.
 * Multiple tabs or devices for the same identity share one key, so counting
 * object keys gives unique online identities rather than raw connections.
 */
export function countUniquePresenceKeys(presenceState: Record<string, unknown>): number {
  return Object.keys(presenceState).length;
}
