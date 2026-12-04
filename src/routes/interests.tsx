import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Check } from "lucide-react";
import { Logo } from "@/components/gl/Logo";
import { INTERESTS } from "@/lib/demo-data";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/interests")({
  head: () =>
    pageHead("Pick your interests", "Choose topics so we can match you with like-minded people."),
  component: Interests,
});

function Interests() {
  const navigate = useNavigate();
  const [picked, setPicked] = useState<string[]>([]);
  const toggle = (i: string) =>
    setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]));
  return (
    <div className="min-h-screen bg-background px-4 py-10">
      <div className="mx-auto max-w-2xl">
        <div className="mb-6 flex items-center justify-between">
          <Logo />
          <span className="text-sm text-muted-foreground">Step 2 of 2</span>
        </div>
        <h1 className="font-display text-3xl font-semibold">What are you into?</h1>
        <p className="mt-2 text-muted-foreground">Pick at least 3. You can change these anytime.</p>
        <div className="mt-8 flex flex-wrap gap-2">
          {INTERESTS.map((i) => {
            const on = picked.includes(i);
            return (
              <button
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
        <button
          disabled={picked.length < 3}
          onClick={() => navigate({ to: "/app" })}
          className="mt-10 w-full rounded-lg bg-gradient-brand py-3 font-semibold text-primary-foreground shadow-glow disabled:opacity-50 sm:w-auto sm:px-10"
        >
          Finish ({picked.length} selected)
        </button>
      </div>
    </div>
  );
}
