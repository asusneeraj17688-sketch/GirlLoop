import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/gl/AppShell";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/premium")({
  head: () => pageHead("Random Loop Premium", "Membership purchases are temporarily unavailable."),
  component: PremiumPage,
});

function PremiumPage() {
  return (
    <AppShell title="Random Loop Premium">
      <section
        role="status"
        className="mx-auto max-w-2xl rounded-2xl border border-amber-500/30 bg-card p-6 sm:p-8"
      >
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-500">
          Temporarily paused
        </p>
        <h1 className="mt-2 font-display text-2xl font-bold">Premium is being prepared</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          Membership purchases are paused until Random Loop has a permanent wallet ledger and
          verified payment processing. No payment can be taken or subscription purchased from this
          page.
        </p>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          We will show the available plans and prices here only after payment processing has passed
          its security and settlement checks.
        </p>
        <Link
          to="/friends"
          className="mt-6 inline-flex items-center rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:brightness-110"
        >
          Open friends
        </Link>
      </section>
    </AppShell>
  );
}
