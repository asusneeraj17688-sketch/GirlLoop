import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Check, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Logo } from "@/components/gl/Logo";
import { useAuth } from "@/context/AuthContext";
import { INTERESTS } from "@/lib/demo-data";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/interests")({
  head: () =>
    pageHead(
      "Pick your interests (optional)",
      "Optionally choose topics to get interest-based matches, or skip anytime.",
    ),
  component: Interests,
});

function Interests() {
  const navigate = useNavigate();
  const { user, updateProfile } = useAuth();
  const [picked, setPicked] = useState<string[]>(user?.interests ?? []);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user?.interests) {
      setPicked(user.interests);
    }
  }, [user?.interests]);

  const toggle = (i: string) =>
    setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]));

  const handleSave = async () => {
    setBusy(true);
    try {
      if (user) {
        await updateProfile({ interests: picked });
        toast.success(
          picked.length > 0
            ? `Saved ${picked.length} interest${picked.length === 1 ? "" : "s"}.`
            : "Saved with no interests — general discovery enabled.",
        );
      }
      await navigate({ to: "/app" });
    } catch {
      toast.error("Could not save interests.");
    } finally {
      setBusy(false);
    }
  };

  const handleSkip = async () => {
    setBusy(true);
    try {
      if (user) {
        await updateProfile({ interests: [] });
      }
      await navigate({ to: "/app" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-background px-4 py-10">
      <div className="mx-auto max-w-2xl">
        <div className="mb-6 flex items-center justify-between">
          <Logo />
          <span className="text-sm text-muted-foreground">Step 2 of 2 · Optional</span>
        </div>
        <h1 className="font-display text-3xl font-semibold">What are you into?</h1>
        <p className="mt-2 text-muted-foreground">
          Optional — pick any topics you enjoy, or skip for now. You can add, remove, or change
          these anytime in Edit Profile or Settings.
        </p>
        <div className="mt-8 flex flex-wrap gap-2">
          {INTERESTS.map((i) => {
            const on = picked.includes(i);
            return (
              <button
                type="button"
                key={i}
                onClick={() => toggle(i)}
                aria-pressed={on}
                className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm transition-colors ${on ? "border-primary bg-primary/20 text-foreground" : "border-border text-muted-foreground hover:border-primary/50"}`}
              >
                {on && <Check className="h-3.5 w-3.5" />}
                {i}
              </button>
            );
          })}
        </div>

        <div className="mt-10 flex flex-col gap-3 sm:flex-row sm:items-center">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSave()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-brand py-3 font-semibold text-primary-foreground shadow-glow disabled:opacity-50 sm:w-auto sm:px-8"
          >
            <Sparkles className="h-4 w-4" />
            {picked.length > 0
              ? `Continue (${picked.length} selected)`
              : "Continue without interests"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSkip()}
            className="w-full rounded-lg border border-border px-6 py-3 text-sm font-medium text-muted-foreground hover:bg-card hover:text-foreground sm:w-auto"
          >
            Skip for now
          </button>
        </div>
      </div>
    </div>
  );
}
