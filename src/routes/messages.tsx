import { createFileRoute } from "@tanstack/react-router";
import { MessageCircle } from "lucide-react";
import { AppShell, EmptyState } from "@/components/gl/AppShell";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/messages")({
  head: () => pageHead("Messages", "Direct messages with your friends."),
  component: Messages,
});

function Messages() {
  return (
    <AppShell title="Messages">
      <div className="mx-auto grid max-w-5xl gap-4 md:grid-cols-[280px_minmax(0,1fr)]">
        <div className="rounded-2xl border border-border bg-card p-3">
          <input
            placeholder="Search conversations"
            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-hidden"
          />
          <p className="px-2 py-8 text-center text-sm text-muted-foreground">No conversations</p>
        </div>
        <EmptyState
          icon={MessageCircle}
          title="Direct messages"
          text="Once you add friends, you can message them privately here. Only friends can DM you."
        />
      </div>
    </AppShell>
  );
}
