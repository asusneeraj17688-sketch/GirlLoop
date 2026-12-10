export const BRAND_NAME = "Random Loop";
export const BRAND_TAGLINE = "Meet new people. Make real friends.";
export const BRAND_PROPOSED_DOMAIN = "randomloop.online";

/** Replace the retired visible brand in user-facing copy, without touching identifiers or URLs. */
export function replaceLegacyBrand(value: string): string {
  return value.replace(/\bGirlLoop\b/gi, BRAND_NAME);
}

/** Keep stored Admin custom names, but map the retired default to the new public brand. */
export function publicBrandName(value?: string | null): string {
  const trimmed = value?.trim();
  if (!trimmed || /^girlloop$/i.test(trimmed)) return BRAND_NAME;
  return replaceLegacyBrand(trimmed);
}
