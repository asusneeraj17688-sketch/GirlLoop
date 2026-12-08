import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Ban,
  Crown,
  CheckCheck,
  Flag,
  History,
  Lock,
  MessageCircle,
  Palette,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Send,
  ShieldAlert,
  Video,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell, EmptyState } from "@/components/gl/AppShell";
import { useAuth } from "@/context/AuthContext";
import { useCall } from "@/context/CallContext";
import { ApiRequestError, apiRequest } from "@/lib/api-client";
import { CHAT_THEMES, formatProfileIdentityBadge } from "@/lib/demo-data";
import type { CallSession, ChatTheme, DirectMessage, PublicUserSummary } from "@/lib/types";
import { pageHead } from "@/lib/seo";

function formatLastSeen(iso: string | null | undefined, online: boolean): string {
  if (online) return "Online";
  if (!iso) return "Offline";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Offline";
  return `Last seen ${d.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })}`;
}

export const Route = createFileRoute("/messages")({
  validateSearch: (s: Record<string, unknown>): { friendId?: string } =>
    typeof s["friendId"] === "string" ? { friendId: s["friendId"] } : {},
  head: () =>
    pageHead("Messages", "Direct messages and private audio/video calls with accepted friends."),
  component: Messages,
});

function formatCallDuration(secs: number): string {
  if (!secs) return "";
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function Messages() {
  const { friendId: initialFriendId } = Route.useSearch();
  const { user, callingSettings, premiumSettings, updateProfile, subscribeRealtime } = useAuth();
  const { startCall, activeCall, micPermission, cameraPermission } = useCall();

  const [friends, setFriends] = useState<PublicUserSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(initialFriendId ?? null);
  const [search, setSearch] = useState("");
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [callHistory, setCallHistory] = useState<CallSession[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [showThemes, setShowThemes] = useState(false);
  const [draft, setDraft] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("Inappropriate behavior");
  const [reportDetails, setReportDetails] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  const loadFriends = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiRequest<{ friends: PublicUserSummary[] }>("/api/friends");
      setFriends(res.friends);
      setSelectedId((prev) => {
        if (prev && res.friends.some((f) => f.id === prev)) return prev;
        if (initialFriendId && res.friends.some((f) => f.id === initialFriendId)) {
          return initialFriendId;
        }
        return res.friends[0]?.id ?? null;
      });
    } catch {
      // ignore
    }
  }, [initialFriendId, user]);

  useEffect(() => {
    void loadFriends();
  }, [loadFriends]);

  const loadConversation = useCallback(async () => {
    if (!user || !selectedId) {
      setMessages([]);
      setCallHistory([]);
      return;
    }
    try {
      const [msgRes, callRes] = await Promise.all([
        apiRequest<{ messages: DirectMessage[] }>(
          `/api/messages/${encodeURIComponent(selectedId)}`,
        ),
        apiRequest<{ calls: CallSession[] }>(
          `/api/calls/history?friendId=${encodeURIComponent(selectedId)}`,
        ),
      ]);
      setMessages(msgRes.messages);
      setCallHistory(callRes.calls);
      if (document.visibilityState === "visible") {
        void apiRequest(`/api/messages/${encodeURIComponent(selectedId)}/read`, {
          method: "POST",
        }).catch(() => {});
      }
    } catch {
      // ignore
    }
  }, [selectedId, user]);

  useEffect(() => {
    void loadConversation();
    const poll = window.setInterval(() => void loadConversation(), 5000);
    return () => window.clearInterval(poll);
  }, [loadConversation]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  useEffect(() => {
    if (!user) return;
    return subscribeRealtime((event) => {
      if (event.type === "friend:update") {
        void loadFriends();
      }
      if (event.type === "presence:friend") {
        setFriends((prev) =>
          prev.map((f) =>
            f.id === event.userId
              ? { ...f, online: event.online, lastActiveAt: event.lastActiveAt }
              : f,
          ),
        );
      }
      if (event.type === "dm:new") {
        const m = event.message;
        if (
          selectedId &&
          ((m.senderId === user.id && m.recipientId === selectedId) ||
            (m.senderId === selectedId && m.recipientId === user.id))
        ) {
          setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
        }
      }
      if (event.type === "call:state") {
        const c = event.call;
        if (
          selectedId &&
          (c.callerId === selectedId || c.calleeId === selectedId) &&
          ["ended", "missed", "declined", "busy", "failed"].includes(c.status)
        ) {
          void apiRequest<{ calls: CallSession[] }>(
            `/api/calls/history?friendId=${encodeURIComponent(selectedId)}`,
          )
            .then((res) => setCallHistory(res.calls))
            .catch(() => {});
        }
      }
    });
  }, [loadFriends, selectedId, subscribeRealtime, user]);

  const filteredFriends = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return friends;
    return friends.filter((f) => f.username.toLowerCase().includes(q));
  }, [friends, search]);

  const activeFriend = useMemo(
    () => friends.find((f) => f.id === selectedId) ?? null,
    [friends, selectedId],
  );

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !draft.trim()) return;
    try {
      const res = await apiRequest<{ message: DirectMessage }>(
        `/api/messages/${encodeURIComponent(selectedId)}`,
        {
          method: "POST",
          body: JSON.stringify({ body: draft.trim() }),
        },
      );
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message],
      );
      setDraft("");
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Failed to send message.");
    }
  };

  const handleUnsend = async (messageId: string) => {
    if (!selectedId) return;
    try {
      const res = await apiRequest<{ message: DirectMessage }>(
        `/api/messages/${encodeURIComponent(selectedId)}/${encodeURIComponent(messageId)}`,
        { method: "DELETE" },
      );
      setMessages((prev) => prev.map((m) => (m.id === messageId ? res.message : m)));
      toast.success("Message unsent.");
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not unsend message.");
    }
  };

  const handleBlock = async () => {
    if (!activeFriend) return;
    await apiRequest("/api/friends/block", {
      method: "POST",
      body: JSON.stringify({ userId: activeFriend.id }),
    }).catch(() => {});
    toast.success(`Blocked ${activeFriend.username}.`);
    setSelectedId(null);
    await loadFriends();
  };

  const handleReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFriend) return;
    try {
      await apiRequest("/api/reports/call", {
        method: "POST",
        body: JSON.stringify({
          reportedUserId: activeFriend.id,
          reason: reportReason,
          details: reportDetails,
        }),
      });
      toast.success("Report submitted to moderators.");
      setReportOpen(false);
      setReportDetails("");
    } catch {
      toast.error("Could not submit report.");
    }
  };

  if (!user) {
    return (
      <AppShell title="Messages">
        <div className="mx-auto max-w-2xl">
          <EmptyState
            icon={MessageCircle}
            title="Sign in for Direct Messages"
            text="Only accepted friends can message and call each other."
          >
            <Link
              to="/auth"
              className="rounded-lg bg-gradient-brand px-5 py-2 text-sm font-medium text-primary-foreground"
            >
              Log in / Sign up
            </Link>
          </EmptyState>
        </div>
      </AppShell>
    );
  }

  const audioAllowed =
    Boolean(activeFriend) &&
    callingSettings.audioCallingEnabled &&
    !user.callRestricted &&
    !activeFriend?.callRestricted;
  const videoAllowed =
    Boolean(activeFriend) &&
    callingSettings.videoCallingEnabled &&
    !user.callRestricted &&
    !activeFriend?.callRestricted;

  const canUseChatThemes = Boolean(user.isPremium && premiumSettings.features.exclusiveChatThemes);
  const activeChatTheme =
    CHAT_THEMES.find((t) => t.id === (canUseChatThemes ? user.chatTheme : "default")) ??
    CHAT_THEMES[0]!;

  const selectTheme = async (themeId: ChatTheme) => {
    try {
      await updateProfile({ chatTheme: themeId });
      toast.success("Chat theme updated.");
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not change theme.");
    }
  };

  return (
    <AppShell title="Messages">
      <div className="mx-auto grid max-w-5xl gap-4 md:grid-cols-[280px_minmax(0,1fr)]">
        <div className="rounded-2xl border border-border bg-card p-3">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search conversations"
            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-hidden focus:border-primary"
          />
          {filteredFriends.length === 0 ? (
            <p className="px-2 py-8 text-center text-sm text-muted-foreground">
              {friends.length === 0 ? "No accepted friends yet" : "No matching conversations"}
            </p>
          ) : (
            <ul className="mt-3 space-y-1">
              {filteredFriends.map((f) => (
                <li key={f.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(f.id)}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm transition-colors ${
                      selectedId === f.id ? "bg-accent text-foreground" : "hover:bg-accent/50"
                    }`}
                  >
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gradient-brand text-xs font-semibold text-primary-foreground">
                      {f.username.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 truncate font-medium">
                        <span className="truncate">{f.username}</span>
                        {(() => {
                          const badge = formatProfileIdentityBadge(
                            f.profileIdentity,
                            f.profileIdentityCustom,
                            f.showIdentityOnProfile,
                          );
                          return badge ? (
                            <span
                              title={badge.label}
                              className="inline-flex shrink-0 items-center rounded border border-border bg-accent px-1 py-0.5 text-[10px] text-muted-foreground"
                            >
                              {badge.symbol}
                            </span>
                          ) : null;
                        })()}
                        {f.isPremium && <Crown className="h-3 w-3 shrink-0 text-amber-400" />}
                      </span>
                      <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            f.online ? "bg-emerald-500" : "bg-muted-foreground/50"
                          }`}
                        />
                        {formatLastSeen(f.lastActiveAt, f.online)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {!activeFriend ? (
          <EmptyState
            icon={MessageCircle}
            title="Direct messages"
            text="Once you add friends, you can message and start audio or video calls privately here."
          />
        ) : (
          <div
            className={`flex h-[calc(100dvh-12rem)] min-h-[24rem] flex-col rounded-2xl border transition-colors md:h-[calc(100dvh-9rem)] ${activeChatTheme.surfaceClass}`}
          >
            {/* DM Header with Separate Audio & Video Call Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-gradient-brand text-sm font-semibold text-primary-foreground">
                  {activeFriend.username.slice(0, 1).toUpperCase()}
                </span>
                <div>
                  <p className="flex flex-wrap items-center gap-1.5 font-display text-sm font-semibold">
                    <span>{activeFriend.username}</span>
                    {(() => {
                      const badge = formatProfileIdentityBadge(
                        activeFriend.profileIdentity,
                        activeFriend.profileIdentityCustom,
                        activeFriend.showIdentityOnProfile,
                      );
                      return badge ? (
                        <span className="inline-flex items-center rounded border border-border bg-accent px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                          {badge.symbol} {badge.label}
                        </span>
                      ) : null;
                    })()}
                    {activeFriend.isPremium && (
                      <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-400/40 bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                        <Crown className="h-2.5 w-2.5" /> PRO
                      </span>
                    )}
                  </p>
                  <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        activeFriend.online ? "bg-emerald-500" : "bg-muted-foreground/50"
                      }`}
                    />
                    <span>{formatLastSeen(activeFriend.lastActiveAt, activeFriend.online)}</span>
                    <span>
                      · Mic: {micPermission} · Cam: {cameraPermission}
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={!audioAllowed || Boolean(activeCall)}
                  onClick={() => void startCall(activeFriend, "audio")}
                  title={
                    !callingSettings.audioCallingEnabled
                      ? "Audio calling disabled by admin"
                      : "Start audio call"
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-1.5 text-xs font-medium hover:bg-accent disabled:opacity-40"
                >
                  <Phone className="h-3.5 w-3.5 text-primary" />
                  Audio call
                </button>
                <button
                  type="button"
                  disabled={!videoAllowed || Boolean(activeCall)}
                  onClick={() => void startCall(activeFriend, "video")}
                  title={
                    !callingSettings.videoCallingEnabled
                      ? "Video calling disabled by admin"
                      : "Start video call"
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-brand px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-40"
                >
                  <Video className="h-3.5 w-3.5" />
                  Video call
                </button>
                <button
                  type="button"
                  onClick={() => setShowThemes((v) => !v)}
                  title="Chat themes"
                  className={`rounded-lg border border-border p-1.5 text-xs hover:bg-accent ${showThemes ? "bg-accent text-amber-300" : "text-muted-foreground"}`}
                >
                  <Palette className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowHistory((h) => !h)}
                  title="Call history"
                  className={`rounded-lg border border-border p-1.5 text-xs hover:bg-accent ${showHistory ? "bg-accent text-foreground" : "text-muted-foreground"}`}
                >
                  <History className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setReportOpen(true)}
                  title="Report user"
                  className="rounded-lg border border-border p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  <Flag className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleBlock()}
                  title="Block user"
                  className="rounded-lg border border-destructive/40 p-1.5 text-destructive hover:bg-destructive/15"
                >
                  <Ban className="h-4 w-4" />
                </button>
              </div>
            </div>

            {(user.callRestricted || activeFriend.callRestricted) && (
              <div className="flex items-center gap-2 bg-destructive/15 px-4 py-2 text-xs text-destructive">
                <ShieldAlert className="h-4 w-4" />
                <span>Calling is restricted for one of the participants.</span>
              </div>
            )}

            {showThemes && (
              <div className="border-b border-border bg-background/60 px-4 py-3 text-xs">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-amber-300">Exclusive Chat Themes</span>
                  {!canUseChatThemes && (
                    <Link to="/premium" className="text-[11px] text-amber-300 hover:underline">
                      Unlock all themes · ₹{premiumSettings.priceInr}/mo →
                    </Link>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {CHAT_THEMES.map((theme) => {
                    const locked = theme.premiumOnly && !canUseChatThemes;
                    const selected = activeChatTheme.id === theme.id;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        disabled={locked}
                        onClick={() => void selectTheme(theme.id)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-medium transition-colors ${
                          selected
                            ? "border-amber-400 bg-amber-400/15 text-foreground"
                            : "border-border text-muted-foreground hover:bg-accent"
                        } disabled:opacity-50`}
                      >
                        <span className={`h-2.5 w-2.5 rounded-full ${theme.accentClass}`} />
                        {theme.label}
                        {locked && <Lock className="h-3 w-3 text-amber-300" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {showHistory && (
              <div className="max-h-44 overflow-y-auto border-b border-border bg-background/50 px-4 py-3">
                <p className="mb-2 text-xs font-semibold text-muted-foreground">
                  Call history with {activeFriend.username}
                </p>
                {callHistory.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No calls yet.</p>
                ) : (
                  <ul className="space-y-1.5 text-xs">
                    {callHistory.map((c) => {
                      const isOutgoing = c.callerId === user.id;
                      const isMissed = c.status === "missed" || c.status === "declined";
                      const Icon = isMissed
                        ? PhoneMissed
                        : isOutgoing
                          ? PhoneOutgoing
                          : PhoneIncoming;
                      return (
                        <li
                          key={c.id}
                          className="flex items-center justify-between rounded-lg bg-card px-3 py-1.5"
                        >
                          <span className="flex items-center gap-2">
                            <Icon
                              className={`h-3.5 w-3.5 ${isMissed ? "text-destructive" : "text-success"}`}
                            />
                            <span className="capitalize">
                              {isOutgoing ? "Outgoing" : "Incoming"} {c.callType} call
                            </span>
                            <span className="text-muted-foreground">· {c.status}</span>
                            {c.durationSeconds > 0 && (
                              <span className="text-muted-foreground">
                                ({formatCallDuration(c.durationSeconds)})
                              </span>
                            )}
                          </span>
                          <span className="text-muted-foreground">
                            {new Date(c.startedAt).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}

            <div className="flex-1 space-y-2 overflow-y-auto p-4">
              {messages.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  Say hello to {activeFriend.username} or start an audio/video call above.
                </p>
              ) : (
                messages.map((m) => {
                  const mine = m.senderId === user.id;
                  return (
                    <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-2 text-sm sm:max-w-[75%] ${
                          mine
                            ? `rounded-br-md ${activeChatTheme.bubbleClass}`
                            : "rounded-bl-md bg-accent text-foreground"
                        }`}
                      >
                        <p
                          className={
                            m.unsentAt
                              ? "italic text-muted-foreground"
                              : "whitespace-pre-wrap break-words"
                          }
                        >
                          {m.body}
                        </p>
                        {mine &&
                          !m.unsentAt &&
                          Date.now() - new Date(m.createdAt).getTime() <= 15 * 60 * 1000 && (
                            <div className="mt-1 flex items-center justify-end gap-1 text-[10px] opacity-75">
                              <span>
                                {new Date(m.createdAt).toLocaleTimeString([], {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </span>
                              <CheckCheck
                                className={`h-3 w-3 ${m.readAt ? "text-sky-300" : "text-current"}`}
                                aria-label={m.readAt ? "Seen" : "Sent"}
                              />
                              <span>{m.readAt ? "Seen" : "Sent"}</span>
                              <button
                                type="button"
                                onClick={() => void handleUnsend(m.id)}
                                className="ml-1 underline underline-offset-2 hover:opacity-100"
                              >
                                Unsend
                              </button>
                            </div>
                          )}
                        {!mine && (
                          <p className="mt-1 text-right text-[10px] text-muted-foreground">
                            {new Date(m.createdAt).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={endRef} />
            </div>

            <form
              onSubmit={(e) => void sendMessage(e)}
              className="flex gap-2 border-t border-border p-3"
            >
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                maxLength={2000}
                placeholder={`Message ${activeFriend.username}…`}
                className="min-w-0 flex-1 rounded-xl border border-input bg-background px-4 py-2.5 text-sm outline-hidden focus:border-primary"
              />
              <button
                type="submit"
                disabled={!draft.trim()}
                aria-label="Send message"
                className="grid w-11 place-items-center rounded-xl bg-gradient-brand text-primary-foreground disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        )}

        {reportOpen && activeFriend && (
          <div className="fixed inset-0 z-50 grid place-items-center bg-background/80 p-4 backdrop-blur-sm">
            <form
              onSubmit={(e) => void handleReport(e)}
              className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-card p-6"
            >
              <h3 className="font-display text-lg font-semibold">Report {activeFriend.username}</h3>
              <label className="block text-sm">
                Reason
                <select
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                >
                  <option>Inappropriate behavior</option>
                  <option>Harassment or bullying</option>
                  <option>Unsafe content on camera</option>
                  <option>Suspected age misrepresentation</option>
                  <option>Spam or unwanted calls</option>
                </select>
              </label>
              <label className="block text-sm">
                Details (optional)
                <textarea
                  rows={3}
                  value={reportDetails}
                  onChange={(e) => setReportDetails(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                />
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReportOpen(false)}
                  className="rounded-lg border border-border px-4 py-2 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-destructive px-4 py-2 text-sm font-medium text-destructive-foreground"
                >
                  Submit report
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </AppShell>
  );
}
