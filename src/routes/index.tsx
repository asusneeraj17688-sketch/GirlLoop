import { createFileRoute, Link } from "@tanstack/react-router";
import { Lock, Shield, Shuffle, Sparkles, UsersRound, Zap } from "lucide-react";
import { Logo } from "@/components/gl/Logo";
import { INTERESTS } from "@/lib/demo-data";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "GirlLoop — Random chat, real connections" },
      {
        name: "description",
        content:
          "Meet new people instantly. Match by interests, chat one-on-one, join rooms — with age-safe matching built in.",
      },
      { property: "og:title", content: "GirlLoop — Random chat, real connections" },
      {
        property: "og:description",
        content: "Meet new people instantly. Match by interests, with age-safe matching built in.",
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
    title: "One tap to connect",
    text: "Hit Start and get paired with someone new. Not vibing? Next.",
  },
  {
    icon: Sparkles,
    title: "Interest matching",
    text: "Pick what you love and we'll pair you with people who share it.",
  },
  {
    icon: UsersRound,
    title: "Community rooms",
    text: "Drop into topic rooms when you want a group conversation.",
  },
  {
    icon: Shield,
    title: "Age-safe by design",
    text: "Teens and adults have separate spaces. They are never matched.",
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
  return (
    <div className="relative min-h-screen overflow-hidden bg-background">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[820px] -translate-x-1/2 rounded-full bg-gradient-brand opacity-25 blur-3xl"
      />
      <header className="relative mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Logo />
        <nav className="flex items-center gap-2 text-sm">
          <Link
            to="/premium"
            className="hidden px-3 py-2 text-muted-foreground hover:text-foreground sm:block"
          >
            Premium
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

      <section className="relative mx-auto max-w-4xl px-5 pb-16 pt-16 text-center md:pt-24">
        <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card/60 px-3 py-1 text-xs text-muted-foreground">
          <span className="h-2 w-2 rounded-full bg-success" /> Random chat, reimagined
        </span>
        <h1 className="mt-6 font-display text-5xl font-bold leading-[1.05] tracking-tight md:text-7xl">
          Talk to someone <span className="text-gradient-brand">new</span>,<br />
          right now.
        </h1>
        <p className="mx-auto mt-6 max-w-xl text-lg text-muted-foreground">
          GirlLoop pairs you with a stranger who shares your interests. Chat, skip, or make a friend
          — in a space that keeps you safe.
        </p>
        <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link
            to="/chat"
            className="inline-flex items-center gap-2 rounded-full bg-gradient-brand px-7 py-3.5 font-semibold text-primary-foreground shadow-glow transition-transform hover:scale-[1.03]"
          >
            <Shuffle className="h-4 w-4" /> Start chatting
          </Link>
          <Link
            to="/auth"
            search={{ mode: "signup" }}
            className="rounded-full border border-border px-7 py-3.5 font-medium hover:bg-card"
          >
            Create account
          </Link>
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
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <div key={title} className="rounded-2xl border border-border bg-card/70 p-6">
              <Icon className="h-5 w-5 text-primary" />
              <h3 className="mt-4 font-display text-lg font-semibold">{title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{text}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t border-border py-8 text-center text-sm text-muted-foreground">
        © GirlLoop · girlloop.online ·{" "}
        <Link to="/settings" className="hover:text-foreground">
          Safety
        </Link>
      </footer>
    </div>
  );
}
