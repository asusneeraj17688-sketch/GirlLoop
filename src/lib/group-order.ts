import type { CommunityGroup } from "./types";

export const FEATURED_COMMUNITY_SLUGS = [
  "night-talk",
  "fun-lounge",
  "we-talk",
  "gaming-lounge",
  "delhi-connect",
  "mumbai-vibes",
  "rajasthan-circle",
  "study-chill",
] as const;

const featuredRank = new Map<string, number>(
  FEATURED_COMMUNITY_SLUGS.map((slug, index) => [slug, index]),
);

function baseSlug(slug: string | null): string {
  return (slug ?? "").replace(/-(?:teen|adult)$/, "");
}

export function sortFeaturedGroups<T extends Pick<CommunityGroup, "slug">>(groups: T[]): T[] {
  return [...groups].sort((a, b) => {
    const aRank = featuredRank.get(baseSlug(a.slug)) ?? Number.MAX_SAFE_INTEGER;
    const bRank = featuredRank.get(baseSlug(b.slug)) ?? Number.MAX_SAFE_INTEGER;
    return aRank - bRank;
  });
}

export function sortUserCreatedGroups<T extends Pick<CommunityGroup, "memberCount" | "updatedAt">>(
  groups: T[],
): T[] {
  return [...groups].sort((a, b) => {
    const byMembers = b.memberCount - a.memberCount;
    if (byMembers !== 0) return byMembers;
    return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
  });
}
