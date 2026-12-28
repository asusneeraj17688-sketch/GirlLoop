import { describe, expect, it } from "vitest";
import {
  formatFriendCount,
  hasConfirmedEmptyFriendList,
} from "@/lib/friends-load-state";

describe("Friends load state", () => {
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
