import { createFileRoute } from "@tanstack/react-router";
import { UsersRound } from "lucide-react";
import { AppShell, PrototypeNote } from "@/components/gl/AppShell";
import { useAuth } from "@/context/AuthContext";
import { ROOMS } from "@/lib/demo-data";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/rooms")({
  head: () => pageHead("Community rooms", "Join topic-based group chats."),
  component: Rooms,
});

function Rooms() {
  const { user } = useAuth();
  const visibleRooms = user ? ROOMS.filter((r) => r.group === user.ageGroup) : ROOMS;

  return (
    <AppShell title="Community rooms">
      <div className="mx-auto max-w-4xl space-y-4">
        <PrototypeNote>
          All age-eligible rooms are open to you — even if you skipped interests. Teen rooms are
          only visible to teens, adult rooms only to adults.
        </PrototypeNote>
        <div className="grid gap-4 sm:grid-cols-2">
          {visibleRooms.map((r) => (
            <div key={r.id} className="flex flex-col rounded-2xl border border-border bg-card p-5">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                <h3 className="truncate font-display text-lg font-semibold">{r.name}</h3>
                <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-xs">
                  {r.group === "teen" ? "13–17" : "18+"}
                </span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{r.topic}</p>
              <div className="mt-5 flex items-center justify-between text-sm">
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <UsersRound className="h-4 w-4" />
                  {r.members} online
                </span>
                <button className="rounded-lg bg-gradient-brand px-4 py-1.5 font-medium text-primary-foreground">
                  Join
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
