import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Layers, UsersRound } from "lucide-react";
import { AppShell, EmptyState, Panel } from "@/components/gl/AppShell";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/api-client";
import { sortFeaturedGroups, sortUserCreatedGroups } from "@/lib/group-order";
import { pageHead } from "@/lib/seo";
import type { CommunityGroup } from "@/lib/types";

export const Route = createFileRoute("/rooms")({
  head: () => pageHead("Community rooms", "Browse real, age-separated GirlLoop communities."),
  component: Rooms,
});

function Rooms() {
  const { user } = useAuth();
  const [groups, setGroups] = useState<CommunityGroup[]>([]);
  const [loading, setLoading] = useState(Boolean(user));
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    if (!user) {
      setGroups([]);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setLoadError("");
    void apiRequest<{ groups: CommunityGroup[] }>("/api/groups")
      .then((result) => {
        if (active) setGroups(result.groups);
      })
      .catch(() => {
        if (active) setLoadError("Communities could not be loaded. Please try again.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user?.id]);

  const featuredGroups = useMemo(
    () => sortFeaturedGroups(groups.filter((group) => group.isOfficial)),
    [groups],
  );
  const communityGroups = useMemo(
    () => sortUserCreatedGroups(groups.filter((group) => !group.isOfficial)),
    [groups],
  );

  return (
    <AppShell title="Community rooms">
      <div className="mx-auto max-w-5xl space-y-6">
        <Panel className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold">Your age-separated community space</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Member totals come from actual active group memberships, not estimated visitor counts.
            </p>
          </div>
          <Link
            to="/groups"
            className="rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-accent"
          >
            Open groups
          </Link>
        </Panel>

        {!user ? (
          <EmptyState
            icon={Layers}
            title="Sign in to browse communities"
            text="Featured rooms and their real member totals are shown for your verified age space."
          >
            <Link
              to="/auth"
              search={{ mode: "signup" }}
              className="rounded-lg bg-gradient-brand px-5 py-2 text-sm font-medium text-primary-foreground"
            >
              Log in / Sign up
            </Link>
          </EmptyState>
        ) : loading ? (
          <p className="py-10 text-center text-sm text-muted-foreground">Loading communities…</p>
        ) : loadError ? (
          <Panel className="text-sm text-muted-foreground">{loadError}</Panel>
        ) : (
          <>
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-lg font-semibold">Featured communities</h2>
                <span className="text-xs text-muted-foreground">{featuredGroups.length} rooms</span>
              </div>
              {featuredGroups.length === 0 ? (
                <Panel className="py-8 text-center text-sm text-muted-foreground">
                  No featured communities are available in this age space yet.
                </Panel>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  {featuredGroups.map((group) => (
                    <Panel key={group.id} className="flex flex-col gap-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="font-display text-base font-semibold">{group.name}</h3>
                          <p className="mt-1 text-xs text-muted-foreground">{group.description}</p>
                        </div>
                        <span className="shrink-0 rounded-full bg-primary/10 px-2 py-1 text-[10px] font-semibold text-primary">
                          Featured
                        </span>
                      </div>
                      <div className="flex items-center justify-between border-t border-border pt-3 text-xs">
                        <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                          <UsersRound className="h-3.5 w-3.5" />
                          {group.memberCount.toLocaleString()} members
                        </span>
                        <span className="font-medium text-muted-foreground">Free to join</span>
                      </div>
                      <Link
                        to="/groups"
                        className="rounded-lg bg-gradient-brand px-3 py-2 text-center text-xs font-semibold text-primary-foreground"
                      >
                        View and join
                      </Link>
                    </Panel>
                  ))}
                </div>
              )}
            </section>

            <section className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-lg font-semibold">Community-made groups</h2>
                <span className="text-xs text-muted-foreground">Ranked by actual members</span>
              </div>
              {communityGroups.length === 0 ? (
                <Panel className="py-8 text-center">
                  <Layers className="mx-auto mb-2 h-6 w-6 text-primary" />
                  <p className="text-sm font-medium">No community-made groups yet</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Start a free group and build a respectful community.
                  </p>
                </Panel>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {communityGroups.map((group, index) => (
                    <Panel key={group.id} className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">
                          {index + 1}. {group.name}
                        </p>
                        <p className="mt-1 truncate text-xs text-muted-foreground">
                          {group.description}
                        </p>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                        <UsersRound className="h-3.5 w-3.5" />
                        {group.memberCount}
                      </span>
                    </Panel>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
