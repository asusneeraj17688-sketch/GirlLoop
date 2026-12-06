/**
 * Counts unique presence identities (user IDs or anonymous client IDs).
 * An identity can own multiple tabs or connections, but is counted once.
 */
export function countUniquePresenceSubjects(
  state: Record<string, unknown> | null | undefined,
): number {
  return state ? Object.keys(state).length : 0;
}
