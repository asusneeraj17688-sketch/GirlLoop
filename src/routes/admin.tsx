import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { AppShell, EmptyState, Panel, PrototypeNote } from "@/components/gl/AppShell";
import { Flag, Megaphone, CreditCard, Users, UsersRound, Tag, Settings } from "lucide-react";
import { INTERESTS, ROOMS } from "@/lib/demo-data";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/admin")({
  head: () => pageHead("Admin", "GirlLoop admin dashboard."),
  component: Admin,
});

const TABS = [
  { key: "users", label: "Users", icon: Users },
  { key: "reports", label: "Reports", icon: Flag },
  { key: "rooms", label: "Rooms", icon: UsersRound },
  { key: "premium", label: "Premium requests", icon: CreditCard },
  { key: "interests", label: "Interests", icon: Tag },
  { key: "announcements", label: "Announcements", icon: Megaphone },
  { key: "settings", label: "App settings", icon: Settings },
] as const;
type Tab = (typeof TABS)[number]["key"];

function Admin() {
  const [tab, setTab] = useState<Tab>("users");
  return (
    <AppShell title="Admin">
      <div className="mx-auto max-w-6xl space-y-5">
        <PrototypeNote>In the live app only admins can open this page.</PrototypeNote>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            ["Users", 0],
            ["Open reports", 0],
            ["Pending payments", 0],
            ["Active rooms", ROOMS.length],
          ].map(([l, v]) => (
            <div key={l} className="rounded-2xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">{l}</p>
              <p className="mt-1 font-display text-2xl font-bold">{v}</p>
            </div>
          ))}
        </div>
        <div className="flex gap-1 overflow-x-auto rounded-xl border border-border p-1">
          {TABS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm ${tab === key ? "bg-accent text-foreground" : "text-muted-foreground"}`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>
        {tab === "users" && (
          <EmptyState
            icon={Users}
            title="No users yet"
            text="Signed-up users will be listed here with ban and age-group controls."
          />
        )}
        {tab === "reports" && (
          <EmptyState
            icon={Flag}
            title="No reports"
            text="Reports from chats and rooms arrive here for review."
          />
        )}
        {tab === "premium" && (
          <EmptyState
            icon={CreditCard}
            title="No payment submissions"
            text="UTR numbers submitted by users appear here to approve or reject."
          />
        )}
        {tab === "rooms" && (
          <Panel title="Rooms">
            <ul className="divide-y divide-border text-sm">
              {ROOMS.map((r) => (
                <li key={r.id} className="flex justify-between py-2.5">
                  <span>{r.name}</span>
                  <span className="text-muted-foreground">
                    {r.group === "teen" ? "13–17" : "18+"}
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        )}
        {tab === "interests" && (
          <Panel title="Interest categories">
            <div className="flex flex-wrap gap-2">
              {INTERESTS.map((i) => (
                <span key={i} className="rounded-full bg-accent px-3 py-1 text-sm">
                  {i}
                </span>
              ))}
            </div>
          </Panel>
        )}
        {tab === "announcements" && (
          <Panel title="New announcement">
            <textarea
              rows={3}
              placeholder="Message to all users"
              className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-hidden"
            />
            <button className="mt-3 rounded-lg bg-gradient-brand px-4 py-2 text-sm font-medium text-primary-foreground">
              Publish
            </button>
          </Panel>
        )}
        {tab === "settings" && (
          <Panel title="App settings">
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li>Registration: open</li>
              <li>Minimum age: 13</li>
              <li>Teen/adult separation: always on</li>
            </ul>
          </Panel>
        )}
      </div>
    </AppShell>
  );
}
