import { useEffect, useRef, useState } from "react";
import { Users } from "lucide-react";
import { useAuth } from "@/context/AuthContext";

function useSmoothNumber(target: number | null): number | null {
  const [display, setDisplay] = useState<number | null>(target);
  const currentRef = useRef<number | null>(target);

  useEffect(() => {
    if (target === null) {
      currentRef.current = null;
      setDisplay(null);
      return undefined;
    }

    const start = currentRef.current ?? target;
    if (start === target) {
      currentRef.current = target;
      setDisplay(target);
      return undefined;
    }

    const duration = 320;
    const startTime = performance.now();
    let raf = 0;

    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const interpolated = Math.round(start + (target - start) * eased);
      currentRef.current = interpolated;
      setDisplay(interpolated);
      if (progress < 1) {
        raf = requestAnimationFrame(step);
      }
    };

    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);

  return display;
}

export function LiveActiveUsersCounter({ className = "" }: { className?: string }) {
  const { activeUsersCount, presenceStatus } = useAuth();
  const smoothCount = useSmoothNumber(activeUsersCount);
  const [pulseKey, setPulseKey] = useState(0);

  useEffect(() => {
    if (activeUsersCount !== null) {
      setPulseKey((k) => k + 1);
    }
  }, [activeUsersCount]);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Live visitors connected"
      className={`relative overflow-hidden rounded-2xl border border-border bg-card/90 px-5 py-4 backdrop-blur-md ${className}`}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute -right-12 -top-12 h-32 w-32 rounded-full bg-gradient-brand opacity-20 blur-2xl"
      />
      <div className="relative flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="relative flex h-3.5 w-3.5 items-center justify-center">
            <span
              className={`absolute inline-flex h-full w-full rounded-full ${
                presenceStatus === "unavailable"
                  ? "bg-muted-foreground/40"
                  : "animate-ping bg-emerald-400/75"
              }`}
            />
            <span
              className={`relative inline-flex h-2.5 w-2.5 rounded-full ${
                presenceStatus === "unavailable"
                  ? "bg-muted-foreground"
                  : "bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.9)]"
              }`}
            />
          </span>
          <div>
            <p className="text-sm font-semibold text-foreground">Live Visitors Online</p>
            <p className="text-xs text-muted-foreground">
              {presenceStatus === "loading"
                ? "Syncing live presence…"
                : presenceStatus === "unavailable"
                  ? "Presence counter temporarily unavailable"
                  : "Live presence on this server instance"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <Users className="h-4 w-4 text-primary" />
          <span
            key={pulseKey}
            className="font-display text-2xl font-bold tabular-nums tracking-tight text-foreground transition-all duration-300 animate-in fade-in zoom-in-95"
          >
            {presenceStatus === "unavailable"
              ? "—"
              : smoothCount === null
                ? "…"
                : smoothCount.toLocaleString()}
          </span>
        </div>
      </div>
    </div>
  );
}
