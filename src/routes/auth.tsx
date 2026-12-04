import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Logo } from "@/components/gl/Logo";
import { PrototypeNote } from "@/components/gl/AppShell";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/auth")({
  validateSearch: (s: Record<string, unknown>): { mode?: "signup" } =>
    s["mode"] === "signup" ? { mode: "signup" } : {},
  head: () => pageHead("Log in", "Log in or create your GirlLoop account."),
  component: Auth,
});

function Auth() {
  const { mode } = Route.useSearch();
  const signup = mode === "signup";
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  return (
    <div className="grid min-h-screen place-items-center bg-background px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          <Logo size="lg" />
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setBusy(true);
            navigate({ to: signup ? "/profile" : "/app" });
          }}
          className="space-y-4 rounded-2xl border border-border bg-card p-6"
        >
          <h1 className="font-display text-2xl font-semibold">
            {signup ? "Create your account" : "Welcome back"}
          </h1>
          <label className="block text-sm">
            Email
            <input
              type="email"
              required
              className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2.5 outline-hidden focus:border-primary"
            />
          </label>
          <label className="block text-sm">
            Password
            <input
              type="password"
              required
              minLength={8}
              className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2.5 outline-hidden focus:border-primary"
            />
          </label>
          {signup && (
            <label className="flex items-start gap-2 text-xs text-muted-foreground">
              <input type="checkbox" required className="mt-0.5 accent-primary" />I agree to the
              community rules and confirm my age information will be truthful.
            </label>
          )}
          <button
            disabled={busy}
            className="w-full rounded-lg bg-gradient-brand py-2.5 font-semibold text-primary-foreground shadow-glow disabled:opacity-60"
          >
            {signup ? "Sign up" : "Log in"}
          </button>
          <p className="text-center text-sm text-muted-foreground">
            {signup ? "Already have an account? " : "New here? "}
            <Link
              to="/auth"
              search={signup ? {} : { mode: "signup" }}
              className="text-primary hover:underline"
            >
              {signup ? "Log in" : "Sign up"}
            </Link>
          </p>
          <PrototypeNote>
            Accounts aren't saved yet — this form just walks you through the flow.
          </PrototypeNote>
        </form>
      </div>
    </div>
  );
}
