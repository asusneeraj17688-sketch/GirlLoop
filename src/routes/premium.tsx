import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Check, Crown } from "lucide-react";
import { AppShell, Panel, PrototypeNote } from "@/components/gl/AppShell";
import { PREMIUM_PERKS } from "@/lib/demo-data";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/premium")({
  head: () => pageHead("Premium", "Upgrade to GirlLoop Premium."),
  component: Premium,
});

function Premium() {
  const [submitted, setSubmitted] = useState(false);
  return (
    <AppShell title="Premium">
      <div className="mx-auto grid max-w-5xl gap-5 lg:grid-cols-2">
        <section className="relative overflow-hidden rounded-3xl border border-primary/40 bg-card p-7">
          <div
            aria-hidden
            className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-gradient-brand opacity-30 blur-3xl"
          />
          <Crown className="relative h-8 w-8 text-primary" />
          <h2 className="relative mt-4 font-display text-3xl font-bold">GirlLoop Premium</h2>
          <p className="relative mt-1 text-muted-foreground">Price to be announced · 30 days</p>
          <ul className="relative mt-6 space-y-3">
            {PREMIUM_PERKS.map((p) => (
              <li key={p} className="flex items-center gap-2 text-sm">
                <Check className="h-4 w-4 text-success" />
                {p}
              </li>
            ))}
          </ul>
          <div className="relative mt-7 rounded-xl border border-border bg-background/60 p-4 text-sm">
            <p className="text-muted-foreground">Your status</p>
            <p className="mt-1 font-semibold">Free plan · no expiry</p>
          </div>
        </section>
        <div className="space-y-5">
          <Panel title="How to pay (UPI)">
            <ol className="list-decimal space-y-2 pl-5 text-sm text-muted-foreground">
              <li>Open any UPI app and pay to the UPI ID shown here (coming soon).</li>
              <li>Copy the 12-digit UTR / reference number from your payment receipt.</li>
              <li>Submit it below. An admin will verify and activate Premium.</li>
            </ol>
            <div className="mt-4 rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
              UPI ID & QR code — to be added
            </div>
          </Panel>
          <Panel title="Submit payment reference">
            {submitted ? (
              <div className="rounded-lg bg-chart-4/15 p-4 text-sm">
                <p className="font-semibold">Verification pending</p>
                <p className="text-muted-foreground">We'll notify you once an admin reviews it.</p>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setSubmitted(true);
                }}
                className="space-y-3"
              >
                <input
                  required
                  pattern="[0-9]{12}"
                  inputMode="numeric"
                  placeholder="12-digit UTR number"
                  className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm outline-hidden focus:border-primary"
                />
                <button className="w-full rounded-lg bg-gradient-brand py-2.5 font-semibold text-primary-foreground">
                  Submit for verification
                </button>
              </form>
            )}
          </Panel>
          <PrototypeNote>No payments are processed. Submissions aren't saved yet.</PrototypeNote>
        </div>
      </div>
    </AppShell>
  );
}
