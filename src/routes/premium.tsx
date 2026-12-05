import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  Clock,
  Copy,
  Crown,
  Filter,
  HeartHandshake,
  Headphones,
  LogIn,
  Palette,
  QrCode,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
  Wallet as WalletIcon,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell, Panel } from "@/components/gl/AppShell";
import { useAuth } from "@/context/AuthContext";
import { ApiRequestError, apiRequest } from "@/lib/api-client";
import { PREMIUM_COMPARISON_ROWS, PREMIUM_FEATURES_CATALOG } from "@/lib/demo-data";
import type {
  PremiumFeatureKey,
  PremiumPaymentRequest,
  PremiumSettings,
  PremiumSupportTicket,
} from "@/lib/types";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/premium")({
  head: () =>
    pageHead(
      "GirlLoop Premium",
      "Upgrade to GirlLoop Premium for ₹99/month — exclusive themes, priority matching, advanced filters & priority support.",
    ),
  component: Premium,
});

const FEATURE_ICONS: Record<PremiumFeatureKey, typeof Crown> = {
  advancedMatching: Sparkles,
  interestConnections: HeartHandshake,
  advancedFilters: Filter,
  priorityConnections: Zap,
  premiumBadge: Crown,
  exclusiveChatThemes: Palette,
  enhancedProfileCustomization: Users,
  prioritySupport: Headphones,
};

const PAYMENT_APPS = ["Google Pay", "PhonePe", "Paytm", "BHIM UPI", "Other UPI App"] as const;

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function Premium() {
  const { user, premiumSettings, refreshMe } = useAuth();
  const [settings, setSettings] = useState<PremiumSettings>(premiumSettings);
  const [requests, setRequests] = useState<PremiumPaymentRequest[]>([]);
  const [tickets, setTickets] = useState<PremiumSupportTicket[]>([]);
  const [loadingOverview, setLoadingOverview] = useState(false);

  const [utrNumber, setUtrNumber] = useState("");
  const [paymentApp, setPaymentApp] = useState<string>("Google Pay");
  const [submittingPayment, setSubmittingPayment] = useState(false);
  const [payingFromWallet, setPayingFromWallet] = useState(false);

  const [togglingAutoRenew, setTogglingAutoRenew] = useState(false);

  const [supportSubject, setSupportSubject] = useState("");
  const [supportMessage, setSupportMessage] = useState("");
  const [submittingTicket, setSubmittingTicket] = useState(false);

  const isRegistered = Boolean(user && !user.isGuest);

  useEffect(() => {
    setSettings(premiumSettings);
  }, [premiumSettings]);

  const loadOverview = useCallback(async () => {
    if (!user) return;
    setLoadingOverview(true);
    try {
      const data = await apiRequest<{
        settings?: PremiumSettings;
        requests?: PremiumPaymentRequest[];
        supportTickets?: PremiumSupportTicket[];
        tickets?: PremiumSupportTicket[];
      }>("/api/premium/overview");
      if (data.settings) setSettings(data.settings);
      setRequests(Array.isArray(data.requests) ? data.requests : []);
      setTickets(
        Array.isArray(data.supportTickets)
          ? data.supportTickets
          : Array.isArray(data.tickets)
            ? data.tickets
            : [],
      );
    } catch {
      // keep existing state
    } finally {
      setLoadingOverview(false);
    }
  }, [user]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const copyUpiId = async () => {
    try {
      await navigator.clipboard.writeText(settings.upiId);
      toast.success("UPI ID copied.");
    } catch {
      toast.info(`Pay via UPI to: ${settings.upiId}`);
    }
  };

  const handlePayFromWallet = async () => {
    if (!isRegistered) {
      toast.error("Please log in or sign up with an account first.");
      return;
    }
    setPayingFromWallet(true);
    try {
      await apiRequest("/api/premium/pay-wallet", {
        method: "POST",
        body: JSON.stringify({
          idempotencyKey: `prem-wallet-${user?.id}-${Math.floor(Date.now() / 5000)}`,
        }),
      });
      toast.success("GirlLoop Premium activated using your Wallet balance!");
      await Promise.all([refreshMe(), loadOverview()]);
    } catch (err) {
      toast.error(
        err instanceof ApiRequestError ? err.message : "Could not complete wallet payment.",
      );
    } finally {
      setPayingFromWallet(false);
    }
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isRegistered) {
      toast.error("Please log in or sign up before subscribing to Premium.");
      return;
    }
    const cleaned = utrNumber.trim().toUpperCase();
    if (!/^[A-Z0-9]{10,24}$/.test(cleaned)) {
      toast.error("Enter a valid 10–24 character UTR or UPI reference number.");
      return;
    }

    const kind =
      user?.isPremium || user?.premiumStatus === "expired" || user?.premiumStatus === "revoked"
        ? "renewal"
        : "subscription";

    setSubmittingPayment(true);
    try {
      await apiRequest("/api/premium/requests", {
        method: "POST",
        body: JSON.stringify({
          utrNumber: cleaned,
          kind,
          paymentApp,
        }),
      });
      toast.success("Payment submitted! Verification is pending admin review.");
      setUtrNumber("");
      await Promise.all([refreshMe(), loadOverview()]);
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not submit payment.");
    } finally {
      setSubmittingPayment(false);
    }
  };

  const handleToggleAutoRenew = async () => {
    if (!user) return;
    setTogglingAutoRenew(true);
    try {
      await apiRequest("/api/premium/auto-renew", {
        method: "PATCH",
        body: JSON.stringify({ autoRenew: !user.premiumAutoRenew }),
      });
      await refreshMe();
      toast.success(
        !user.premiumAutoRenew
          ? "Monthly renewal reminders enabled."
          : "Monthly renewal preference turned off.",
      );
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not update preference.");
    } finally {
      setTogglingAutoRenew(false);
    }
  };

  const handleSupportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (supportSubject.trim().length < 3 || supportMessage.trim().length < 5) {
      toast.error("Please enter a subject and message.");
      return;
    }
    setSubmittingTicket(true);
    try {
      await apiRequest("/api/premium/support", {
        method: "POST",
        body: JSON.stringify({
          subject: supportSubject.trim(),
          message: supportMessage.trim(),
        }),
      });
      toast.success(
        user?.isPremium ? "Priority support ticket submitted." : "Support ticket submitted.",
      );
      setSupportSubject("");
      setSupportMessage("");
      await loadOverview();
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not submit ticket.");
    } finally {
      setSubmittingTicket(false);
    }
  };

  const statusMeta = (() => {
    if (!user) {
      return {
        label: "Free Plan",
        pillClass: "border-border bg-background/70 text-muted-foreground",
        detail: "Sign up or log in to subscribe to GirlLoop Premium.",
      };
    }
    if (user.isGuest) {
      return {
        label: "Guest Session",
        pillClass: "border-primary/40 bg-primary/15 text-primary",
        detail: "A registered GirlLoop account is required for Premium & Wallet checkout.",
      };
    }
    if (user.isPremium) {
      return {
        label: "Active Premium",
        pillClass: "border-amber-400/50 bg-amber-400/15 text-amber-300",
        detail: `Expires on ${formatDate(user.premiumExpiresAt)}`,
      };
    }
    if (user.premiumStatus === "pending") {
      return {
        label: "Pending Verification",
        pillClass: "border-purple-400/50 bg-purple-500/20 text-purple-200",
        detail: "Your payment reference is waiting for admin verification.",
      };
    }
    if (user.premiumStatus === "expired") {
      return {
        label: "Expired",
        pillClass: "border-destructive/40 bg-destructive/15 text-destructive",
        detail: `Expired on ${formatDate(user.premiumExpiresAt)} · Renew below to reactivate.`,
      };
    }
    if (user.premiumStatus === "revoked") {
      return {
        label: "Cancelled / Revoked",
        pillClass: "border-destructive/40 bg-destructive/15 text-destructive",
        detail: "Membership cancelled by admin. You can submit a new subscription anytime.",
      };
    }
    return {
      label: "Free Plan",
      pillClass: "border-border bg-background/70 text-muted-foreground",
      detail: "No active Premium plan · Upgrade for ₹" + settings.priceInr + "/month",
    };
  })();

  const hasPendingPayment = requests.some((r) => r.status === "pending");
  const walletBalance = user?.walletBalanceInr ?? 0;
  const canPayWithWallet = isRegistered && walletBalance >= settings.priceInr;

  return (
    <AppShell
      title="GirlLoop Premium"
      actions={
        user && (
          <button
            type="button"
            onClick={() => void Promise.all([refreshMe(), loadOverview()])}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/20"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingOverview ? "animate-spin" : ""}`} />
            Sync status
          </button>
        )
      }
    >
      <div className="mx-auto max-w-6xl space-y-7">
        {/* Hero Membership Card & UPI Verification Column */}
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
          <section className="relative overflow-hidden rounded-3xl border border-amber-400/40 bg-gradient-to-br from-[#140e24] via-[#100b1e] to-[#1b120b] p-7 shadow-[0_24px_80px_-24px_rgba(245,158,11,0.35)]">
            <div
              aria-hidden
              className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-amber-500/20 blur-3xl"
            />
            <div
              aria-hidden
              className="pointer-events-none absolute -bottom-24 -left-20 h-72 w-72 rounded-full bg-purple-600/25 blur-3xl"
            />

            <div className="relative flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/40 bg-amber-400/10 px-3.5 py-1 text-xs font-semibold text-amber-300">
                <Crown className="h-3.5 w-3.5" />
                GirlLoop Gold Membership
              </div>
              <span
                className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusMeta.pillClass}`}
              >
                {statusMeta.label}
              </span>
            </div>

            <div className="relative mt-6 flex flex-wrap items-baseline gap-2">
              <span className="bg-gradient-to-r from-amber-200 via-yellow-400 to-amber-500 bg-clip-text font-display text-5xl font-extrabold text-transparent">
                ₹{settings.priceInr}
              </span>
              <span className="text-base font-medium text-purple-200/80">
                / month ({settings.durationDays} days)
              </span>
            </div>

            <p className="relative mt-2 max-w-xl text-sm text-purple-100/80">
              Unlock priority matching within your age space, advanced interest &amp; language
              filters, exclusive gold &amp; violet chat themes, custom profile frames, and priority
              support.
            </p>

            {/* Current Subscription Status Box */}
            <div className="relative mt-6 grid gap-3 rounded-2xl border border-purple-400/25 bg-black/35 p-4 sm:grid-cols-2">
              <div>
                <p className="text-xs uppercase tracking-wider text-purple-200/60">
                  Activation Status
                </p>
                <p className="mt-1 flex items-center gap-2 font-semibold text-amber-200">
                  {user?.isPremium ? (
                    <>
                      <Crown className="h-4 w-4 text-amber-400" />
                      Active · Gold Badge Live
                    </>
                  ) : (
                    statusMeta.label
                  )}
                </p>
                <p className="mt-1 text-xs text-purple-200/75">{statusMeta.detail}</p>
              </div>
              <div className="flex flex-col justify-between gap-2 sm:items-end">
                <div className="sm:text-right">
                  <p className="text-xs uppercase tracking-wider text-purple-200/60">
                    Subscription Expiry
                  </p>
                  <p className="mt-1 text-sm font-semibold text-white">
                    {user?.isPremium
                      ? formatDate(user.premiumExpiresAt)
                      : user?.premiumExpiresAt
                        ? `Ended ${formatDate(user.premiumExpiresAt)}`
                        : "Not active"}
                  </p>
                </div>

                {user && (
                  <button
                    type="button"
                    disabled={togglingAutoRenew}
                    onClick={() => void handleToggleAutoRenew()}
                    className="inline-flex items-center gap-2 rounded-lg border border-purple-400/30 bg-purple-500/10 px-3 py-1.5 text-xs font-medium text-purple-100 hover:bg-purple-500/20 disabled:opacity-50"
                  >
                    <Clock className="h-3.5 w-3.5 text-amber-300" />
                    Renewal reminders: {user.premiumAutoRenew ? "On" : "Off"}
                  </button>
                )}
              </div>
            </div>

            {/* 8 Benefits Grid */}
            <div className="relative mt-6 grid gap-2.5 sm:grid-cols-2">
              {PREMIUM_FEATURES_CATALOG.map((feature) => {
                const Icon = FEATURE_ICONS[feature.key];
                const enabledByAdmin = settings.features[feature.key];
                return (
                  <div
                    key={feature.key}
                    className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs ${
                      enabledByAdmin
                        ? "border-amber-400/20 bg-white/[0.03]"
                        : "border-border/40 bg-black/20 opacity-60"
                    }`}
                  >
                    <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-amber-400/25 to-purple-500/25 text-amber-300">
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <div>
                      <p className="font-semibold text-white">
                        {feature.title}
                        {!enabledByAdmin && (
                          <span className="ml-1.5 text-[10px] text-amber-300/80">(Paused)</span>
                        )}
                      </p>
                      <p className="mt-0.5 text-purple-100/70">{feature.description}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Payment Verification & Renewal Card */}
          <div className="space-y-5">
            <Panel className="border-purple-500/30 bg-[#120e22]">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-white">
                  {user?.isPremium ? "Renew Membership" : "Upgrade to Premium"}
                </h2>
                <span className="rounded-full bg-amber-400/15 px-2.5 py-0.5 text-xs font-semibold text-amber-300">
                  ₹{settings.priceInr} / mo
                </span>
              </div>

              {!settings.premiumEnabled && (
                <div className="mt-4 flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/15 p-3 text-xs text-destructive">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>New Premium subscriptions are temporarily paused by an administrator.</span>
                </div>
              )}

              {!isRegistered ? (
                <div className="mt-4 space-y-4 rounded-2xl border border-amber-400/30 bg-black/40 p-5">
                  <div className="flex items-start gap-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-400/15 text-amber-300">
                      <Crown className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-white">
                        Sign in or create an account to subscribe
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-purple-100/75">
                        Premium subscriptions, Wallet top-ups, and 18+ partner preferences are
                        linked to your registered GirlLoop account so your membership stays synced
                        across sessions.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2.5">
                    <Link
                      to="/auth"
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 px-4 py-2.5 text-xs font-bold text-slate-950"
                    >
                      <LogIn className="h-3.5 w-3.5" /> Log In
                    </Link>
                    <Link
                      to="/auth"
                      search={{ mode: "signup" }}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-2.5 text-xs font-semibold text-amber-200 hover:bg-amber-400/20"
                    >
                      <UserPlus className="h-3.5 w-3.5" /> Sign Up
                    </Link>
                  </div>
                </div>
              ) : (
                <>
                  {/* Instant Wallet Checkout */}
                  <div className="mt-4 rounded-xl border border-blue-400/30 bg-blue-950/35 p-4 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-blue-200">
                          <WalletIcon className="h-3.5 w-3.5 text-blue-300" />
                          Instant Checkout via Wallet
                        </p>
                        <p className="mt-0.5 text-xs text-purple-100/75">
                          Available balance:{" "}
                          <span className="font-semibold text-white">
                            ₹{walletBalance.toFixed(2)}
                          </span>
                        </p>
                      </div>
                      <Link
                        to="/wallet"
                        className="text-xs font-medium text-blue-300 hover:underline"
                      >
                        Add funds →
                      </Link>
                    </div>

                    <button
                      type="button"
                      disabled={!settings.premiumEnabled || !canPayWithWallet || payingFromWallet}
                      onClick={() => void handlePayFromWallet()}
                      className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-brand py-2.5 text-xs font-semibold text-white shadow-glow disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <WalletIcon className="h-3.5 w-3.5" />
                      {payingFromWallet
                        ? "Activating Premium…"
                        : canPayWithWallet
                          ? user?.isPremium
                            ? `Extend +${settings.durationDays}d from Wallet (₹${settings.priceInr})`
                            : `Pay ₹${settings.priceInr} from Wallet (Instant)`
                          : `Need ₹${Math.max(0, settings.priceInr - walletBalance).toFixed(0)} more in Wallet`}
                    </button>
                  </div>

                  {/* Direct UPI QR & UTR Verification */}
                  <div className="mt-4 rounded-xl border border-amber-400/25 bg-black/40 p-4 text-sm">
                    <p className="text-xs font-medium text-amber-300">
                      Or pay ₹{settings.priceInr} directly via UPI / QR
                    </p>

                    {settings.qrImageUrl && (
                      <div className="mt-3 flex flex-col items-center rounded-xl border border-amber-400/25 bg-white p-3">
                        <img
                          src={settings.qrImageUrl}
                          alt="GirlLoop UPI Payment QR"
                          className="h-44 w-44 rounded-lg object-contain"
                        />
                        <p className="mt-1.5 flex items-center gap-1 text-[11px] font-medium text-slate-700">
                          <QrCode className="h-3 w-3" /> Scan with any UPI app
                        </p>
                      </div>
                    )}

                    <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-purple-400/25 bg-purple-950/30 px-3 py-2">
                      <div className="min-w-0">
                        <p className="truncate font-mono text-sm font-semibold text-white">
                          {settings.upiId}
                        </p>
                        <p className="text-[11px] text-purple-200/70">
                          Payee: {settings.payeeName}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyUpiId()}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-400/30 bg-amber-400/10 px-2.5 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-400/20"
                      >
                        <Copy className="h-3.5 w-3.5" /> Copy
                      </button>
                    </div>
                    <p className="mt-2 text-xs text-purple-100/70">
                      Pay ₹{settings.priceInr} in any UPI app, then enter your UTR / transaction
                      reference below. Admin verifies and activates your plan.
                    </p>
                  </div>

                  <form onSubmit={(e) => void handleSubmitPayment(e)} className="mt-4 space-y-3">
                    <label className="block text-xs font-medium text-purple-100">
                      Payment app used
                      <select
                        value={paymentApp}
                        onChange={(e) => setPaymentApp(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-purple-400/30 bg-black/40 px-3 py-2 text-sm text-white outline-hidden focus:border-amber-400"
                      >
                        {PAYMENT_APPS.map((app) => (
                          <option key={app} value={app} className="bg-[#120e22]">
                            {app}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block text-xs font-medium text-purple-100">
                      Step 2 · UTR / Payment Reference Number
                      <input
                        required
                        value={utrNumber}
                        onChange={(e) => setUtrNumber(e.target.value.toUpperCase())}
                        minLength={10}
                        maxLength={24}
                        placeholder="e.g. 429811223344"
                        className="mt-1 w-full rounded-xl border border-purple-400/30 bg-black/40 px-3 py-2.5 font-mono text-sm text-white outline-hidden focus:border-amber-400"
                      />
                    </label>

                    <button
                      type="submit"
                      disabled={!settings.premiumEnabled || submittingPayment || hasPendingPayment}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 via-yellow-500 to-amber-600 py-3 text-sm font-bold text-slate-950 shadow-[0_10px_30px_-10px_rgba(245,158,11,0.7)] transition-transform hover:scale-[1.01] disabled:opacity-50"
                    >
                      <Crown className="h-4 w-4" />
                      {hasPendingPayment
                        ? "Verification Pending Review"
                        : submittingPayment
                          ? "Submitting…"
                          : user?.isPremium
                            ? `Renew via UPI UTR for ₹${settings.priceInr}`
                            : `Submit UTR for ₹${settings.priceInr}/month`}
                    </button>
                  </form>

                  {hasPendingPayment && (
                    <p className="mt-3 rounded-xl border border-purple-400/30 bg-purple-500/15 px-3 py-2 text-xs text-purple-100">
                      We received your UTR submission and will notify you once an admin verifies and
                      activates your membership.
                    </p>
                  )}
                </>
              )}
            </Panel>

            {/* Minor & Adult Matching Safety Note */}
            <div className="rounded-2xl border border-purple-400/25 bg-[#120e22]/80 p-4 text-xs text-purple-100/80">
              <p className="flex items-center gap-1.5 font-semibold text-amber-300">
                <ShieldCheck className="h-4 w-4" />
                {user?.ageGroup === "teen"
                  ? "Age-Appropriate Teen Matching Policy"
                  : "Safe Personalized Matching Policy"}
              </p>
              <p className="mt-1.5 leading-relaxed">
                {user?.ageGroup === "teen"
                  ? "For accounts aged 13–17, Premium provides age-appropriate friendship and community matching only. Minors are never matched with adults and never receive dating-oriented matching."
                  : "Priority Connections improve queue placement strictly within your verified 18+ adult space and never bypass blocks, reports, or privacy controls."}
              </p>
            </div>
          </div>
        </div>

        {/* Free vs Premium Comparison */}
        <Panel className="border-purple-500/25 bg-[#110d20]">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-bold text-white">Free vs. Premium</h2>
              <p className="text-xs text-purple-200/70">
                All core safety and optional interest tools remain free — Premium adds
                customization, filters &amp; priority.
              </p>
            </div>
            <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-xs font-semibold text-amber-300">
              ₹{settings.priceInr} / month
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-sm">
              <thead>
                <tr className="border-b border-purple-400/20 text-xs uppercase tracking-wider text-purple-200/70">
                  <th className="py-3 pr-4">Feature</th>
                  <th className="px-4 py-3">Free Plan</th>
                  <th className="px-4 py-3 text-amber-300">Premium (₹{settings.priceInr}/mo)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-purple-400/15">
                {PREMIUM_COMPARISON_ROWS.map((row) => (
                  <tr key={row.label} className="hover:bg-white/[0.02]">
                    <td className="py-3 pr-4 font-medium text-white">{row.label}</td>
                    <td className="px-4 py-3 text-purple-200/70">{row.free}</td>
                    <td className="px-4 py-3 font-semibold text-amber-300">
                      <span className="inline-flex items-center gap-1.5">
                        <Check className="h-3.5 w-3.5 text-amber-400" />
                        {row.premium}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        {/* Payment Submissions History & Priority Support */}
        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="Your Payment History" className="border-purple-500/25 bg-[#110d20]">
            {requests.length === 0 ? (
              <p className="text-sm text-purple-200/70">
                No UTR submissions yet. Submit your UPI payment reference above to verify your ₹
                {settings.priceInr}/month subscription.
              </p>
            ) : (
              <ul className="divide-y divide-purple-400/15 text-sm">
                {requests.map((req) => (
                  <li key={req.id} className="space-y-1 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-white">
                        UTR: {req.utrNumber}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                          req.status === "approved"
                            ? "bg-success/20 text-success"
                            : req.status === "rejected"
                              ? "bg-destructive/20 text-destructive"
                              : "bg-amber-400/20 text-amber-300"
                        }`}
                      >
                        {req.status}
                      </span>
                    </div>
                    <p className="text-xs text-purple-200/70">
                      ₹{req.amountInr} · {req.kind} · {req.paymentApp} ·{" "}
                      {new Date(req.createdAt).toLocaleString()}
                    </p>
                    {req.adminNotes && (
                      <p className="text-xs text-amber-200/90">Admin note: {req.adminNotes}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel
            title={user?.isPremium ? "Priority Premium Support" : "Membership Support"}
            className="border-purple-500/25 bg-[#110d20]"
          >
            <p className="text-xs text-purple-200/75">
              {user?.isPremium
                ? "Your Premium status routes requests directly to our priority support queue."
                : "Need help with billing, UTR verification, or your account? Send a message to support."}
            </p>
            <form onSubmit={(e) => void handleSupportSubmit(e)} className="mt-3 space-y-3">
              <input
                required
                minLength={3}
                maxLength={120}
                value={supportSubject}
                onChange={(e) => setSupportSubject(e.target.value)}
                placeholder="Subject (e.g. UTR verification or renewal question)"
                className="w-full rounded-xl border border-purple-400/30 bg-black/40 px-3 py-2 text-sm text-white outline-hidden focus:border-amber-400"
              />
              <textarea
                required
                minLength={5}
                maxLength={1000}
                rows={3}
                value={supportMessage}
                onChange={(e) => setSupportMessage(e.target.value)}
                placeholder="Describe how our team can help…"
                className="w-full rounded-xl border border-purple-400/30 bg-black/40 px-3 py-2 text-sm text-white outline-hidden focus:border-amber-400"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="submit"
                  disabled={submittingTicket}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-brand px-4 py-2 text-xs font-semibold text-primary-foreground shadow-glow disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  {submittingTicket
                    ? "Sending…"
                    : user?.isPremium
                      ? "Send Priority Ticket"
                      : "Send Support Ticket"}
                </button>
                <Link to="/profile" className="text-xs text-amber-300 hover:underline">
                  Customize profile themes →
                </Link>
              </div>
            </form>

            {tickets.length > 0 && (
              <ul className="mt-4 divide-y divide-purple-400/15 border-t border-purple-400/20 pt-2 text-xs">
                {tickets.map((t) => (
                  <li key={t.id} className="space-y-1 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white">
                        {t.isPriority && (
                          <span className="mr-1.5 rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                            PRIORITY
                          </span>
                        )}
                        {t.subject}
                      </span>
                      <span className="capitalize text-purple-200/75">
                        {t.status.replace("_", " ")}
                      </span>
                    </div>
                    <p className="text-purple-200/70">{t.message}</p>
                    {t.adminReply && (
                      <p className="rounded-lg border border-amber-400/25 bg-amber-500/10 px-2.5 py-1.5 text-amber-200">
                        Admin reply: {t.adminReply}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </AppShell>
  );
}
