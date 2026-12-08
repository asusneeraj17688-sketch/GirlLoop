import { createFileRoute, Link } from "@tanstack/react-router";
import { Lock, Shield, Sparkles, UsersRound, Video } from "lucide-react";
import { AdSlot } from "@/components/gl/AdSlot";
import { AnnouncementBar, ThemeToggleButton } from "@/components/gl/AppShell";
import { LiveActiveUsersCounter } from "@/components/gl/LiveActiveUsersCounter";
import { Logo } from "@/components/gl/Logo";
import { useAuth } from "@/context/AuthContext";
import { INTERESTS } from "@/lib/demo-data";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "GirlLoop — Moderated communities & friends" },
      {
        name: "description",
        content:
          "A private preview for moderated communities and friend-first connections. Public account creation is not yet open.",
      },
      { property: "og:title", content: "GirlLoop — Random chat, real connections" },
      {
        property: "og:description",
        content: "A private preview for moderated communities and friend-first connections.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

const FEATURES = [
  {
    icon: UsersRound,
    title: "Moderated communities",
    text: "Explore topic-based spaces with community rules and reporting controls.",
  },
  {
    icon: UsersRound,
    title: "Friend-first connections",
    text: "Messaging is designed for mutually accepted friendships, not random stranger matching.",
  },
  {
    icon: Video,
    title: "Private friend calls",
    text: "Where calling is enabled, calls are limited to mutually accepted friends. Random video is unavailable.",
  },
  {
    icon: Sparkles,
    title: "Shared interests",
    text: "Find communities around topics you care about and take part at your own pace.",
  },
  {
    icon: Lock,
    title: "Account protections",
    text: "Server-side sessions, account restrictions and privacy controls help protect member accounts.",
  },
  {
    icon: Shield,
    title: "Private preview status",
    text: "Public registration remains closed while age assurance and independent safety and privacy reviews are pending.",
  },
];

function Landing() {
  const { websiteConfig } = useAuth();
  const { branding, contentPages, downloadMaintenance, chatExperience } = websiteConfig;

  return (
    <div
      className="relative min-h-screen overflow-hidden bg-background"
      style={
        branding.homepageBackgroundUrl
          ? {
              backgroundImage: `linear-gradient(to bottom, rgba(7,12,26,0.85), rgba(7,12,26,0.94)), url(${branding.homepageBackgroundUrl})`,
              backgroundSize: "cover",
              backgroundPosition: "center",
            }
          : undefined
      }
    >
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[820px] -translate-x-1/2 rounded-full bg-gradient-brand opacity-25 blur-3xl"
      />
      <header className="relative mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Logo />
        <nav className="flex items-center gap-2 text-sm">
          <ThemeToggleButton />
          <Link
            to="/groups"
            className="hidden px-3 py-2 text-muted-foreground hover:text-foreground sm:block"
          >
            Groups
          </Link>
          <Link
            to="/download"
            className="hidden px-3 py-2 text-muted-foreground hover:text-foreground sm:block"
          >
            Get App
          </Link>
          <Link
            to="/app"
            className="hidden px-3 py-2 text-muted-foreground hover:text-foreground md:block"
          >
            Dashboard
          </Link>
          <Link to="/safety" className="px-3 py-2 text-muted-foreground hover:text-foreground">
            Safety
          </Link>
          <Link
            to="/auth"
            className="rounded-full bg-gradient-brand px-4 py-2 font-medium text-primary-foreground shadow-glow"
          >
            Administrator sign in
          </Link>
        </nav>
      </header>

      <AnnouncementBar message={chatExperience.maintenanceNotice} />

      {downloadMaintenance.maintenanceMode && (
        <div className="relative mx-auto max-w-4xl px-5">
          <div className="rounded-2xl border border-amber-500/40 bg-amber-500/15 px-4 py-3 text-center text-xs text-amber-200">
            <strong className="font-semibold">Scheduled Maintenance: </strong>
            {downloadMaintenance.maintenanceMessage}
          </div>
        </div>
      )}

      <section className="relative mx-auto max-w-4xl px-5 pb-16 pt-16 text-center md:pt-24">
        <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card/60 px-3 py-1 text-xs text-muted-foreground">
          <span className="h-2 w-2 rounded-full bg-success" />{" "}
          {branding.tagline || "Private preview · moderated communities"}
        </span>
        {branding.homepageBannerUrl && (
          <div className="mx-auto mt-6 max-w-3xl overflow-hidden rounded-2xl border border-border">
            <img
              src={branding.homepageBannerUrl}
              alt={`${branding.appName} featured banner`}
              className="max-h-56 w-full object-cover"
            />
          </div>
        )}
        <h1 className="mt-6 font-display text-5xl font-bold leading-[1.05] tracking-tight md:text-6xl">
          {contentPages.homepageHeroTitle || (
            <>
              Talk to someone <span className="text-gradient-brand">new</span>,<br />
              right now.
            </>
          )}
        </h1>
        <p className="mx-auto mt-6 max-w-xl text-lg text-muted-foreground">
          {contentPages.homepageHeroSubtitle}
        </p>
        <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link
            to="/about"
            className="inline-flex items-center gap-2 rounded-full bg-gradient-brand px-7 py-3.5 font-semibold text-primary-foreground shadow-glow transition-transform hover:scale-[1.03]"
          >
            <UsersRound className="h-4 w-4" /> About {branding.appName || "GirlLoop"}
          </Link>
          <Link
            to="/safety"
            className="inline-flex items-center gap-2 rounded-full border border-border bg-card/70 px-7 py-3.5 font-medium hover:bg-card"
          >
            <Shield className="h-4 w-4 text-primary" /> Read safety information
          </Link>
        </div>
        <div className="mx-auto mt-8 max-w-xl text-left">
          <LiveActiveUsersCounter />
        </div>
        <div className="mx-auto mt-5 max-w-2xl text-left">
          <AdSlot slot="homepage_banner" />
        </div>
        <div className="mx-auto mt-12 flex max-w-2xl flex-wrap justify-center gap-2">
          {INTERESTS.slice(0, 10).map((i) => (
            <span
              key={i}
              className="rounded-full border border-border bg-card/50 px-3 py-1 text-sm text-muted-foreground"
            >
              {i}
            </span>
          ))}
        </div>
      </section>

      <section className="relative mx-auto max-w-6xl px-5 pb-20">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.slice(0, 6).map(({ icon: Icon, title, text }) => (
            <div key={title} className="rounded-2xl border border-border bg-card/70 p-6">
              <Icon className="h-5 w-5 text-primary" />
              <h3 className="mt-4 font-display text-lg font-semibold">{title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{text}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t border-border px-5 py-8 text-center text-sm text-muted-foreground">
        <p>{branding.footerText || `© ${branding.appName} · girlloop.online`}</p>
        <div className="mt-3 flex flex-wrap justify-center gap-5 text-xs">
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
          <a href="/contact" className="hover:text-foreground">
            Contact &amp; Support
          </a>
          <Link to="/download" className="hover:text-foreground">
            Get App
          </Link>
        </div>
      </footer>
    </div>
  );
}
