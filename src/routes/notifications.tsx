import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import {
  Bell,
  CheckCheck,
  Crown,
  Gift,
  Layers,
  Megaphone,
  MessageCircle,
  PhoneMissed,
  Settings,
  ShieldAlert,
  UserCheck,
  UserPlus,
  VideoOff,
  Wallet,
} from "lucide-react";
import { AppShell, EmptyState } from "@/components/gl/AppShell";
import { useAuth } from "@/context/AuthContext";
import type { AppNotification } from "@/lib/types";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/notifications")({
  head: () =>
    pageHead(
      "Notifications",
      "Missed calls, direct messages, friend activity, wallet updates, and announcements.",
    ),
  component: NotificationsPage,
});

function NotificationsPage() {
  const {
    user,
    notifications,
    unreadNotificationsCount,
    hasMoreNotifications,
    loadingMoreNotifications,
    loadMoreNotifications,
    markNotificationsRead,
  } = useAuth();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<"all" | "unread" | "announcements">("all");

  const iconFor = (type: AppNotification["type"]) => {
    if (type === "missed_video_call") return VideoOff;
    if (type === "missed_audio_call") return PhoneMissed;
    if (type === "friend_request" || type === "friend_accepted") return UserPlus;
    if (type === "friend_online") return UserCheck;
    if (type === "direct_message") return MessageCircle;
    if (type === "group_join" || type === "group_invite") return Layers;
    if (type === "wallet_credit" || type === "wallet_debit") return Wallet;
    if (type === "referral_reward") return Gift;
    if (type === "premium_approved" || type === "premium_expiring") return Crown;
    if (type === "announcement") return Megaphone;
    if (type === "moderation" || type === "report_reviewed") return ShieldAlert;
    return Bell;
  };

  const filtered = notifications.filter((item) => {
    if (filter === "unread") return !item.readAt;
    if (filter === "announcements") return item.type === "announcement";
    return true;
  });

  const handleOpen = (item: AppNotification) => {
    if (!item.readAt) {
      void markNotificationsRead([item.id]);
    }
    if (item.targetUrl && item.targetUrl.startsWith("/")) {
      void navigate({ to: item.targetUrl as "/" });
    }
  };

  return (
    <AppShell
      title="Notifications"
      actions={
        <div className="flex items-center gap-2">
          <Link
            to="/settings"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs hover:bg-accent"
          >
            <Settings className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Preferences</span>
          </Link>
          {unreadNotificationsCount > 0 && (
            <button
              type="button"
              onClick={() => void markNotificationsRead()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs hover:bg-accent"
            >
              <CheckCheck className="h-3.5 w-3.5" /> Mark all read
            </button>
          )}
        </div>
      }
    >
      <div className="mx-auto max-w-2xl space-y-4">
        {user && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl border border-border bg-card p-1 text-xs">
              {(
                [
                  ["all", `All (${notifications.length})`],
                  ["unread", `Unread (${unreadNotificationsCount})`],
                  ["announcements", "Announcements"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${
                    filter === key
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground">
              DM message text previews are hidden unless enabled in{" "}
              <Link to="/settings" className="text-primary hover:underline">
                Settings
              </Link>
              .
            </p>
          </div>
        )}

        {!user ? (
          <EmptyState
            icon={Bell}
            title="Sign in for notifications"
            text="Missed calls, messages, friend requests, and announcements appear here."
          >
            <Link to="/auth" className="text-sm text-primary hover:underline">
              Log in / Sign up
            </Link>
          </EmptyState>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Bell}
            title="You're all caught up"
            text={
              filter === "unread"
                ? "No unread notifications right now."
                : "Missed calls, friend alerts, wallet events, and platform announcements appear here."
            }
          />
        ) : (
          <ul className="space-y-2.5">
            {filtered.map((item) => {
              const Icon = iconFor(item.type);
              const isMissed =
                item.type === "missed_audio_call" || item.type === "missed_video_call";
              const isAnnouncement = item.type === "announcement";
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => handleOpen(item)}
                    className={`flex w-full items-start gap-3 rounded-2xl border p-4 text-left transition-colors hover:border-primary/50 ${
                      item.readAt
                        ? "border-border bg-card/70"
                        : "border-primary/50 bg-card shadow-sm"
                    }`}
                  >
                    <span
                      className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full ${
                        isMissed
                          ? "bg-destructive/15 text-destructive"
                          : isAnnouncement
                            ? "bg-amber-500/15 text-amber-400"
                            : "bg-accent text-primary"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="flex items-center gap-2 text-sm font-semibold">
                          <span>{item.title}</span>
                          {!item.readAt && <span className="h-2 w-2 rounded-full bg-primary" />}
                        </p>
                        <span className="shrink-0 text-[11px] text-muted-foreground">
                          {new Date(item.createdAt).toLocaleString([], {
                            month: "short",
                            day: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">{item.body}</p>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {user && hasMoreNotifications && (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => void loadMoreNotifications()}
              disabled={loadingMoreNotifications}
              className="rounded-lg border border-border px-4 py-2 text-xs font-medium hover:bg-accent disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loadingMoreNotifications ? "Loading…" : "Load older notifications"}
            </button>
          </div>
        )}
      </div>
    </AppShell>
  );
}
