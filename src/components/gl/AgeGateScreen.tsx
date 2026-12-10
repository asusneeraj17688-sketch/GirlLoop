import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Hash, Lock, ShieldCheck, Sparkles, User, Users, Video } from "lucide-react";
import { Logo } from "@/components/gl/Logo";
import { useAuth } from "@/context/AuthContext";
import { ApiRequestError } from "@/lib/api-client";
import { GENDER_CATEGORIES } from "@/lib/demo-data";
import { requiresIndependentAgeAssurance } from "@/lib/age-access";
import type { GenderCategory } from "@/lib/types";

export function AgeGateScreen({ onVerified }: { onVerified?: () => void }) {
  const { user, verifyAge, moderationSettings } = useAuth();
  const [name, setName] = useState(user?.username ?? "");
  const [ageInput, setAgeInput] = useState(user?.ageYears != null ? String(user.ageYears) : "");
  const [gender, setGender] = useState<GenderCategory | "">(user?.gender ?? "");
  const [confirmed, setConfirmed] = useState(false);
  const [adultSelfDeclaration, setAdultSelfDeclaration] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [stagingPreviewAvailable, setStagingPreviewAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const minAge = moderationSettings.minAge;

  useEffect(() => {
    let active = true;
    void fetch("/api/staging/preview-mode", { credentials: "omit", cache: "no-store" })
      .then(async (response) =>
        response.ok ? ((await response.json()) as { enabled?: boolean; mode?: string }) : null,
      )
      .then((result) => {
        if (active) {
          setStagingPreviewAvailable(
            result?.enabled === true && result.mode === "synthetic_read_only",
          );
        }
      })
      .catch(() => {
        if (active) setStagingPreviewAvailable(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const parsedAge = useMemo(() => {
    const trimmed = ageInput.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    if (!Number.isInteger(n) || n < 1 || n > 120) return null;
    return n;
  }, [ageInput]);

  const eligibilityBadge = useMemo(() => {
    if (ageInput.trim() !== "" && parsedAge === null) {
      return {
        tone: "border-destructive/40 bg-destructive/15 text-destructive",
        label: "Please enter a valid whole number (e.g. 24, 25).",
      };
    }
    if (parsedAge === null) return null;
    if (parsedAge < minAge) {
      return {
        tone: "border-destructive/40 bg-destructive/15 text-destructive",
        label: `Age ${parsedAge} — Minimum age is ${minAge}. Access unavailable.`,
      };
    }
    if (parsedAge < 18) {
      return {
        tone: "border-primary/40 bg-primary/15 text-foreground",
        label: `Age ${parsedAge} — Teen Space (13–17). Moderated communities; adult spaces are separated.`,
      };
    }
    return {
      tone: "border-success/40 bg-success/15 text-success",
      label: `Self-declared age ${parsedAge} — 18+ age category. This is not independent age verification.`,
    };
  }, [ageInput, minAge, parsedAge]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (
      parsedAge === null ||
      cleanName.length < 2 ||
      !gender ||
      !confirmed ||
      !termsAccepted ||
      (parsedAge >= 18 && !adultSelfDeclaration)
    ) {
      if (!gender) {
        setError("Please select your category (Male, Female, Gay, Lesbian, or Both).");
      } else if (!termsAccepted) {
        setError("Please accept the Terms and Privacy Policy to continue.");
      } else if (parsedAge !== null && parsedAge >= 18 && !adultSelfDeclaration) {
        setError("Please confirm that you are 18 years of age or older.");
      }
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await verifyAge({
        age: parsedAge,
        name: cleanName,
        gender,
        adultSelfDeclaration: parsedAge >= 18 && adultSelfDeclaration,
        termsAccepted: true,
      });
      onVerified?.();
    } catch (err) {
      setError(
        err instanceof ApiRequestError
          ? err.message
          : "Could not record your age declaration. Please check your name, age, category, and consent.",
      );
    } finally {
      setBusy(false);
    }
  };

  const canSubmit =
    !busy &&
    name.trim().length >= 2 &&
    parsedAge !== null &&
    parsedAge >= minAge &&
    gender !== "" &&
    confirmed &&
    termsAccepted &&
    (parsedAge === null || parsedAge < 18 || adultSelfDeclaration);

  if (requiresIndependentAgeAssurance(user)) {
    return (
      <div className="relative flex min-h-screen min-h-dvh items-center justify-center bg-background px-4 py-10">
        <div className="w-full max-w-lg rounded-3xl border border-border bg-card p-6 shadow-2xl sm:p-8">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight">
            Independent age verification is still required
          </h1>
          <div className="mt-4 rounded-xl border border-border bg-background/70 p-3 text-sm">
            <p className="font-semibold text-foreground">Age declaration: saved</p>
            <p className="mt-1 text-muted-foreground">
              Your one-time age declaration is on your account. You do not need to enter your age
              again.
            </p>
            <p className="mt-3 font-semibold text-foreground">
              Independent age verification: not completed
            </p>
            <p className="mt-1 text-muted-foreground">
              A declaration is not a verified age result. This account is adult-classified, but no
              provider-backed verification result is recorded.
            </p>
          </div>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            No approved age-assurance provider flow is currently available here, so there is no
            verification action you can complete from this screen. Full member access for
            adult-classified accounts remains restricted until an approved method is integrated and
            the separate safety, privacy, and jurisdiction reviews are signed off.
          </p>
          <p className="mt-3 text-xs leading-5 text-muted-foreground">
            Your saved declaration and verification status have not been changed. No provider result
            has been created.
          </p>
          {stagingPreviewAvailable && (
            <Link
              to="/staging-preview"
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-primary/40 px-4 py-3 text-sm font-semibold text-primary transition-colors hover:bg-primary/10"
            >
              View synthetic-only Staging preview <ArrowRight className="h-4 w-4" />
            </Link>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-10">
      {/* Purple & Deep Blue Ambient Gradient Backdrop */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 left-1/4 h-[520px] w-[520px] -translate-x-1/2 rounded-full bg-[#6d28d9]/25 blur-[120px] animate-pulse"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-40 right-1/4 h-[520px] w-[520px] translate-x-1/2 rounded-full bg-[#1d4ed8]/30 blur-[120px]"
      />

      <div className="relative w-full max-w-lg animate-in fade-in slide-in-from-bottom-4 duration-500">
        <div className="mb-6 flex justify-center">
          <Logo size="lg" />
        </div>

        <div className="rounded-3xl border border-white/10 bg-card/85 p-6 shadow-2xl backdrop-blur-xl sm:p-8">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-accent/60 px-3 py-1 text-xs text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5 text-[#60a5fa]" />
            Quick intro · Name &amp; age
          </div>

          <h1 className="mt-4 font-display text-3xl font-bold tracking-tight sm:text-4xl">
            Welcome to Random Loop!
          </h1>
          <p className="mt-2 text-base text-muted-foreground">
            Let&apos;s get to know you. What&apos;s your name and how old are you?
          </p>

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-5">
            {error && (
              <div
                role="alert"
                className="rounded-xl border border-destructive/40 bg-destructive/15 px-4 py-3 text-sm text-destructive"
              >
                {error}
              </div>
            )}

            <label className="block text-sm font-medium">
              <span className="flex items-center gap-2 text-foreground">
                <User className="h-4 w-4 text-[#60a5fa]" />
                Your name
              </span>
              <input
                type="text"
                required
                minLength={2}
                maxLength={24}
                value={name}
                placeholder="e.g. Maya, Alex, Priya"
                onChange={(e) => {
                  setName(e.target.value);
                  setError(null);
                }}
                className="mt-2 w-full rounded-xl border border-input bg-background/90 px-4 py-3 text-base outline-hidden transition-colors focus:border-[#3b82f6]"
              />
            </label>

            <label className="block text-sm font-medium">
              <span className="flex items-center gap-2 text-foreground">
                <Hash className="h-4 w-4 text-[#60a5fa]" />
                Your age (number)
              </span>
              <input
                type="number"
                inputMode="numeric"
                required
                min={1}
                max={120}
                step={1}
                value={ageInput}
                placeholder="e.g. 24, 25"
                onChange={(e) => {
                  setAgeInput(e.target.value);
                  setAdultSelfDeclaration(false);
                  setError(null);
                }}
                className="mt-2 w-full rounded-xl border border-input bg-background/90 px-4 py-3 text-base outline-hidden transition-colors focus:border-[#3b82f6]"
              />
            </label>

            <fieldset className="space-y-2">
              <legend className="flex items-center gap-2 text-sm font-medium text-foreground">
                <Users className="h-4 w-4 text-[#60a5fa]" />
                Gender / Category <span className="text-xs text-[#60a5fa]">* Required</span>
              </legend>
              <div
                role="radiogroup"
                aria-label="Gender or category"
                className="grid grid-cols-2 gap-2 sm:grid-cols-3"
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
                      className={`rounded-xl border px-3 py-2.5 text-sm font-medium transition-all ${
                        selected
                          ? "border-[#3b82f6] bg-gradient-brand text-primary-foreground shadow-glow"
                          : "border-input bg-background/80 text-muted-foreground hover:border-[#3b82f6]/50 hover:text-foreground"
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {eligibilityBadge && (
              <div className={`rounded-xl border px-3.5 py-2.5 text-xs ${eligibilityBadge.tone}`}>
                {eligibilityBadge.label}
              </div>
            )}

            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-muted-foreground">
              <input
                type="checkbox"
                required
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#1d4ed8]"
              />
              <span>
                I confirm the age I entered is my own declaration. Age categories are separated for
                safety.
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-muted-foreground">
              <input
                type="checkbox"
                required
                checked={termsAccepted}
                onChange={(e) => setTermsAccepted(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#1d4ed8]"
              />
              <span>
                I agree to the{" "}
                <Link to="/terms" className="font-semibold text-primary hover:underline">
                  Terms
                </Link>{" "}
                and{" "}
                <Link to="/privacy" className="font-semibold text-primary hover:underline">
                  Privacy Policy
                </Link>
                . This consent is recorded separately from my age declaration and any independent
                age verification.
              </span>
            </label>

            {parsedAge !== null && parsedAge >= 18 && (
              <div className="space-y-2 rounded-xl border border-primary/30 bg-primary/5 p-3">
                <label className="flex cursor-pointer items-start gap-2.5 text-sm text-foreground">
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
                  Random Loop records this as an 18+ self-declaration with a timestamp and consent
                  version. It is not independent age verification and does not unlock random
                  stranger chat or video.
                </p>
              </div>
            )}

            <button
              type="submit"
              disabled={!canSubmit}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-brand py-3.5 text-base font-semibold text-primary-foreground shadow-glow transition-all hover:brightness-110 disabled:opacity-50"
            >
              {busy ? "Entering…" : "Continue"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          {/* Privacy & Eligibility Info Cards */}
          <div className="mt-6 grid gap-3 border-t border-white/10 pt-5 text-xs text-muted-foreground sm:grid-cols-2">
            <div className="rounded-xl border border-white/8 bg-background/50 p-3">
              <p className="flex items-center gap-1.5 font-semibold text-foreground">
                <Lock className="h-3.5 w-3.5 text-[#60a5fa]" /> Privacy first
              </p>
              <p className="mt-1 leading-relaxed">
                Your exact age is never shown publicly. Your age category is based on your own
                declaration unless it is independently verified by an approved provider.
              </p>
            </div>
            <div className="rounded-xl border border-white/8 bg-background/50 p-3">
              <p className="flex items-center gap-1.5 font-semibold text-foreground">
                <Video className="h-3.5 w-3.5 text-[#a78bfa]" /> Age eligibility
              </p>
              <p className="mt-1 leading-relaxed">
                Must be {minAge}+ to enter. Community spaces are separated by age group. Made a
                mistake? Request review in Settings.
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Sparkles className="h-3.5 w-3.5 text-[#60a5fa]" /> No unique username or account
              needed
            </span>
            <Link to="/auth" className="font-medium text-[#60a5fa] hover:underline">
              Already have an account? Log in
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
