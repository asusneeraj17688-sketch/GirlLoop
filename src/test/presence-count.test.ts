import { describe, expect, it } from "vitest";

import { countUniquePresenceSubjects } from "@/lib/presence";

describe("live presence count", () => {
  it("returns zero for an empty presence state", () => {
    expect(countUniquePresenceSubjects({})).toBe(0);
  });

  it("counts distinct visitor identities once, not each tab or connection", () => {
    expect(
      countUniquePresenceSubjects({
        "user:member-1": [{ tab: 1 }, { tab: 2 }],
        "anon:visitor-2": [{ tab: 1 }],
      }),
    ).toBe(2);
  });

  it("does not retain a stale count when the presence state becomes empty", () => {
    expect(countUniquePresenceSubjects({})).toBe(0);
  });
});
