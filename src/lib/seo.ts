import { BRAND_NAME, replaceLegacyBrand } from "./brand";

export function pageHead(
  title: string,
  description: string,
  options?: { noIndex?: boolean; brandName?: string },
) {
  const brand = options?.brandName?.trim() || BRAND_NAME;
  const full = `${replaceLegacyBrand(title)} · ${replaceLegacyBrand(brand)}`;
  const meta: Array<Record<string, string>> = [
    { title: full },
    { name: "description", content: replaceLegacyBrand(description) },
    { property: "og:title", content: full },
    { property: "og:description", content: replaceLegacyBrand(description) },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ];
  if (options?.noIndex) {
    meta.push({ name: "robots", content: "noindex, nofollow" });
  }
  return { meta };
}
