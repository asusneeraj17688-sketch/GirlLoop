import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  IndianRupee,
  QrCode,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  UserCheck,
  Wallet as WalletIcon,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell, Panel } from "@/components/gl/AppShell";
import { useAuth } from "@/context/AuthContext";
import { ApiRequestError, apiRequest } from "@/lib/api-client";
import { WALLET_QUICK_TOPUP_AMOUNTS } from "@/lib/demo-data";
import { pageHead } from "@/lib/seo";
import type { WalletOverview, WalletTransactionStatus } from "@/lib/types";

export const Route = createFileRoute("/wallet")({
  head: () =>
    pageHead(
      "GirlLoop Wallet",
      "Add funds in Indian Rupees (₹), review wallet activity, and pay for Premium or paid community groups.",
    ),
  component: WalletPage,
});

const PAYMENT_APPS = ["Google Pay", "PhonePe", "Paytm", "BHIM UPI", "Other UPI App"] as const;

function StatusBadge({ status }: { status: WalletTransactionStatus }) {
  if (status === "succeeded") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-500">
        <CheckCircle2 className="h-3 w-3" /> Succeeded
      </span>
    );
  }
  if (status === "pending") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-500">
        <Clock className="h-3 w-3" /> Pending
      </span>
    );
  }
  if (status === "refunded") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/15 px-2 py-0.5 text-[11px] font-semibold text-primary">
        <RotateCcw className="h-3 w-3" /> Refunded
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-destructive/40 bg-destructive/15 px-2 py-0.5 text-[11px] font-semibold text-destructive">
      <XCircle className="h-3 w-3" /> Failed
    </span>
  );
}

function WalletPage() {
  const { user, websiteConfig, refreshMe, subscribeRealtime } = useAuth();
  const [overview, setOverview] = useState<WalletOverview | null>(null);
  const [loading, setLoading] = useState(false);

  const minTopupInr = overview?.minTopupInr ?? websiteConfig.paymentSummary.minTopupInr ?? 100;
  const quickAmounts =
    overview?.quickTopupAmounts && overview.quickTopupAmounts.length > 0
      ? overview.quickTopupAmounts
      : websiteConfig.paymentSummary.quickTopupAmounts &&
          websiteConfig.paymentSummary.quickTopupAmounts.length > 0
        ? websiteConfig.paymentSummary.quickTopupAmounts
        : [...WALLET_QUICK_TOPUP_AMOUNTS];

  const [amountInput, setAmountInput] = useState<string>("100");
  const [methodTab, setMethodTab] = useState<"gateway" | "upi">("gateway");
  const [utrNumber, setUtrNumber] = useState("");
  const [paymentApp, setPaymentApp] = useState<string>("Google Pay");
  const [submitting, setSubmitting] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"all" | WalletTransactionStatus>("all");

  const isRegistered = Boolean(user && !user.isGuest);

  const loadWallet = useCallback(async () => {
    if (!isRegistered) return;
    setLoading(true);
    try {
      const data = await apiRequest<WalletOverview>("/api/wallet");
      setOverview(data);
    } catch {
      // keep existing state
    } finally {
      setLoading(false);
    }
  }, [isRegistered]);

  useEffect(() => {
    void loadWallet();
  }, [loadWallet]);

  useEffect(() => {
    return subscribeRealtime((ev) => {
      if (ev.type === "wallet:update") {
        void loadWallet();
      }
    });
  }, [subscribeRealtime, loadWallet]);

  const parsedAmount = Math.round(Number(amountInput) || 0);
  const amountValid = parsedAmount >= minTopupInr && parsedAmount <= 50000;

  const handleGatewayTopup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amountValid) {
      toast.error(`Minimum wallet top-up is ₹${minTopupInr} (up to ₹50,000).`);
      return;
    }
    setSubmitting(true);
    try {
      const orderRes = await apiRequest<{ order: { id: string }; mode: "test" | "live" }>(
        "/api/wallet/topup/order",
        {
          method: "POST",
          body: JSON.stringify({ amountInr: parsedAmount }),
        },
      );
      if (orderRes.mode === "test") {
        await apiRequest("/api/wallet/topup/test-confirm", {
          method: "POST",
          body: JSON.stringify({ orderId: orderRes.order.id }),
        });
        toast.success(`₹${parsedAmount} added to your Wallet (Test Mode).`);
      } else {
        toast.info("Order created. Complete checkout in your payment provider.");
      }
      await Promise.all([loadWallet(), refreshMe()]);
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not process top-up.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpiSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amountValid) {
      toast.error(`Minimum wallet top-up is ₹${minTopupInr}.`);
      return;
    }
    const cleanUtr = utrNumber.trim().toUpperCase();
    if (!/^[A-Z0-9]{10,24}$/.test(cleanUtr)) {
      toast.error("Enter a valid 10–24 character UTR / UPI reference number.");
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest("/api/wallet/topup/upi", {
        method: "POST",
        body: JSON.stringify({
          amountInr: parsedAmount,
          utrNumber: cleanUtr,
          paymentApp,
        }),
      });
      toast.success("UPI top-up submitted! Balance credits once verified by an admin.");
      setUtrNumber("");
      await loadWallet();
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not submit UPI top-up.");
    } finally {
      setSubmitting(false);
    }
  };

  const copyUpi = async () => {
    if (!overview?.upiId) return;
    try {
      await navigator.clipboard.writeText(overview.upiId);
      toast.success("UPI ID copied.");
    } catch {
      toast.info(`Pay via UPI: ${overview.upiId}`);
    }
  };

  const transactions = (overview?.transactions ?? []).filter(
    (t) => statusFilter === "all" || t.status === statusFilter,
  );

  return (
    <AppShell title="Wallet">
      {!isRegistered ? (
        <Panel className="mx-auto max-w-xl text-center">
          <span className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-primary/15 text-primary">
            <UserCheck className="h-6 w-6" />
          </span>
          <h2 className="font-display text-xl font-bold">Account Required for Wallet</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Create or log in to a GirlLoop account to top up your Wallet (₹), join paid communities,
            unlock Premium, and receive ₹20 referral rewards.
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
          <div className="grid gap-4 md:grid-cols-3">
            <Panel className="md:col-span-2 bg-gradient-to-br from-primary/15 via-card to-card">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-primary">
                    <WalletIcon className="h-3.5 w-3.5" /> Available GirlLoop Balance
                  </p>
                  <p className="mt-2 font-display text-4xl font-bold tabular-nums">
                    ₹{(overview?.balanceInr ?? user?.walletBalanceInr ?? 0).toFixed(2)}
                  </p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Use your Wallet to buy ₹99/month Premium, join official ₹15 groups, or create
                    your own community group (₹10). Closed-loop platform balance.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadWallet()}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background/70 px-3 py-1.5 text-xs font-medium hover:bg-accent"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                  Refresh
                </button>
              </div>
              <div className="mt-4 grid grid-cols-1 gap-3 border-t border-border/70 pt-4 text-xs sm:grid-cols-3">
                <div>
                  <span className="text-muted-foreground">Total Amount Added</span>
                  <p className="mt-0.5 text-sm font-semibold tabular-nums text-emerald-500">
                    +₹{(overview?.totalAddedInr ?? overview?.totalCreditedInr ?? 0).toFixed(2)}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Total Amount Spent</span>
                  <p className="mt-0.5 text-sm font-semibold tabular-nums">
                    -₹{(overview?.totalSpentInr ?? overview?.totalDebitedInr ?? 0).toFixed(2)}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Total Referral Rewards</span>
                  <p className="mt-0.5 text-sm font-semibold tabular-nums text-primary">
                    +₹{(overview?.totalReferralRewardsInr ?? 0).toFixed(2)}
                  </p>
                </div>
              </div>
            </Panel>

            <Panel title="Quick Actions">
              <div className="space-y-2.5 text-xs">
                <Link
                  to="/premium"
                  className="flex items-center justify-between rounded-xl border border-border bg-background/60 px-3 py-2.5 font-medium hover:border-primary/50 hover:bg-accent"
                >
                  <span>Buy Premium (₹99/mo)</span>
                  <ArrowUpRight className="h-4 w-4 text-primary" />
                </Link>
                <Link
                  to="/groups"
                  className="flex items-center justify-between rounded-xl border border-border bg-background/60 px-3 py-2.5 font-medium hover:border-primary/50 hover:bg-accent"
                >
                  <span>Join Official Groups (₹15)</span>
                  <ArrowUpRight className="h-4 w-4 text-primary" />
                </Link>
                <Link
                  to="/referrals"
                  className="flex items-center justify-between rounded-xl border border-border bg-background/60 px-3 py-2.5 font-medium hover:border-primary/50 hover:bg-accent"
                >
                  <span>Earn ₹20 per Referral</span>
                  <ArrowUpRight className="h-4 w-4 text-primary" />
                </Link>
              </div>
            </Panel>
          </div>

          <Panel title={`Add Money to Wallet (Minimum ₹${minTopupInr})`}>
            <div className="space-y-5">
              <div>
                <p className="mb-2 text-xs font-medium text-muted-foreground">
                  Select amount or enter custom amount (₹{minTopupInr} – ₹50,000)
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {quickAmounts.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setAmountInput(String(amt))}
                      className={`rounded-lg border px-3.5 py-2 text-sm font-semibold tabular-nums transition-colors ${
                        parsedAmount === amt
                          ? "border-primary bg-primary text-primary-foreground shadow-sm"
                          : "border-border bg-background/70 hover:bg-accent"
                      }`}
                    >
                      ₹{amt.toLocaleString()}
                    </button>
                  ))}
                  <div className="relative flex items-center">
                    <IndianRupee className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-muted-foreground" />
                    <input
                      type="number"
                      min={minTopupInr}
                      max={50000}
                      value={amountInput}
                      onChange={(e) => setAmountInput(e.target.value)}
                      placeholder={`Custom ₹${minTopupInr}+`}
                      className="w-36 rounded-lg border border-border bg-background py-2 pl-8 pr-3 text-sm tabular-nums outline-none focus:border-primary"
                    />
                  </div>
                </div>
                {!amountValid && (
                  <p className="mt-1.5 text-xs text-destructive">
                    Please enter an amount of at least ₹{minTopupInr} (maximum ₹50,000).
                  </p>
                )}
              </div>

              <div className="flex gap-2 border-b border-border pb-3">
                <button
                  type="button"
                  onClick={() => setMethodTab("gateway")}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    methodTab === "gateway"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <CreditCard className="h-3.5 w-3.5" />
                  {overview?.paymentMode === "live"
                    ? "Payment Gateway"
                    : "Instant Top-Up (Test Mode)"}
                </button>
                <button
                  type="button"
                  onClick={() => setMethodTab("upi")}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    methodTab === "upi"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <QrCode className="h-3.5 w-3.5" />
                  Pay via Admin QR / UPI
                </button>
              </div>

              {methodTab === "gateway" ? (
                <form onSubmit={handleGatewayTopup} className="space-y-3">
                  <div className="rounded-xl border border-primary/30 bg-primary/10 px-4 py-3 text-xs text-muted-foreground">
                    <span className="font-semibold text-primary">
                      {overview?.paymentMode === "live" ? "Live Payment Gateway" : "Test Mode"}{" "}
                      ·{" "}
                    </span>
                    {overview?.paymentMode === "live"
                      ? "Your wallet is credited automatically once the payment gateway sends a verified webhook."
                      : "Test Mode simulates a verified payment gateway callback so you can test Wallet, Premium, and Paid Groups safely without real card charges."}
                  </div>
                  <button
                    type="submit"
                    disabled={submitting || !amountValid}
                    className="inline-flex items-center gap-2 rounded-lg bg-gradient-brand px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-glow disabled:opacity-50"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    {submitting
                      ? "Processing…"
                      : `Add ₹${amountValid ? parsedAmount.toLocaleString() : "100"} to Wallet`}
                  </button>
                </form>
              ) : (
                <div className="grid gap-5 md:grid-cols-2">
                  <div className="space-y-3 rounded-xl border border-border bg-background/60 p-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      1. Scan QR or Pay UPI
                    </p>
                    {overview?.qrImageUrl ? (
                      <div className="flex justify-center rounded-xl border border-border bg-white p-3">
                        <img
                          src={overview.qrImageUrl}
                          alt="Official GirlLoop Payment QR"
                          className="h-44 w-44 object-contain"
                        />
                      </div>
                    ) : (
                      <div className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground">
                        Pay using the official UPI ID below (Admin has not uploaded a QR image yet).
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-[11px] text-muted-foreground">
                          {overview?.payeeName || "GirlLoop"}
                        </p>
                        <p className="truncate font-mono text-sm font-semibold">
                          {overview?.upiId || "girlloop.pay@upi"}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyUpi()}
                        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:bg-accent"
                      >
                        <Copy className="h-3 w-3" /> Copy
                      </button>
                    </div>
                    {overview?.upiInstructions && (
                      <p className="text-[11px] text-muted-foreground">
                        {overview.upiInstructions}
                      </p>
                    )}
                    {overview?.bankTransferEnabled && overview.bankDetails && (
                      <div className="space-y-1 rounded-lg border border-border bg-card p-3 text-xs">
                        <p className="font-semibold text-foreground">
                          Bank Transfer Details (NEFT / IMPS)
                        </p>
                        <p className="text-muted-foreground">
                          Holder: {overview.bankDetails.accountHolderName || "—"}
                        </p>
                        <p className="text-muted-foreground">
                          Bank: {overview.bankDetails.bankName || "—"} (
                          {overview.bankDetails.accountType})
                        </p>
                        <p className="font-mono text-foreground">
                          Account: {overview.bankDetails.maskedAccountNumber || "—"} · IFSC:{" "}
                          {overview.bankDetails.ifscCode || "—"}
                        </p>
                        {overview.bankDetails.branchName && (
                          <p className="text-muted-foreground">
                            Branch: {overview.bankDetails.branchName}
                          </p>
                        )}
                        {overview.bankDetails.instructions && (
                          <p className="pt-1 text-[11px] text-muted-foreground">
                            {overview.bankDetails.instructions}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <form onSubmit={handleUpiSubmit} className="space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      2. Submit UTR Reference for Admin Verification
                    </p>
                    <div>
                      <label className="mb-1 block text-xs text-muted-foreground">UPI App</label>
                      <select
                        value={paymentApp}
                        onChange={(e) => setPaymentApp(e.target.value)}
                        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
                      >
                        {PAYMENT_APPS.map((app) => (
                          <option key={app} value={app}>
                            {app}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-muted-foreground">
                        UTR / Transaction Reference (10–24 characters)
                      </label>
                      <input
                        type="text"
                        value={utrNumber}
                        onChange={(e) => setUtrNumber(e.target.value)}
                        placeholder="e.g. 429812345678"
                        className="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm uppercase outline-none focus:border-primary"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={submitting || !amountValid}
                      className="w-full rounded-lg bg-gradient-brand px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-glow disabled:opacity-50"
                    >
                      {submitting
                        ? "Submitting…"
                        : `Submit ₹${amountValid ? parsedAmount : 100} UPI Request`}
                    </button>
                  </form>
                </div>
              )}
            </div>
          </Panel>

          <Panel title="Wallet Activity & Transaction History">
            <div className="mb-4 flex flex-wrap gap-1.5">
              {(["all", "pending", "succeeded", "refunded", "failed"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setStatusFilter(f)}
                  className={`rounded-lg px-3 py-1 text-xs font-medium capitalize transition-colors ${
                    statusFilter === f
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>

            {transactions.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No wallet transactions in this filter yet.
              </p>
            ) : (
              <div className="divide-y divide-border">
                {transactions.map((tx) => {
                  const isCredit = tx.kind === "credit" || tx.kind === "refund";
                  return (
                    <div
                      key={tx.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3.5 text-sm"
                    >
                      <div className="flex items-start gap-3">
                        <span
                          className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl ${
                            isCredit
                              ? "bg-emerald-500/15 text-emerald-500"
                              : "bg-primary/15 text-primary"
                          }`}
                        >
                          {isCredit ? (
                            <ArrowDownLeft className="h-4 w-4" />
                          ) : (
                            <ArrowUpRight className="h-4 w-4" />
                          )}
                        </span>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-medium text-foreground">{tx.description}</p>
                            <span className="rounded bg-accent px-1.5 py-0.5 text-[10px] font-semibold uppercase text-muted-foreground">
                              {tx.kind} · {tx.purpose.replace(/_/g, " ")}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                            <span>{new Date(tx.createdAt).toLocaleString()}</span>
                            <span>·</span>
                            <span className="font-mono">Tx ID: {tx.referenceId}</span>
                            {tx.utrNumber && (
                              <>
                                <span>·</span>
                                <span className="font-mono">UTR: {tx.utrNumber}</span>
                              </>
                            )}
                            <span>·</span>
                            <span className="font-mono">Ledger ID: {tx.id.slice(0, 8)}</span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <StatusBadge status={tx.status} />
                        <span
                          className={`font-display text-base font-bold tabular-nums ${
                            isCredit ? "text-emerald-500" : "text-foreground"
                          }`}
                        >
                          {isCredit ? "+" : "-"}₹{tx.amountInr.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {websiteConfig.paymentSummary.refundPolicyText && (
              <p className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">
                {websiteConfig.paymentSummary.refundPolicyText}
              </p>
            )}
          </Panel>
        </div>
      )}
    </AppShell>
  );
}
