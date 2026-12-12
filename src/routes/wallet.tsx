import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Clock3, Wallet as WalletIcon, XCircle } from "lucide-react";
import { AppShell, Panel } from "@/components/gl/AppShell";
import { useAuth } from "@/context/AuthContext";
import { ApiRequestError, apiRequest } from "@/lib/api-client";
import { pageHead } from "@/lib/seo";
import type { WalletCreditRequest, WalletTransaction } from "@/lib/types";

export const Route = createFileRoute("/wallet")({
  head: () =>
    pageHead(
      "Wallet",
      "View your Random Loop balance and request an administrator-approved credit.",
    ),
  component: WalletPage,
});

type WalletData = {
  balanceInr: number;
  totalCreditedInr: number;
  totalDebitedInr: number;
  pendingRequest: WalletCreditRequest | null;
  creditRequests: WalletCreditRequest[];
  transactions: WalletTransaction[];
};

function formatDate(value: string): string {
  return new Date(value).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function statusLabel(status: WalletCreditRequest["status"]): string {
  if (status === "approved") return "Approved";
  if (status === "rejected") return "Not approved";
  return "Waiting for review";
}

function WalletPage() {
  const { user, loading, websiteConfig } = useAuth();
  const paymentSummary = websiteConfig.paymentSummary;
  const [wallet, setWallet] = useState<WalletData | null>(null);
  const [amount, setAmount] = useState("100");
  const [reason, setReason] = useState("");
  const [utrNumber, setUtrNumber] = useState("");
  const [loadingWallet, setLoadingWallet] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadWallet = useCallback(async () => {
    if (!user || user.isGuest) return;
    setLoadingWallet(true);
    try {
      const data = await apiRequest<WalletData>("/api/wallet");
      setWallet(data);
      setError("");
    } catch (err) {
      setError(
        err instanceof ApiRequestError
          ? err.message
          : "Wallet information could not be loaded. Please try again.",
      );
    } finally {
      setLoadingWallet(false);
    }
  }, [user]);

  useEffect(() => {
    void loadWallet();
  }, [loadWallet]);

  const submitRequest = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const amountNumber = Number(amount);
    if (!Number.isInteger(amountNumber) || amountNumber < 1 || amountNumber > 50000) {
      setError("Enter a whole-number amount between ₹1 and ₹50,000.");
      return;
    }
    if (reason.trim().length < 3) {
      setError("Please explain why you are requesting this balance credit.");
      return;
    }
    const cleanUtr = utrNumber.trim().toUpperCase().replace(/\s+/g, "");
    if (!/^[A-Z0-9]{10,24}$/.test(cleanUtr)) {
      setError("Enter a valid 10–24 character UTR / UPI transaction reference.");
      return;
    }

    setSubmitting(true);
    setError("");
    setNotice("");
    try {
      await apiRequest("/api/wallet/credit-requests", {
        method: "POST",
        body: JSON.stringify({
          amountInr: amountNumber,
          reason: reason.trim(),
          utrNumber: cleanUtr,
        }),
      });
      setReason("");
      setUtrNumber("");
      setNotice(
        "Your request was submitted and is pending administrator verification. Your wallet has not been credited.",
      );
      await loadWallet();
    } catch (err) {
      setError(
        err instanceof ApiRequestError
          ? err.message
          : "Your request could not be submitted. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell title="Wallet">
      {loading ? (
        <Panel>
          <p className="text-sm text-muted-foreground">Loading your account…</p>
        </Panel>
      ) : !user || user.isGuest ? (
        <Panel className="mx-auto max-w-xl text-center">
          <WalletIcon className="mx-auto h-9 w-9 text-primary" />
          <h1 className="mt-3 font-display text-xl font-bold">Account required</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Create an account or sign in to view your wallet and request a balance credit.
          </p>
          <Link
            to="/auth"
            search={{ mode: "signup" }}
            className="mt-5 inline-flex rounded-lg bg-gradient-brand px-4 py-2.5 text-sm font-semibold text-primary-foreground"
          >
            Create account
          </Link>
        </Panel>
      ) : (
        <div className="mx-auto max-w-5xl space-y-5">
          <section className="rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/10 via-card to-card p-5 sm:p-7">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
              Your Random Loop balance
            </p>
            <p className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
              ₹{(wallet?.balanceInr ?? user.walletBalanceInr ?? 0).toLocaleString("en-IN")}
            </p>
            <p className="mt-2 text-xs text-muted-foreground">
              Balance credits are added only after an administrator reviews and approves your
              request.
            </p>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-border bg-background/60 p-3">
                <p className="text-xs text-muted-foreground">Total credited</p>
                <p className="mt-1 font-semibold">
                  ₹{(wallet?.totalCreditedInr ?? 0).toLocaleString("en-IN")}
                </p>
              </div>
              <div className="rounded-xl border border-border bg-background/60 p-3">
                <p className="text-xs text-muted-foreground">Total debited</p>
                <p className="mt-1 font-semibold">
                  ₹{(wallet?.totalDebitedInr ?? 0).toLocaleString("en-IN")}
                </p>
              </div>
            </div>
          </section>

          <div className="grid gap-5 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
            <Panel title="Request a balance credit">
              {paymentSummary.upiEnabled ? (
                <div className="mb-4 rounded-xl border border-border bg-background/60 p-3">
                  <p className="text-sm font-semibold">Pay using Random Loop UPI</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Pay only to the account details shown below. After your payment, submit the
                    transaction reference. Your wallet is credited only after an administrator
                    checks the actual payment and approves your request.
                  </p>
                  <div className="mt-3 grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_144px]">
                    <div className="min-w-0 space-y-2 text-sm">
                      <div>
                        <p className="text-xs text-muted-foreground">Payee</p>
                        <p className="break-words font-medium">
                          {paymentSummary.payeeName || "Random Loop"}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">UPI ID</p>
                        <p className="break-all font-semibold">{paymentSummary.upiId}</p>
                      </div>
                      {paymentSummary.upiInstructions && (
                        <p className="text-xs leading-5 text-muted-foreground">
                          {paymentSummary.upiInstructions}
                        </p>
                      )}
                    </div>
                    {paymentSummary.qrImageUrl && (
                      <img
                        src={paymentSummary.qrImageUrl}
                        alt="Random Loop UPI payment QR code"
                        loading="lazy"
                        className="mx-auto max-h-36 w-full max-w-36 rounded-lg bg-white object-contain p-2"
                      />
                    )}
                  </div>
                </div>
              ) : (
                <div className="mb-4 rounded-xl border border-border bg-background/60 p-3 text-xs text-muted-foreground">
                  UPI payment details have not been configured by an administrator yet. You cannot
                  submit a paid wallet-credit request until the official payment details are shown
                  here.
                </div>
              )}
              {wallet?.pendingRequest ? (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
                  <div className="flex items-center gap-2 font-semibold text-amber-500">
                    <Clock3 className="h-4 w-4" /> Request waiting for review
                  </div>
                  <p className="mt-2 text-2xl font-bold">
                    ₹{wallet.pendingRequest.amountInr.toLocaleString("en-IN")}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {wallet.pendingRequest.reason}
                  </p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Submitted {formatDate(wallet.pendingRequest.createdAt)}
                  </p>
                  <p className="mt-3 text-xs text-muted-foreground">
                    You can submit another request after this one has been reviewed.
                  </p>
                </div>
              ) : (
                <form onSubmit={submitRequest} className="space-y-3">
                  {paymentSummary.quickTopupAmounts.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-muted-foreground">
                        Choose a recharge package
                      </p>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        {paymentSummary.quickTopupAmounts.map((packageAmount) => (
                          <button
                            key={packageAmount}
                            type="button"
                            aria-pressed={amount === String(packageAmount)}
                            onClick={() => setAmount(String(packageAmount))}
                            className={`rounded-lg border px-3 py-2 text-sm font-semibold transition-colors ${
                              amount === String(packageAmount)
                                ? "border-primary bg-primary/10 text-primary"
                                : "border-border bg-background hover:bg-accent"
                            }`}
                          >
                            ₹{packageAmount.toLocaleString("en-IN")}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <label className="block text-sm font-medium">
                    Amount (₹)
                    <input
                      type="number"
                      min={1}
                      max={50000}
                      step={1}
                      required
                      value={amount}
                      onChange={(event) => setAmount(event.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-input bg-background px-3 py-2.5"
                    />
                  </label>
                  <label className="block text-sm font-medium">
                    UTR / UPI transaction reference
                    <input
                      type="text"
                      required
                      minLength={10}
                      maxLength={24}
                      autoComplete="off"
                      value={utrNumber}
                      onChange={(event) =>
                        setUtrNumber(event.target.value.replace(/[^a-z0-9]/gi, "").toUpperCase())
                      }
                      placeholder="Enter your 10–24 character UTR"
                      className="mt-1.5 w-full rounded-lg border border-input bg-background px-3 py-2.5"
                    />
                  </label>
                  <label className="block text-sm font-medium">
                    Reason for the request
                    <textarea
                      required
                      minLength={3}
                      maxLength={120}
                      rows={3}
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                      placeholder="Write a short reason for the administrator…"
                      className="mt-1.5 w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                    />
                  </label>
                  <p className="text-xs leading-5 text-muted-foreground">
                    Submitting this form does not add money. Your balance changes only after an
                    administrator approves the request.
                  </p>
                  <p className="text-xs leading-5 text-muted-foreground">
                    Manual UTR verification usually takes around 30–40 seconds after submission.
                    Your wallet is credited after an administrator verifies and approves the
                    request; actual timing may vary.
                  </p>
                  <button
                    type="submit"
                    disabled={submitting || !paymentSummary.upiEnabled}
                    className="w-full rounded-lg bg-gradient-brand px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {submitting ? "Submitting…" : "Submit for admin approval"}
                  </button>
                </form>
              )}
              {notice && (
                <p
                  role="status"
                  className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm"
                >
                  {notice}
                </p>
              )}
              {error && (
                <p
                  role="alert"
                  className="mt-3 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
                >
                  {error}
                </p>
              )}
              <button
                type="button"
                onClick={() => void loadWallet()}
                disabled={loadingWallet}
                className="mt-3 text-xs font-medium text-primary hover:underline disabled:opacity-50"
              >
                {loadingWallet ? "Refreshing…" : "Refresh wallet"}
              </button>
            </Panel>

            <Panel title="Your credit requests">
              {!wallet?.creditRequests.length ? (
                <p className="text-sm text-muted-foreground">
                  You have not submitted any requests.
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {wallet.creditRequests.map((request) => (
                    <li
                      key={request.id}
                      className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold">
                          ₹{request.amountInr.toLocaleString("en-IN")}
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground">{request.reason}</p>
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          {formatDate(request.createdAt)}
                        </p>
                        {request.adminNote && (
                          <p className="mt-1 text-xs text-muted-foreground">
                            Admin note: {request.adminNote}
                          </p>
                        )}
                      </div>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                          request.status === "approved"
                            ? "bg-emerald-500/10 text-emerald-500"
                            : request.status === "rejected"
                              ? "bg-destructive/10 text-destructive"
                              : "bg-amber-500/10 text-amber-500"
                        }`}
                      >
                        {request.status === "approved" ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : request.status === "rejected" ? (
                          <XCircle className="h-3.5 w-3.5" />
                        ) : (
                          <Clock3 className="h-3.5 w-3.5" />
                        )}
                        {statusLabel(request.status)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>

          <Panel title="Balance history">
            {!wallet?.transactions.length ? (
              <p className="text-sm text-muted-foreground">No balance changes yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {wallet.transactions.map((transaction) => (
                  <li
                    key={transaction.id}
                    className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{transaction.description}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {formatDate(transaction.createdAt)}
                      </p>
                    </div>
                    <p
                      className={`shrink-0 font-semibold ${transaction.kind === "credit" ? "text-emerald-500" : "text-foreground"}`}
                    >
                      {transaction.kind === "credit" ? "+" : "−"}₹
                      {transaction.amountInr.toLocaleString("en-IN")}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}
    </AppShell>
  );
}
