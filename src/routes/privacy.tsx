import { createFileRoute } from "@tanstack/react-router";
import { LegalPageLayout } from "@/components/gl/LegalPageLayout";
import { useAuth } from "@/context/AuthContext";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/privacy")({
  head: () =>
    pageHead(
      "Privacy Policy",
      "How Random Loop handles identity opt-ins, presence, and notifications.",
    ),
  component: PrivacyPage,
});

function PrivacyPage() {
  const { websiteConfig } = useAuth();
  const { contentPages } = websiteConfig;
  return (
    <LegalPageLayout
      title={contentPages.privacyTitle || "Privacy Policy"}
      subtitle="Minimal data retention, voluntary profile identity controls, and privacy-first notifications."
      body={contentPages.privacyBody}
    />
  );
}
