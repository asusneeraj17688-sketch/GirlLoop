import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Bell, Check, Crown, LifeBuoy, Moon, Sparkles, Sun } from "lucide-react";
import { toast } from "sonner";
import { AppShell, Panel } from "@/components/gl/AppShell";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { ApiRequestError, apiRequest } from "@/lib/api-client";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  INTERESTS,
  PREFERRED_ADULT_AGE_RANGES,
  PREFERRED_MATCH_GENDER_OPTIONS,
} from "@/lib/demo-data";
import type {
  AgeGroup,
  NotificationPreferences,
  PreferredAdultAgeRange,
  PreferredMatchGender,
  PublicUserSummary,
} from "@/lib/types";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/settings")({
  head: () =>
    pageHead(
      "Privacy & safety",
      "Control appearance, who can reach you, notification preferences, optional interests, and safety.",
    ),
  component: Settings,
});

const OPTIONS = [
  { key: "dms", label: "Only friends can message or call me", def: true },
  { key: "online", label: "Show when I'm online & last seen to friends", def: true },
  { key: "interests", label: "Show my interests to matches", def: true },
  { key: "filter", label: "Filter offensive language", def: true },
  { key: "links", label: "Block links from strangers", def: true },
] as const;

const NOTIFICATION_TOGGLES: ReadonlyArray<{
  key: keyof NotificationPreferences;
  label: string;
  hint?: string;
}> = [
  { key: "directMessages", label: "Direct message alerts" },
  {
    key: "showMessagePreview",
    label: "Show message text preview inside notifications",
    hint: "Off by default to keep private messages discreet.",
  },
  { key: "friendRequests", label: "Friend requests & acceptances" },
  { key: "friendOnline", label: "Friend comes online alerts" },
  { key: "groups", label: "Group membership & moderation updates" },
  { key: "wallet", label: "Wallet top-ups, debits & refunds" },
  { key: "premium", label: "Premium membership & renewals" },
  { key: "referrals", label: "Referral conversion rewards" },
  { key: "reports", label: "Safety report status updates" },
  { key: "announcements", label: "Platform announcements" },
];

function Settings() {
  const { user, premiumSettings, updatePrivacy, updateNotificationPreferences, updateProfile } =
    useAuth();
  const { theme, setTheme } = useTheme();
  const [state, setState] = useState<Record<string, boolean>>(
    Object.fromEntries(OPTIONS.map((o) => [o.key, o.def])),
  );
  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferences>(
    DEFAULT_NOTIFICATION_PREFERENCES,
  );
  const [interests, setInterests] = useState<string[]>(user?.interests ?? []);
  const [preferredMatchGender, setPreferredMatchGender] = useState<PreferredMatchGender>(
    user?.preferredMatchGender ?? "any",
  );
  const [preferredMatchAgeRange, setPreferredMatchAgeRange] = useState<PreferredAdultAgeRange>(
    user?.preferredMatchAgeRange ?? "any",
  );
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [blocked, setBlocked] = useState<PublicUserSummary[]>([]);
  const [savingInterests, setSavingInterests] = useState(false);

  const [requestedAgeGroup, setRequestedAgeGroup] = useState<AgeGroup>(
    user?.ageGroup === "teen" ? "adult" : "teen",
  );
  const [adultAgeCorrectionConsent, setAdultAgeCorrectionConsent] = useState(false);
  const [supportReason, setSupportReason] = useState("");
  const [submittingSupport, setSubmittingSupport] = useState(false);

  useEffect(() => {
    if (user) {
      setState({ ...user.privacySettings });
      setNotifPrefs({
        ...DEFAULT_NOTIFICATION_PREFERENCES,
        ...(user.notificationPreferences ?? {}),
      });
      setInterests(user.interests);
      setPreferredMatchGender(user.preferredMatchGender ?? "any");
      setPreferredMatchAgeRange(user.preferredMatchAgeRange ?? "any");
      setRequestedAgeGroup(user.ageGroup === "teen" ? "adult" : "teen");
      setAdultAgeCorrectionConsent(false);
      void apiRequest<{ blocked: PublicUserSummary[] }>("/api/friends")
        .then((res) => setBlocked(res.blocked))
        .catch(() => {});
    }
  }, [user]);

  const handleToggle = async (key: (typeof OPTIONS)[number]["key"]) => {
    const next = !(state[key] ?? false);
    setState((s) => ({ ...s, [key]: next }));
    if (user) {
      try {
        await updatePrivacy({ [key]: next });
      } catch {
        setState((s) => ({ ...s, [key]: !next }));
        toast.error("Could not update privacy setting.");
      }
    }
  };

  const handleNotifToggle = async (key: keyof NotificationPreferences) => {
    const next = !notifPrefs[key];
    setNotifPrefs((prev) => ({ ...prev, [key]: next }));
    if (user) {
      try {
        await updateNotificationPreferences({ [key]: next });
      } catch {
        setNotifPrefs((prev) => ({ ...prev, [key]: !next }));
        toast.error("Could not update notification preference.");
      }
    }
  };

  const toggleInterest = (item: string) => {
    setInterests((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item],
    );
  };

  const saveInterests = async (nextInterests: string[]) => {
    if (!user) return;
    setSavingInterests(true);
    try {
      await updateProfile({ interests: nextInterests });
      setInterests(nextInterests);
      toast.success("Interests updated.");
    } catch {
      toast.error("Could not update interests.");
    } finally {
      setSavingInterests(false);
    }
  };

  const saveMatchPrefs = async () => {
    if (!user) return;
    setSavingPrefs(true);
    try {
      await updateProfile({ preferredMatchGender, preferredMatchAgeRange });
      toast.success("Premium match preferences saved.");
    } catch (err) {
      toast.error(
        err instanceof ApiRequestError ? err.message : "Could not save match preferences.",
      );
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleUnblock = async (userId: string) => {
    try {
      await apiRequest("/api/friends/unblock", {
        method: "POST",
        body: JSON.stringify({ userId }),
      });
      setBlocked((prev) => prev.filter((u) => u.id !== userId));
      toast.success("User unblocked.");
    } catch {
      toast.error("Could not unblock user.");
    }
  };

  const submitAgeSupport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supportReason.trim()) return;
    if (requestedAgeGroup === "adult" && !adultAgeCorrectionConsent) {
      toast.error("Please confirm that you are 18 years of age or older.");
      return;
    }
    setSubmittingSupport(true);
    try {
      await apiRequest("/api/age/support-request", {
        method: "POST",
        body: JSON.stringify({
          requestedAgeGroup,
          reason: supportReason,
          adultSelfDeclaration: requestedAgeGroup === "adult" && adultAgeCorrectionConsent,
        }),
      });
      toast.success("Age correction support request submitted to moderators.");
      setSupportReason("");
      setAdultAgeCorrectionConsent(false);
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not submit request.");
    } finally {
      setSubmittingSupport(false);
    }
  };

  return (
    <AppShell title="Privacy & safety">
      <div className="mx-auto max-w-2xl space-y-5">
        <Panel title="Appearance">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium">Theme mode</p>
              <p className="text-xs text-muted-foreground">
                Switch between crisp Light mode and Royal Blue Dark mode.
              </p>
            </div>
            <div className="inline-flex rounded-xl border border-border bg-background p-1">
              <button
                type="button"
                onClick={() => setTheme("light")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  theme === "light"
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Sun className="h-3.5 w-3.5" /> Light
              </button>
              <button
                type="button"
                onClick={() => setTheme("dark")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  theme === "dark"
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Moon className="h-3.5 w-3.5" /> Blue Dark
              </button>
            </div>
          </div>
        </Panel>

        <Panel title="Privacy">
          <ul className="divide-y divide-border">
            {OPTIONS.map((o) => (
              <li
                key={o.key}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 py-3 text-sm"
              >
                <span>{o.label}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={state[o.key] ?? false}
                  aria-label={o.label}
                  onClick={() => void handleToggle(o.key)}
                  className={`relative h-6 w-11 rounded-full transition-colors ${state[o.key] ? "bg-primary" : "bg-muted"}`}
                >
                  <span
                    className={`absolute top-0.5 h-5 w-5 rounded-full bg-foreground transition-all ${state[o.key] ? "left-5" : "left-0.5"}`}
                  />
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">
            Manage your optional gender identity symbol &amp; public visibility anytime on your{" "}
            <Link to="/profile" className="text-primary hover:underline">
              Profile page
            </Link>
            .
          </p>
        </Panel>

        <Panel title="Notification Preferences">
          <div className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">
            <Bell className="h-3.5 w-3.5 text-primary" />
            Choose which real-time alerts appear in your notification bell &amp; center.
          </div>
          <ul className="divide-y divide-border">
            {NOTIFICATION_TOGGLES.map((item) => {
              const checked = notifPrefs[item.key];
              return (
                <li
                  key={item.key}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 py-3 text-sm"
                >
                  <div>
                    <span>{item.label}</span>
                    {item.hint && <p className="text-xs text-muted-foreground">{item.hint}</p>}
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    aria-label={item.label}
                    onClick={() => void handleNotifToggle(item.key)}
                    className={`relative h-6 w-11 rounded-full transition-colors ${
                      checked ? "bg-primary" : "bg-muted"
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 h-5 w-5 rounded-full bg-foreground transition-all ${
                        checked ? "left-5" : "left-0.5"
                      }`}
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        </Panel>

        <Panel title="Your interests (optional)">
          <p className="mb-3 text-xs text-muted-foreground">
            Interests are optional. When selected, we prioritize matching you with people who share
            them. Leave empty to use general eligible discovery.
          </p>
          <div className="flex flex-wrap gap-2">
            {INTERESTS.map((item) => {
              const on = interests.includes(item);
              return (
                <button
                  type="button"
                  key={item}
                  onClick={() => toggleInterest(item)}
                  aria-pressed={on}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors ${on ? "border-primary bg-primary/20 text-foreground" : "border-border text-muted-foreground hover:border-primary/50"}`}
                >
                  {on && <Check className="h-3 w-3" />}
                  {item}
                </button>
              );
            })}
          </div>
          {user && (
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={savingInterests}
                onClick={() => void saveInterests(interests)}
                className="rounded-lg bg-gradient-brand px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
              >
                Save interests
              </button>
              {interests.length > 0 && (
                <button
                  type="button"
                  disabled={savingInterests}
                  onClick={() => void saveInterests([])}
                  className="rounded-lg border border-border px-4 py-2 text-xs text-muted-foreground hover:text-foreground"
                >
                  Clear all
                </button>
              )}
            </div>
          )}
        </Panel>

        {user && (
          <Panel title="Random Loop Premium & Personalized Matching">
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <div>
                <p className="flex items-center gap-1.5 font-medium">
                  <Crown className="h-4 w-4 text-amber-500" />
                  {user.isPremium
                    ? `Active Premium${user.premiumExpiresAt ? ` · expires ${new Date(user.premiumExpiresAt).toLocaleDateString()}` : ""}`
                    : `Free plan · Upgrade for ₹${premiumSettings.priceInr}/month`}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {user.ageGroup === "teen"
                    ? "Teen accounts (13–17) only receive age-appropriate friendship & community matching, never dating or adult matching."
                    : "Your optional interests, languages, and 18+ match preferences personalize eligible connections."}
                </p>
              </div>
              <Link
                to="/premium"
                className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-600 dark:text-amber-300 hover:bg-amber-500/25"
              >
                {user.isPremium ? "Manage Premium" : "View Premium"}
              </Link>
            </div>

            {user.ageGroup === "adult" && (
              <div className="mt-4 border-t border-border pt-4">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Sparkles className="h-3.5 w-3.5 text-primary" />
                  Default Random Chat &amp; Video Match Preferences (18+ Premium)
                </p>
                {user.isPremium && !user.isGuest ? (
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <label className="block text-xs text-muted-foreground">
                      Preferred partner category
                      <select
                        value={preferredMatchGender}
                        onChange={(e) =>
                          setPreferredMatchGender(e.target.value as PreferredMatchGender)
                        }
                        className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs text-foreground"
                      >
                        {PREFERRED_MATCH_GENDER_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-xs text-muted-foreground">
                      Preferred partner age (18+)
                      <select
                        value={preferredMatchAgeRange}
                        onChange={(e) =>
                          setPreferredMatchAgeRange(e.target.value as PreferredAdultAgeRange)
                        }
                        className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs text-foreground"
                      >
                        {PREFERRED_ADULT_AGE_RANGES.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="sm:col-span-2">
                      <button
                        type="button"
                        disabled={savingPrefs}
                        onClick={() => void saveMatchPrefs()}
                        className="rounded-lg bg-gradient-brand px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
                      >
                        {savingPrefs ? "Saving…" : "Save match preferences"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    Upgrade to a registered Premium account to filter Random Text Chat and Random
                    Video Chat partners by category and 18+ age range.
                  </p>
                )}
              </div>
            )}
          </Panel>
        )}

        {user && (
          <Panel title="Age declaration & account support">
            <p className="text-sm text-muted-foreground">
              Recorded age category:{" "}
              <span className="font-semibold text-foreground">
                {user.ageGroup === "teen" ? "Teen (13–17)" : "Adult (18+)"}
              </span>
              . This is based on your declaration unless independently verified by an approved
              provider. If your age entry was incorrect, submit a review request below.
            </p>
            <form onSubmit={(e) => void submitAgeSupport(e)} className="mt-4 space-y-3 text-sm">
              <label className="block">
                Requested age space
                <select
                  value={requestedAgeGroup}
                  onChange={(e) => {
                    setRequestedAgeGroup(e.target.value as AgeGroup);
                    setAdultAgeCorrectionConsent(false);
                  }}
                  className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="teen">Teen (13–17)</option>
                  <option value="adult">Adult (18+)</option>
                </select>
              </label>
              {requestedAgeGroup === "adult" && (
                <div className="rounded-xl border border-primary/30 bg-primary/5 p-3">
                  <label className="flex cursor-pointer items-start gap-2.5 text-sm text-foreground">
                    <input
                      type="checkbox"
                      required
                      checked={adultAgeCorrectionConsent}
                      onChange={(e) => setAdultAgeCorrectionConsent(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-primary"
                    />
                    <span className="font-medium">
                      I confirm that I am 18 years of age or older.
                    </span>
                  </label>
                  <p className="mt-2 text-xs leading-5 text-muted-foreground">
                    This records a self-declaration timestamp and version. It is not independent age
                    verification.
                  </p>
                </div>
              )}
              <label className="block">
                Explanation
                <textarea
                  required
                  minLength={3}
                  maxLength={500}
                  rows={2}
                  value={supportReason}
                  onChange={(e) => setSupportReason(e.target.value)}
                  placeholder="Explain the date of birth entry mistake for support review…"
                  className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                />
              </label>
              <button
                type="submit"
                disabled={
                  submittingSupport ||
                  supportReason.trim().length < 3 ||
                  (requestedAgeGroup === "adult" && !adultAgeCorrectionConsent)
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-brand px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
              >
                <LifeBuoy className="h-3.5 w-3.5" /> Request age review
              </button>
            </form>
          </Panel>
        )}

        <Panel title="Safety">
          <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
            <li>Teens (13–17) and adults (18+) are kept in completely separate spaces.</li>
            <li>Random Video Chat is strictly 18+ only and never accessible to minors.</li>
            <li>Never share your address, school, phone number or passwords.</li>
            <li>Use Block and Report in any chat or call — moderators review every report.</li>
          </ul>
        </Panel>

        <Panel title="Blocked users">
          {blocked.length === 0 ? (
            <p className="text-sm text-muted-foreground">You haven&apos;t blocked anyone.</p>
          ) : (
            <ul className="divide-y divide-border text-sm">
              {blocked.map((b) => (
                <li key={b.id} className="flex items-center justify-between py-2.5">
                  <span>{b.username}</span>
                  <button
                    type="button"
                    onClick={() => void handleUnblock(b.id)}
                    className="rounded-lg border border-border px-3 py-1 text-xs hover:bg-accent"
                  >
                    Unblock
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </AppShell>
  );
}
