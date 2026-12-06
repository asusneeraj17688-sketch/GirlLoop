import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/gl/AppShell";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/video-chat")({
  head: () =>
    pageHead(
      "Random video",
      "Random video is a core GirlLoop feature retained for a future safety-reviewed release.",
    ),
  component: RandomVideoInfo,
});

function RandomVideoInfo() {
  return (
    <AppShell title="Random video">
      <section className="mx-auto max-w-2xl rounded-2xl border border-border bg-card p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
          Core feature · temporarily gated
        </p>
        <h1 className="mt-2 font-display text-2xl font-bold">Random video is part of GirlLoop</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          This feature has not been removed. Public stranger video matching remains disabled while
          provider-backed age assurance, effective moderation, and independent safety and privacy
          reviews are completed. Any future stranger-video release must be limited to verified
          adults; teen accounts will not be eligible. Supported private calls may be used only with
          mutually accepted friends and according to the account's calling settings.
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
