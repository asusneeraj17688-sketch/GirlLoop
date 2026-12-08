import { PRODUCTION_LAUNCH_BLOCKERS } from "./launch-gates";

export type LaunchEvidence =
  | { status: "verified"; evidenceId: string; expiresAt: string }
  | { status: "pending" | "unavailable"; reason?: string };

export type IndependentReviewKind = "teen-safety" | "privacy-jurisdiction";

export interface AgeAssuranceReadinessAdapter {
  inspect(): Promise<LaunchEvidence>;
}
export interface IndependentReviewReadinessAdapter {
  inspect(kind: IndependentReviewKind): Promise<LaunchEvidence>;
}
export interface LaunchReadinessAdapters {
  ageAssurance: AgeAssuranceReadinessAdapter;
  independentReviews: IndependentReviewReadinessAdapter;
}
export interface LaunchReadinessReport {
  eligible: boolean;
  blockers: string[];
  checks: Record<string, "verified" | "pending" | "expired" | "unavailable">;
}

function isCurrentEvidence(evidence: LaunchEvidence, now: Date): boolean {
  if (evidence.status !== "verified" || !evidence.evidenceId.trim()) return false;
  const expiry = Date.parse(evidence.expiresAt);
  return Number.isFinite(expiry) && expiry > now.getTime();
}
async function inspectSafely(
  inspect: () => Promise<LaunchEvidence>,
  now: Date,
): Promise<"verified" | "pending" | "expired" | "unavailable"> {
  try {
    const evidence = await inspect();
    if (evidence.status === "unavailable") return "unavailable";
    if (evidence.status === "pending") return "pending";
    return isCurrentEvidence(evidence, now) ? "verified" : "expired";
  } catch {
    return "unavailable";
  }
}

/**
 * Collects launch evidence through provider interfaces. Informational only:
 * it never changes the immutable production launch hold. Missing, expired,
 * or failing providers always fail closed.
 */
export async function collectLaunchReadiness(
  adapters: LaunchReadinessAdapters,
  now = new Date(),
): Promise<LaunchReadinessReport> {
  const [ageAssurance, teenSafety, privacyJurisdiction] = await Promise.all([
    inspectSafely(() => adapters.ageAssurance.inspect(), now),
    inspectSafely(() => adapters.independentReviews.inspect("teen-safety"), now),
    inspectSafely(() => adapters.independentReviews.inspect("privacy-jurisdiction"), now),
  ]);
  const checks = { ageAssurance, teenSafety, privacyJurisdiction };
  const blockers: string[] = [];
  if (ageAssurance !== "verified") blockers.push(PRODUCTION_LAUNCH_BLOCKERS[0]);
  if (teenSafety !== "verified") blockers.push(PRODUCTION_LAUNCH_BLOCKERS[1]);
  if (privacyJurisdiction !== "verified") blockers.push(PRODUCTION_LAUNCH_BLOCKERS[2]);
  return { eligible: blockers.length === 0, blockers, checks };
}
