import { createFileRoute, Link } from "@tanstack/react-router";
import { Lock, Shield, Shuffle, Sparkles, UsersRound, Video, Zap } from "lucide-react";
import { AdSlot } from "@/components/gl/AdSlot";
import { PublicDownloadAppLink, ThemeToggleButton } from "@/components/gl/AppShell";
import { LiveActiveUsersCounter } from "@/components/gl/LiveActiveUsersCounter";
import { Logo } from "@/components/gl/Logo";
import { useAuth } from "@/context/AuthContext";
import { INTERESTS } from "@/lib/demo-data";
import { BRAND_NAME, BRAND_TAGLINE, replaceLegacyBrand } from "@/lib/brand";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: `${BRAND_NAME} — ${BRAND_TAGLINE}` },
      {
        name: "description",
        content:
          "Meet new people. Make real friends. Join moderated communities, send private messages, and call accepted friends.",
      },
      { property: "og:site_name", content: BRAND_NAME },
      { property: "og:title", content: `${BRAND_NAME} — ${BRAND_TAGLINE}` },
      {
        property: "og:description",
        content:
          "Meet new people. Make real friends in moderated communities and private friend connections.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

const FEATURES = [
  {
    icon: Shuffle,
    title: "Friends and friend requests",
    text: "Find people within the available community spaces, send friend requests, and stay connected with accepted friends.",
  },
  {
    icon: Video,
    title: "Private video calls with friends",
    text: "Use audio and video calls with accepted friends. Random stranger video connections are unavailable.",
  },
  {
    icon: Sparkles,
    title: "Optional interests",
    text: "Pick what you love or skip anytime — general discovery is always open.",
  },
  {
    icon: UsersRound,
    title: "Community rooms",
    text: "Drop into topic rooms when you want a group conversation.",
  },
  {
    icon: Shield,
    title: "Age-safe by design",
    text: "Teens and adults have separate spaces and are never matched.",
  },
  {
    icon: Lock,
    title: "Private by default",
    text: "No real names, no public feeds. You choose what to share.",
  },
  {
    icon: Zap,
    title: "Block & report",
    text: "One tap to block or report. Moderators review every report.",
  },
];

function Landing() {
  const { websiteConfig } = useAuth();
  const { branding, contentPages, downloadMaintenance } = websiteConfig;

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
      <header className="relative mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5 sm:py-5">
        <Logo />
        <nav className="flex min-w-0 flex-wrap items-center justify-end gap-1.5 text-sm sm:gap-2">
          <ThemeToggleButton />
          <Link
            to="/groups"
            className="hidden px-3 py-2 text-muted-foreground hover:text-foreground sm:block"
          >
            Groups
          </Link>
          <PublicDownloadAppLink className="hidden sm:inline-flex" />
          <Link
            to="/app"
            className="hidden px-3 py-2 text-muted-foreground hover:text-foreground md:block"
          >
            Dashboard
          </Link>
          <Link to="/auth" className="px-3 py-2 text-muted-foreground hover:text-foreground">
            Log in
          </Link>
          <Link
            to="/auth"
            search={{ mode: "signup" }}
            className="rounded-full bg-gradient-brand px-4 py-2 font-medium text-primary-foreground shadow-glow"
          >
            Sign up
          </Link>
        </nav>
      </header>

      {branding.announcementBarEnabled && branding.announcementBarText.trim() && (
        <div className="relative mx-auto max-w-6xl px-5">
          <a
            href={branding.announcementBarUrl || "/support"}
            className="block rounded-lg border border-primary/25 bg-primary/10 px-4 py-2 text-center text-xs font-medium text-foreground transition-colors hover:bg-primary/15"
          >
            {replaceLegacyBrand(branding.announcementBarText)}
          </a>
        </div>
      )}

      {downloadMaintenance.maintenanceMode && (
        <div className="relative mx-auto max-w-4xl px-5">
          <div className="rounded-2xl border border-amber-500/40 bg-amber-500/15 px-4 py-3 text-center text-xs text-amber-200">
            <strong className="font-semibold">Scheduled Maintenance: </strong>
            {replaceLegacyBrand(downloadMaintenance.maintenanceMessage)}
          </div>
        </div>
      )}

      <section className="relative mx-auto max-w-4xl px-5 pb-16 pt-16 text-center md:pt-24">
        <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card/60 px-3 py-1 text-xs text-muted-foreground">
          <span className="h-2 w-2 rounded-full bg-success" /> {BRAND_TAGLINE}
        </span>
        {branding.homepageBannerUrl && (
          <div className="mx-auto mt-6 max-w-3xl overflow-hidden rounded-2xl border border-border">
            <img
              src={branding.homepageBannerUrl}
              alt={`${BRAND_NAME} featured banner`}
              className="max-h-56 w-full object-cover"
            />
          </div>
        )}
        <h1 className="mt-6 break-words font-display text-4xl font-bold leading-[1.08] tracking-tight sm:text-5xl md:text-6xl">
          {replaceLegacyBrand(contentPages.homepageHeroTitle) || (
            <>
              Talk to someone <span className="text-gradient-brand">new</span>,<br />
              right now.
            </>
          )}
        </h1>
        <p className="mx-auto mt-6 max-w-xl text-lg text-muted-foreground">
          {replaceLegacyBrand(contentPages.homepageHeroSubtitle)}
        </p>
        <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link
            to="/app"
            className="inline-flex items-center justify-center gap-2 rounded-full bg-gradient-brand px-5 py-3.5 text-center font-semibold text-primary-foreground shadow-glow transition-transform hover:scale-[1.01] sm:px-7"
          >
            <Shuffle className="h-4 w-4" /> Open {BRAND_NAME}
          </Link>
          <Link
            to="/video-chat"
            className="inline-flex items-center justify-center gap-2 rounded-full border border-border bg-card/70 px-5 py-3.5 text-center font-medium hover:bg-card sm:px-7"
          >
            <Video className="h-4 w-4 text-primary" /> Private calling options
          </Link>
          <PublicDownloadAppLink className="min-h-[48px] rounded-full px-6 sm:hidden" />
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
        <p>{replaceLegacyBrand(branding.footerText || `© ${BRAND_NAME}`)}</p>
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
          <PublicDownloadAppLink className="hidden sm:inline-flex" />
          <a href="/support" className="hover:text-foreground">
            Contact Support
          </a>
        </div>
      </footer>
    </div>
  );
}
