import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import {
  Bell,
  Crown,
  Filter,
  Gift,
  Layers,
  Lock,
  Shuffle,
  UserPlus,
  Users,
  UsersRound,
  Video,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { AdSlot } from "@/components/gl/AdSlot";
import { AppShell, EmptyState, Panel } from "@/components/gl/AppShell";
import { LiveActiveUsersCounter } from "@/components/gl/LiveActiveUsersCounter";
import { useAuth } from "@/context/AuthContext";
import { ApiRequestError, apiRequest } from "@/lib/api-client";
import { formatGenderLabel, INTERESTS, LANGUAGE_OPTIONS, ROOMS } from "@/lib/demo-data";
import type { PublicUserSummary, RandomVideoAvailability } from "@/lib/types";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/app")({
  head: () => pageHead("Home", "Your GirlLoop dashboard."),
  component: Dashboard,
});

function Dashboard() {
  const { user, callingSettings, premiumSettings } = useAuth();
  const [discoveryMode, setDiscoveryMode] = useState<"interest-matched" | "general-discovery">(
    "general-discovery",
  );
  const [suggested, setSuggested] = useState<PublicUserSummary[]>([]);
  const [friendsCount, setFriendsCount] = useState(0);
  const [rvAvailability, setRvAvailability] = useState<RandomVideoAvailability | null>(null);

  // Premium-gated Advanced Discovery Filters
  const [filterInterest, setFilterInterest] = useState("");
  const [filterLanguage, setFilterLanguage] = useState("");
  const [filterOnlineOnly, setFilterOnlineOnly] = useState(false);

  const loadAvailability = useCallback(async () => {
    try {
      const res = await apiRequest<RandomVideoAvailability>("/api/random-video/availability");
      setRvAvailability(res);
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    void loadAvailability();
    const timer = setInterval(() => {
      void loadAvailability();
    }, 5000);
    return () => clearInterval(timer);
  }, [loadAvailability, callingSettings.randomVideoEnabled, user?.id]);

  const canUseAdvancedFilters = Boolean(
    user?.isPremium && premiumSettings.features.advancedFilters,
  );

  useEffect(() => {
    if (!user) {
      setSuggested([]);
      setFriendsCount(0);
      return;
    }

    const params = new URLSearchParams();
    if (canUseAdvancedFilters) {
      if (filterInterest) params.set("interest", filterInterest);
      if (filterLanguage) params.set("language", filterLanguage);
      if (filterOnlineOnly) params.set("onlineOnly", "true");
    }
    const qs = params.toString();

    void apiRequest<{
      mode: "interest-matched" | "general-discovery";
      users: PublicUserSummary[];
    }>(`/api/discovery${qs ? `?${qs}` : ""}`)
      .then((res) => {
        setDiscoveryMode(res.mode);
        setSuggested(res.users);
      })
      .catch(() => {});

    void apiRequest<{ friends: PublicUserSummary[] }>("/api/friends")
      .then((res) => setFriendsCount(res.friends.length))
      .catch(() => {});
  }, [user, canUseAdvancedFilters, filterInterest, filterLanguage, filterOnlineOnly]);

  const sendRequest = async (targetId: string, label: string) => {
    try {
      await apiRequest("/api/friends/request", {
        method: "POST",
        body: JSON.stringify({ target: targetId }),
      });
      toast.success(`Friend request sent to ${label}.`);
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not send request.");
    }
  };

  const userInterests = user?.interests ?? [];
  const eligibleRooms = user ? ROOMS.filter((r) => r.group === user.ageGroup) : ROOMS;
  const isAdult = user?.ageGroup === "adult";

  return (
    <AppShell
      title="Home"
      actions={
        <div className="flex items-center gap-2">
          {user?.isPremium && (
            <Link
              to="/premium"
              className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-1 text-xs font-semibold text-amber-300"
            >
              <Crown className="h-3.5 w-3.5" /> Premium
            </Link>
          )}
          <Link
            to="/notifications"
            aria-label="Notifications"
            className="rounded-lg p-2 hover:bg-accent"
          >
            <Bell className="h-5 w-5" />
          </Link>
        </div>
      }
    >
      <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="grid gap-5 md:grid-cols-2">
          <section className="relative flex flex-col justify-between overflow-hidden rounded-3xl border border-border bg-card p-7">
            <div
              aria-hidden
              className="absolute -right-20 -top-20 h-56 w-56 rounded-full bg-gradient-brand opacity-25 blur-3xl"
            />
            <div className="relative">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                <Shuffle className="h-5 w-5" />
              </span>
              <h2 className="mt-4 font-display text-2xl font-bold">Random Text Chat</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {userInterests.length > 0
                  ? "Match 1-on-1 in your age group prioritizing shared interests."
                  : "Match with eligible people in your age group — no interests required."}
              </p>
            </div>
            <div className="relative mt-6 flex flex-wrap items-center justify-between gap-3">
              <Link
                to="/chat"
                className="inline-flex items-center gap-2 rounded-full bg-gradient-brand px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-glow transition-transform hover:scale-[1.01]"
              >
                <Shuffle className="h-4 w-4" /> Start random chat
              </Link>
              <span className="text-xs text-muted-foreground">
                {user?.ageGroup === "teen" ? "13–17 moderated" : "18+ text queue"}
              </span>
            </div>
          </section>

          <section
            aria-label="Start Random Video Chat"
            className="relative flex flex-col justify-between overflow-hidden rounded-3xl border border-primary/30 bg-card p-7"
          >
            <div
              aria-hidden
              className="absolute -bottom-20 -right-16 h-60 w-60 rounded-full bg-gradient-brand opacity-30 blur-3xl"
            />
            <div className="relative">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-brand text-primary-foreground shadow-glow">
                  <Video className="h-5 w-5" />
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/70 px-3 py-1 text-xs font-medium">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      !callingSettings.randomVideoEnabled
                        ? "bg-muted-foreground"
                        : isAdult && !user?.randomVideoRestricted
                          ? "bg-success"
                          : "bg-chart-4"
                    }`}
                  />
                  {!callingSettings.randomVideoEnabled
                    ? "Paused by admin"
                    : isAdult
                      ? rvAvailability && rvAvailability.waitingCount > 0
                        ? `${rvAvailability.waitingCount} waiting · 18+ Live`
                        : "18+ Live available"
                      : "18+ Adults only"}
                </span>
              </div>
              <h2 className="mt-4 font-display text-2xl font-bold">Random Video Chat</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Meet someone new through live video
              </p>
              {user && !isAdult && (
                <p className="mt-2 flex items-center gap-1.5 text-xs text-chart-4">
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  Restricted to 18+ adults for teen safety.
                </p>
              )}
            </div>
            <div className="relative mt-6 flex flex-wrap items-center justify-between gap-3">
              <Link
                to="/video-chat"
                className="inline-flex items-center gap-2 rounded-full bg-gradient-brand px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-glow transition-transform hover:scale-[1.01]"
              >
                <Video className="h-4 w-4" /> Start Video Chat
              </Link>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                {rvAvailability
                  ? `${rvAvailability.activeSessionsCount.toLocaleString()} active`
                  : "WebRTC live video"}
              </span>
            </div>
          </section>

          <div className="md:col-span-2 space-y-4">
            <LiveActiveUsersCounter />
            <AdSlot slot="dashboard_card" />
          </div>
        </div>

        <Panel title="Your interests">
          {userInterests.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {userInterests.map((i) => (
                <span key={i} className="rounded-full bg-accent px-3 py-1 text-sm">
                  {i}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              No interests selected — using general eligible discovery.
            </p>
          )}
          <Link to="/interests" className="mt-4 inline-block text-sm text-primary hover:underline">
            {userInterests.length > 0 ? "Edit interests" : "Add interests (optional)"}
          </Link>
        </Panel>

        <Panel
          title={
            discoveryMode === "interest-matched" && userInterests.length > 0
              ? "Recommended by interests"
              : "General discovery"
          }
        >
          {user && (
            <div className="mb-4 rounded-xl border border-purple-500/25 bg-background/50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-amber-300">
                  <Filter className="h-3.5 w-3.5" />
                  Advanced Filters
                </span>
                {!canUseAdvancedFilters && (
                  <Link
                    to="/premium"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300 hover:underline"
                  >
                    <Crown className="h-3 w-3" /> Unlock with Premium (₹{premiumSettings.priceInr}
                    /mo)
                  </Link>
                )}
              </div>

              {canUseAdvancedFilters ? (
                <div className="mt-2.5 grid gap-2 sm:grid-cols-3">
                  <select
                    aria-label="Filter by interest"
                    value={filterInterest}
                    onChange={(e) => setFilterInterest(e.target.value)}
                    className="rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
                  >
                    <option value="">All interests</option>
                    {INTERESTS.map((i) => (
                      <option key={i} value={i}>
                        {i}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Filter by language"
                    value={filterLanguage}
                    onChange={(e) => setFilterLanguage(e.target.value)}
                    className="rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
                  >
                    <option value="">All languages</option>
                    {LANGUAGE_OPTIONS.map((lang) => (
                      <option key={lang} value={lang}>
                        {lang}
                      </option>
                    ))}
                  </select>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs">
                    <input
                      type="checkbox"
                      checked={filterOnlineOnly}
                      onChange={(e) => setFilterOnlineOnly(e.target.checked)}
                    />
                    Online now only
                  </label>
                </div>
              ) : (
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Filter eligible matches by interests, languages, and online availability with
                  GirlLoop Premium.
                </p>
              )}
            </div>
          )}

          {!user ? (
            <EmptyState
              icon={Users}
              title="Sign in to discover people"
              text="Log in or create an account to connect with eligible members in your age group."
            >
              <Link to="/auth" className="text-sm text-primary hover:underline">
                Log in / Sign up
              </Link>
            </EmptyState>
          ) : suggested.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No matching members right now"
              text={
                canUseAdvancedFilters && (filterInterest || filterLanguage || filterOnlineOnly)
                  ? "Try clearing one of your Advanced Filters to see more eligible members."
                  : "Invite a friend or create another account to connect and test calling."
              }
            >
              <Link to="/friends" className="text-sm text-primary hover:underline">
                Open friends
              </Link>
            </EmptyState>
          ) : (
            <ul className="divide-y divide-border">
              {suggested.slice(0, 6).map((person) => (
                <li
                  key={person.id}
                  className="flex items-center justify-between gap-3 py-3 text-sm"
                >
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-1.5 truncate font-medium">
                      <span>{person.username}</span>
                      {person.isPremium && (
                        <span
                          title="GirlLoop Premium Member"
                          className="inline-flex items-center gap-0.5 rounded-full border border-amber-400/40 bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300"
                        >
                          <Crown className="h-2.5 w-2.5" /> PRO
                        </span>
                      )}
                      <span className="text-xs text-muted-foreground">
                        {person.gender ? `· ${formatGenderLabel(person.gender)} ` : ""}·{" "}
                        {person.online ? "online" : "offline"}
                      </span>
                    </p>
                    {person.sharedInterests.length > 0 ? (
                      <p className="text-xs text-primary">
                        Shared: {person.sharedInterests.join(", ")}
                      </p>
                    ) : (
                      <p className="truncate text-xs text-muted-foreground">
                        {person.bio || "Same age group · eligible member"}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void sendRequest(person.id, person.username)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs hover:bg-accent"
                  >
                    <UserPlus className="h-3.5 w-3.5" /> Add
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Wallet, Groups & Referrals">
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-xl border border-border p-3 text-sm">
              <span className="flex items-center gap-2">
                <Wallet className="h-4 w-4 text-primary" /> Wallet{" "}
                {user && !user.isGuest ? `(₹${(user.walletBalanceInr ?? 0).toFixed(2)})` : ""}
              </span>
              <Link to="/wallet" className="text-xs text-primary hover:underline">
                Open wallet
              </Link>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-border p-3 text-sm">
              <span className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-primary" /> Featured Free Communities &amp; User
                Groups
              </span>
              <Link to="/groups" className="text-xs text-primary hover:underline">
                Explore groups
              </Link>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-border p-3 text-sm">
              <span className="flex items-center gap-2">
                <Gift className="h-4 w-4 text-primary" /> Refer &amp; Earn ₹20
              </span>
              <Link to="/referrals" className="text-xs text-primary hover:underline">
                Invite friends
              </Link>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-border p-3 text-sm">
              <span className="flex items-center gap-2">
                <Users className="h-4 w-4 text-primary" /> Accepted friends ({friendsCount})
              </span>
              <Link to="/friends" className="text-xs text-primary hover:underline">
                Manage
              </Link>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-border p-3 text-sm">
              <span className="flex items-center gap-2">
                <UsersRound className="h-4 w-4 text-primary" /> Eligible rooms (
                {eligibleRooms.length})
              </span>
              <Link to="/rooms" className="text-xs text-primary hover:underline">
                Browse rooms
              </Link>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm">
              <span className="flex items-center gap-2 text-amber-500">
                <Crown className="h-4 w-4 text-amber-500" />
                {user?.isPremium
                  ? "GirlLoop Premium Active"
                  : `Upgrade to Premium · ₹${premiumSettings.priceInr}/mo`}
              </span>
              <Link to="/premium" className="text-xs font-semibold text-amber-500 hover:underline">
                {user?.isPremium ? "Manage" : "View plan"}
              </Link>
            </div>
          </div>
        </Panel>
      </div>
    </AppShell>
  );
}
