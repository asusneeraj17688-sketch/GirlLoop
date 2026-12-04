import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { AppShell, Panel, PrototypeNote } from "@/components/gl/AppShell";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/settings")({
  head: () => pageHead("Privacy & safety", "Control who can reach you and how you stay safe."),
  component: Settings,
});

const OPTIONS = [
  { key: "dms", label: "Only friends can message me", def: true },
  { key: "online", label: "Show when I'm online", def: false },
  { key: "interests", label: "Show my interests to matches", def: true },
  { key: "filter", label: "Filter offensive language", def: true },
  { key: "links", label: "Block links from strangers", def: true },
];

function Settings() {
  const [state, setState] = useState<Record<string, boolean>>(
    Object.fromEntries(OPTIONS.map((o) => [o.key, o.def])),
  );
  return (
    <AppShell title="Privacy & safety">
      <div className="mx-auto max-w-2xl space-y-5">
        <Panel title="Privacy">
          <ul className="divide-y divide-border">
            {OPTIONS.map((o) => (
              <li
                key={o.key}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 py-3 text-sm"
              >
                <span>{o.label}</span>
                <button
                  role="switch"
                  aria-checked={state[o.key] ?? false}
                  aria-label={o.label}
                  onClick={() => setState((s) => ({ ...s, [o.key]: !(s[o.key] ?? false) }))}
                  className={`relative h-6 w-11 rounded-full transition-colors ${state[o.key] ? "bg-primary" : "bg-muted"}`}
                >
                  <span
                    className={`absolute top-0.5 h-5 w-5 rounded-full bg-foreground transition-all ${state[o.key] ? "left-5" : "left-0.5"}`}
                  />
                </button>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Safety">
          <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
            <li>Teens (13–17) and adults (18+) are kept in completely separate spaces.</li>
            <li>Never share your address, school, phone number or passwords.</li>
            <li>Use Block and Report in any chat — moderators review every report.</li>
          </ul>
        </Panel>
        <Panel title="Blocked users">
          <p className="text-sm text-muted-foreground">You haven't blocked anyone.</p>
        </Panel>
        <PrototypeNote>Settings aren't saved yet.</PrototypeNote>
      </div>
    </AppShell>
  );
}
