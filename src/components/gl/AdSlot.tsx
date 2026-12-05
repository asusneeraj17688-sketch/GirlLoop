import { useEffect, useRef, useState } from "react";
import { ExternalLink, Megaphone } from "lucide-react";
import { apiRequest } from "@/lib/api-client";
import type { AdConfig, AdPlacement, AdSlotLocation } from "@/lib/types";

export function AdSlot({ slot, className = "" }: { slot: AdSlotLocation; className?: string }) {
  const [placement, setPlacement] = useState<AdPlacement | null>(null);
  const trackedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    let active = true;
    void apiRequest<AdConfig>("/api/ads")
      .then((cfg) => {
        if (!active || !cfg.adsEnabled) {
          setPlacement(null);
          return;
        }
        const match = cfg.placements.find((p) => p.isEnabled && p.slot === slot) ?? null;
        setPlacement(match);
      })
      .catch(() => {
        if (active) setPlacement(null);
      });
    return () => {
      active = false;
    };
  }, [slot]);

  useEffect(() => {
    if (!placement) return;
    if (trackedRef.current.has(placement.id)) return;
    trackedRef.current.add(placement.id);
    void apiRequest(`/api/ads/${encodeURIComponent(placement.id)}/impression`, {
      method: "POST",
    }).catch(() => {});
  }, [placement]);

  if (!placement) return null;

  const safeHref = placement.targetUrl.startsWith("https://") ? placement.targetUrl : "#";

  const handleClick = () => {
    void apiRequest(`/api/ads/${encodeURIComponent(placement.id)}/click`, {
      method: "POST",
    }).catch(() => {});
  };

  return (
    <aside
      aria-label="Sponsored placement"
      className={`rounded-2xl border border-border bg-card/85 p-4 shadow-sm ${className}`}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          {placement.imageUrl ? (
            <img
              src={placement.imageUrl}
              alt={placement.title}
              className="h-14 w-20 shrink-0 rounded-xl border border-border object-cover"
            />
          ) : (
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary">
              <Megaphone className="h-5 w-5" />
            </span>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                Sponsored
              </span>
              <p className="truncate font-display text-sm font-semibold text-foreground">
                {placement.title}
              </p>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{placement.description}</p>
          </div>
        </div>
        <a
          href={safeHref}
          target="_blank"
          rel="noopener noreferrer sponsored"
          onClick={handleClick}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-primary/40 bg-primary/10 px-3.5 py-2 text-xs font-semibold text-primary transition-colors hover:bg-primary hover:text-primary-foreground"
        >
          {placement.ctaLabel || "Learn more"}
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>
    </aside>
  );
}
