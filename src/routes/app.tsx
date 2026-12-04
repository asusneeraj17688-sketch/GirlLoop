import { createFileRoute, Link } from "@tanstack/react-router";
import { Bell, Shuffle, Users, UsersRound } from "lucide-react";
import { AppShell, EmptyState, Panel } from "@/components/gl/AppShell";
import { INTERESTS } from "@/lib/demo-data";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/app")({
  head: () => pageHead("Home", "Your GirlLoop dashboard."),
  component: Dashboard,
});

function Dashboard() {
  return (
    <AppShell
      title="Home"
      actions={
        <Link
          to="/notifications"
          aria-label="Notifications"
          className="rounded-lg p-2 hover:bg-accent"
        >
          <Bell className="h-5 w-5" />
        </Link>
      }
    >
      <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section className="relative overflow-hidden rounded-3xl border border-border bg-card p-8">
          <div
            aria-hidden
            className="absolute -right-20 -top-20 h-64 w-64 rounded-full bg-gradient-brand opacity-30 blur-3xl"
          />
          <h2 className="relative font-display text-3xl font-bold">Ready to meet someone?</h2>
          <p className="relative mt-2 max-w-md text-muted-foreground">
            We'll match you with someone in your age group who shares your interests.
          </p>
          <Link
            to="/chat"
            className="relative mt-6 inline-flex items-center gap-2 rounded-full bg-gradient-brand px-6 py-3 font-semibold text-primary-foreground shadow-glow"
          >
            <Shuffle className="h-4 w-4" /> Start random chat
          </Link>
        </section>
        <Panel title="Your interests">
          <div className="flex flex-wrap gap-2">
            {INTERESTS.slice(0, 4).map((i) => (
              <span key={i} className="rounded-full bg-accent px-3 py-1 text-sm">
                {i}
              </span>
            ))}
          </div>
          <Link to="/interests" className="mt-4 inline-block text-sm text-primary hover:underline">
            Edit interests
          </Link>
        </Panel>
        <Panel title="Friends online">
          <EmptyState
            icon={Users}
            title="No friends yet"
            text="Send a friend request after a good chat."
          >
            <Link to="/friends" className="text-sm text-primary">
              Open friends
            </Link>
          </EmptyState>
        </Panel>
        <Panel title="Rooms">
          <EmptyState icon={UsersRound} title="Join a room" text="Group chats on topics you like.">
            <Link to="/rooms" className="text-sm text-primary">
              Browse rooms
            </Link>
          </EmptyState>
        </Panel>
      </div>
    </AppShell>
  );
}
