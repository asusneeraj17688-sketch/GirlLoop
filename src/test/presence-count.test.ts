import { describe, expect, it } from "vitest";
import { countUniquePresenceKeys } from "@/lib/presence";

describe("live presence count", () => {
  it("returns zero for an empty synchronized snapshot", () => {
    expect(countUniquePresenceKeys({})).toBe(0);
  });

  it("counts unique identity keys rather than individual tab entries", () => {
    const snapshot = {
      "user:one": [
        { online_at: "2026-12-06T10:00:00.000Z" },
        { online_at: "2026-12-06T10:01:00.000Z" },
      ],
      "anon:two": [{ online_at: "2026-12-06T10:02:00.000Z" }],
    };

    expect(countUniquePresenceKeys(snapshot)).toBe(2);
  });

  it("allows the count to decrease when a user disappears from the next snapshot", () => {
    const previous = { "user:one": [{}], "user:two": [{}] };
    const next = { "user:two": [{}] };

    expect(countUniquePresenceKeys(previous)).toBe(2);
    expect(countUniquePresenceKeys(next)).toBe(1);
  });
});
