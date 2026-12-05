export function pageHead(
  title: string,
  description: string,
  options?: { noIndex?: boolean; brandName?: string },
) {
  const brand = options?.brandName?.trim() || "GirlLoop";
  const full = `${title} · ${brand}`;
  const meta: Array<Record<string, string>> = [
    { title: full },
    { name: "description", content: description },
    { property: "og:title", content: full },
    { property: "og:description", content: description },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ];
  if (options?.noIndex) {
    meta.push({ name: "robots", content: "noindex, nofollow" });
  }
  return { meta };
}
