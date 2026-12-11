import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  MicOff,
  LockKeyhole,
  MessageCircle,
  ShieldCheck,
  UserRound,
  Video,
} from "lucide-react";
import { pageHead } from "@/lib/seo";

type PreviewTab = "home" | "guest" | "text" | "video" | "account" | "safety";
type PreviewState = "checking" | "enabled" | "disabled";
type PreviewAuthState = "checking" | "authorized" | "unauthorized";
type PreviewAuthFailure = "signed_out" | "restricted" | "unavailable";
type OwnPreviewProfile = {
  username: string;
  isGuest: boolean;
  ageGroup: string;
  ageVerified: boolean;
};

const tabs: Array<{ id: PreviewTab; label: string }> = [
  { id: "home", label: "Home" },
  { id: "guest", label: "Guest entry" },
  { id: "text", label: "Random Text" },
  { id: "video", label: "Random Video" },
  { id: "account", label: "Create account" },
  { id: "safety", label: "Safety" },
];

export const Route = createFileRoute("/staging-preview")({
  head: () =>
    pageHead(
      "Authenticated Synthetic Staging Preview",
      "Authorized, read-only synthetic Random Loop interface preview.",
    ),
  component: StagingPreview,
});

function StagingPreview() {
  const [availability, setAvailability] = useState<PreviewState>("checking");
  const [authState, setAuthState] = useState<PreviewAuthState>("checking");
  const [authFailure, setAuthFailure] = useState<PreviewAuthFailure>("signed_out");
  const [ownProfile, setOwnProfile] = useState<OwnPreviewProfile | null>(null);
  const [tab, setTab] = useState<PreviewTab>("home");

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const modeResponse = await fetch("/api/staging/preview-mode", {
          credentials: "omit",
          cache: "no-store",
          headers: { Accept: "application/json" },
        });
        const mode = modeResponse.ok
          ? ((await modeResponse.json()) as { enabled?: boolean; mode?: string })
          : null;
        if (!active) return;
        if (mode?.enabled !== true || mode.mode !== "synthetic_read_only") {
          setAvailability("disabled");
          return;
        }
        setAvailability("enabled");

        const accessResponse = await fetch("/api/staging/preview-access", {
          credentials: "include",
          cache: "no-store",
          headers: { Accept: "application/json" },
        });
        if (!active) return;
        if (!accessResponse.ok) {
          setAuthFailure(accessResponse.status === 401 ? "signed_out" : "restricted");
          setAuthState("unauthorized");
          return;
        }
        const access = (await accessResponse.json()) as {
          allowed?: boolean;
          mode?: string;
          scope?: string[];
          profile?: {
            username?: unknown;
            isGuest?: unknown;
            ageGroup?: unknown;
            ageVerified?: unknown;
          };
        };
        if (
          access.allowed !== true ||
          access.mode !== "read_only" ||
          !access.scope?.includes("own_profile") ||
          !access.scope.includes("home_preview") ||
          !access.profile
        ) {
          setAuthFailure("restricted");
          setAuthState("unauthorized");
          return;
        }
        setOwnProfile({
          username: typeof access.profile.username === "string" ? access.profile.username : "",
          isGuest: access.profile.isGuest === true,
          ageGroup:
            typeof access.profile.ageGroup === "string" ? access.profile.ageGroup : "unknown",
          ageVerified: access.profile.ageVerified === true,
        });
        setAuthState("authorized");
      } catch {
        if (active) {
          setAuthFailure("unavailable");
          setAuthState("unauthorized");
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  if (availability === "checking") {
    return (
      <main className="grid min-h-dvh place-items-center bg-background px-4">
        <p className="text-sm text-muted-foreground">Checking synthetic preview availability…</p>
      </main>
    );
  }

  if (availability !== "enabled") {
    return (
      <main className="grid min-h-dvh place-items-center bg-background px-4 py-10">
        <section className="w-full max-w-md rounded-3xl border border-border bg-card p-7 text-center">
          <LockKeyhole className="mx-auto h-9 w-9 text-muted-foreground" />
          <h1 className="mt-4 font-display text-2xl font-bold">Synthetic preview is disabled</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            This page is available only when the dedicated Staging preview flag is enabled. Your
            account, age declaration and verification status are not used or changed here.
          </p>
          <Link
            to="/demo"
            className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-primary/10 px-4 py-3 text-sm font-semibold text-primary"
          >
            Open Offline UI Demo
          </Link>
          <Link
            to="/"
            className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline"
          >
            <ArrowLeft className="h-4 w-4" /> Return to Random Loop
          </Link>
        </section>
      </main>
    );
  }

  if (authState === "checking") {
    return (
      <main className="grid min-h-dvh place-items-center bg-background px-4">
        <p className="text-sm text-muted-foreground">Checking your authorized Staging session…</p>
      </main>
    );
  }

  if (authState !== "authorized" || !ownProfile) {
    const signedOut = authFailure === "signed_out";
    const unavailable = authFailure === "unavailable";
    return (
      <main className="grid min-h-dvh place-items-center bg-background px-4 py-10">
        <section className="w-full max-w-lg rounded-3xl border border-border bg-card p-7 text-center">
          <LockKeyhole className="mx-auto h-9 w-9 text-muted-foreground" />
          <h1 className="mt-4 font-display text-2xl font-bold">
            {signedOut
              ? "Restricted Staging tester sign-in required"
              : unavailable
                ? "Restricted Staging preview could not be checked"
                : "Restricted Staging preview unavailable for this account"}
          </h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            {signedOut
              ? "This restricted preview is available only to an authenticated, allowlisted Staging tester account that also satisfies all existing eligibility checks."
              : unavailable
                ? "The Staging authorization service could not be reached. No account or age information was changed. You can still inspect the disconnected visual demo."
                : "This account or session does not meet all requirements for the restricted Staging preview, including the existing tester allowlist and applicable age-eligibility checks. Signing in again will not remove those requirements."}
          </p>
          {!signedOut && !unavailable && (
            <p className="mt-3 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-xs leading-5 text-muted-foreground">
              Age classifications, declarations and independent verification records are unchanged.
              Real member access remains restricted.
            </p>
          )}
          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            {signedOut && (
              <Link
                to="/auth"
                search={{ next: "staging-preview" }}
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground"
              >
                Sign in to Staging
              </Link>
            )}
            <Link
              to="/demo"
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-primary/40 bg-primary/10 px-5 py-3 text-sm font-semibold text-primary hover:bg-primary/15"
            >
              Open Offline UI Demo
            </Link>
            <Link
              to="/"
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border px-5 py-3 text-sm font-medium hover:bg-accent"
            >
              Return to Random Loop
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-dvh min-w-0 bg-background text-foreground">
      <div className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-3">
        <div className="mx-auto flex max-w-6xl items-start gap-2 text-xs leading-5 text-amber-200">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            <strong>Synthetic Staging preview only.</strong> No live users, accounts, matching,
            presence, calls, messaging, payments, or camera/microphone access. All names, messages,
            guest IDs and profile details below are fictional demonstration content.
          </p>
        </div>
      </div>

      <header className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-4 sm:px-7">
        <div className="inline-flex items-center gap-2.5" aria-label="Random Loop">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#6d28d9] via-[#3b38d4] to-[#1e3a8a] text-sm font-bold text-white">
            RL
          </span>
          <span className="font-display text-lg font-bold tracking-tight">
            Random <span className="text-[#60a5fa]">Loop</span>
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-200">
            Staging · synthetic only
          </span>
          <Link
            to="/"
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-accent"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Exit preview
          </Link>
        </div>
      </header>

      <div className="mx-auto grid min-w-0 max-w-6xl gap-5 px-4 py-6 sm:px-7 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav
          aria-label="Synthetic preview sections"
          className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3 lg:flex lg:flex-col"
        >
          <p className="col-span-full px-2 pb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Preview sections
          </p>
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              aria-current={tab === item.id ? "page" : undefined}
              className={
                tab === item.id
                  ? "min-h-11 rounded-xl bg-primary/10 px-3 py-3 text-left text-sm font-semibold text-primary"
                  : "min-h-11 rounded-xl border border-border px-3 py-3 text-left text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
              }
            >
              {item.label}
            </button>
          ))}
        </nav>

        <section className="min-w-0 space-y-5">
          {tab === "home" && (
            <>
              <div className="rounded-3xl border border-border bg-card p-6 sm:p-8">
                <div className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Guest-first product preview
                </div>
                <h1 className="mt-4 font-display text-3xl font-bold sm:text-4xl">
                  Meet new people. Make real friends.
                </h1>
                <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">
                  Explore the proposed Random Loop homepage and the guest, text, video and account
                  screens. Every interaction is a visual mock-up and is deliberately non-functional.
                </p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <button
                    type="button"
                    disabled
                    className="min-h-11 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground opacity-60"
                  >
                    Start Chatting · preview
                  </button>
                  <button
                    type="button"
                    disabled
                    className="min-h-11 rounded-xl border border-border px-5 py-3 text-sm font-semibold opacity-60"
                  >
                    How it works
                  </button>
                </div>
              </div>
              <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                <article className="min-w-0 rounded-2xl border border-border bg-card p-5">
                  <UserRound className="h-5 w-5 text-primary" />
                  <h2 className="mt-3 font-semibold">Guest-first entry</h2>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    A compact age declaration and Terms consent, followed by a server-created
                    anonymous Guest identity in the real application.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab("guest")}
                    className="mt-3 text-sm font-semibold text-primary hover:underline"
                  >
                    View Guest entry
                  </button>
                </article>
                <article className="min-w-0 rounded-2xl border border-border bg-card p-5">
                  <MessageCircle className="h-5 w-5 text-primary" />
                  <h2 className="mt-3 font-semibold">Chat mode previews</h2>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    Static text and video layouts with example states. No queue, partner or WebRTC
                    connection is started.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab("text")}
                    className="mt-3 text-sm font-semibold text-primary hover:underline"
                  >
                    View chat screens
                  </button>
                </article>
              </div>
            </>
          )}

          {tab === "guest" && (
            <article className="min-w-0 rounded-3xl border border-border bg-card p-6 sm:p-8">
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                Demonstration only
              </p>
              <h1 className="mt-2 font-display text-2xl font-bold">Continue as a Guest</h1>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                The live application will request the minimum required age declaration and Terms
                consent. This mock screen does not collect or submit anything.
              </p>
              <div className="mt-5 rounded-2xl border border-border bg-background p-4">
                <p className="text-xs text-muted-foreground">Example display identity</p>
                <p className="mt-1 font-mono text-lg font-semibold">Guest #DEMO-2048</p>
                <p className="mt-2 text-xs leading-5 text-muted-foreground">
                  Fictional ID · No account or session has been created by this preview.
                </p>
              </div>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-border p-3 text-sm">
                  Age declaration{" "}
                  <span className="font-semibold text-emerald-400">separate consent</span>
                </div>
                <div className="rounded-xl border border-border p-3 text-sm">
                  Independent age verification{" "}
                  <span className="font-semibold text-amber-300">separate status</span>
                </div>
              </div>
              <button
                type="button"
                disabled
                className="mt-5 min-h-11 w-full rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground opacity-60"
              >
                Continue as Guest · disabled
              </button>
            </article>
          )}

          {tab === "text" && (
            <article className="min-w-0 rounded-3xl border border-border bg-card p-5 sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                    Layout mock-up
                  </p>
                  <h1 className="mt-1 font-display text-2xl font-bold">Random Text Chat</h1>
                </div>
                <span className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground">
                  Preview only
                </span>
              </div>
              <div className="mt-5 space-y-3 rounded-2xl border border-border bg-background p-4">
                <div className="max-w-[85%] rounded-2xl rounded-bl-sm bg-muted p-3 text-sm">
                  Hello! What music do you enjoy?{" "}
                  <span className="mt-1 block text-[10px] text-muted-foreground">Demo Guest A</span>
                </div>
                <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-primary/15 p-3 text-sm">
                  Mostly acoustic and movie soundtracks.{" "}
                  <span className="mt-1 block text-[10px] text-muted-foreground">Demo Guest B</span>
                </div>
                <div className="max-w-[85%] rounded-2xl rounded-bl-sm bg-muted p-3 text-sm">
                  Nice! Have you found any good playlists recently?{" "}
                  <span className="mt-1 block text-[10px] text-muted-foreground">Demo Guest A</span>
                </div>
              </div>
              <div className="mt-4 flex min-w-0 flex-wrap gap-2">
                <input
                  aria-label="Disabled message example"
                  disabled
                  value="Messaging is disabled in preview"
                  className="min-w-0 flex-1 rounded-xl border border-border bg-background px-3 py-3 text-sm opacity-60"
                />
                <button
                  type="button"
                  disabled
                  className="min-h-11 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground opacity-60"
                >
                  Send
                </button>
                <button
                  type="button"
                  disabled
                  className="min-h-11 rounded-xl border border-border px-4 py-3 text-sm opacity-60"
                >
                  Next
                </button>
              </div>
            </article>
          )}

          {tab === "video" && (
            <article className="min-w-0 rounded-3xl border border-border bg-card p-5 sm:p-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                    Layout mock-up
                  </p>
                  <h1 className="mt-1 font-display text-2xl font-bold">Random Video Chat</h1>
                </div>
                <span className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground">
                  Not connected
                </span>
              </div>
              <div className="mt-5 grid min-w-0 gap-3 sm:grid-cols-2">
                <div className="grid aspect-video min-w-0 place-items-center rounded-2xl border border-border bg-muted/60">
                  <div className="text-center">
                    <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-primary/15 text-2xl font-bold text-primary">
                      A
                    </div>
                    <p className="mt-2 text-sm font-medium">Demo Guest A</p>
                  </div>
                </div>
                <div className="grid aspect-video min-w-0 place-items-center rounded-2xl border border-border bg-muted/60">
                  <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-secondary text-2xl font-bold">
                    B
                  </div>
                  <p className="mt-2 text-sm font-medium">Demo Guest B</p>
                </div>
              </div>
              <p className="mt-4 text-sm leading-6 text-muted-foreground">
                No camera or microphone permission is requested in this preview. These tiles are
                static illustrations, not video streams.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border px-4 py-3 text-sm opacity-60"
                >
                  <Camera className="h-4 w-4" /> Camera off
                </button>
                <button
                  type="button"
                  disabled
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border px-4 py-3 text-sm opacity-60"
                >
                  <MicOff className="h-4 w-4" /> Microphone off
                </button>
                <button
                  type="button"
                  disabled
                  className="min-h-11 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground opacity-60"
                >
                  Next · disabled
                </button>
              </div>
            </article>
          )}

          {tab === "account" && (
            <article className="min-w-0 rounded-3xl border border-border bg-card p-6 sm:p-8">
              <div className="mb-5 rounded-2xl border border-border bg-background p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h1 className="font-display text-lg font-bold">Your Staging account</h1>
                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
                    Authenticated · read only
                  </span>
                </div>
                <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-muted-foreground">Account type</dt>
                    <dd className="mt-1 font-semibold">
                      {ownProfile.isGuest ? "Guest" : "Registered"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Username</dt>
                    <dd className="mt-1 font-semibold">{ownProfile.username || "Not set"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Declared age group</dt>
                    <dd className="mt-1 font-semibold">{ownProfile.ageGroup}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Independent age verification</dt>
                    <dd className="mt-1 font-semibold">
                      {ownProfile.ageVerified ? "Verified" : "Not verified"}
                    </dd>
                  </div>
                </dl>
                <p className="mt-3 text-xs leading-5 text-muted-foreground">
                  Only a limited summary of your own account is shown. No email, exact age, account
                  ID, or other users' information is loaded.
                </p>
              </div>
              <h2 className="font-display text-2xl font-bold">Create a permanent account</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                The real Guest conversion flow links the existing Guest identity to a registered
                account after server-side validation. This example form is non-functional and
                accepts no data.
              </p>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <label className="text-sm">
                  Email
                  <input
                    disabled
                    placeholder="you@example.com"
                    className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 opacity-60"
                  />
                </label>
                <label className="text-sm">
                  Username
                  <input
                    disabled
                    placeholder="Choose a username"
                    className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 opacity-60"
                  />
                </label>
                <label className="text-sm sm:col-span-2">
                  Password
                  <input
                    disabled
                    type="password"
                    placeholder="At least 8 characters"
                    className="mt-1 min-h-11 w-full rounded-xl border border-border bg-background px-3 opacity-60"
                  />
                </label>
              </div>
              <button
                type="button"
                disabled
                className="mt-5 min-h-11 w-full rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground opacity-60"
              >
                Create account · disabled
              </button>
            </article>
          )}

          {tab === "safety" && (
            <article className="min-w-0 rounded-3xl border border-border bg-card p-6 sm:p-8">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-primary" />
                <h1 className="font-display text-2xl font-bold">Safety and privacy</h1>
              </div>
              <ul className="mt-5 space-y-3 text-sm leading-6 text-muted-foreground">
                <li>• Age declaration and independent age verification are different records.</li>
                <li>• A declaration never sets the independent ageVerified flag.</li>
                <li>
                  • The preview has no account session, user lookup, presence, or realtime
                  connection.
                </li>
                <li>• Text and video panes contain only fictional demonstration content.</li>
                <li>
                  • There is no stranger matching, messaging, friend request, calling, payment, or
                  camera access in this preview.
                </li>
              </ul>
              <div className="mt-6 rounded-xl border border-border bg-background p-4 text-xs leading-5 text-muted-foreground">
                This is a UI inspection environment. It does not test or represent a live chat
                session.
              </div>
            </article>
          )}
        </section>
      </div>
    </main>
  );
}
