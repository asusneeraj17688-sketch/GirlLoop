import { Link } from "@tanstack/react-router";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { ThemeToggleButton } from "@/components/gl/AppShell";
import { Logo } from "@/components/gl/Logo";
import { useAuth } from "@/context/AuthContext";
import { BRAND_NAME, replaceLegacyBrand } from "@/lib/brand";

export function LegalPageLayout({
  title,
  body,
  subtitle,
  extraSectionTitle,
  extraSectionBody,
}: {
  title: string;
  body: string;
  subtitle?: string;
  extraSectionTitle?: string;
  extraSectionBody?: string;
}) {
  const { websiteConfig } = useAuth();
  const { branding, contentPages } = websiteConfig;

  const paragraphs = body
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex max-w-4xl items-center justify-between border-b border-border px-5 py-4">
        <Logo />
        <div className="flex items-center gap-3 text-sm">
          <ThemeToggleButton />
          <Link
            to="/app"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-accent"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Open App
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-5 py-12">
        <div className="mb-8">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
            <ShieldCheck className="h-3.5 w-3.5" /> {BRAND_NAME} Trust &amp; Info
          </span>
          <h1 className="mt-4 font-display text-3xl font-bold tracking-tight md:text-4xl">
            {replaceLegacyBrand(title)}
          </h1>
          {subtitle && (
            <p className="mt-2 text-sm text-muted-foreground">{replaceLegacyBrand(subtitle)}</p>
          )}
          <p className="mt-2 text-xs text-muted-foreground">
            Last updated:{" "}
            {new Date(contentPages.updatedAt || Date.now()).toLocaleDateString(undefined, {
              year: "numeric",
              month: "short",
              day: "numeric",
            })}
          </p>
        </div>

        <article className="space-y-4 rounded-2xl border border-border bg-card p-6 leading-relaxed text-sm text-muted-foreground md:p-8">
          {paragraphs.map((p, idx) => (
            <p key={idx} className="whitespace-pre-line text-foreground/90">
              {replaceLegacyBrand(p)}
            </p>
          ))}

          {extraSectionTitle && extraSectionBody && (
            <div className="mt-6 border-t border-border pt-6">
              <h2 className="font-display text-lg font-semibold text-foreground">
                {replaceLegacyBrand(extraSectionTitle)}
              </h2>
              <p className="mt-2 whitespace-pre-line text-foreground/90">
                {replaceLegacyBrand(extraSectionBody)}
              </p>
            </div>
          )}
        </article>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-card/60 p-5 text-xs text-muted-foreground">
          <div>
            Questions or safety concerns?{" "}
            {branding.contactEmail ? (
              <a
                href={`mailto:${branding.contactEmail}`}
                className="font-medium text-primary hover:underline"
              >
                {branding.contactEmail}
              </a>
            ) : (
              <span>Reach out via Settings → Safety Support.</span>
            )}
          </div>
          <div className="flex flex-wrap gap-4">
            <Link to="/about" className="hover:text-foreground">
              About
            </Link>
            <Link to="/safety" className="hover:text-foreground">
              Safety
            </Link>
            <Link to="/terms" className="hover:text-foreground">
              Terms
            </Link>
            <Link to="/privacy" className="hover:text-foreground">
              Privacy
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
