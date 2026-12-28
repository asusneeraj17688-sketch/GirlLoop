/**
 * A failed Friends API load is not an empty Friends result.
 * Keep counts unknown until the server has successfully returned the list.
 */
export function formatFriendCount(hasLoadedSuccessfully: boolean, count: number): string {
  return hasLoadedSuccessfully ? String(count) : "—";
}

export function hasConfirmedEmptyFriendList(
  hasLoadedSuccessfully: boolean,
  count: number,
): boolean {
  return hasLoadedSuccessfully && count === 0;
}
