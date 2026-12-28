import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import {
  Ban,
  Check,
  Crown,
  Flag,
  MessageCircle,
  Phone,
  ShieldAlert,
  UserPlus,
  Users,
  Video,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell, EmptyState, Panel } from "@/components/gl/AppShell";
import { useAuth } from "@/context/AuthContext";
import { useCall } from "@/context/CallContext";
import { ApiRequestError, apiRequest } from "@/lib/api-client";
import {
  formatFriendCount,
  hasConfirmedEmptyFriendList,
  hasLoadedFriendDataForUser,
} from "@/lib/friends-load-state";
import { formatProfileIdentityBadge } from "@/lib/demo-data";
import type { FriendRequestItem, PublicUserSummary } from "@/lib/types";
import { pageHead } from "@/lib/seo";

function formatLastSeenLabel(iso: string | null | undefined, online: boolean): string {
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

export const Route = createFileRoute("/friends")({
  head: () => pageHead("Friends", "Your accepted friends, requests, and audio/video calling."),
  component: Friends,
});

function Friends() {
  const { user, callingSettings, subscribeRealtime } = useAuth();
  const { startCall, activeCall } = useCall();
  const navigate = useNavigate();

  const [tab, setTab] = useState<"friends" | "requests">("friends");
  const [friends, setFriends] = useState<PublicUserSummary[]>([]);
  const [requests, setRequests] = useState<FriendRequestItem[]>([]);
  const [selectedFriend, setSelectedFriend] = useState<PublicUserSummary | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<PublicUserSummary[]>([]);
  const [viewingProfile, setViewingProfile] = useState<PublicUserSummary | null>(null);
  const [searchOffset, setSearchOffset] = useState(0);
  const [searchHasMore, setSearchHasMore] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [friendLoadError, setFriendLoadError] = useState("");
  const [friendDataLoadedForUser, setFriendDataLoadedForUser] = useState<string | null>(null);
  const [friendLoading, setFriendLoading] = useState(false);
  const friendDataLoaded = hasLoadedFriendDataForUser(friendDataLoadedForUser, user?.id ?? null);
  const [busy, setBusy] = useState(false);

  const [reportTarget, setReportTarget] = useState<PublicUserSummary | null>(null);
  const [reportReason, setReportReason] = useState("Harassment or bullying");
  const [reportDetails, setReportDetails] = useState("");

  const loadData = useCallback(async () => {
    if (!user) return;
    setFriendLoading(true);
    try {
      // Only a successful server response establishes the displayed counts. If a
      // refresh fails later, keep the last successful Friends/Requests data visible.
      const fr = await apiRequest<{
        friends: PublicUserSummary[];
        requests: FriendRequestItem[];
      }>("/api/friends");
      setFriends(fr.friends);
      setRequests(fr.requests);
      setFriendDataLoadedForUser(user.id);
      setFriendLoadError("");
      setSelectedFriend((prev) =>
        prev ? (fr.friends.find((f) => f.id === prev.id) ?? null) : null,
      );
    } catch (error) {
      setFriendLoadError(
        error instanceof ApiRequestError
          ? `${error.message} (HTTP ${error.status}, ${error.code})`
          : "Friends and requests could not be refreshed. Please retry.",
      );
    } finally {
      setFriendLoading(false);
    }
  }, [user]);

  useEffect(() => {
    setSearchQuery("");
    setSearchResults([]);
    setViewingProfile(null);
    setSearchOffset(0);
    setSearchHasMore(false);
    setSearchError("");
    setFriendLoadError("");
  }, [user?.id]);

  useEffect(() => {
    const query = searchQuery.trim();
    if (query.length < 2) {
      setSearchResults([]);
      setSearchHasMore(false);
      setSearchOffset(0);
      setSearchError("");
      setSearchLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setSearchLoading(true);
      setSearchError("");
      const params = new URLSearchParams({
        q: query,
        limit: "20",
        offset: String(searchOffset),
      });
      void apiRequest<{
        users: PublicUserSummary[];
        nextOffset: number | null;
        hasMore: boolean;
      }>(`/api/friends/search?${params.toString()}`, { signal: controller.signal })
        .then((result) => {
          if (controller.signal.aborted) return;
          setSearchResults((previous) => {
            const combined = searchOffset === 0 ? result.users : [...previous, ...result.users];
            return Array.from(new Map(combined.map((person) => [person.id, person])).values());
          });
          setSearchHasMore(result.hasMore);
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          setSearchError(
            error instanceof ApiRequestError
              ? `${error.message} (HTTP ${error.status}, ${error.code})`
              : "Search is temporarily unavailable.",
          );
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearchLoading(false);
        });
    }, 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, searchOffset, user?.id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!user) return;
    return subscribeRealtime((event) => {
      if (event.type === "friend:update") {
        void loadData();
      }
      if (event.type === "presence:friend") {
        setFriends((prev) =>
          prev.map((f) =>
            f.id === event.userId
              ? { ...f, online: event.online, lastActiveAt: event.lastActiveAt }
              : f,
          ),
        );
        setSelectedFriend((prev) =>
          prev && prev.id === event.userId
            ? { ...prev, online: event.online, lastActiveAt: event.lastActiveAt }
            : prev,
        );
      }
    });
  }, [loadData, subscribeRealtime, user]);

  const sendRequest = async (target: string) => {
    if (!target.trim()) return;
    setBusy(true);
    try {
      const result = await apiRequest<{ request: FriendRequestItem }>("/api/friends/request", {
        method: "POST",
        body: JSON.stringify({ target: target.trim() }),
      });
      setRequests((previous) => [
        result.request,
        ...previous.filter((request) => request.id !== result.request.id),
      ]);
      toast.success("Friend request sent.");
      // Refresh in the background so the send action is not held up by a full list reload.
      void loadData();
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not send request.");
    } finally {
      setBusy(false);
    }
  };

  const respondRequest = async (friendshipId: string, action: "accept" | "decline") => {
    const request = requests.find((item) => item.id === friendshipId);
    setRequests((previous) => previous.filter((item) => item.id !== friendshipId));
    if (action === "accept" && request) {
      setFriends((previous) =>
        previous.some((friend) => friend.id === request.user.id)
          ? previous
          : [request.user, ...previous],
      );
    }
    try {
      await apiRequest("/api/friends/respond", {
        method: "POST",
        body: JSON.stringify({ friendshipId, action }),
      });
      toast.success(action === "accept" ? "Friend request accepted." : "Request rejected.");
      void loadData();
    } catch (err) {
      if (request) setRequests((previous) => [request, ...previous]);
      if (action === "accept" && request) {
        setFriends((previous) => previous.filter((friend) => friend.id !== request.user.id));
      }
      toast.error(err instanceof ApiRequestError ? err.message : "Action failed.");
    }
  };

  const blockFriend = async (friend: PublicUserSummary) => {
    setRequests((previous) => previous.filter((request) => request.user.id !== friend.id));
    setFriends((previous) => previous.filter((item) => item.id !== friend.id));
    setSelectedFriend(null);
    try {
      await apiRequest("/api/friends/block", {
        method: "POST",
        body: JSON.stringify({ userId: friend.id }),
      });
      toast.success(`Blocked ${friend.username}.`);
      void loadData();
    } catch {
      void loadData();
      toast.error("Could not block user.");
    }
  };

  const cancelRequest = async (request: FriendRequestItem) => {
    setRequests((previous) => previous.filter((item) => item.id !== request.id));
    try {
      await apiRequest("/api/friends/cancel", {
        method: "POST",
        body: JSON.stringify({ friendshipId: request.id }),
      });
      toast.success(`Request to ${request.user.username} cancelled.`);
      void loadData();
    } catch (err) {
      setRequests((previous) => [request, ...previous]);
      toast.error(
        err instanceof ApiRequestError ? err.message : "Could not cancel friend request.",
      );
    }
  };

  const removeFriend = async (friend: PublicUserSummary) => {
    if (!window.confirm(`Remove ${friend.username} from your friends?`)) return;

    setFriends((previous) => previous.filter((item) => item.id !== friend.id));
    setSelectedFriend(null);
    try {
      await apiRequest("/api/friends/remove", {
        method: "POST",
        body: JSON.stringify({ userId: friend.id }),
      });
      toast.success(`${friend.username} was removed from your friends.`);
      void loadData();
    } catch (err) {
      setFriends((previous) =>
        previous.some((item) => item.id === friend.id) ? previous : [friend, ...previous],
      );
      toast.error(err instanceof ApiRequestError ? err.message : "Could not remove friend.");
    }
  };

  const submitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTarget) return;
    try {
      await apiRequest("/api/reports/call", {
        method: "POST",
        body: JSON.stringify({
          reportedUserId: reportTarget.id,
          reason: reportReason,
          details: reportDetails,
        }),
      });
      toast.success("Safety report submitted.");
      setReportTarget(null);
      setReportDetails("");
    } catch {
      toast.error("Could not submit report.");
    }
  };

  if (!user) {
    return (
      <AppShell title="Friends">
        <div className="mx-auto max-w-2xl">
          <EmptyState
            icon={Users}
            title="Sign in to view friends"
            text="Log in or create an account to add friends and start audio or video calls."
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

  const incomingRequests = requests.filter((r) => r.direction === "incoming");
  const outgoingRequests = requests.filter((r) => r.direction === "outgoing");

  return (
    <AppShell title="Friends">
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl border border-border p-1">
            {(["friends", "requests"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`rounded-lg px-4 py-1.5 text-sm capitalize ${tab === t ? "bg-accent text-foreground" : "text-muted-foreground"}`}
              >
                {t}
                {t === "friends"
                  ? ` (${formatFriendCount(friendDataLoaded, friends.length)})`
                  : ` (${formatFriendCount(friendDataLoaded, requests.length)})`}
              </button>
            ))}
          </div>

          <div className="w-full sm:max-w-sm">
            <input
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                setSearchOffset(0);
                setSearchResults([]);
                setSearchHasMore(false);
                setSearchError("");
              }}
              placeholder="Search by username or display name"
              aria-label="Search by username or display name"
              autoComplete="off"
              className="w-full min-w-0 rounded-lg border border-input bg-card px-3 py-2 text-sm outline-hidden focus:border-primary"
            />
          </div>
        </div>

        {friendLoadError && friendDataLoaded && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs text-destructive"
          >
            <div className="min-w-0">
              <p>
                Friends and requests could not be refreshed. Showing the last successfully loaded
                data.
              </p>
              <p className="mt-1 break-words">{friendLoadError}</p>
            </div>
            <button
              type="button"
              disabled={friendLoading}
              onClick={() => void loadData()}
              className="min-h-9 shrink-0 rounded-lg border border-destructive/40 px-3 py-1.5 font-medium disabled:opacity-50"
            >
              {friendLoading ? "Retrying…" : "Retry"}
            </button>
          </div>
        )}

        {user.callRestricted && (
          <p className="flex items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/15 px-4 py-3 text-xs text-destructive">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            Calling is currently restricted on your account by moderation.
          </p>
        )}

        {searchQuery.trim().length >= 2 && (
          <Panel title="Search results">
            {searchLoading && searchResults.length === 0 ? (
              <p className="py-3 text-sm text-muted-foreground">Searching users…</p>
            ) : searchError ? (
              <p role="alert" className="py-3 text-sm text-destructive">
                {searchError}
              </p>
            ) : searchResults.length === 0 ? (
              <p className="py-3 text-sm text-muted-foreground">No matching users found.</p>
            ) : (
              <ul className="divide-y divide-border">
                {searchResults.map((person) => {
                  const isFriend = friends.some((friend) => friend.id === person.id);
                  const request = requests.find((item) => item.user.id === person.id);
                  return (
                    <li
                      key={person.id}
                      className="flex min-w-0 flex-wrap items-center justify-between gap-3 py-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {person.displayName || person.username}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          @{person.username} · {person.ageGroup === "teen" ? "13–17" : "18+"}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setViewingProfile(person)}
                          className="min-h-10 rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-accent"
                        >
                          View profile
                        </button>
                        {isFriend ? (
                          <span className="shrink-0 text-xs text-muted-foreground">Friends</span>
                        ) : request?.direction === "incoming" ? (
                          <button
                            type="button"
                            onClick={() => void respondRequest(request.id, "accept")}
                            className="min-h-10 shrink-0 rounded-lg bg-success px-3 py-2 text-xs font-medium text-background"
                          >
                            Accept request
                          </button>
                        ) : request?.direction === "outgoing" ? (
                          <span className="shrink-0 text-xs text-muted-foreground">
                            Request sent
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void sendRequest(person.id)}
                            className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg bg-gradient-brand px-3 py-2 text-xs font-medium text-primary-foreground disabled:opacity-50"
                          >
                            <UserPlus className="h-3.5 w-3.5" /> Add friend
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {searchHasMore && (
              <div className="pt-3">
                <button
                  type="button"
                  disabled={searchLoading}
                  onClick={() => setSearchOffset(searchResults.length)}
                  className="min-h-10 w-full rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-accent disabled:opacity-50"
                >
                  {searchLoading ? "Loading…" : "Load more"}
                </button>
              </div>
            )}
          </Panel>
        )}

        {viewingProfile && (
          <Panel title="Profile preview">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-full bg-accent text-lg font-semibold">
                  {viewingProfile.avatarUrl ? (
                    <img
                      src={viewingProfile.avatarUrl}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    (viewingProfile.displayName || viewingProfile.username)
                      .slice(0, 1)
                      .toUpperCase()
                  )}
                </span>
                <div className="min-w-0">
                  <p className="break-words font-semibold">
                    {viewingProfile.displayName || viewingProfile.username}
                  </p>
                  <p className="break-all text-xs text-muted-foreground">
                    @{viewingProfile.username}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {viewingProfile.ageGroup === "teen" ? "13–17 space" : "18+ space"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewingProfile(null)}
                className="min-h-9 shrink-0 rounded-lg border border-border px-3 py-1.5 text-xs"
              >
                Close
              </button>
            </div>
            {viewingProfile.bio && (
              <p className="mt-4 whitespace-pre-wrap break-words text-sm">{viewingProfile.bio}</p>
            )}
            {viewingProfile.interests.length > 0 && (
              <div className="mt-3">
                <p className="text-xs font-medium text-muted-foreground">Interests</p>
                <p className="mt-1 text-sm">{viewingProfile.interests.join(" · ")}</p>
              </div>
            )}
            <p className="mt-3 text-xs text-muted-foreground">
              Contact details are private and are not shown in profile search.
            </p>
          </Panel>
        )}

        {!friendDataLoaded ? (
          <Panel title={friendLoadError ? "Friends unavailable" : "Loading Friends"}>
            {friendLoadError ? (
              <div className="space-y-3">
                <p role="alert" className="text-sm text-destructive">
                  {friendLoadError}
                </p>
                <p className="text-sm text-muted-foreground">
                  The saved Friends and Requests could not be confirmed. This is not an empty-list
                  result, and no relationship records have been changed by this failed read.
                </p>
                <button
                  type="button"
                  disabled={friendLoading}
                  onClick={() => void loadData()}
                  className="min-h-10 rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-accent disabled:opacity-50"
                >
                  {friendLoading ? "Retrying…" : "Retry"}
                </button>
              </div>
            ) : (
              <p role="status" className="py-2 text-sm text-muted-foreground">
                Loading saved Friends and Requests…
              </p>
            )}
          </Panel>
        ) : tab === "friends" ? (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div>
              {hasConfirmedEmptyFriendList(friendDataLoaded, friends.length) ? (
                <EmptyState
                  icon={Users}
                  title="No friends yet"
                  text="Add a friend by username or accept a pending request to unlock private DMs, audio calls, and video calls."
                />
              ) : (
                <ul className="space-y-3">
                  {friends.map((friend) => {
                    const audioAllowed =
                      callingSettings.audioCallingEnabled &&
                      !user.callRestricted &&
                      !friend.callRestricted;
                    const videoAllowed =
                      callingSettings.videoCallingEnabled &&
                      !user.callRestricted &&
                      !friend.callRestricted;

                    return (
                      <li
                        key={friend.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4"
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedFriend(friend)}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left"
                        >
                          <span className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full bg-gradient-brand font-semibold text-primary-foreground">
                            {friend.avatarUrl ? (
                              <img
                                src={friend.avatarUrl}
                                alt={friend.username}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              friend.username.slice(0, 1).toUpperCase()
                            )}
                          </span>
                          <div className="min-w-0">
                            <p className="flex flex-wrap items-center gap-1.5 truncate font-medium">
                              <span className="truncate">{friend.username}</span>
                              {(() => {
                                const badge = formatProfileIdentityBadge(
                                  friend.profileIdentity,
                                  friend.profileIdentityCustom,
                                  friend.showIdentityOnProfile,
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
                              {friend.isPremium && (
                                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-amber-400/40 bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                                  <Crown className="h-2.5 w-2.5" /> PRO
                                </span>
                              )}
                              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                                <span
                                  className={`h-2 w-2 rounded-full ${
                                    friend.online ? "bg-emerald-500" : "bg-muted-foreground/50"
                                  }`}
                                />
                                {formatLastSeenLabel(friend.lastActiveAt, friend.online)}
                              </span>
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {friend.bio || "Tap to view profile"}
                            </p>
                          </div>
                        </button>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={!audioAllowed || Boolean(activeCall)}
                            onClick={() => void startCall(friend, "audio")}
                            title={
                              !callingSettings.audioCallingEnabled
                                ? "Audio calling disabled by admin"
                                : "Start audio call"
                            }
                            className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-xs font-medium hover:bg-accent disabled:opacity-40"
                          >
                            <Phone className="h-3.5 w-3.5 text-primary" />
                            Audio
                          </button>
                          <button
                            type="button"
                            disabled={!videoAllowed || Boolean(activeCall)}
                            onClick={() => void startCall(friend, "video")}
                            title={
                              !callingSettings.videoCallingEnabled
                                ? "Video calling disabled by admin"
                                : "Start video call"
                            }
                            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-brand px-3 py-2 text-xs font-medium text-primary-foreground disabled:opacity-40"
                          >
                            <Video className="h-3.5 w-3.5" />
                            Video
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void navigate({ to: "/messages", search: { friendId: friend.id } })
                            }
                            title="Open messages"
                            className="rounded-xl border border-border p-2 text-muted-foreground hover:bg-accent hover:text-foreground"
                          >
                            <MessageCircle className="h-4 w-4" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Friend Profile Side Panel */}
            <Panel title={selectedFriend ? selectedFriend.username : "Friend profile"}>
              {!selectedFriend ? (
                <p className="text-sm text-muted-foreground">
                  Select an accepted friend to inspect their profile and call options.
                </p>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center gap-3">
                    <span className="grid h-14 w-14 place-items-center overflow-hidden rounded-full bg-gradient-brand text-xl font-bold text-primary-foreground">
                      {selectedFriend.avatarUrl ? (
                        <img
                          src={selectedFriend.avatarUrl}
                          alt={selectedFriend.username}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        selectedFriend.username.slice(0, 1).toUpperCase()
                      )}
                    </span>
                    <div>
                      <p className="flex flex-wrap items-center gap-1.5 font-display font-semibold">
                        <span>{selectedFriend.username}</span>
                        {(() => {
                          const badge = formatProfileIdentityBadge(
                            selectedFriend.profileIdentity,
                            selectedFriend.profileIdentityCustom,
                            selectedFriend.showIdentityOnProfile,
                          );
                          return badge ? (
                            <span className="inline-flex items-center gap-1 rounded border border-border bg-accent px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                              {badge.symbol} {badge.label}
                            </span>
                          ) : null;
                        })()}
                        {selectedFriend.isPremium && (
                          <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-400/40 bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                            <Crown className="h-2.5 w-2.5" /> PRO
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span>{selectedFriend.ageGroup === "teen" ? "13–17" : "18+"} ·</span>
                        <span
                          className={`h-2 w-2 rounded-full ${
                            selectedFriend.online ? "bg-emerald-500" : "bg-muted-foreground/50"
                          }`}
                        />
                        <span>
                          {formatLastSeenLabel(selectedFriend.lastActiveAt, selectedFriend.online)}
                        </span>
                      </p>
                    </div>
                  </div>

                  {selectedFriend.bio && (
                    <p className="text-sm text-muted-foreground">{selectedFriend.bio}</p>
                  )}

                  {selectedFriend.interests.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {selectedFriend.interests.map((i) => (
                        <span key={i} className="rounded-full bg-accent px-2.5 py-0.5 text-xs">
                          {i}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={
                        !callingSettings.audioCallingEnabled ||
                        user.callRestricted ||
                        selectedFriend.callRestricted ||
                        Boolean(activeCall)
                      }
                      onClick={() => void startCall(selectedFriend, "audio")}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-border py-2.5 text-xs font-medium hover:bg-accent disabled:opacity-40"
                    >
                      <Phone className="h-4 w-4 text-primary" /> Audio call
                    </button>
                    <button
                      type="button"
                      disabled={
                        !callingSettings.videoCallingEnabled ||
                        user.callRestricted ||
                        selectedFriend.callRestricted ||
                        Boolean(activeCall)
                      }
                      onClick={() => void startCall(selectedFriend, "video")}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-brand py-2.5 text-xs font-medium text-primary-foreground disabled:opacity-40"
                    >
                      <Video className="h-4 w-4" /> Video call
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      void navigate({ to: "/messages", search: { friendId: selectedFriend.id } })
                    }
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-border py-2 text-xs font-medium hover:bg-accent"
                  >
                    <MessageCircle className="h-4 w-4" /> Open Direct Messages
                  </button>

                  <div className="grid grid-cols-3 gap-2 border-t border-border pt-3">
                    <button
                      type="button"
                      onClick={() => setReportTarget(selectedFriend)}
                      className="flex items-center justify-center gap-1 rounded-lg border border-border py-2 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
                    >
                      <Flag className="h-3.5 w-3.5" /> Report
                    </button>
                    <button
                      type="button"
                      onClick={() => void blockFriend(selectedFriend)}
                      className="flex items-center justify-center gap-1 rounded-lg border border-destructive/40 py-2 text-xs text-destructive hover:bg-destructive/15"
                    >
                      <Ban className="h-3.5 w-3.5" /> Block
                    </button>
                    <button
                      type="button"
                      onClick={() => void removeFriend(selectedFriend)}
                      className="flex items-center justify-center gap-1 rounded-lg border border-border py-2 text-xs text-muted-foreground hover:bg-accent"
                    >
                      <X className="h-3.5 w-3.5" /> Remove
                    </button>
                  </div>
                </div>
              )}
            </Panel>
          </div>
        ) : (
          <div className="space-y-5">
            {hasConfirmedEmptyFriendList(friendDataLoaded, requests.length) ? (
              <EmptyState
                icon={UserPlus}
                title="No pending requests"
                text="Requests you send or receive will show up here."
              />
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                <Panel title={`Incoming (${incomingRequests.length})`}>
                  {incomingRequests.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No incoming requests.</p>
                  ) : (
                    <ul className="divide-y divide-border">
                      {incomingRequests.map((req) => (
                        <li
                          key={req.id}
                          className="flex items-center justify-between gap-2 py-3 text-sm"
                        >
                          <div>
                            <p className="font-medium">{req.user.username}</p>
                            <p className="text-xs text-muted-foreground">
                              {req.user.ageGroup === "teen" ? "13–17" : "18+"}
                            </p>
                          </div>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => void respondRequest(req.id, "accept")}
                              className="inline-flex items-center gap-1 rounded-lg bg-success px-3 py-1.5 text-xs font-medium text-background"
                            >
                              <Check className="h-3.5 w-3.5" /> Accept
                            </button>
                            <button
                              type="button"
                              onClick={() => void respondRequest(req.id, "decline")}
                              className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs text-muted-foreground hover:bg-accent"
                            >
                              <X className="h-3.5 w-3.5" /> Reject
                            </button>
                            <button
                              type="button"
                              onClick={() => void blockFriend(req.user)}
                              className="inline-flex items-center gap-1 rounded-lg border border-destructive/40 px-3 py-1.5 text-xs text-destructive hover:bg-destructive/10"
                            >
                              <Ban className="h-3.5 w-3.5" /> Block
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>

                <Panel title={`Sent (${outgoingRequests.length})`}>
                  {outgoingRequests.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No outgoing requests.</p>
                  ) : (
                    <ul className="divide-y divide-border">
                      {outgoingRequests.map((req) => (
                        <li
                          key={req.id}
                          className="flex items-center justify-between gap-3 py-3 text-sm"
                        >
                          <div className="min-w-0">
                            <p className="truncate">{req.user.username}</p>
                            <p className="text-xs text-muted-foreground">Pending</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void cancelRequest(req)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-accent"
                          >
                            <X className="h-3.5 w-3.5" /> Cancel
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>
              </div>
            )}
          </div>
        )}

        {reportTarget && (
          <div className="fixed inset-0 z-50 grid place-items-center bg-background/80 p-4 backdrop-blur-sm">
            <form
              onSubmit={(e) => void submitReport(e)}
              className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-card p-6"
            >
              <h3 className="font-display text-lg font-semibold">Report {reportTarget.username}</h3>
              <label className="block text-sm">
                Reason
                <select
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                >
                  <option>Harassment or bullying</option>
                  <option>Inappropriate behavior</option>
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
                  onClick={() => setReportTarget(null)}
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
