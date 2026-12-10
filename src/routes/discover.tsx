import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Check, Crown, Globe, Lock, ShieldCheck, Sparkles, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { AppShell, EmptyState, Panel } from "@/components/gl/AppShell";
import { useAuth } from "@/context/AuthContext";
import { ApiRequestError, apiRequest } from "@/lib/api-client";
import {
  formatGenderLabel,
  formatProfileIdentityBadge,
  INTERESTS,
  LANGUAGE_OPTIONS,
  SUGGESTED_INTERESTS_TOP,
} from "@/lib/demo-data";
import { pageHead } from "@/lib/seo";
import type { PublicUserSummary } from "@/lib/types";

export const Route = createFileRoute("/discover")({
  head: () =>
    pageHead(
      "Find People Who Share Your Interests",
      "Premium interest-based friendship & community matching within your verified age space.",
    ),
  component: DiscoverInterestsPage,
});

function DiscoverInterestsPage() {
  const { user, premiumSettings } = useAuth();
  const [selectedInterests, setSelectedInterests] = useState<string[]>(
    user?.interests && user.interests.length > 0 ? [...user.interests] : ["Gaming", "Music"],
  );
  const [showAllTopics, setShowAllTopics] = useState(false);
  const [language, setLanguage] = useState("");
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [results, setResults] = useState<PublicUserSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [sentIds, setSentIds] = useState<Record<string, boolean>>({});

  const isEligiblePremium = Boolean(
    user && !user.isGuest && user.isPremium && premiumSettings.features.interestConnections,
  );

  const loadMatches = useCallback(async () => {
    if (!isEligiblePremium) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (selectedInterests.length > 0) qs.set("interests", selectedInterests.join(","));
      if (language) qs.set("language", language);
      if (onlineOnly) qs.set("onlineOnly", "true");
      const res = await apiRequest<{
        users: PublicUserSummary[];
        activeInterests: string[];
        totalMatches: number;
      }>(`/api/discover/interests?${qs.toString()}`);
      setResults(res.users);
    } catch (err) {
      toast.error(
        err instanceof ApiRequestError ? err.message : "Could not load interest matches.",
      );
    } finally {
      setLoading(false);
    }
  }, [isEligiblePremium, selectedInterests, language, onlineOnly]);

  useEffect(() => {
    void loadMatches();
  }, [loadMatches]);

  const toggleTopic = (topic: string) => {
    setSelectedInterests((prev) =>
      prev.includes(topic) ? prev.filter((item) => item !== topic) : [...prev, topic],
    );
  };

  const sendFriendRequest = async (targetUser: PublicUserSummary) => {
    try {
      await apiRequest("/api/friends/request", {
        method: "POST",
        body: JSON.stringify({ target: targetUser.id }),
      });
      setSentIds((prev) => ({ ...prev, [targetUser.id]: true }));
      toast.success(`Friend request sent to ${targetUser.username}.`);
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not send request.");
    }
  };

  const topicPool = showAllTopics ? INTERESTS : [...SUGGESTED_INTERESTS_TOP];

  return (
    <AppShell title="Find People Who Share Your Interests">
      <div className="mx-auto max-w-5xl space-y-6">
        <Panel className="bg-gradient-to-br from-primary/15 via-card to-card">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-400">
                <Crown className="h-3.5 w-3.5" /> Premium Feature · Community &amp; Friendship
              </p>
              <h2 className="mt-2 font-display text-2xl font-bold">
                Find People Who Share Your Interests
              </h2>
              <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                Discover friends who love the same hobbies — Gaming, Coding, Technology, Music,
                Movies, Sports, Study, Books, Travel, Art, Photography, Fitness, and more.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-400">
              <ShieldCheck className="h-3.5 w-3.5" />
              {user?.ageGroup === "teen" ? "13–17 Teen Space Only" : "18+ Adult Space Only"}
            </span>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Strict safety rule: Interest discovery is 100% friendship &amp; community focused — zero
            dating or sexual-orientation filtering, and minors (13–17) never mix with adults.
          </p>
        </Panel>

        {!user || user.isGuest ? (
          <Panel className="text-center">
            <span className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-amber-500/15 text-amber-400">
              <Lock className="h-6 w-6" />
            </span>
            <h3 className="font-display text-lg font-semibold">Sign in Required</h3>
            <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
              Create or log in to a Random Loop account and activate Admin-approved Premium (₹
              {premiumSettings.priceInr}/month) to unlock interest-based friend discovery.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <Link
                to="/auth"
                search={{ mode: "signup" }}
                className="rounded-lg bg-gradient-brand px-4 py-2 text-xs font-semibold text-primary-foreground shadow-glow"
              >
                Create free account
              </Link>
              <Link
                to="/premium"
                className="rounded-lg border border-amber-400/40 bg-amber-400/10 px-4 py-2 text-xs font-semibold text-amber-300"
              >
                View Premium benefits
              </Link>
            </div>
          </Panel>
        ) : !isEligiblePremium ? (
          <Panel className="text-center">
            <span className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-amber-500/15 text-amber-400">
              <Crown className="h-6 w-6" />
            </span>
            <h3 className="font-display text-xl font-bold">
              Unlock Find People Who Share Your Interests
            </h3>
            <p className="mx-auto mt-2 max-w-lg text-sm text-muted-foreground">
              Upgrade to Random Loop Premium (₹{premiumSettings.priceInr}/month) with Admin payment
              verification to browse members by shared hobbies, languages, and live online status.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-1.5">
              {SUGGESTED_INTERESTS_TOP.map((topic) => (
                <span
                  key={topic}
                  className="rounded-full border border-border bg-background/70 px-3 py-1 text-xs text-muted-foreground"
                >
                  {topic}
                </span>
              ))}
            </div>
            <div className="mt-6">
              <Link
                to="/premium"
                className="inline-flex items-center gap-2 rounded-full bg-gradient-brand px-6 py-2.5 text-sm font-semibold text-primary-foreground shadow-glow"
              >
                <Sparkles className="h-4 w-4" /> Explore Premium — ₹{premiumSettings.priceInr}/mo
              </Link>
            </div>
          </Panel>
        ) : (
          <>
            <Panel title="Pick Interests & Filters">
              <div className="flex flex-wrap gap-2">
                {topicPool.map((topic) => {
                  const active = selectedInterests.includes(topic);
                  return (
                    <button
                      key={topic}
                      type="button"
                      onClick={() => toggleTopic(topic)}
                      aria-pressed={active}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? "border-primary bg-primary/20 text-foreground"
                          : "border-border text-muted-foreground hover:border-primary/40 hover:text-foreground"
                      }`}
                    >
                      {active && <Check className="h-3 w-3 text-primary" />}
                      {topic}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setShowAllTopics((v) => !v)}
                  className="rounded-full border border-dashed border-border px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground"
                >
                  {showAllTopics ? "Show top topics" : "More topics…"}
                </button>
              </div>

              <div className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-3">
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Globe className="h-4 w-4 shrink-0 text-primary" />
                  <select
                    aria-label="Filter by language"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-xs text-foreground"
                  >
                    <option value="">All languages</option>
                    {LANGUAGE_OPTIONS.map((lang) => (
                      <option key={lang} value={lang}>
                        {lang}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-input bg-background px-3 py-2 text-xs">
                  <input
                    type="checkbox"
                    checked={onlineOnly}
                    onChange={(e) => setOnlineOnly(e.target.checked)}
                    className="accent-primary"
                  />
                  Online members only
                </label>

                <button
                  type="button"
                  onClick={() => setSelectedInterests([])}
                  className="rounded-lg border border-border px-3 py-2 text-xs text-muted-foreground hover:text-foreground"
                >
                  Clear selected topics ({selectedInterests.length})
                </button>
              </div>
            </Panel>

            {loading ? (
              <Panel>
                <p className="py-10 text-center text-sm text-muted-foreground">
                  Finding people who share your interests…
                </p>
              </Panel>
            ) : results.length === 0 ? (
              <EmptyState
                icon={Users}
                title="No matching members right now"
                text="Try selecting another interest topic or clearing your language/online filter."
              />
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {results.map((person) => {
                  const identityBadge = formatProfileIdentityBadge(
                    person.profileIdentity,
                    person.profileIdentityCustom,
                    person.showIdentityOnProfile,
                  );
                  const sent = sentIds[person.id];
                  return (
                    <Panel key={person.id} className="flex flex-col justify-between gap-4">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="flex flex-wrap items-center gap-1.5 font-semibold">
                              <span className="truncate">{person.username}</span>
                              {identityBadge && (
                                <span
                                  title={identityBadge.label}
                                  className="inline-flex items-center rounded border border-border bg-accent px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"
                                >
                                  {identityBadge.symbol} {identityBadge.label}
                                </span>
                              )}
                              {person.isPremium && (
                                <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-400/40 bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                                  <Crown className="h-2.5 w-2.5" /> PRO
                                </span>
                              )}
                            </p>
                            <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                              <span
                                className={`h-2 w-2 rounded-full ${
                                  person.online ? "bg-emerald-500" : "bg-muted-foreground/50"
                                }`}
                              />
                              <span>{person.online ? "Online" : "Offline"}</span>
                              {person.gender && <span>· {formatGenderLabel(person.gender)}</span>}
                            </p>
                          </div>
                        </div>

                        <p className="mt-2.5 line-clamp-2 text-xs text-muted-foreground">
                          {person.bio || "Friendly Random Loop member open to shared hobby chats."}
                        </p>

                        {person.sharedInterests.length > 0 && (
                          <div className="mt-3">
                            <p className="mb-1 text-[11px] font-medium text-primary">
                              Shared interests ({person.sharedInterests.length}):
                            </p>
                            <div className="flex flex-wrap gap-1">
                              {person.sharedInterests.map((item) => (
                                <span
                                  key={item}
                                  className="rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] text-primary"
                                >
                                  {item}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={sent}
                        onClick={() => void sendFriendRequest(person)}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-gradient-brand px-3 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-60"
                      >
                        {sent ? (
                          <>
                            <Check className="h-3.5 w-3.5" /> Request Sent
                          </>
                        ) : (
                          <>
                            <UserPlus className="h-3.5 w-3.5" /> Add Friend
                          </>
                        )}
                      </button>
                    </Panel>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
