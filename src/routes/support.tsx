import { createFileRoute } from "@tanstack/react-router";
import { AtSign, Instagram, Mail, MessageCircle, Phone, Send } from "lucide-react";
import { AppShell, Panel } from "@/components/gl/AppShell";
import { useAuth } from "@/context/AuthContext";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/support")({
  head: () => pageHead("Contact Support", "Official Random Loop support and community channels."),
  component: SupportPage,
});

function SupportPage() {
  const { websiteConfig } = useAuth();
  const support = websiteConfig.branding;
  const contacts = [
    {
      label: "Phone",
      value: support.supportPhone,
      href: support.supportPhone ? `tel:${support.supportPhone.replace(/[^+\d]/g, "")}` : "",
      icon: Phone,
    },
    { label: "Telegram", value: support.telegramUrl, href: support.telegramUrl, icon: Send },
    {
      label: "Instagram",
      value: support.instagramUrl,
      href: support.instagramUrl,
      icon: Instagram,
    },
    { label: "X / Twitter", value: support.twitterUrl, href: support.twitterUrl, icon: AtSign },
    { label: "Reddit", value: support.redditUrl, href: support.redditUrl, icon: MessageCircle },
    {
      label: "Email / Gmail",
      value: support.contactEmail,
      href: support.contactEmail ? `mailto:${support.contactEmail}` : "",
      icon: Mail,
    },
  ].filter((contact) => contact.value.trim());

  return (
    <AppShell title="Contact Support">
      <div className="mx-auto max-w-3xl space-y-4">
        <Panel>
          <p className="text-sm text-muted-foreground">
            Use an official channel below for account, accessibility, or safety support. Never share
            your password, login codes, or payment credentials with anyone.
          </p>
        </Panel>
        {contacts.length === 0 ? (
          <Panel className="py-10 text-center">
            <MessageCircle className="mx-auto mb-3 h-7 w-7 text-primary" />
            <p className="font-display font-semibold">Support channels are being configured</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Please check this page again later.
            </p>
          </Panel>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {contacts.map(({ label, value, href, icon: Icon }) => (
              <Panel key={label} className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                    <Icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{label}</p>
                    <p className="truncate text-xs text-muted-foreground">{value}</p>
                  </div>
                </div>
                {href.startsWith("https://") || href.startsWith("http://") ? (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="shrink-0 rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-accent"
                  >
                    Open
                  </a>
                ) : href.startsWith("tel:") || href.startsWith("mailto:") ? (
                  <a
                    href={href}
                    className="shrink-0 rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-accent"
                  >
                    Contact
                  </a>
                ) : null}
              </Panel>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
