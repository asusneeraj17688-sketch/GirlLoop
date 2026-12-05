import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Copy,
  Gift,
  Link2,
  RefreshCw,
  Share2,
  ShieldCheck,
  UserCheck,
  Wallet,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell, Panel } from "@/components/gl/AppShell";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/api-client";
import { pageHead } from "@/lib/seo";
import type { ReferralOverview } from "@/lib/types";

export const Route = createFileRoute("/referrals")({
  head: () =>
    pageHead(
      "Refer & Earn ₹20",
      "Share your unique referral link to invite friends and earn ₹20 in your Wallet after they purchase Premium.",
    ),
  component: ReferralsPage,
});

function ReferralsPage() {
  const { user, websiteConfig } = useAuth();
  const [overview, setOverview] = useState<ReferralOverview | null>(null);
  const [loading, setLoading] = useState(false);

  const isRegistered = Boolean(user && !user.isGuest);
  const rewardInr =
    overview?.rewardPerConversionInr ?? websiteConfig.referralConfig.rewardAmountInr ?? 20;

  const loadReferrals = useCallback(async () => {
    if (!isRegistered) return;
    setLoading(true);
    try {
      const data = await apiRequest<ReferralOverview>("/api/referrals");
      setOverview(data);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [isRegistered]);

  useEffect(() => {
    void loadReferrals();
  }, [loadReferrals]);

  const referralUrl =
    typeof window !== "undefined" && (overview?.referralCode ?? user?.referralCode)
      ? `${window.location.origin}/auth?mode=signup&ref=${encodeURIComponent(
          overview?.referralCode ?? user?.referralCode ?? "",
        )}`
      : "";

  const copyLink = async () => {
    if (!referralUrl) return;
    try {
      await navigator.clipboard.writeText(referralUrl);
      toast.success("Referral link copied.");
    } catch {
      toast.info(referralUrl);
    }
  };

  const shareLink = async () => {
    if (!referralUrl) return;
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: `Join me on ${websiteConfig.branding.appName || "GirlLoop"}`,
          text: "Join GirlLoop using my invite link!",
          url: referralUrl,
        });
        return;
      } catch {
        // user cancelled or fallback to copy
      }
    }
    await copyLink();
  };

  return (
    <AppShell title={`Refer & Earn ₹${rewardInr}`}>
      {!isRegistered ? (
        <Panel className="mx-auto max-w-xl text-center">
          <span className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-primary/15 text-primary">
            <UserCheck className="h-6 w-6" />
          </span>
          <h2 className="font-display text-xl font-bold">Account Required for Referrals</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Create or log in to a registered GirlLoop account to get your unique referral link and
            earn ₹{rewardInr} in your Wallet whenever an invited friend purchases GirlLoop Premium.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Link
              to="/auth"
              className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-accent"
            >
              Log in
            </Link>
            <Link
              to="/auth"
              search={{ mode: "signup" }}
              className="rounded-lg bg-gradient-brand px-4 py-2 text-sm font-semibold text-primary-foreground shadow-glow"
            >
              Sign up free
            </Link>
          </div>
        </Panel>
      ) : (
        <div className="mx-auto max-w-5xl space-y-6">
          <Panel className="bg-gradient-to-br from-primary/15 via-card to-card">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-primary">
                  <Gift className="h-3.5 w-3.5" /> Link-Only Invites · Earn ₹{rewardInr} Each
                </p>
                <h2 className="mt-2 font-display text-2xl font-bold">
                  Share your referral link, earn ₹{rewardInr} Wallet credit
                </h2>
                <p className="mt-1 max-w-xl text-sm text-muted-foreground">
                  Referrals work strictly through your unique invite link (no manual codes needed).
                  When a friend signs up via your link and completes a verified Premium purchase, ₹
                  {rewardInr} is credited automatically to your Wallet.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadReferrals()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background/70 px-3 py-1.5 text-xs font-medium hover:bg-accent"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>

            <div className="mt-5 flex flex-col gap-3 rounded-xl border border-primary/30 bg-background/80 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                  <Link2 className="h-3.5 w-3.5 text-primary" /> Your Unique Referral Link
                </p>
                <p className="mt-1 truncate font-mono text-xs font-semibold text-foreground">
                  {referralUrl || "Generating your invite link…"}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void copyLink()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-brand px-4 py-2 text-xs font-semibold text-primary-foreground shadow-glow"
                >
                  <Copy className="h-3.5 w-3.5" /> Copy Referral Link
                </button>
                <button
                  type="button"
                  onClick={() => void shareLink()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3.5 py-2 text-xs font-medium hover:bg-accent"
                >
                  <Share2 className="h-3.5 w-3.5" /> Share
                </button>
              </div>
            </div>
          </Panel>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Panel>
              <p className="text-xs text-muted-foreground">Total Referrals</p>
              <p className="mt-1 font-display text-2xl font-bold tabular-nums">
                {overview?.totalReferrals ?? 0}
              </p>
            </Panel>
            <Panel>
              <p className="text-xs text-muted-foreground">Pending Premium</p>
              <p className="mt-1 font-display text-2xl font-bold tabular-nums text-amber-500">
                {overview?.pendingReferrals ?? 0}
              </p>
            </Panel>
            <Panel>
              <p className="text-xs text-muted-foreground">Rewarded Conversions</p>
              <p className="mt-1 font-display text-2xl font-bold tabular-nums text-emerald-500">
                {overview?.rewardedReferrals ?? 0}
              </p>
            </Panel>
            <Panel>
              <p className="text-xs text-muted-foreground">Total Earned in Wallet</p>
              <div className="mt-1 flex items-center justify-between">
                <p className="font-display text-2xl font-bold tabular-nums text-primary">
                  ₹{(overview?.totalEarnedInr ?? 0).toFixed(0)}
                </p>
                <Link
                  to="/wallet"
                  className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                >
                  <Wallet className="h-3.5 w-3.5" /> Wallet
                </Link>
              </div>
            </Panel>
          </div>

          <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
            <Panel title="Referral History">
              {!overview || overview.referrals.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No referrals yet. Share your referral link above to invite friends!
                </p>
              ) : (
                <div className="divide-y divide-border">
                  {overview.referrals.map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between gap-3 py-3 text-sm"
                    >
                      <div>
                        <p className="font-medium">{r.referredUsername}</p>
                        <p className="text-xs text-muted-foreground">
                          Joined {new Date(r.createdAt).toLocaleDateString()}
                          {r.qualifyingPaymentRef ? ` · Ref: ${r.qualifyingPaymentRef}` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {r.status === "rewarded" ? (
                          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-500">
                            <CheckCircle2 className="h-3 w-3" /> +₹{r.rewardAmountInr} Credited
                          </span>
                        ) : r.status === "pending" ? (
                          <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-500">
                            <Clock className="h-3 w-3" /> Awaiting Premium
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-md border border-destructive/40 bg-destructive/15 px-2 py-0.5 text-xs font-semibold text-destructive">
                            <XCircle className="h-3 w-3" /> {r.status}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Panel>

            <Panel title="Reward Rules & Fraud Protection">
              <ul className="space-y-2.5 text-xs text-muted-foreground">
                {(overview?.rules ?? websiteConfig.referralConfig.rules).map((rule, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          </div>
        </div>
      )}
    </AppShell>
  );
}
