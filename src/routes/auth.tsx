import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Logo } from "@/components/gl/Logo";
import { captureReferralLinkFromUrl, getStoredReferralToken, useAuth } from "@/context/AuthContext";
import { ApiRequestError } from "@/lib/api-client";
import { GENDER_CATEGORIES } from "@/lib/demo-data";
import { pageHead } from "@/lib/seo";
import { replaceLegacyBrand } from "@/lib/brand";
import type { GenderCategory } from "@/lib/types";

export const Route = createFileRoute("/auth")({
  validateSearch: (
    s: Record<string, unknown>,
  ): { mode?: "signup"; ref?: string; next?: "staging-preview" } => ({
    ...(s["mode"] === "signup" ? { mode: "signup" } : {}),
    ...(typeof s["ref"] === "string" && s["ref"].trim() ? { ref: s["ref"].trim() } : {}),
    ...(s["next"] === "staging-preview" ? { next: "staging-preview" } : {}),
  }),
  head: () => pageHead("Log in", "Log in or create your Random Loop account."),
  component: Auth,
});

function Auth() {
  const { mode, ref, next } = Route.useSearch();
  const signupMode = mode === "signup" || Boolean(ref);
  const navigate = useNavigate();
  const { user, signup, login, moderationSettings, websiteConfig } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState(user?.username ?? "");
  const [gender, setGender] = useState<GenderCategory | "">(user?.gender ?? "");
  const [ageInput, setAgeInput] = useState("");
  const [adultSelfDeclaration, setAdultSelfDeclaration] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(Boolean(user?.termsConsentAt));
  const [hasReferralLink, setHasReferralLink] = useState(Boolean(ref));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const needsAgeOnSignup = signupMode && !user?.ageVerified && !user?.ageDeclarationAt;

  useEffect(() => {
    const captured = captureReferralLinkFromUrl() || ref || getStoredReferralToken();
    setHasReferralLink(Boolean(captured));
  }, [ref]);

  useEffect(() => {
    if (user?.termsConsentAt) setTermsAccepted(true);
    if (user?.username && !name) {
      setName(user.username);
    }
    if (user?.gender && !gender) {
      setGender(user.gender);
    }
  }, [user?.username, user?.gender, user?.termsConsentAt, name, gender]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (signupMode) {
        if (!gender) {
          setError("Please select your category (Male, Female, Gay, Lesbian, or Both).");
          setBusy(false);
          return;
        }
        const parsedAge = ageInput.trim() ? Number(ageInput.trim()) : undefined;
        if (
          needsAgeOnSignup &&
          parsedAge !== undefined &&
          parsedAge >= 18 &&
          !adultSelfDeclaration
        ) {
          setError("Please confirm that you are 18 years of age or older.");
          return;
        }
        const refToken = ref?.trim() || getStoredReferralToken() || undefined;
        await signup({
          email,
          password,
          gender,
          ...(name.trim() ? { name: name.trim() } : {}),
          interests: [],
          ...(needsAgeOnSignup && parsedAge !== undefined ? { age: parsedAge } : {}),
          ...(needsAgeOnSignup && parsedAge !== undefined && parsedAge >= 18
            ? { adultSelfDeclaration }
            : {}),
          termsAccepted,
          ...(refToken ? { referralCode: refToken.toUpperCase() } : {}),
        });
        await navigate({ to: "/profile" });
      } else {
        await login({ email, password });
        await navigate({ to: next === "staging-preview" ? "/staging-preview" : "/app" });
      }
    } catch (err) {
      setError(
        err instanceof ApiRequestError ? err.message : "Authentication failed. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen place-items-center bg-background px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          <Logo size="lg" />
        </div>
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-4 rounded-2xl border border-border bg-card p-6"
        >
          <div>
            <h1 className="font-display text-2xl font-semibold">
              {signupMode
                ? "Create your account"
                : replaceLegacyBrand(websiteConfig.branding.loginTitle || "Welcome back")}
            </h1>
            {!signupMode && websiteConfig.branding.loginSubtitle && (
              <p className="mt-1 text-xs text-muted-foreground">
                {replaceLegacyBrand(websiteConfig.branding.loginSubtitle)}
              </p>
            )}
          </div>
          {signupMode && hasReferralLink && (
            <p className="flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              Referral invite link detected! Complete signup to link your invite.
            </p>
          )}
          {signupMode && user?.isGuest && user.ageDeclarationAt && (
            <p className="rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-xs text-muted-foreground">
              Your self-declared {user.ageGroup === "teen" ? "13–17" : "18+"} space &amp; settings
              will be saved to your new account. This is not independent age verification.
            </p>
          )}
          {error && (
            <p
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/15 px-3 py-2 text-xs text-destructive"
            >
              {error}
            </p>
          )}
          {signupMode && (
            <>
              <label className="block text-sm">
                Name
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={24}
                  placeholder="e.g. Maya, Alex"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2.5 outline-hidden focus:border-primary"
                />
              </label>

              <fieldset className="space-y-1.5 text-sm">
                <legend className="text-sm">
                  Gender / Category <span className="text-xs text-primary">* Required</span>
                </legend>
                <div
                  className="grid grid-cols-3 gap-1.5"
                  role="radiogroup"
                  aria-label="Gender or category"
                >
                  {GENDER_CATEGORIES.map((option) => {
                    const selected = gender === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => {
                          setGender(option.value);
                          setError(null);
                        }}
                        className={`rounded-lg border px-2 py-2 text-xs font-medium transition-colors ${
                          selected
                            ? "border-primary bg-primary/20 text-foreground"
                            : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground"
                        }`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            </>
          )}
          <label className="block text-sm">
            Email
            <input
              type="email"
              name="email"
              autoComplete="email"
              inputMode="email"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2.5 outline-hidden focus:border-primary"
            />
          </label>
          <label className="block text-sm">
            Password
            <input
              type="password"
              name="password"
              autoComplete={signupMode ? "new-password" : "current-password"}
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2.5 outline-hidden focus:border-primary"
            />
          </label>
          {needsAgeOnSignup && (
            <label className="block text-sm">
              Age (minimum {moderationSettings.minAge})
              <input
                type="number"
                inputMode="numeric"
                required
                min={1}
                max={120}
                step={1}
                placeholder="e.g. 24, 25"
                value={ageInput}
                onChange={(e) => {
                  setAgeInput(e.target.value);
                  setAdultSelfDeclaration(false);
                }}
                className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2.5 outline-hidden focus:border-primary"
              />
            </label>
          )}
          {signupMode && needsAgeOnSignup && Number(ageInput) >= 18 && (
            <div className="space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-3">
              <label className="flex cursor-pointer items-start gap-2 text-sm text-foreground">
                <input
                  type="checkbox"
                  required
                  checked={adultSelfDeclaration}
                  onChange={(e) => setAdultSelfDeclaration(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-primary"
                />
                <span className="font-medium">I confirm that I am 18 years of age or older.</span>
              </label>
              <p className="text-xs leading-5 text-muted-foreground">
                This records a timestamped self-declaration only. It is not independent age
                verification.
              </p>
            </div>
          )}
          {signupMode && (
            <label className="flex items-start gap-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                required
                checked={termsAccepted}
                onChange={(e) => setTermsAccepted(e.target.checked)}
                className="mt-0.5 accent-primary"
              />
              <span>
                I agree to the{" "}
                <Link to="/terms" className="text-primary hover:underline">
                  Terms
                </Link>{" "}
                and{" "}
                <Link to="/privacy" className="text-primary hover:underline">
                  Privacy Policy
                </Link>{" "}
                and confirm my age information is truthful.
              </span>
            </label>
          )}
          <button
            disabled={busy}
            className="w-full rounded-lg bg-gradient-brand py-2.5 font-semibold text-primary-foreground shadow-glow disabled:opacity-60"
          >
            {busy ? "Please wait…" : signupMode ? "Sign up" : "Log in"}
          </button>
          <p className="text-center text-sm text-muted-foreground">
            {signupMode ? "Already have an account? " : "New here? "}
            <Link
              to="/auth"
              search={signupMode ? {} : { mode: "signup" }}
              className="text-primary hover:underline"
            >
              {signupMode ? "Log in" : "Sign up"}
            </Link>
          </p>
          <p className="text-center text-xs text-muted-foreground">
            <Link to="/app" className="hover:text-foreground hover:underline">
              Continue without an account
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}
