import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/gl/AppShell";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/wallet")({
  head: () => pageHead("Wallet", "Wallet payments are temporarily unavailable."),
  component: WalletPage,
});

function WalletPage() {
  return (
    <AppShell title="Wallet">
      <section
        role="status"
        className="mx-auto max-w-2xl rounded-2xl border border-amber-500/30 bg-card p-6 sm:p-8"
      >
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-500">
          Temporarily paused
        </p>
        <h1 className="mt-2 font-display text-2xl font-bold">
          Wallet payments are not available yet
        </h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          GirlLoop is completing its secure, permanent balance and payment records. You cannot add
          money, spend a balance, or receive a wallet credit while this work is in progress.
        </p>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          Please do not transfer money to any payment address claiming to be GirlLoop. No payment
          will be requested from this screen.
        </p>
        <Link
          to="/groups"
          className="mt-6 inline-flex items-center rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:brightness-110"
        >
          Explore communities
        </Link>
      </section>
    </AppShell>
  );
}
