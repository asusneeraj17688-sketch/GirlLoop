import { useCallback, useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/gl/AppShell";
import { ApiRequestError, apiRequest } from "@/lib/api-client";
import { pageHead } from "@/lib/seo";
import { useAuth } from "@/context/AuthContext";
import type { RandomChatMessage, RandomChatSession, RealtimeEvent } from "@/lib/types";

export const Route = createFileRoute("/chat")({
  head: () =>
    pageHead("Random Text Chat", "Age-assured, safety-gated random text chat on Random Loop."),
  component: RandomTextChatPage,
});

type QueueStatus = "idle" | "searching" | "matched";

type QueueResponse = {
  status?: "searching" | "matched";
  waiting?: boolean;
  queueCount?: number;
  session: RandomChatSession | null;
  chatSkipCount?: number;
  showPremiumPromo?: boolean;
};

function errorMessage(error: unknown): string {
  if (error instanceof ApiRequestError) return error.message;
  return error instanceof Error ? error.message : "Random Chat is temporarily unavailable.";
}

function RandomTextChatPage() {
  const { user, loading, realtimeConnected, subscribeRealtime } = useAuth();
  const [status, setStatus] = useState<QueueStatus>("idle");
  const [session, setSession] = useState<RandomChatSession | null>(null);
  const [messages, setMessages] = useState<RandomChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [safetyLocked, setSafetyLocked] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [queueCount, setQueueCount] = useState(0);
  const [friendRequestBusy, setFriendRequestBusy] = useState(false);
  const [friendRequestSentForSession, setFriendRequestSentForSession] = useState<string | null>(
    null,
  );

  const userId = user?.id;
  const independentlyVerifiedAdult = Boolean(
    user?.ageGroup === "adult" &&
    user.ageVerified &&
    user.ageVerificationSource === "independent_provider" &&
    user.ageVerifiedAt,
  );

  const applySession = useCallback((next: RandomChatSession | null) => {
    setSession(next);
    setMessages(next?.messages ?? []);
    setStatus(next?.status === "connected" ? "matched" : "idle");
  }, []);

  const handleApiError = useCallback((caught: unknown) => {
    const message = errorMessage(caught);
    setError(message);
    if (
      caught instanceof ApiRequestError &&
      (caught.code === "SAFE_MODE_DISABLED" ||
        caught.code === "PUBLIC_LAUNCH_HOLD" ||
        caught.code === "AGE_VERIFICATION_REQUIRED" ||
        caught.code === "RANDOM_CHAT_FORBIDDEN")
    ) {
      setSafetyLocked(true);
      setStatus("idle");
      setSession(null);
      setMessages([]);
    }
  }, []);

  useEffect(() => {
    setSafetyLocked(false);
    setError("");
    setNotice("");
    setSession(null);
    setMessages([]);
    setStatus("idle");
    if (!userId || !independentlyVerifiedAdult) return;

    let closed = false;
    const restore = async () => {
      try {
        const active = await apiRequest<{ session: RandomChatSession | null }>(
          "/api/random-chat/active",
        );
        if (closed) return;
        if (active.session?.status === "connected") {
          applySession(active.session);
          return;
        }
        const queue = await apiRequest<QueueResponse>("/api/random-chat/queue-heartbeat", {
          method: "POST",
          body: JSON.stringify({}),
        });
        if (closed) return;
        setQueueCount(queue.queueCount ?? 0);
        if (queue.session) applySession(queue.session);
        else setStatus(queue.waiting ? "searching" : "idle");
      } catch (caught) {
        if (!closed) handleApiError(caught);
      }
    };
    void restore();
    return () => {
      closed = true;
    };
  }, [userId, independentlyVerifiedAdult, applySession, handleApiError]);

  useEffect(() => {
    if (!userId) return;
    return subscribeRealtime((event: RealtimeEvent) => {
      if (event.type === "random-chat:matched") {
        if (event.session.userAId !== userId && event.session.userBId !== userId) return;
        applySession(event.session);
        setError("");
        setNotice("You are connected with a new chat partner.");
      } else if (event.type === "random-chat:message") {
        setMessages((previous) =>
          previous.some((message) => message.id === event.message.id)
            ? previous
            : [...previous, event.message],
        );
      } else if (event.type === "random-chat:ended") {
        setSession((previous) => {
          if (!previous || previous.id !== event.sessionId) return previous;
          setMessages([]);
          setStatus("idle");
          setNotice(
            event.reason === "skipped"
              ? "Partner skipped. Looking for the next chat."
              : "The chat has ended.",
          );
          return null;
        });
      }
    });
  }, [userId, subscribeRealtime, applySession]);

  useEffect(() => {
    if (!userId || (status !== "searching" && status !== "matched") || safetyLocked) return;
    let closed = false;
    let inFlight = false;
    const heartbeat = async () => {
      if (closed || inFlight) return;
      inFlight = true;
      try {
        const result = await apiRequest<QueueResponse>("/api/random-chat/queue-heartbeat", {
          method: "POST",
          body: JSON.stringify({}),
        });
        if (closed) return;
        setQueueCount(result.queueCount ?? 0);
        if (result.session) {
          applySession(result.session);
        } else if (result.waiting) {
          setStatus("searching");
        } else {
          setSession(null);
          setMessages([]);
          setStatus("idle");
        }
        setError("");
      } catch (caught) {
        if (!closed) handleApiError(caught);
      } finally {
        inFlight = false;
      }
    };
    const timer = window.setInterval(() => void heartbeat(), 3000);
    return () => {
      closed = true;
      window.clearInterval(timer);
    };
  }, [userId, status, safetyLocked, applySession, handleApiError]);

  const startChat = async () => {
    if (!user || !independentlyVerifiedAdult || busy || safetyLocked) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest<QueueResponse>("/api/random-chat/join", {
        method: "POST",
        body: JSON.stringify({}),
      });
      setQueueCount(result.queueCount ?? 0);
      if (result.session) applySession(result.session);
      else setStatus("searching");
    } catch (caught) {
      handleApiError(caught);
    } finally {
      setBusy(false);
    }
  };

  const sendMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const clean = draft.trim();
    if (!session || !clean || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest<{ message: RandomChatMessage }>(
        `/api/random-chat/${encodeURIComponent(session.id)}/message`,
        { method: "POST", body: JSON.stringify({ body: clean }) },
      );
      setMessages((previous) =>
        previous.some((message) => message.id === result.message.id)
          ? previous
          : [...previous, result.message],
      );
      setDraft("");
    } catch (caught) {
      handleApiError(caught);
    } finally {
      setBusy(false);
    }
  };

  const sendFriendRequest = async () => {
    if (!session || !user || friendRequestBusy) return;
    const targetId = session.userAId === user.id ? session.userBId : session.userAId;
    if (!targetId || targetId === user.id) return;

    setFriendRequestBusy(true);
    setError("");
    try {
      const result = await apiRequest<{
        request: { status?: string; direction?: "incoming" | "outgoing" };
      }>("/api/friends/request", {
        method: "POST",
        body: JSON.stringify({ target: targetId }),
      });
      setFriendRequestSentForSession(session.id);
      if (result.request.status === "accepted") {
        setNotice("You are already friends. Open Friends to continue messaging or calling.");
      } else if (result.request.direction === "incoming") {
        setNotice("You already have a friend request from this person. Open Friends to respond.");
      } else {
        setNotice("Friend request sent. They can accept it in Friends.");
      }
    } catch (caught) {
      handleApiError(caught);
    } finally {
      setFriendRequestBusy(false);
    }
  };

  const findNextPartner = async () => {
    if (!session || busy) return;
    setBusy(true);
    setError("");
    setNotice("Looking for another eligible chat partner…");
    try {
      const result = await apiRequest<QueueResponse>("/api/random-chat/next", {
        method: "POST",
        body: JSON.stringify({ sessionId: session.id }),
      });
      setQueueCount(result.queueCount ?? 0);
      if (result.showPremiumPromo) {
        setNotice("You have used 10 free skips. Premium includes unlimited skips.");
      }
      if (result.session) applySession(result.session);
      else {
        setSession(null);
        setMessages([]);
        setStatus("searching");
      }
    } catch (caught) {
      handleApiError(caught);
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    if (!user || busy) return;
    setBusy(true);
    setError("");
    try {
      if (session) {
        await apiRequest(`/api/random-chat/${encodeURIComponent(session.id)}/end`, {
          method: "POST",
          body: JSON.stringify({ reason: "disconnected" }),
        });
      } else if (status === "searching") {
        await apiRequest("/api/random-chat/leave", {
          method: "POST",
          body: JSON.stringify({}),
        });
      }
      setSession(null);
      setMessages([]);
      setStatus("idle");
      setNotice("You disconnected from Random Chat.");
    } catch (caught) {
      handleApiError(caught);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell title="Random Text Chat">
      <section className="mx-auto max-w-3xl rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
              Private text session
            </p>
            <h1 className="mt-2 font-display text-2xl font-bold">Random Text Chat</h1>
          </div>
          <span className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground">
            {status === "matched"
              ? "Connected"
              : status === "searching"
                ? "Searching"
                : "Not connected"}
          </span>
        </div>

        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          Random stranger chat is currently unavailable. Random Loop supports moderated,
          age-separated communities and conversations with people you have chosen to connect with.
        </p>

        {loading ? (
          <p className="mt-6 text-sm text-muted-foreground">Loading your account…</p>
        ) : !user ? (
          <div className="mt-6 rounded-xl border border-border p-4">
            <p className="text-sm">Sign in to check whether this feature is available.</p>
            <Link to="/auth" className="mt-3 inline-flex text-sm font-semibold text-primary">
              Log in or sign up
            </Link>
          </div>
        ) : !independentlyVerifiedAdult ? (
          <div className="mt-6 rounded-xl border border-border bg-muted/30 p-4">
            <h2 className="font-semibold">Random Chat is not available for this account</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              An adult self-declaration is not enough. Independent provider-backed age assurance and
              the required safety approvals must be completed before stranger matching can be used.
              Moderated, age-separated communities remain available.
            </p>
            <Link to="/groups" className="mt-3 inline-flex text-sm font-semibold text-primary">
              Explore communities
            </Link>
          </div>
        ) : safetyLocked ? (
          <div className="mt-6 rounded-xl border border-border bg-muted/30 p-4">
            <h2 className="font-semibold">Public Random Chat is still locked</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              The independent age-assurance integration and external teen-safety and privacy
              approvals have not all been completed. The public API remains disabled.
            </p>
          </div>
        ) : (
          <>
            <div className="mt-5 flex flex-wrap gap-2">
              {status === "idle" ? (
                <button
                  type="button"
                  onClick={() => void startChat()}
                  disabled={busy}
                  className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busy ? "Starting…" : "Start Random Chat"}
                </button>
              ) : null}
              {status === "searching" ? (
                <button
                  type="button"
                  onClick={() => void disconnect()}
                  disabled={busy}
                  className="rounded-xl border border-border px-4 py-2.5 text-sm font-semibold disabled:opacity-50"
                >
                  Cancel search
                </button>
              ) : null}
              {status === "matched" ? (
                <>
                  <button
                    type="button"
                    onClick={() => void findNextPartner()}
                    disabled={busy}
                    className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
                  >
                    Skip Partner / Next
                  </button>
                  <button
                    type="button"
                    onClick={() => void disconnect()}
                    disabled={busy}
                    className="rounded-xl border border-border px-4 py-2.5 text-sm font-semibold disabled:opacity-50"
                  >
                    Disconnect
                  </button>
                  <button
                    type="button"
                    onClick={() => void sendFriendRequest()}
                    disabled={
                      !session ||
                      busy ||
                      friendRequestBusy ||
                      friendRequestSentForSession === session.id
                    }
                    className="rounded-xl border border-border px-4 py-2.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {friendRequestBusy
                      ? "Sending…"
                      : session && friendRequestSentForSession === session.id
                        ? "Request sent"
                        : "Add Friend"}
                  </button>
                </>
              ) : null}
            </div>

            {status === "searching" ? (
              <div className="mt-5 rounded-xl border border-border p-5" aria-live="polite">
                <div className="flex items-center gap-3">
                  <span className="h-3 w-3 animate-pulse rounded-full bg-primary" />
                  <div>
                    <h2 className="font-semibold">Searching for an eligible partner…</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Keep this page open. The queue is updated automatically.
                    </p>
                  </div>
                </div>
                <p className="mt-3 text-xs text-muted-foreground">
                  Current waiting count: {queueCount}
                </p>
              </div>
            ) : null}

            {status === "matched" && session ? (
              <div className="mt-5 overflow-hidden rounded-xl border border-border">
                <div className="flex items-center justify-between border-b border-border bg-muted/30 px-4 py-3">
                  <div>
                    <h2 className="font-semibold">You are connected</h2>
                    <p className="text-xs text-muted-foreground">
                      Session {session.id.slice(0, 8)}
                    </p>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {realtimeConnected ? "Live connection" : "Reconnecting…"}
                  </span>
                </div>
                <div className="h-80 space-y-3 overflow-y-auto p-4" aria-live="polite">
                  {messages.length === 0 ? (
                    <p className="text-center text-sm text-muted-foreground">
                      Say hello to start the conversation.
                    </p>
                  ) : (
                    messages.map((message) => (
                      <div
                        key={message.id}
                        className={`flex ${message.senderId === user.id ? "justify-end" : "justify-start"}`}
                      >
                        <div
                          className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${message.senderId === user.id ? "bg-primary text-primary-foreground" : "bg-muted"}`}
                        >
                          <p className="whitespace-pre-wrap break-words">{message.body}</p>
                          <p className="mt-1 text-[10px] opacity-70">
                            {new Date(message.createdAt).toLocaleTimeString()}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
                <form onSubmit={sendMessage} className="flex gap-2 border-t border-border p-3">
                  <input
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    maxLength={2000}
                    placeholder="Write a message…"
                    aria-label="Message"
                    className="min-w-0 flex-1 rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/40"
                  />
                  <button
                    type="submit"
                    disabled={busy || !draft.trim()}
                    className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
                  >
                    Send
                  </button>
                </form>
              </div>
            ) : null}
          </>
        )}

        {error ? (
          <p
            role="alert"
            className="mt-4 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
          >
            {error}
          </p>
        ) : null}
        {notice ? (
          <p aria-live="polite" className="mt-4 text-sm text-muted-foreground">
            {notice}
          </p>
        ) : null}
        <div className="mt-6 border-t border-border pt-4">
          <p className="text-xs leading-5 text-muted-foreground">
            Never share passwords, payment details or sensitive personal information in a chat. Use
            the disconnect control whenever you want to leave.
          </p>
          {user?.isPremium ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Premium matching preferences are applied server-side.
            </p>
          ) : (
            <Link to="/premium" className="mt-2 inline-flex text-xs font-semibold text-primary">
              Learn about Premium matching
            </Link>
          )}
          <Link to="/groups" className="mt-3 inline-flex text-sm font-semibold text-primary">
            Explore moderated communities
          </Link>
        </div>
      </section>
    </AppShell>
  );
}
