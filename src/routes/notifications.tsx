import { createFileRoute } from "@tanstack/react-router";
import { Bell } from "lucide-react";
import { AppShell, EmptyState } from "@/components/gl/AppShell";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/notifications")({
  head: () => pageHead("Notifications", "Friend requests, messages and announcements."),
  component: () => (
    <AppShell title="Notifications">
      <div className="mx-auto max-w-2xl">
        <EmptyState
          icon={Bell}
          title="You're all caught up"
          text="Friend requests, messages and announcements will appear here."
        />
      </div>
    </AppShell>
  ),
});
