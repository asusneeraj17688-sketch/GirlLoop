import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Ban,
  Crown,
  Filter,
  Flag,
  Loader2,
  Lock,
  Palette,
  Send,
  Shuffle,
  SkipForward,
  Sparkles,
  UserPlus,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell, PrototypeNote } from "@/components/gl/AppShell";
import { useAuth } from "@/context/AuthContext";
import { ApiRequestError, apiRequest, getMemoryBearerToken } from "@/lib/api-client";
import {
  CHAT_THEMES,
  formatGenderLabel,
  PREFERRED_ADULT_AGE_RANGES,
  PREFERRED_MATCH_GENDER_OPTIONS,
} from "@/lib/demo-data";
import { pageHead } from "@/lib/seo";
import type {
  ChatTheme,
  PreferredAdultAgeRange,
  PreferredMatchGender,
  RandomChatMessage,
  RandomChatSession,
  RandomChatSkipResult,
} from "@/lib/types";

export const Route = createFileRoute("/chat")({
  head: () => pageHead("Random chat", "Get matched with someone new in your age group."),
  component: Chat,
});

type Status = "idle" | "searching" | "connected" | "ended";

function Chat() {
  const { user, premiumSettings, websiteConfig, updateProfile, subscribeRealtime } = useAuth();
  const chatExp = websiteConfig.chatExperience;
  const [status, setStatus] = useState<Status>("idle");
  const [session, setSession] = useState<RandomChatSession | null>(null);
  const [messages, setMessages] = useState<RandomChatMessage[]>([]);
  const [systemNote, setSystemNote] = useState<string | null>(null);
  const [skipBanner, setSkipBanner] = useState<string | null>(null);
  const [promoOpen, setPromoOpen] = useState(false);
  const skipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [text, setText] = useState("");
  const [showThemes, setShowThemes] = useState(false);

  const [preferredGender, setPreferredGender] = useState<PreferredMatchGender>(
    user?.preferredMatchGender ?? "any",
  );
  const [preferredAgeRange, setPreferredAgeRange] = useState<PreferredAdultAgeRange>(
    user?.preferredMatchAgeRange ?? "any",
  );

  const endRef = useRef<HTMLDivElement>(null);
  const sessionRef = useRef<RandomChatSession | null>(null);
  const statusRef = useRef<Status>("idle");
  sessionRef.current = session;
  statusRef.current = status;

  const mine = useMemo(() => user?.interests ?? [], [user?.interests]);
  const isAdult = user?.ageGroup === "adult";
  const isRegistered = Boolean(user && !user.isGuest);
  const canUsePremiumFilters = Boolean(isAdult && isRegistered && user?.isPremium);

  const canUseChatThemes = Boolean(user?.isPremium && premiumSettings.features.exclusiveChatThemes);
  const activeChatTheme =
    CHAT_THEMES.find((t) => t.id === (canUseChatThemes && user ? user.chatTheme : "default")) ??
    CHAT_THEMES[0]!;

  useEffect(() => {
    if (user?.preferredMatchGender) setPreferredGender(user.preferredMatchGender);
    if (user?.preferredMatchAgeRange) setPreferredAgeRange(user.preferredMatchAgeRange);
  }, [user?.preferredMatchGender, user?.preferredMatchAgeRange]);

  const selectTheme = async (themeId: ChatTheme) => {
    try {
      await updateProfile({ chatTheme: themeId });
      toast.success("Chat theme updated.");
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not update theme.");
    }
  };

  // Check if an active chat session already exists on load
  useEffect(() => {
    if (!user) return;
    void apiRequest<{ session: RandomChatSession | null }>("/api/random-chat/active")
      .then((res) => {
        if (res.session) {
          setSession(res.session);
          setMessages(res.session.messages ?? []);
          setStatus("connected");
          setSystemNote(
            `Connected with ${res.session.peer?.username ?? "Member"}${
              res.session.peer?.gender ? ` (${formatGenderLabel(res.session.peer.gender)})` : ""
            }.`,
          );
        }
      })
      .catch(() => {});
  }, [user?.id]);

  // Listen to real-time queue match, messages, and end events
  useEffect(() => {
    return subscribeRealtime((ev) => {
      if (ev.type === "random-chat:matched") {
        setSession(ev.session);
        setMessages(ev.session.messages ?? []);
        setStatus("connected");
        setSystemNote(
          `Connected with ${ev.session.peer?.username ?? "Member"}${
            ev.session.peer?.gender ? ` (${formatGenderLabel(ev.session.peer.gender)})` : ""
          } in your verified age space.`,
        );
      } else if (ev.type === "random-chat:message") {
        if (sessionRef.current?.id === ev.message.sessionId) {
          setMessages((prev) =>
            prev.some((m) => m.id === ev.message.id) ? prev : [...prev, ev.message],
          );
        }
      } else if (ev.type === "random-chat:ended") {
        if (sessionRef.current?.id === ev.sessionId) {
          setStatus("ended");
          setSystemNote(
            ev.reason === "next_skipped"
              ? "Partner moved to the next chat."
              : "Partner disconnected.",
          );
        }
      }
    });
  }, [subscribeRealtime]);

  // Heartbeat while searching in queue
  useEffect(() => {
    if (status !== "searching") return undefined;
    const timer = setInterval(() => {
      void apiRequest<{ waiting: boolean; session: RandomChatSession | null }>(
        "/api/random-chat/queue-heartbeat",
        { method: "POST" },
      )
        .then((res) => {
          if (res.session) {
            setSession(res.session);
            setMessages(res.session.messages ?? []);
            setStatus("connected");
          }
        })
        .catch(() => {});
    }, 5000);
    return () => clearInterval(timer);
  }, [status]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, systemNote]);

  // Cleanup queue or session on leave
  useEffect(() => {
    const leaveQueueOrSession = () => {
      const bearer = getMemoryBearerToken();
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "X-Requested-With": "GirlLoop",
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      };
      if (statusRef.current === "searching") {
        void fetch("/api/random-chat/leave", {
          method: "POST",
          headers,
          keepalive: true,
          credentials: "include",
        }).catch(() => {});
      }
    };
    window.addEventListener("beforeunload", leaveQueueOrSession);
    return () => {
      window.removeEventListener("beforeunload", leaveQueueOrSession);
      leaveQueueOrSession();
    };
  }, []);

  const buildFilterPayload = useCallback(() => {
    if (!canUsePremiumFilters) return {};
    return { preferredGender, preferredAgeRange };
  }, [canUsePremiumFilters, preferredGender, preferredAgeRange]);

  const start = async () => {
    setMessages([]);
    setSystemNote(null);
    setSession(null);
    setStatus("searching");
    try {
      const res = await apiRequest<{
        status: "searching" | "matched";
        session: RandomChatSession | null;
      }>("/api/random-chat/join", {
        method: "POST",
        body: JSON.stringify(buildFilterPayload()),
      });
      if (res.status === "matched" && res.session) {
        setSession(res.session);
        setMessages(res.session.messages ?? []);
        setStatus("connected");
        setSystemNote(
          `${chatExp.welcomeMessage} Connected with ${res.session.peer?.username ?? "Member"}${
            res.session.peer?.gender ? ` (${formatGenderLabel(res.session.peer.gender)})` : ""
          }.`,
        );
      }
    } catch (err) {
      setStatus("idle");
      toast.error(
        err instanceof ApiRequestError
          ? err.message
          : chatExp.errorMessage || "Could not join chat queue.",
      );
    }
  };

  const nextChat = async () => {
    const currentId = sessionRef.current?.id;
    setMessages([]);
    setSystemNote(null);
    setSession(null);
    setStatus("searching");
    try {
      const res = await apiRequest<RandomChatSkipResult>("/api/random-chat/next", {
        method: "POST",
        body: JSON.stringify({
          sessionId: currentId,
          countSkip: true,
          ...buildFilterPayload(),
        }),
      });
      if (skipTimerRef.current) {
        clearTimeout(skipTimerRef.current);
        skipTimerRef.current = null;
      }
      if (res.skipMessage) {
        setSkipBanner(res.skipMessage);
        skipTimerRef.current = setTimeout(
          () => {
            setSkipBanner(null);
          },
          Math.max(1200, res.skipDurationMs || 3200),
        );
      }
      if (res.showPremiumPromo) {
        setPromoOpen(true);
      }
      if (res.status === "matched" && res.session) {
        setSession(res.session);
        setMessages(res.session.messages ?? []);
        setStatus("connected");
        setSystemNote(
          `Connected with ${res.session.peer?.username ?? "Member"}${
            res.session.peer?.gender ? ` (${formatGenderLabel(res.session.peer.gender)})` : ""
          }.`,
        );
      }
    } catch (err) {
      setStatus("idle");
      toast.error(
        err instanceof ApiRequestError
          ? err.message
          : chatExp.errorMessage || "Could not find next partner.",
      );
    }
  };

  const disconnect = async () => {
    if (status === "searching") {
      await apiRequest("/api/random-chat/leave", { method: "POST" }).catch(() => {});
      setStatus("idle");
      return;
    }
    if (session) {
      await apiRequest(`/api/random-chat/${encodeURIComponent(session.id)}/end`, {
        method: "POST",
        body: JSON.stringify({ reason: "hangup" }),
      }).catch(() => {});
    }
    setStatus("ended");
    setSystemNote("You disconnected.");
  };

  const send = async () => {
    const t = text.trim();
    if (!t || status !== "connected" || !session) return;
    setText("");
    try {
      const res = await apiRequest<{ message: RandomChatMessage }>(
        `/api/random-chat/${encodeURIComponent(session.id)}/message`,
        {
          method: "POST",
          body: JSON.stringify({ body: t }),
        },
      );
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message],
      );
    } catch (err) {
      setText(t);
      toast.error(err instanceof ApiRequestError ? err.message : "Message could not be sent.");
    }
  };

  const addPeerFriend = async () => {
    if (!session?.peer) return;
    try {
      await apiRequest("/api/friends/request", {
        method: "POST",
        body: JSON.stringify({ target: session.peer.id }),
      });
      toast.success(`Friend request sent to ${session.peer.username}.`);
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not send friend request.");
    }
  };

  const blockPeer = async () => {
    if (!session?.peer) return;
    await apiRequest("/api/friends/block", {
      method: "POST",
      body: JSON.stringify({ userId: session.peer.id }),
    }).catch(() => {});
    toast.success(`Blocked ${session.peer.username}.`);
    await disconnect();
  };

  const reportPeer = async () => {
    if (!session?.peer) return;
    await apiRequest("/api/reports/call", {
      method: "POST",
      body: JSON.stringify({
        source: "friend_call",
        reportedUserId: session.peer.id,
        callId: session.id,
        reason: "Abusive or inappropriate text chat behavior",
      }),
    }).catch(() => {});
    toast.success("Report sent to moderation.");
    await disconnect();
  };

  const statusLabel = {
    idle: "Not connected",
    searching: "Looking for someone…",
    connected: session?.peer ? `Chatting with ${session.peer.username}` : "Connected",
    ended: "Chat ended",
  }[status];
  const dot = {
    idle: "bg-muted-foreground",
    searching: "bg-chart-4 animate-pulse",
    connected: "bg-success",
    ended: "bg-destructive",
  }[status];

  return (
    <AppShell
      title="Random chat"
      actions={
        <span className="flex items-center gap-2 text-sm text-muted-foreground">
          <span className={`h-2 w-2 rounded-full ${dot}`} />
          {statusLabel}
        </span>
      }
    >
      <div
        className={`mx-auto flex h-[calc(100vh-11rem)] max-w-3xl flex-col rounded-2xl border transition-colors md:h-[calc(100vh-8rem)] ${activeChatTheme.surfaceClass}`}
      >
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border px-4 py-3">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            {user?.isPremium && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 text-[11px] font-semibold text-amber-400">
                <Crown className="h-3 w-3" /> Priority queue
              </span>
            )}
            {mine.length > 0 ? (
              mine.map((i) => (
                <span key={i} className="rounded-full bg-accent px-2.5 py-0.5 text-xs">
                  {i}
                </span>
              ))
            ) : (
              <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs text-muted-foreground">
                General eligible matching (no interests required)
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            <IconBtn label="Chat themes" icon={Palette} onClick={() => setShowThemes((v) => !v)} />
            {status === "connected" && session?.peer && (
              <>
                <IconBtn label="Add friend" icon={UserPlus} onClick={() => void addPeerFriend()} />
                <IconBtn label="Block" icon={Ban} onClick={() => void blockPeer()} />
                <IconBtn label="Report" icon={Flag} onClick={() => void reportPeer()} />
              </>
            )}
          </div>
        </div>

        {/* Premium 18+ Gender & Age Matching Preferences */}
        {isAdult && (
          <div className="border-b border-border bg-background/50 px-4 py-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-primary">
                <Filter className="h-3.5 w-3.5" />
                Premium Match Preferences (18+)
              </span>
              {!isRegistered ? (
                <Link
                  to="/auth"
                  search={{ mode: "signup" }}
                  className="font-semibold text-primary hover:underline"
                >
                  Log in / Sign up for Premium filters →
                </Link>
              ) : !user?.isPremium ? (
                <Link to="/premium" className="font-semibold text-amber-400 hover:underline">
                  Unlock with Premium (₹{premiumSettings.priceInr}/mo) →
                </Link>
              ) : null}
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <label className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card/70 px-2.5 py-1.5">
                <span className="text-muted-foreground">I want to match:</span>
                <select
                  aria-label="Preferred match category"
                  disabled={!canUsePremiumFilters}
                  value={preferredGender}
                  onChange={(e) => setPreferredGender(e.target.value as PreferredMatchGender)}
                  className="bg-transparent font-medium outline-none disabled:opacity-50"
                >
                  {PREFERRED_MATCH_GENDER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card/70 px-2.5 py-1.5">
                <span className="text-muted-foreground">Preferred age:</span>
                <select
                  aria-label="Preferred adult age range"
                  disabled={!canUsePremiumFilters}
                  value={preferredAgeRange}
                  onChange={(e) => setPreferredAgeRange(e.target.value as PreferredAdultAgeRange)}
                  className="bg-transparent font-medium outline-none disabled:opacity-50"
                >
                  {PREFERRED_ADULT_AGE_RANGES.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        )}

        {showThemes && (
          <div className="border-b border-border bg-background/60 px-4 py-2.5 text-xs">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="font-semibold text-amber-400">Chat Appearance</span>
              {!canUseChatThemes && (
                <Link to="/premium" className="text-[11px] text-amber-400 hover:underline">
                  Unlock Exclusive Themes · ₹{premiumSettings.priceInr}/mo →
                </Link>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {CHAT_THEMES.map((theme) => {
                const locked = theme.premiumOnly && !canUseChatThemes;
                const active = activeChatTheme.id === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    disabled={locked}
                    onClick={() => void selectTheme(theme.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium ${
                      active
                        ? "border-amber-400 bg-amber-400/15 text-foreground"
                        : "border-border text-muted-foreground hover:bg-accent"
                    } disabled:opacity-50`}
                  >
                    <span className={`h-2.5 w-2.5 rounded-full ${theme.accentClass}`} />
                    {theme.label}
                    {locked && <Lock className="h-3 w-3 text-amber-400" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4">
          {skipBanner && (
            <div className="mb-3 animate-in fade-in slide-in-from-top-2 rounded-xl border border-primary/35 bg-primary/10 px-4 py-2.5 text-center text-xs font-medium text-primary">
              <Sparkles className="mr-1.5 inline h-3.5 w-3.5" />
              {skipBanner}
            </div>
          )}

          {promoOpen && (
            <div className="mb-4 rounded-2xl border border-amber-400/40 bg-gradient-to-br from-amber-500/15 via-card to-primary/10 p-4 shadow-lg">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-amber-400/20 text-amber-400">
                    <Crown className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="font-display text-sm font-bold text-foreground">
                      {chatExp.promoTitle}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {chatExp.promoBody}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Link
                        to="/premium"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-brand px-3.5 py-1.5 text-xs font-semibold text-primary-foreground shadow-glow"
                      >
                        <Crown className="h-3.5 w-3.5" />
                        {chatExp.promoCtaLabel ||
                          `Explore Premium — ₹${premiumSettings.priceInr}/mo`}
                      </Link>
                      <button
                        type="button"
                        onClick={() => setPromoOpen(false)}
                        className="rounded-lg border border-border px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground"
                      >
                        Close
                      </button>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close promotion"
                  onClick={() => setPromoOpen(false)}
                  className="rounded-lg p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {status === "idle" && (
            <div className="grid h-full place-items-center text-center">
              <div>
                <div className="mx-auto mb-5 grid h-20 w-20 place-items-center rounded-full bg-gradient-brand shadow-glow">
                  <Shuffle className="h-8 w-8 text-primary-foreground" />
                </div>
                <h2 className="font-display text-2xl font-semibold">Meet someone new</h2>
                <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
                  {chatExp.emptyStateMessage ||
                    "Real-time text chat matched safely inside your verified age space."}
                </p>
                <button
                  onClick={() => void start()}
                  className="mt-6 rounded-full bg-gradient-brand px-8 py-3 font-semibold text-primary-foreground shadow-glow"
                >
                  Start
                </button>
              </div>
            </div>
          )}
          {status === "searching" && (
            <div className="grid h-full place-items-center text-center text-muted-foreground">
              <div>
                <Loader2 className="mx-auto mb-3 h-8 w-8 animate-spin text-primary" />
                <p>
                  {mine.length > 0
                    ? `${chatExp.matchingMessage || "Looking for an eligible match"} (${mine.join(", ")})…`
                    : chatExp.loadingMessage ||
                      "Looking for an eligible partner in your age space…"}
                </p>
                <button
                  type="button"
                  onClick={() => void disconnect()}
                  className="mt-4 rounded-lg border border-border px-4 py-1.5 text-xs hover:bg-accent"
                >
                  Cancel search
                </button>
              </div>
            </div>
          )}
          {(status === "connected" || status === "ended") && (
            <div className="space-y-2.5">
              {systemNote && (
                <p className="py-2 text-center text-xs text-muted-foreground">{systemNote}</p>
              )}
              {messages.map((m) => {
                const isMine = m.senderId === user?.id;
                return (
                  <div key={m.id} className={`flex ${isMine ? "justify-end" : "justify-start"}`}>
                    <p
                      className={`max-w-[75%] rounded-2xl px-4 py-2 text-sm ${
                        isMine
                          ? `rounded-br-md ${activeChatTheme.bubbleClass}`
                          : "rounded-bl-md border border-border bg-card text-foreground"
                      }`}
                    >
                      {m.body}
                    </p>
                  </div>
                );
              })}
              <div ref={endRef} />
            </div>
          )}
        </div>

        <div className="space-y-3 border-t border-border p-3">
          {status === "connected" && (
            <PrototypeNote>
              Random chat stays text-only for safety; add friends to unlock private audio &amp;
              video calling.
            </PrototypeNote>
          )}
          <div className="flex gap-2">
            {status === "connected" ? (
              <button
                onClick={() => void disconnect()}
                className="flex items-center gap-1.5 rounded-xl border border-border px-3 text-sm hover:bg-destructive/20"
              >
                <X className="h-4 w-4" />
                <span className="hidden sm:inline">Disconnect</span>
              </button>
            ) : null}
            {(status === "connected" || status === "ended") && (
              <button
                onClick={() => void nextChat()}
                className="flex items-center gap-1.5 rounded-xl border border-border px-3 text-sm hover:bg-accent"
              >
                <SkipForward className="h-4 w-4" />
                <span className="hidden sm:inline">Next</span>
              </button>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
              className="flex flex-1 gap-2"
            >
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                disabled={status !== "connected"}
                maxLength={500}
                placeholder={
                  status === "connected" ? "Type a message…" : "Connect to start chatting"
                }
                className="min-w-0 flex-1 rounded-xl border border-input bg-background px-4 py-2.5 text-sm outline-hidden focus:border-primary disabled:opacity-50"
              />
              <button
                disabled={status !== "connected" || !text.trim()}
                aria-label="Send"
                className="grid w-11 place-items-center rounded-xl bg-gradient-brand text-primary-foreground disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

function IconBtn({
  label,
  icon: Icon,
  onClick,
}: {
  label: string;
  icon: typeof Send;
  onClick?: () => void;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className="rounded-lg p-2 text-muted-foreground hover:bg-accent hover:text-foreground"
    >
      <Icon className="h-4 w-4" />
    </button>
  );
}
