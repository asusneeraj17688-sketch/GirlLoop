import { createFileRoute } from "@tanstack/react-router";
import { LegalPageLayout } from "@/components/gl/LegalPageLayout";
import { useAuth } from "@/context/AuthContext";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/safety")({
  head: () =>
    pageHead(
      "Safety & Minor Protection",
      "Random Loop age separation, reporting, and safety controls.",
    ),
  component: SafetyPage,
});

function SafetyPage() {
  const { websiteConfig } = useAuth();
  const { contentPages } = websiteConfig;
  return (
    <LegalPageLayout
      title={contentPages.safetyTitle || "Safety & Minor Protection"}
      subtitle="Strict 13–17 and 18+ separation, adult-only Random Video Chat, and friend-only calling."
      body={contentPages.safetyBody}
      extraSectionTitle={contentPages.guidelinesTitle}
      extraSectionBody={contentPages.guidelinesBody}
    />
  );
}
