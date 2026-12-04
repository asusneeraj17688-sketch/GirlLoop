import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import {
  Bell,
  Crown,
  Home,
  MessageCircle,
  Settings,
  Shield,
  Shuffle,
  Users,
  UsersRound,
} from "lucide-react";
import { Logo } from "./Logo";

const NAV = [
  { to: "/app", label: "Home", icon: Home },
  { to: "/chat", label: "Random chat", icon: Shuffle },
  { to: "/rooms", label: "Rooms", icon: UsersRound },
  { to: "/friends", label: "Friends", icon: Users },
  { to: "/messages", label: "Messages", icon: MessageCircle },
  { to: "/notifications", label: "Notifications", icon: Bell },
  { to: "/premium", label: "Premium", icon: Crown },
  { to: "/settings", label: "Privacy & safety", icon: Settings },
  { to: "/admin", label: "Admin", icon: Shield },
] as const;

const MOBILE = [NAV[0], NAV[1], NAV[2], NAV[4], NAV[7]] as const;

export function AppShell({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-background md:grid md:grid-cols-[240px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-screen flex-col border-r border-sidebar-border bg-sidebar p-4 md:flex">
        <div className="px-2 pb-6">
          <Logo />
        </div>
        <nav className="flex flex-col gap-1">
          {NAV.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground"
              activeProps={{ className: "bg-sidebar-accent !text-foreground" }}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {label}
            </Link>
          ))}
        </nav>
        <Link
          to="/profile"
          className="mt-auto flex items-center gap-3 rounded-lg border border-border p-3 text-sm hover:bg-sidebar-accent"
        >
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gradient-brand font-semibold text-primary-foreground">
            Y
          </span>
          <span className="min-w-0">
            <span className="block truncate font-medium">Your profile</span>
            <span className="block text-xs text-muted-foreground">Edit details</span>
          </span>
        </Link>
      </aside>
      <div className="flex min-h-screen flex-col pb-16 md:pb-0">
        <header className="sticky top-0 z-10 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border bg-background/80 px-4 py-3 backdrop-blur md:px-8">
          <h1 className="truncate font-display text-xl font-semibold">{title}</h1>
          <div className="flex items-center gap-2">{actions}</div>
        </header>
        <main className="flex-1 px-4 py-6 md:px-8">{children}</main>
      </div>
      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-border bg-sidebar md:hidden">
        {MOBILE.map(({ to, label, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            className="flex flex-col items-center gap-1 py-2 text-[11px] text-muted-foreground"
            activeProps={{ className: "!text-primary" }}
          >
            <Icon className="h-5 w-5" />
            {label.split(" ")[0]}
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
    <section className={`rounded-2xl border border-border bg-card p-5 ${className}`}>
      {title && <h2 className="mb-4 font-display font-semibold">{title}</h2>}
      {children}
    </section>
  );
}

export function PrototypeNote({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-xs text-muted-foreground">
      <span className="font-semibold text-primary">Prototype · </span>
      {children}
    </p>
  );
}
