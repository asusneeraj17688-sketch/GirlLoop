import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Camera } from "lucide-react";
import { Logo } from "@/components/gl/Logo";
import { PrototypeNote } from "@/components/gl/AppShell";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/profile")({
  head: () => pageHead("Set up your profile", "Choose a username, photo and bio."),
  component: Profile,
});

function Profile() {
  const navigate = useNavigate();
  const [age, setAge] = useState<"teen" | "adult" | "">("");
  return (
    <div className="min-h-screen bg-background px-4 py-10">
      <div className="mx-auto max-w-lg">
        <div className="mb-6 flex items-center justify-between">
          <Logo />
          <span className="text-sm text-muted-foreground">Step 1 of 2</span>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            navigate({ to: "/interests" });
          }}
          className="space-y-5 rounded-2xl border border-border bg-card p-6"
        >
          <h1 className="font-display text-2xl font-semibold">Your profile</h1>
          <div className="flex items-center gap-4">
            <span className="grid h-20 w-20 place-items-center rounded-full bg-accent">
              <Camera className="h-6 w-6 text-muted-foreground" />
            </span>
            <label className="cursor-pointer rounded-lg border border-border px-3 py-2 text-sm hover:bg-accent">
              Upload photo <input type="file" accept="image/*" className="hidden" />
            </label>
          </div>
          <label className="block text-sm">
            Username
            <input
              required
              pattern="[a-zA-Z0-9_]{3,20}"
              placeholder="night_owl"
              className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2.5 outline-hidden focus:border-primary"
            />
          </label>
          <label className="block text-sm">
            Bio
            <textarea
              maxLength={160}
              rows={3}
              placeholder="A line or two about you"
              className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2.5 outline-hidden focus:border-primary"
            />
          </label>
          <fieldset className="text-sm">
            <legend className="mb-2">Age category</legend>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ["teen", "13 – 17"],
                  ["adult", "18+"],
                ] as const
              ).map(([v, l]) => (
                <button
                  type="button"
                  key={v}
                  onClick={() => setAge(v)}
                  className={`rounded-lg border py-3 ${age === v ? "border-primary bg-primary/15 text-foreground" : "border-border text-muted-foreground"}`}
                >
                  {l}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Teens and adults use separate spaces and are never matched with each other.
            </p>
          </fieldset>
          <button
            disabled={!age}
            className="w-full rounded-lg bg-gradient-brand py-2.5 font-semibold text-primary-foreground disabled:opacity-50"
          >
            Continue
          </button>
          <PrototypeNote>Profile details aren't saved yet.</PrototypeNote>
        </form>
      </div>
    </div>
  );
}
