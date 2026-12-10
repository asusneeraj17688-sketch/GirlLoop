import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/gl/AppShell";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/chat")({
  head: () =>
    pageHead("Community conversations", "Join moderated, age-appropriate community discussions."),
  component: CommunityConversations,
});

function CommunityConversations() {
  return (
    <AppShell title="Community conversations">
      <section className="mx-auto max-w-2xl rounded-2xl border border-border bg-card p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
          Safer conversations
        </p>
        <h1 className="mt-2 font-display text-2xl font-bold">Chat in communities</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          Random stranger chat is currently unavailable. Random Loop supports moderated,
          age-separated communities and conversations with people you have chosen to connect with.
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
