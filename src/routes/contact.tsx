import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, ExternalLink, Mail } from "lucide-react";
import { AnnouncementBar, ThemeToggleButton } from "@/components/gl/AppShell";
import { Logo } from "@/components/gl/Logo";
import { useAuth } from "@/context/AuthContext";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/contact")({
  head: () => pageHead("Contact & Support", "Contact GirlLoop support and safety teams."),
  component: ContactPage,
});

function ContactPage() {
  const { websiteConfig } = useAuth();
  const { branding, chatExperience } = websiteConfig;
  const supportUrl =
    branding.supportUrl.startsWith("https://") || branding.supportUrl.startsWith("http://")
      ? branding.supportUrl
      : null;

  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex max-w-4xl items-center justify-between border-b border-border px-5 py-4">
        <Logo />
        <div className="flex items-center gap-3 text-sm">
          <ThemeToggleButton />
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-accent"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Home
          </Link>
        </div>
      </header>
      <AnnouncementBar message={chatExperience.maintenanceNotice} />
      <main className="mx-auto max-w-3xl px-5 py-12">
        <span className="text-xs font-semibold uppercase tracking-wide text-primary">
          Help centre
        </span>
        <h1 className="mt-3 font-display text-3xl font-bold tracking-tight md:text-4xl">
          Contact &amp; Support
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          For account, privacy, billing or safety questions, use the official contact details below.
          Never share your password, verification codes or payment credentials with anyone.
        </p>
        <section className="mt-8 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-border bg-card p-5">
            <Mail className="h-5 w-5 text-primary" />
            <h2 className="mt-3 font-display font-semibold">Email support</h2>
            {branding.contactEmail ? (
              <a
                href={`mailto:${branding.contactEmail}`}
                className="mt-2 inline-block break-all text-sm text-primary hover:underline"
              >
                {branding.contactEmail}
              </a>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">
                Email support is not configured yet.
              </p>
            )}
          </div>
          <div className="rounded-2xl border border-border bg-card p-5">
            <ExternalLink className="h-5 w-5 text-primary" />
            <h2 className="mt-3 font-display font-semibold">Support resources</h2>
            {supportUrl ? (
              <a
                href={supportUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-block break-all text-sm text-primary hover:underline"
              >
                Open support page
              </a>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">
                Support page is not configured yet.
              </p>
            )}
          </div>
        </section>
        <p className="mt-6 text-xs text-muted-foreground">
          Contact information is managed by authorized administrators in the website branding
          settings.
        </p>
      </main>
    </div>
  );
}
