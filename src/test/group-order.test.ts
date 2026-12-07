import { describe, expect, it } from "vitest";
import { sortFeaturedGroups, sortUserCreatedGroups } from "@/lib/group-order";

describe("community group ordering", () => {
  it("keeps featured rooms in the curated order regardless of API order", () => {
    const groups = [
      { slug: "study-chill-teen" },
      { slug: "delhi-connect-teen" },
      { slug: "night-talk-teen" },
      { slug: "rajasthan-circle-teen" },
      { slug: "gaming-lounge-teen" },
      { slug: "we-talk-teen" },
      { slug: "mumbai-vibes-teen" },
      { slug: "fun-lounge-teen" },
    ];

    expect(sortFeaturedGroups(groups).map((group) => group.slug)).toEqual([
      "night-talk-teen",
      "fun-lounge-teen",
      "we-talk-teen",
      "gaming-lounge-teen",
      "delhi-connect-teen",
      "mumbai-vibes-teen",
      "rajasthan-circle-teen",
      "study-chill-teen",
    ]);
  });

  it("ranks user-created groups by actual active member total, then latest update", () => {
    const groups = [
      { id: "older", memberCount: 14, updatedAt: "2026-01-01T00:00:00.000Z" },
      { id: "largest", memberCount: 28, updatedAt: "2025-01-01T00:00:00.000Z" },
      { id: "newer", memberCount: 14, updatedAt: "2026-02-01T00:00:00.000Z" },
    ];

    expect(sortUserCreatedGroups(groups).map((group) => group.id)).toEqual([
      "largest",
      "newer",
      "older",
    ]);
  });
});
