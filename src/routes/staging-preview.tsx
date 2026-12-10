import { useEffect, useState } from "react";
import { useNavigate, createFileRoute } from "@tanstack/react-router";
import {
  CheckCircle2,
  CircleUserRound,
  Home,
  Info,
  LockKeyhole,
  LogOut,
  ShieldCheck,
} from "lucide-react";
import { Logo } from "@/components/gl/Logo";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/api-client";
import { formatGenderLabel } from "@/lib/demo-data";
import { pageHead } from "@/lib/seo";

type PreviewTab = "home" | "profile" | "safety";
type PreviewAccess = "checking" | "allowed" | "denied";

export const Route = createFileRoute("/staging-preview")({
  head: () => pageHead("Restricted Staging Preview", "Read-only Random Loop Staging preview."),
  component: StagingPreview,
});

function StagingPreview() {
  const { user, loading, logout } = useAuth();
  const navigate = useNavigate();
  const [access, setAccess] = useState<PreviewAccess>("checking");
  const [tab, setTab] = useState<PreviewTab>("home");

  useEffect(() => {
    if (loading) return;
    if (!user?.id) {
      setAccess("denied");
      return;
    }

    let active = true;
    setAccess("checking");
    void apiRequest<{ allowed: boolean; mode: string }>("/api/staging/preview-access")
      .then((result) => {
        if (active)
          setAccess(result.allowed === true && result.mode === "read_only" ? "allowed" : "denied");
      })
      .catch(() => {
        if (active) setAccess("denied");
      });

    return () => {
      active = false;
    };
  }, [loading, user?.id]);

  const leavePreview = async () => {
    await logout();
    await navigate({ to: "/auth" });
  };

  if (loading || access === "checking") {
    return (
      <main className="grid min-h-screen place-items-center bg-background px-4">
        <p className="text-sm text-muted-foreground">Checking restricted Staging access…</p>
      </main>
    );
  }

  if (!user || access !== "allowed") {
    return (
      <main className="grid min-h-screen place-items-center bg-background px-4 py-10">
        <section className="w-full max-w-md rounded-3xl border border-border bg-card p-7 text-center">
          <LockKeyhole className="mx-auto h-9 w-9 text-muted-foreground" />
          <h1 className="mt-4 font-display text-2xl font-bold">Restricted preview unavailable</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Sign in with an existing authorized Staging tester account. This preview is not enabled
            for public accounts and does not change age-verification status.
          </p>
          <a
            href="/auth"
            className="mt-5 inline-flex rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground"
          >
            Log in
          </a>
        </section>
      </main>
    );
  }

  const navItems: Array<{ id: PreviewTab; label: string; icon: typeof Home }> = [
    { id: "home", label: "Home preview", icon: Home },
    { id: "profile", label: "My profile", icon: CircleUserRound },
    { id: "safety", label: "Safety information", icon: ShieldCheck },
  ];

  return (
    <main className="min-h-screen bg-background text-foreground">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-4 sm:px-7">
        <Logo />
        <div className="flex items-center gap-3">
          <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-300">
            Staging · Read-only preview
          </span>
          <button
            type="button"
            onClick={() => void leavePreview()}
            className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-accent"
          >
            <LogOut className="h-3.5 w-3.5" /> Log out
          </button>
        </div>
      </header>

      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-7 sm:px-7 lg:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="space-y-2">
          <p className="px-2 pb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Preview navigation
          </p>
          {navItems.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              aria-current={tab === id ? "page" : undefined}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm transition-colors ${tab === id ? "bg-primary/10 font-semibold text-primary" : "text-muted-foreground hover:bg-accent hover:text-foreground"}`}
            >
              <Icon className="h-4 w-4" /> {label}
            </button>
          ))}
          <div className="mt-5 rounded-xl border border-border bg-card p-3 text-xs leading-5 text-muted-foreground">
            This preview shows only your own account data and static UI. It does not load other
            members or enable member-to-member actions.
          </div>
        </aside>

        <section className="min-w-0 space-y-5">
          {tab === "home" && (
            <>
              <div className="rounded-3xl border border-border bg-card p-6 sm:p-8">
                <div className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Authorized Staging session
                </div>
                <h1 className="mt-4 font-display text-3xl font-bold sm:text-4xl">
                  Welcome, {user.username}
                </h1>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
                  You are viewing a restricted preview of the Random Loop interface. The page is
                  read-only and is isolated from discovery, matching, messaging, calling, groups,
                  wallet actions, and other member interactions.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <article className="rounded-2xl border border-border bg-card p-5">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <Home className="h-4 w-4 text-primary" /> Homepage layout
                  </div>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    Navigation, branding, content cards, and responsive layout can be inspected
                    here.
                  </p>
                </article>
                <article className="rounded-2xl border border-border bg-card p-5">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <CircleUserRound className="h-4 w-4 text-primary" /> Your account profile
                  </div>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    Only the signed-in account's own profile fields are displayed. No other member
                    profiles are queried.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab("profile")}
                    className="mt-3 text-sm font-semibold text-primary hover:underline"
                  >
                    View my profile
                  </button>
                </article>
              </div>

              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-5">
                <p className="text-sm font-semibold text-amber-300">
                  Safety controls remain active
                </p>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">
                  Random Text Chat, Random Video Chat, and Random Audio Chat remain unavailable.
                  This preview does not set ageVerified, change age declarations, or grant
                  eligibility.
                </p>
              </div>
            </>
          )}

          {tab === "profile" && (
            <div className="rounded-3xl border border-border bg-card p-6 sm:p-8">
              <h1 className="font-display text-2xl font-bold">My profile · read-only</h1>
              <div className="mt-6 flex flex-wrap items-center gap-4">
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt="Your profile"
                    className="h-16 w-16 rounded-full border border-border object-cover"
                  />
                ) : (
                  <div className="grid h-16 w-16 place-items-center rounded-full bg-primary/10 text-xl font-bold text-primary">
                    {user.username.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div>
                  <p className="text-lg font-semibold">{user.username}</p>
                  <p className="text-sm text-muted-foreground">
                    {user.gender ? formatGenderLabel(user.gender) : "Category not set"}
                  </p>
                </div>
              </div>
              <dl className="mt-6 grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-border p-4">
                  <dt className="text-xs text-muted-foreground">Age assurance</dt>
                  <dd className="mt-1 text-sm font-medium">
                    {user.ageVerified ? "Independently verified" : "Not independently verified"}
                  </dd>
                </div>
                <div className="rounded-xl border border-border p-4">
                  <dt className="text-xs text-muted-foreground">Profile bio</dt>
                  <dd className="mt-1 whitespace-pre-wrap text-sm">
                    {user.bio || "No bio added."}
                  </dd>
                </div>
                <div className="rounded-xl border border-border p-4">
                  <dt className="text-xs text-muted-foreground">Interests</dt>
                  <dd className="mt-1 text-sm">
                    {user.interests?.length ? user.interests.join(", ") : "No interests added."}
                  </dd>
                </div>
                <div className="rounded-xl border border-border p-4">
                  <dt className="text-xs text-muted-foreground">Languages</dt>
                  <dd className="mt-1 text-sm">
                    {user.preferredLanguages?.length
                      ? user.preferredLanguages.join(", ")
                      : "Not set."}
                  </dd>
                </div>
              </dl>
              <p className="mt-5 text-xs leading-5 text-muted-foreground">
                Profile editing and photo uploads are intentionally disabled in this preview.
              </p>
            </div>
          )}

          {tab === "safety" && (
            <div className="rounded-3xl border border-border bg-card p-6 sm:p-8">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-primary" />
                <h1 className="font-display text-2xl font-bold">Safety information</h1>
              </div>
              <ul className="mt-5 space-y-3 text-sm leading-6 text-muted-foreground">
                <li>• Your saved age declaration and verification status are unchanged.</li>
                <li>• A self-declared age is not independent age verification.</li>
                <li>• Stranger matching and all random chat modes remain disabled.</li>
                <li>• This preview does not load, search, or contact other accounts.</li>
                <li>
                  • No profile edits, friend requests, messages, calls, payments, or wallet actions
                  are available here.
                </li>
              </ul>
              <div className="mt-6 flex items-start gap-2 rounded-xl border border-border bg-background p-4 text-xs leading-5 text-muted-foreground">
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
                The preview is a separate UI inspection surface, not a verification result or a full
                application session.
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

[executed on device: Neeraj-PC (219657e7-5196-4486-98c9-ee60c1241523)]