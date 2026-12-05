import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import {
  Check,
  Crown,
  Flag,
  Layers,
  Lock,
  LogOut,
  Plus,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AdSlot } from "@/components/gl/AdSlot";
import { AppShell, Panel } from "@/components/gl/AppShell";
import { useAuth } from "@/context/AuthContext";
import { ApiRequestError, apiRequest } from "@/lib/api-client";
import { GROUP_CATEGORY_OPTIONS } from "@/lib/demo-data";
import { pageHead } from "@/lib/seo";
import type {
  CommunityGroup,
  GroupMemberSummary,
  GroupMessage,
  GroupVisibility,
} from "@/lib/types";

export const Route = createFileRoute("/groups")({
  head: () =>
    pageHead(
      "Community Groups",
      "Join official ₹15 communities or create your own public/private GirlLoop group.",
    ),
  component: GroupsPage,
});

type GroupDetailData = {
  group: CommunityGroup;
  messages: GroupMessage[];
  members: GroupMemberSummary[];
  pendingRequests: GroupMemberSummary[];
};

function GroupsPage() {
  const { user, refreshMe, subscribeRealtime } = useAuth();
  const [groups, setGroups] = useState<CommunityGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"official" | "community">("official");

  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [detail, setDetail] = useState<GroupDetailData | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [msgText, setMsgText] = useState("");
  const [sendingMsg, setSendingMsg] = useState(false);

  const [showCreate, setShowCreate] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createDesc, setCreateDesc] = useState("");
  const [createCat, setCreateCat] = useState<string>(GROUP_CATEGORY_OPTIONS[0]);
  const [createVisibility, setCreateVisibility] = useState<GroupVisibility>("public");
  const [createEntryFee, setCreateEntryFee] = useState<string>("0");
  const [createRules, setCreateRules] = useState(
    "Be respectful and kind\nNo spam or unwanted links",
  );
  const [createCoverUrl, setCreateCoverUrl] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [reportReason, setReportReason] = useState("");
  const [showReportForm, setShowReportForm] = useState(false);

  const isRegistered = Boolean(user && !user.isGuest);

  const loadGroups = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<{ groups: CommunityGroup[] }>("/api/groups");
      setGroups(data.groups);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  const loadGroupDetail = useCallback(
    async (groupId: string) => {
      if (!isRegistered) return;
      setLoadingDetail(true);
      try {
        const data = await apiRequest<GroupDetailData>(
          `/api/groups/${encodeURIComponent(groupId)}`,
        );
        setDetail(data);
      } catch (err) {
        toast.error(err instanceof ApiRequestError ? err.message : "Could not open group.");
        setDetail(null);
      } finally {
        setLoadingDetail(false);
      }
    },
    [isRegistered],
  );

  useEffect(() => {
    void loadGroups();
  }, [loadGroups]);

  useEffect(() => {
    return subscribeRealtime((ev) => {
      if (ev.type === "group:message" && detail && ev.message.groupId === detail.group.id) {
        setDetail((prev) =>
          prev
            ? {
                ...prev,
                messages: prev.messages.some((m) => m.id === ev.message.id)
                  ? prev.messages
                  : [...prev.messages, ev.message],
              }
            : prev,
        );
      }
    });
  }, [subscribeRealtime, detail]);

  const handleJoin = async (group: CommunityGroup) => {
    if (!isRegistered) {
      toast.error("Please log in or sign up before joining groups.");
      return;
    }
    try {
      const res = await apiRequest<{ status: "active" | "pending"; group: CommunityGroup }>(
        `/api/groups/${encodeURIComponent(group.id)}/join`,
        {
          method: "POST",
          body: JSON.stringify({ idempotencyKey: `${Date.now()}` }),
        },
      );
      toast.success(
        res.status === "active"
          ? `Joined ${group.name}!`
          : `Join request sent to ${group.name} (pending owner approval).`,
      );
      await Promise.all([loadGroups(), refreshMe()]);
      if (res.status === "active") {
        setSelectedGroupId(group.id);
        await loadGroupDetail(group.id);
      }
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not join group.");
    }
  };

  const handleCoverUpload = (file: File | undefined) => {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      toast.error("Only PNG, JPEG, or WEBP cover images are allowed.");
      return;
    }
    if (file.size > 300 * 1024) {
      toast.error("Cover image must be 300 KB or smaller.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setCreateCoverUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isRegistered) {
      toast.error("Log in or sign up to create a group.");
      return;
    }
    setCreating(true);
    try {
      const res = await apiRequest<{ group: CommunityGroup }>("/api/groups", {
        method: "POST",
        body: JSON.stringify({
          name: createName,
          description: createDesc,
          category: createCat,
          visibility: createVisibility,
          entryFeeInr: Math.min(15, Math.max(0, Number(createEntryFee) || 0)),
          rules: createRules
            .split("\n")
            .map((s) => s.trim())
            .filter(Boolean),
          coverImageUrl: createCoverUrl,
          idempotencyKey: `${Date.now()}`,
        }),
      });
      toast.success(`Group "${res.group.name}" created!`);
      setShowCreate(false);
      setCreateName("");
      setCreateDesc("");
      setCreateCoverUrl(null);
      setTab("community");
      await Promise.all([loadGroups(), refreshMe()]);
      setSelectedGroupId(res.group.id);
      await loadGroupDetail(res.group.id);
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not create group.");
    } finally {
      setCreating(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !msgText.trim()) return;
    setSendingMsg(true);
    try {
      const res = await apiRequest<{ message: GroupMessage }>(
        `/api/groups/${encodeURIComponent(detail.group.id)}/messages`,
        {
          method: "POST",
          body: JSON.stringify({ body: msgText.trim() }),
        },
      );
      setMsgText("");
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              messages: prev.messages.some((m) => m.id === res.message.id)
                ? prev.messages
                : [...prev.messages, res.message],
            }
          : prev,
      );
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not send message.");
    } finally {
      setSendingMsg(false);
    }
  };

  const handleLeave = async (groupId: string) => {
    try {
      await apiRequest(`/api/groups/${encodeURIComponent(groupId)}/leave`, { method: "POST" });
      toast.success("Left group.");
      setSelectedGroupId(null);
      setDetail(null);
      await loadGroups();
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not leave group.");
    }
  };

  const handleModerate = async (
    action: "approve_member" | "decline_member" | "remove_member" | "delete_message",
    target: { targetUserId?: string; messageId?: string },
  ) => {
    if (!detail) return;
    try {
      await apiRequest(`/api/groups/${encodeURIComponent(detail.group.id)}/moderate`, {
        method: "POST",
        body: JSON.stringify({ action, ...target }),
      });
      toast.success(
        action === "decline_member"
          ? "Request declined (any paid entry fee refunded automatically)."
          : "Moderation action applied.",
      );
      await loadGroupDetail(detail.group.id);
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Action failed.");
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || reportReason.trim().length < 3) {
      toast.error("Please enter a short reason.");
      return;
    }
    try {
      await apiRequest(`/api/groups/${encodeURIComponent(detail.group.id)}/report`, {
        method: "POST",
        body: JSON.stringify({ reason: reportReason.trim() }),
      });
      toast.success("Group report submitted to moderators.");
      setReportReason("");
      setShowReportForm(false);
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not submit report.");
    }
  };

  const officialGroups = groups.filter((g) => g.isOfficial);
  const communityGroups = groups.filter((g) => !g.isOfficial);
  const displayedGroups = tab === "official" ? officialGroups : communityGroups;

  return (
    <AppShell
      title="Community Groups"
      actions={
        isRegistered ? (
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-brand px-3 py-1.5 text-xs font-semibold text-primary-foreground shadow-glow"
          >
            <Plus className="h-3.5 w-3.5" /> Create Group (₹10)
          </button>
        ) : undefined
      }
    >
      <div className="mx-auto max-w-6xl space-y-6">
        <AdSlot slot="groups_page" />

        {!isRegistered && (
          <Panel className="flex flex-wrap items-center justify-between gap-4 border-primary/40 bg-primary/10">
            <div className="flex items-center gap-3">
              <UserCheck className="h-5 w-5 text-primary" />
              <p className="text-sm">
                Sign up or log in to join ₹15 Official Communities or create your own group (₹10)
                using your Wallet balance.
              </p>
            </div>
            <Link
              to="/auth"
              search={{ mode: "signup" }}
              className="rounded-lg bg-gradient-brand px-4 py-2 text-xs font-semibold text-primary-foreground"
            >
              Log in / Sign up
            </Link>
          </Panel>
        )}

        {showCreate && isRegistered && (
          <Panel title="Create a Community Group (₹10 creation fee from Wallet)">
            <form onSubmit={handleCreateGroup} className="grid gap-4 md:grid-cols-2">
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs text-muted-foreground">Group Name</label>
                  <input
                    required
                    minLength={3}
                    maxLength={48}
                    value={createName}
                    onChange={(e) => setCreateName(e.target.value)}
                    placeholder="e.g. Weekend Gamers India"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-muted-foreground">Description</label>
                  <textarea
                    required
                    minLength={10}
                    maxLength={280}
                    rows={3}
                    value={createDesc}
                    onChange={(e) => setCreateDesc(e.target.value)}
                    placeholder="What will members talk about here?"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-1 block text-xs text-muted-foreground">Category</label>
                    <select
                      value={createCat}
                      onChange={(e) => setCreateCat(e.target.value)}
                      className="w-full rounded-lg border border-border bg-background px-2 py-2 text-xs outline-none focus:border-primary"
                    >
                      {GROUP_CATEGORY_OPTIONS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-muted-foreground">Visibility</label>
                    <select
                      value={createVisibility}
                      onChange={(e) =>
                        setCreateVisibility(e.target.value === "private" ? "private" : "public")
                      }
                      className="w-full rounded-lg border border-border bg-background px-2 py-2 text-xs outline-none focus:border-primary"
                    >
                      <option value="public">Public</option>
                      <option value="private">Private (Approval)</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-muted-foreground">
                      Entry Fee (₹0–15)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={15}
                      value={createEntryFee}
                      onChange={(e) => setCreateEntryFee(e.target.value)}
                      className="w-full rounded-lg border border-border bg-background px-2 py-2 text-xs tabular-nums outline-none focus:border-primary"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs text-muted-foreground">
                    Group Rules (one per line)
                  </label>
                  <textarea
                    rows={3}
                    value={createRules}
                    onChange={(e) => setCreateRules(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-muted-foreground">
                    Cover Image (Optional PNG/JPEG/WEBP, max 300 KB)
                  </label>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => handleCoverUpload(e.target.files?.[0])}
                    className="block w-full text-xs text-muted-foreground"
                  />
                </div>
                <div className="flex items-center justify-between pt-2">
                  <span className="text-xs text-muted-foreground">
                    Wallet balance: ₹{(user?.walletBalanceInr ?? 0).toFixed(2)}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setShowCreate(false)}
                      className="rounded-lg border border-border px-3 py-2 text-xs hover:bg-accent"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={creating}
                      className="rounded-lg bg-gradient-brand px-4 py-2 text-xs font-semibold text-primary-foreground shadow-glow disabled:opacity-50"
                    >
                      {creating ? "Creating…" : "Pay ₹10 & Create"}
                    </button>
                  </div>
                </div>
              </div>
            </form>
          </Panel>
        )}

        {detail && selectedGroupId ? (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
            <Panel className="flex flex-col">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-lg font-bold">{detail.group.name}</h2>
                    {detail.group.isOfficial && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-primary/15 px-2 py-0.5 text-[11px] font-semibold text-primary">
                        <ShieldCheck className="h-3 w-3" /> Official
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Isolated {user?.ageGroup === "teen" ? "13–17 Teen" : "18+ Adult"} group chat ·{" "}
                    {detail.members.length} active members in your space
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setShowReportForm((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs hover:bg-accent"
                  >
                    <Flag className="h-3.5 w-3.5" /> Report
                  </button>
                  {detail.group.ownerUserId !== user?.id && (
                    <button
                      type="button"
                      onClick={() => void handleLeave(detail.group.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-destructive/40 px-2.5 py-1.5 text-xs text-destructive hover:bg-destructive/10"
                    >
                      <LogOut className="h-3.5 w-3.5" /> Leave
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedGroupId(null);
                      setDetail(null);
                    }}
                    className="rounded-lg border border-border px-2.5 py-1.5 text-xs hover:bg-accent"
                  >
                    Back to Groups
                  </button>
                </div>
              </div>

              {showReportForm && (
                <form
                  onSubmit={handleSubmitReport}
                  className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-background/70 p-3"
                >
                  <input
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value)}
                    placeholder="Reason for reporting group or message…"
                    className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs outline-none focus:border-primary"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-destructive px-3 py-1.5 text-xs font-semibold text-destructive-foreground"
                  >
                    Send Report
                  </button>
                </form>
              )}

              <div className="mb-4 max-h-96 min-h-[260px] space-y-2.5 overflow-y-auto rounded-xl border border-border bg-background/50 p-3">
                {loadingDetail ? (
                  <p className="py-10 text-center text-xs text-muted-foreground">
                    Loading group messages…
                  </p>
                ) : detail.messages.length === 0 ? (
                  <p className="py-10 text-center text-xs text-muted-foreground">
                    No messages yet in your verified age space. Say hello!
                  </p>
                ) : (
                  detail.messages.map((m) => {
                    const isMine = m.senderId === user?.id;
                    const canMod = detail.group.ownerUserId === user?.id || user?.role === "admin";
                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col ${isMine ? "items-end" : "items-start"}`}
                      >
                        <div
                          className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-sm ${
                            isMine
                              ? "bg-primary text-primary-foreground"
                              : "border border-border bg-card text-foreground"
                          }`}
                        >
                          <div className="mb-0.5 flex items-center gap-1.5 text-[11px] opacity-80">
                            <span className="font-semibold">{m.senderUsername}</span>
                            {m.senderIsPremium && <Crown className="h-3 w-3 text-amber-400" />}
                            {canMod && !isMine && (
                              <button
                                type="button"
                                title="Delete message"
                                onClick={() =>
                                  void handleModerate("delete_message", { messageId: m.id })
                                }
                                className="ml-1 opacity-70 hover:opacity-100"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                          <p className="break-words">{m.body}</p>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <form onSubmit={handleSendMessage} className="flex gap-2">
                <input
                  value={msgText}
                  onChange={(e) => setMsgText(e.target.value)}
                  maxLength={1200}
                  placeholder="Write a message to the group…"
                  className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
                />
                <button
                  type="submit"
                  disabled={sendingMsg || !msgText.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-brand px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
                >
                  <Send className="h-4 w-4" /> Send
                </button>
              </form>
            </Panel>

            <div className="space-y-4">
              <Panel title="Group Rules">
                <ul className="space-y-2 text-xs text-muted-foreground">
                  {detail.group.rules.map((r, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                      <span>{r}</span>
                    </li>
                  ))}
                </ul>
              </Panel>

              {(detail.group.ownerUserId === user?.id || user?.role === "admin") &&
                detail.pendingRequests.length > 0 && (
                  <Panel title={`Pending Requests (${detail.pendingRequests.length})`}>
                    <div className="space-y-2">
                      {detail.pendingRequests.map((req) => (
                        <div
                          key={req.userId}
                          className="flex items-center justify-between gap-2 rounded-lg border border-border p-2 text-xs"
                        >
                          <span className="truncate font-medium">{req.username}</span>
                          <div className="flex gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                void handleModerate("approve_member", { targetUserId: req.userId })
                              }
                              className="rounded bg-emerald-500/20 p-1 text-emerald-500 hover:bg-emerald-500/30"
                              title="Approve"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleModerate("decline_member", { targetUserId: req.userId })
                              }
                              className="rounded bg-destructive/20 p-1 text-destructive hover:bg-destructive/30"
                              title="Decline & refund"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </Panel>
                )}

              <Panel title={`Members (${detail.members.length})`}>
                <div className="space-y-2">
                  {detail.members.map((m) => {
                    const canRemove =
                      (detail.group.ownerUserId === user?.id || user?.role === "admin") &&
                      m.userId !== detail.group.ownerUserId;
                    return (
                      <div
                        key={m.userId}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="flex items-center gap-1.5 truncate font-medium">
                          {m.username}
                          {m.isPremium && <Crown className="h-3 w-3 text-amber-400" />}
                          {m.role === "owner" && (
                            <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[10px] text-primary">
                              Owner
                            </span>
                          )}
                        </span>
                        {canRemove && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleModerate("remove_member", { targetUserId: m.userId })
                            }
                            className="text-destructive hover:underline"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </Panel>
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setTab("official")}
                  className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                    tab === "official"
                      ? "bg-primary text-primary-foreground"
                      : "border border-border bg-card text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Official ₹15 Communities ({officialGroups.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTab("community")}
                  className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                    tab === "community"
                      ? "bg-primary text-primary-foreground"
                      : "border border-border bg-card text-muted-foreground hover:text-foreground"
                  }`}
                >
                  User-Created Groups ({communityGroups.length})
                </button>
              </div>
              {isRegistered && (
                <Link to="/wallet" className="text-xs font-medium text-primary hover:underline">
                  Wallet balance: ₹{(user?.walletBalanceInr ?? 0).toFixed(2)} · Top up
                </Link>
              )}
            </div>

            {loading ? (
              <p className="py-12 text-center text-sm text-muted-foreground">
                Loading communities…
              </p>
            ) : displayedGroups.length === 0 ? (
              <Panel className="py-12 text-center">
                <Layers className="mx-auto mb-3 h-8 w-8 text-primary" />
                <p className="font-display font-semibold">No user-created groups yet</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Be the first to start a community group for ₹10 from your Wallet.
                </p>
              </Panel>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {displayedGroups.map((g) => (
                  <Panel key={g.id} className="flex flex-col justify-between gap-4">
                    <div>
                      {g.coverImageUrl && (
                        <img
                          src={g.coverImageUrl}
                          alt={g.name}
                          className="mb-3 h-32 w-full rounded-xl border border-border object-cover"
                        />
                      )}
                      <div className="flex items-start justify-between gap-2">
                        <span className="rounded-md bg-primary/15 px-2 py-0.5 text-[11px] font-semibold text-primary">
                          {g.category}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-0.5 text-[11px] font-semibold tabular-nums">
                          {g.visibility === "private" && <Lock className="h-3 w-3" />}
                          {g.entryFeeInr > 0 ? `₹${g.entryFeeInr} Entry` : "Free"}
                        </span>
                      </div>
                      <h3 className="mt-3 font-display text-base font-bold">{g.name}</h3>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        {g.description}
                      </p>
                    </div>

                    <div className="space-y-3 border-t border-border pt-3">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3.5 w-3.5" /> {g.memberCount} members
                        </span>
                        <span>By {g.ownerUsername}</span>
                      </div>
                      {g.myMembershipStatus === "active" ? (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedGroupId(g.id);
                            void loadGroupDetail(g.id);
                          }}
                          className="w-full rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground"
                        >
                          Open Group Chat
                        </button>
                      ) : g.myMembershipStatus === "pending" ? (
                        <button
                          type="button"
                          disabled
                          className="w-full rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-500"
                        >
                          Approval Pending
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleJoin(g)}
                          className="w-full rounded-lg bg-gradient-brand px-3 py-2 text-xs font-semibold text-primary-foreground shadow-glow"
                        >
                          {g.entryFeeInr > 0
                            ? `Join Group · Pay ₹${g.entryFeeInr}`
                            : "Join Group Free"}
                        </button>
                      )}
                    </div>
                  </Panel>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
