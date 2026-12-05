import { createFileRoute } from "@tanstack/react-router";
import { LegalPageLayout } from "@/components/gl/LegalPageLayout";
import { useAuth } from "@/context/AuthContext";
import { pageHead } from "@/lib/seo";

export const Route = createFileRoute("/terms")({
  head: () =>
    pageHead("Terms & Conditions", "Terms of Service, Wallet rules, and Community Guidelines."),
  component: TermsPage,
});

function TermsPage() {
  const { websiteConfig } = useAuth();
  const { contentPages } = websiteConfig;
  return (
    <LegalPageLayout
      title={contentPages.termsTitle || "Terms & Conditions"}
      subtitle="Eligibility, age verification rules, wallet terms, and acceptable conduct."
      body={contentPages.termsBody}
      extraSectionTitle="Refund & Payment Terms"
      extraSectionBody={websiteConfig.paymentSummary.refundPolicyText}
    />
  );
}
