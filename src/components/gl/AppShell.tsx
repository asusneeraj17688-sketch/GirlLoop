import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  Crown,
  Gift,
  Home,
  Layers,
  LogOut,
  MessageCircle,
  Moon,
  Settings,
  Smartphone,
  Sparkles,
  Sun,
  UserCheck,
  Users,
  UsersRound,
  Wallet,
} from "lucide-react";
import { AgeGateScreen } from "@/components/gl/AgeGateScreen";
import { useAuth } from "@/context/AuthContext";
import { requiresAgeGate } from "@/lib/age-access";
import { useTheme } from "@/context/ThemeContext";
import { apiRequest } from "@/lib/api-client";
import { formatGenderLabel, formatProfileIdentityBadge } from "@/lib/demo-data";
import { replaceLegacyBrand } from "@/lib/brand";
import { Logo } from "./Logo";

// Note: /admin is intentionally omitted from navigation and only accessible at /admin directly.
const NAV = [
  { to: "/app", label: "Home", icon: Home },
  { to: "/discover", label: "Explore communities", icon: Sparkles },
  { to: "/groups", label: "Groups", icon: Layers },
  { to: "/rooms", label: "Rooms", icon: UsersRound },
  { to: "/friends", label: "Friends", icon: Users },
  { to: "/messages", label: "Messages", icon: MessageCircle },
  { to: "/wallet", label: "Wallet", icon: Wallet },
  { to: "/referrals", label: "Referrals", icon: Gift },
  { to: "/premium", label: "Premium", icon: Crown },
  { to: "/notifications", label: "Notifications", icon: Bell },
  { to: "/support", label: "Contact Support", icon: MessageCircle },
  { to: "/settings", label: "Privacy & safety", icon: Settings },
] as const;

const MOBILE = [
  { to: "/app", label: "Home", icon: Home },
  { to: "/discover", label: "Explore", icon: Sparkles },
  { to: "/friends", label: "Friends", icon: Users },
  { to: "/messages", label: "Messages", icon: MessageCircle },
  { to: "/notifications", label: "Alerts", icon: Bell },
  { to: "/wallet", label: "Wallet", icon: Wallet },
] as const;

export function PublicDownloadAppLink({ className = "" }: { className?: string }) {
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void apiRequest<{
      settings: { isPublished?: boolean; downloadUrl?: string | null };
    }>("/api/download")
      .then(({ settings }) => {
        if (!active || settings.isPublished !== true || typeof settings.downloadUrl !== "string") {
          return;
        }
        try {
          const parsed = new URL(settings.downloadUrl);
          if (parsed.protocol === "https:" && !parsed.username && !parsed.password) {
            setDownloadUrl(parsed.toString());
          }
        } catch {
          setDownloadUrl(null);
        }
      })
      .catch(() => {
        if (active) setDownloadUrl(null);
      });
    return () => {
      active = false;
    };
  }, []);

  if (!downloadUrl) return null;
  return (
    <a
      href={downloadUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Download App"
      className={
        "inline-flex items-center justify-center gap-1.5 rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-primary/15 " +
        className
      }
    >
      <Smartphone className="h-3.5 w-3.5" />
      Download App
    </a>
  );
}

export function ThemeToggleButton({ className = "" }: { className?: string }) {
  const { theme, toggleTheme } = useTheme();
  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={theme === "dark" ? "Switch to Light Theme" : "Switch to Blue Dark Theme"}
      aria-label={theme === "dark" ? "Switch to Light Theme" : "Switch to Blue Dark Theme"}
      className={`inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent ${className}`}
    >
      {theme === "dark" ? (
        <>
          <Sun className="h-3.5 w-3.5 text-amber-400" />
          <span className="hidden sm:inline">Light</span>
        </>
      ) : (
        <>
          <Moon className="h-3.5 w-3.5 text-primary" />
          <span className="hidden sm:inline">Blue Dark</span>
        </>
      )}
    </button>
  );
}

function HeaderNotificationBell() {
  const { user, notifications, unreadNotificationsCount, markNotificationsRead } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  if (!user) return null;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Open notifications"
        aria-expanded={open}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-card text-foreground transition-colors hover:bg-accent"
      >
        <Bell className="h-4 w-4" />
        {unreadNotificationsCount > 0 && (
          <span className="absolute -right-1 -top-1 grid min-w-[18px] place-items-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-4 text-destructive-foreground tabular-nums">
            {unreadNotificationsCount > 99 ? "99+" : unreadNotificationsCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div aria-hidden className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-40 mt-2 w-80 max-w-[90vw] rounded-2xl border border-border bg-popover p-3 shadow-2xl">
            <div className="mb-2 flex items-center justify-between border-b border-border pb-2">
              <p className="font-display text-sm font-semibold">
                Notifications{" "}
                {unreadNotificationsCount > 0 && (
                  <span className="ml-1 rounded-full bg-primary/15 px-1.5 py-0.5 text-[11px] font-semibold text-primary tabular-nums">
                    {unreadNotificationsCount} new
                  </span>
                )}
              </p>
              {unreadNotificationsCount > 0 && (
                <button
                  type="button"
                  onClick={() => void markNotificationsRead()}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                >
                  <CheckCheck className="h-3 w-3" /> Mark all read
                </button>
              )}
            </div>

            {notifications.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">
                You&apos;re all caught up.
              </p>
            ) : (
              <ul className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
                {notifications.slice(0, 6).map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        if (!item.readAt) {
                          void markNotificationsRead([item.id]);
                        }
                        if (item.targetUrl && item.targetUrl.startsWith("/")) {
                          void navigate({ to: item.targetUrl as "/" });
                        } else {
                          void navigate({ to: "/notifications" });
                        }
                      }}
                      className={`w-full rounded-xl border p-2.5 text-left transition-colors hover:bg-accent ${
                        item.readAt
                          ? "border-border/60 bg-background/40"
                          : "border-primary/40 bg-primary/10"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-semibold text-foreground">
                          {replaceLegacyBrand(item.title)}
                        </p>
                        {!item.readAt && (
                          <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-primary" />
                        )}
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground">
                        {replaceLegacyBrand(item.body)}
                      </p>
                      <p className="mt-1 text-[10px] text-muted-foreground/80">
                        {new Date(item.createdAt).toLocaleString([], {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-2 border-t border-border pt-2 text-center">
              <Link
                to="/notifications"
                onClick={() => setOpen(false)}
                className="text-xs font-medium text-primary hover:underline"
              >
                Open full notifications center →
              </Link>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export function AppShell({
  title,
  actions,
  requireAgeGate = true,
  children,
}: {
  title: string;
  actions?: ReactNode;
  requireAgeGate?: boolean;
  children: ReactNode;
}) {
  const { user, loading, logout, websiteConfig, unreadNotificationsCount } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    await navigate({ to: "/auth" });
  };

  if (requireAgeGate && !loading && requiresAgeGate(user)) {
    return <AgeGateScreen />;
  }

  const identityBadge = user
    ? formatProfileIdentityBadge(
        user.profileIdentity,
        user.profileIdentityCustom,
        user.showIdentityOnProfile,
      )
    : null;

  const isMaintenanceActive = websiteConfig.downloadMaintenance.maintenanceMode;

  return (
    <div className="min-h-screen min-h-dvh min-w-0 bg-background xl:grid xl:grid-cols-[248px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-screen flex-col border-r border-sidebar-border bg-sidebar p-4 xl:flex">
        <div className="px-2 pb-4">
          <Logo />
        </div>
        <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto pr-1">
          {NAV.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              className="flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
              activeProps={{ className: "bg-sidebar-accent !text-foreground font-medium" }}
            >
              <span className="flex items-center gap-3">
                <Icon className="h-4 w-4 shrink-0" />
                {label}
              </span>
              {to === "/wallet" && user && !user.isGuest && (
                <span className="rounded-md bg-primary/15 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-primary">
                  ₹{(user.walletBalanceInr ?? 0).toFixed(0)}
                </span>
              )}
              {to === "/notifications" && unreadNotificationsCount > 0 && (
                <span className="rounded-full bg-destructive px-1.5 py-0.5 text-[10px] font-bold text-destructive-foreground tabular-nums">
                  {unreadNotificationsCount > 99 ? "99+" : unreadNotificationsCount}
                </span>
              )}
              {to === "/discover" && (
                <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-400">
                  PRO
                </span>
              )}
            </Link>
          ))}
        </nav>
        <div className="mt-3 space-y-2 border-t border-sidebar-border pt-3">
          <Link
            to="/profile"
            className="flex items-center gap-3 rounded-lg border border-border p-2.5 text-sm hover:bg-sidebar-accent"
          >
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gradient-brand font-semibold text-primary-foreground">
              {user ? user.username.slice(0, 1).toUpperCase() : "R"}
            </span>
            <span className="min-w-0">
              <span className="flex items-center gap-1.5 truncate font-medium">
                <span className="truncate">{user ? user.username : "Guest"}</span>
                {identityBadge && (
                  <span
                    title={identityBadge.label}
                    className="inline-flex shrink-0 items-center rounded border border-border bg-accent px-1 py-0.5 text-[10px] text-muted-foreground"
                  >
                    {identityBadge.symbol}
                  </span>
                )}
                {user?.isPremium && (
                  <span
                    title="Random Loop Premium"
                    className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-amber-400/40 bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-400"
                  >
                    <Crown className="h-2.5 w-2.5" /> PRO
                  </span>
                )}
              </span>
              <span className="block text-xs text-muted-foreground">
                {user
                  ? `${user.ageGroup === "teen" ? "13–17" : "18+"}${user.gender ? ` · ${formatGenderLabel(user.gender)}` : ""}${user.isGuest ? " · Guest" : ""}`
                  : "Edit details"}
              </span>
            </span>
          </Link>
          {user?.isGuest ? (
            <Link
              to="/auth"
              search={{ mode: "signup" }}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-gradient-brand px-3 py-2 text-xs font-medium text-primary-foreground shadow-glow"
            >
              <UserCheck className="h-3.5 w-3.5" /> Save account
            </Link>
          ) : user ? (
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-xs text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
            >
              <LogOut className="h-3.5 w-3.5" /> Log out
            </button>
          ) : null}
        </div>
      </aside>
      <div className="flex min-h-screen min-h-dvh min-w-0 flex-col pb-[calc(4.5rem+env(safe-area-inset-bottom))] xl:pb-0">
        <header className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b border-border bg-background/85 px-3 py-3 backdrop-blur sm:px-4 xl:px-8">
          <h1 className="min-w-0 flex-1 basis-32 truncate font-display text-lg font-semibold sm:text-xl">
            {replaceLegacyBrand(title)}
          </h1>
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5 sm:gap-2">
            <PublicDownloadAppLink className="px-2 py-1.5 text-[11px] sm:px-3 sm:py-2 sm:text-xs" />
            <HeaderNotificationBell />
            <ThemeToggleButton />
            {!loading && (!user || user.isGuest) && (
              <Link
                to="/auth"
                className="rounded-lg bg-gradient-brand px-3 py-1.5 text-xs font-medium text-primary-foreground"
              >
                Log in / Sign up
              </Link>
            )}
            {actions}
          </div>
        </header>
        {isMaintenanceActive && (
          <div className="border-b border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-300 xl:px-8">
            <div className="flex flex-wrap items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span className="font-semibold">Scheduled Maintenance:</span>
              <span>
                {replaceLegacyBrand(websiteConfig.downloadMaintenance.maintenanceMessage)}
              </span>
              {websiteConfig.downloadMaintenance.maintenanceEndEstimate && (
                <span className="opacity-85">
                  · Est. completion: {websiteConfig.downloadMaintenance.maintenanceEndEstimate}
                </span>
              )}
            </div>
          </div>
        )}
        {websiteConfig.branding.announcementBarEnabled &&
          websiteConfig.branding.announcementBarText.trim() && (
            <div className="border-b border-primary/20 bg-primary/10 px-4 py-2 text-center text-xs text-foreground xl:px-8">
              <a
                href={websiteConfig.branding.announcementBarUrl || "/support"}
                className="font-medium hover:underline"
              >
                {replaceLegacyBrand(websiteConfig.branding.announcementBarText)}
              </a>
            </div>
          )}
        <main className="min-w-0 flex-1 px-4 py-6 xl:px-8">{children}</main>
        <footer className="border-t border-border px-4 py-4 text-xs text-muted-foreground xl:px-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p>{replaceLegacyBrand(websiteConfig.branding.footerText)}</p>
            <div className="flex flex-wrap items-center gap-4">
              <Link to="/about" className="hover:text-foreground">
                About
              </Link>
              <Link to="/safety" className="hover:text-foreground">
                Safety
              </Link>
              <Link to="/terms" className="hover:text-foreground">
                Terms
              </Link>
              <Link to="/privacy" className="hover:text-foreground">
                Privacy
              </Link>
              <a href="/support" className="hover:text-foreground">
                Contact Support
              </a>
              {websiteConfig.branding.contactEmail && (
                <a
                  href={`mailto:${websiteConfig.branding.contactEmail}`}
                  className="hover:text-foreground"
                >
                  {websiteConfig.branding.contactEmail}
                </a>
              )}
            </div>
          </div>
        </footer>
      </div>
      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-6 border-t border-border bg-sidebar pb-[env(safe-area-inset-bottom)] xl:hidden">
        {MOBILE.map(({ to, label, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            className="flex min-h-12 flex-col items-center justify-center gap-1 py-2 text-[11px] text-muted-foreground"
            activeProps={{ className: "!text-primary" }}
          >
            <Icon className="h-5 w-5" />
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  text,
  children,
}: {
  icon: typeof Home;
  title: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-border px-6 py-14 text-center">
      <span className="mb-4 grid h-12 w-12 place-items-center rounded-full bg-accent">
        <Icon className="h-5 w-5 text-primary" />
      </span>
      <h3 className="font-display text-lg font-semibold">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">{text}</p>
      {children && <div className="mt-5">{children}</div>}
    </div>
  );
}

export function Panel({
  title,
  children,
  className = "",
}: {
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5 ${className}`}>
      {title && <h2 className="mb-4 font-display font-semibold">{title}</h2>}
      {children}
    </section>
  );
}

export function PrototypeNote({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-xs text-muted-foreground">
      <span className="font-semibold text-primary">Info · </span>
      {children}
    </p>
  );
}
