import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/gl/AppShell";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/chat")({
  head: () =>
    pageHead(
      "Random chat",
      "Random chat is a core GirlLoop feature retained for a future safety-reviewed release.",
    ),
  component: RandomChatInfo,
});

function RandomChatInfo() {
  return (
    <AppShell title="Random chat">
      <section className="mx-auto max-w-2xl rounded-2xl border border-border bg-card p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
          Core feature · temporarily gated
        </p>
        <h1 className="mt-2 font-display text-2xl font-bold">Random chat is part of GirlLoop</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          This feature has not been removed. Public stranger matching is temporarily unavailable
          while provider-backed age assurance, moderation controls, and independent safety and
          privacy reviews are completed. Any future stranger-matching release must be limited to
          verified adults; teen accounts will not be eligible. In the meantime, join moderated,
          age-separated communities or chat with friends you have accepted.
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
