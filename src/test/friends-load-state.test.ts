import { describe, expect, it } from "vitest";
import {
  formatFriendCount,
  hasConfirmedEmptyFriendList,
  hasLoadedFriendDataForUser,
} from "@/lib/friends-load-state";

describe("Friends load state", () => {
  it("does not reuse one account's loaded data for a different signed-in account", () => {
    expect(hasLoadedFriendDataForUser("account-a", "account-a")).toBe(true);
    expect(hasLoadedFriendDataForUser("account-a", "account-b")).toBe(false);
    expect(hasLoadedFriendDataForUser("account-a", null)).toBe(false);
  });

  it("does not display a zero count before the server has returned a successful result", () => {
    expect(formatFriendCount(false, 0)).toBe("—");
    expect(hasConfirmedEmptyFriendList(false, 0)).toBe(false);
  });

  it("displays zero only after a successful empty response", () => {
    expect(formatFriendCount(true, 0)).toBe("0");
    expect(hasConfirmedEmptyFriendList(true, 0)).toBe(true);
  });

  it("keeps the last successfully loaded count visible after a refresh failure", () => {
    expect(formatFriendCount(true, 4)).toBe("4");
    expect(hasConfirmedEmptyFriendList(true, 4)).toBe(false);
  });
});
