import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { AppShell, Panel } from "@/components/gl/AppShell";
import { useAuth } from "@/context/AuthContext";
import { ApiRequestError, apiRequest } from "@/lib/api-client";
import type { PremiumPaymentRequest } from "@/lib/types";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/premium")({
  head: () =>
    pageHead("Random Loop Premium", "Submit a manual UPI request for administrator review."),
  component: PremiumPage,
});

function PremiumPage() {
  const { user, loading, premiumSettings, websiteConfig } = useAuth();
  const payment = websiteConfig.paymentSummary;
  const [utrNumber, setUtrNumber] = useState("");
  const [requests, setRequests] = useState<PremiumPaymentRequest[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadRequests = useCallback(async () => {
    if (!user || user.isGuest) {
      setRequests([]);
      return;
    }
    setLoadingRequests(true);
    try {
      const data = await apiRequest<{ requests: PremiumPaymentRequest[] }>("/api/premium/overview");
      setRequests(data.requests ?? []);
    } catch (err) {
      setError(
        err instanceof ApiRequestError ? err.message : "Payment requests could not be loaded.",
      );
    } finally {
      setLoadingRequests(false);
    }
  }, [user]);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  const submitRequest = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanUtr = utrNumber.trim().toUpperCase().replace(/\s+/g, "");
    if (!/^[A-Z0-9]{10,24}$/.test(cleanUtr)) {
      setError("Enter a valid 10–24 character UTR / UPI transaction reference.");
      return;
    }
    setSubmitting(true);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest<{ request: PremiumPaymentRequest }>("/api/premium/requests", {
        method: "POST",
        body: JSON.stringify({ utrNumber: cleanUtr, paymentApp: "UPI" }),
      });
      setRequests((current) => [
        result.request,
        ...current.filter((item) => item.id !== result.request.id),
      ]);
      setUtrNumber("");
      setNotice(
        "Your request is pending. Premium activates only after an administrator verifies the payment and approves it.",
      );
    } catch (err) {
      setError(
        err instanceof ApiRequestError ? err.message : "Your request could not be submitted.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const pendingRequest = requests.find((request) => request.status === "pending");

  return (
    <AppShell title="Random Loop Premium">
      {loading ? (
        <Panel>
          <p className="text-sm text-muted-foreground">Loading your account…</p>
        </Panel>
      ) : !user || user.isGuest ? (
        <Panel className="mx-auto max-w-xl text-center">
          <h1 className="font-display text-xl font-bold">Create an account to request Premium</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Premium requests are linked to a registered Random Loop account so administrators can
            review and activate the correct membership.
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
        <div className="mx-auto grid min-w-0 max-w-4xl gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <Panel title="Premium membership">
            <p className="text-3xl font-bold">₹{premiumSettings.priceInr}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {premiumSettings.durationDays} days of Premium access
            </p>
            {user.isPremium && (
              <p className="mt-3 rounded-lg border border-emerald-500/25 bg-emerald-500/10 p-3 text-sm">
                Your Premium membership is currently active.
                {user.premiumExpiresAt
                  ? " Expires " + new Date(user.premiumExpiresAt).toLocaleDateString("en-IN") + "."
                  : ""}
              </p>
            )}
            {!premiumSettings.premiumEnabled ? (
              <p className="mt-4 text-sm text-muted-foreground">
                Premium requests are paused by an administrator.
              </p>
            ) : !payment.upiEnabled ? (
              <p className="mt-4 rounded-lg border border-border bg-background/60 p-3 text-sm text-muted-foreground">
                Manual UPI payment details have not been configured yet. No payment request can be
                submitted.
              </p>
            ) : (
              <>
                <div className="mt-4 rounded-xl border border-border bg-background/60 p-3">
                  <p className="text-sm font-semibold">Pay using UPI</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Pay the displayed amount to the configured account, then submit the UTR. A
                    submitted reference is not proof of payment.
                  </p>
                  <p className="mt-3 text-xs text-muted-foreground">Payee</p>
                  <p className="break-words text-sm font-medium">
                    {payment.payeeName || "Random Loop"}
                  </p>
                  <p className="mt-2 text-xs text-muted-foreground">UPI ID</p>
                  <p className="break-all text-sm font-semibold">{payment.upiId}</p>
                  {payment.upiInstructions && (
                    <p className="mt-2 text-xs leading-5 text-muted-foreground">
                      {payment.upiInstructions}
                    </p>
                  )}
                  {payment.qrImageUrl && (
                    <img
                      src={payment.qrImageUrl}
                      alt="Random Loop Premium UPI QR code"
                      loading="lazy"
                      className="mx-auto mt-3 max-h-48 w-full max-w-48 rounded-lg bg-white object-contain p-2"
                    />
                  )}
                </div>
                {pendingRequest ? (
                  <p className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm">
                    You already have a Premium request waiting for administrator review.
                  </p>
                ) : (
                  <form onSubmit={submitRequest} className="mt-4 space-y-3">
                    <label className="block text-sm font-medium">
                      UTR / UPI transaction reference
                      <input
                        required
                        minLength={10}
                        maxLength={24}
                        autoComplete="off"
                        value={utrNumber}
                        onChange={(event) =>
                          setUtrNumber(event.target.value.replace(/[^a-z0-9]/gi, "").toUpperCase())
                        }
                        placeholder="Enter your 10–24 character UTR"
                        className="mt-1.5 w-full min-w-0 rounded-lg border border-input bg-background px-3 py-2.5"
                      />
                    </label>
                    <p className="text-xs leading-5 text-muted-foreground">
                      Submitting a UTR does not activate Premium automatically. An administrator
                      must verify the incoming payment against the receiving account and approve the
                      request.
                    </p>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full rounded-lg bg-gradient-brand px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {submitting ? "Submitting…" : "Submit for admin approval"}
                    </button>
                  </form>
                )}
              </>
            )}
            {error && (
              <p role="alert" className="mt-3 text-sm text-destructive">
                {error}
              </p>
            )}
            {notice && (
              <p role="status" className="mt-3 text-sm text-emerald-600">
                {notice}
              </p>
            )}
          </Panel>
          <Panel title="Your payment requests">
            {loadingRequests ? (
              <p className="text-sm text-muted-foreground">Loading requests…</p>
            ) : requests.length === 0 ? (
              <p className="text-sm text-muted-foreground">No Premium payment requests yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {requests.map((request) => (
                  <li key={request.id} className="py-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">
                        ₹{request.amountInr.toLocaleString("en-IN")}
                      </span>
                      <span className="rounded-full border border-border px-2 py-0.5 text-xs capitalize">
                        {request.status === "pending" ? "Waiting for review" : request.status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {request.kind === "renewal" ? "Renewal" : "Subscription"} ·{" "}
                      {new Date(request.createdAt).toLocaleString("en-IN")}
                    </p>
                    {request.adminNotes && (
                      <p className="mt-1 text-xs text-muted-foreground">{request.adminNotes}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-4 text-xs leading-5 text-muted-foreground">
              Administrators review payment requests manually. An approval updates the membership; a
              rejection does not.
            </p>
            <button
              type="button"
              onClick={() => void loadRequests()}
              disabled={loadingRequests}
              className="mt-3 rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-accent disabled:opacity-50"
            >
              Refresh requests
            </button>
          </Panel>
        </div>
      )}
    </AppShell>
  );
}
