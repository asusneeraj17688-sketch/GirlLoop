import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { UserPlus, Users } from "lucide-react";
import { AppShell, EmptyState } from "@/components/gl/AppShell";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/friends")({
  head: () => pageHead("Friends", "Your friends and friend requests."),
  component: Friends,
});

function Friends() {
  const [tab, setTab] = useState<"friends" | "requests">("friends");
  return (
    <AppShell title="Friends">
      <div className="mx-auto max-w-3xl">
        <div className="mb-5 inline-flex rounded-xl border border-border p-1">
          {(["friends", "requests"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`rounded-lg px-4 py-1.5 text-sm capitalize ${tab === t ? "bg-accent text-foreground" : "text-muted-foreground"}`}
            >
              {t}
            </button>
          ))}
        </div>
        {tab === "friends" ? (
          <EmptyState
            icon={Users}
            title="No friends yet"
            text="During a random chat, tap the add-friend button to send a request."
          />
        ) : (
          <EmptyState
            icon={UserPlus}
            title="No pending requests"
            text="Requests you receive will show up here."
          />
        )}
      </div>
    </AppShell>
  );
}
