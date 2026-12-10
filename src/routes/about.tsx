import { createFileRoute } from "@tanstack/react-router";
import { LegalPageLayout } from "@/components/gl/LegalPageLayout";
import { useAuth } from "@/context/AuthContext";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/about")({
  head: () => pageHead("About", "Learn about Random Loop's age-safe community and mission."),
  component: AboutPage,
});

function AboutPage() {
  const { websiteConfig } = useAuth();
  const { contentPages } = websiteConfig;
  return (
    <LegalPageLayout
      title={contentPages.aboutTitle || "About Random Loop"}
      subtitle={websiteConfig.branding.tagline}
      body={contentPages.aboutBody}
      extraSectionTitle={contentPages.guidelinesTitle}
      extraSectionBody={contentPages.guidelinesBody}
    />
  );
}
