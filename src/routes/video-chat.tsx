import { createFileRoute, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/gl/AppShell";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/video-chat")({
  head: () => pageHead("Private calls", "Learn about safer calling with accepted friends."),
  component: PrivateCallsInfo,
});

function PrivateCallsInfo() {
  return (
    <AppShell title="Private calls">
      <section className="mx-auto max-w-2xl rounded-2xl border border-border bg-card p-6 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
          Friends first
        </p>
        <h1 className="mt-2 font-display text-2xl font-bold">No random video connections</h1>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          Random stranger video is unavailable on Random Loop. Where calling is enabled, use private
          calls only with people you have mutually accepted as friends and within the applicable
          age-separated safety rules.
        </p>
        <Link
          to="/friends"
          className="mt-6 inline-flex items-center rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:brightness-110"
        >
          Open friends
        </Link>
      </section>
    </AppShell>
  );
}
