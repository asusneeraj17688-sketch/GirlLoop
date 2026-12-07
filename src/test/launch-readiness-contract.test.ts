import { describe, expect, it, vi } from "vitest";

import {
  collectLaunchReadiness,
  type LaunchReadinessAdapters,
} from "@/server/launch-readiness-contract";
import { PRODUCTION_LAUNCH_BLOCKERS } from "@/server/launch-gates";

const currentEvidence = {
  status: "verified" as const,
  evidenceId: "review-record-123",
  expiresAt: "2027-01-01T00:00:00.000Z",
};

function adapters(
  overrides: Partial<LaunchReadinessAdapters> = {},
): LaunchReadinessAdapters {
  return {
    ageAssurance: {
      inspect: vi.fn().mockResolvedValue(currentEvidence),
    },
    independentReviews: {
      inspect: vi.fn().mockResolvedValue(currentEvidence),
    },
    ...overrides,
  };
}

describe("launch readiness provider contracts", () => {
  const now = new Date("2026-12-07T12:00:00.000Z");

  it("fails closed when providers report pending evidence", async () => {
    const result = await collectLaunchReadiness(
      adapters({
        ageAssurance: {
          inspect: vi.fn().mockResolvedValue({ status: "pending" }),
        },
      }),
      now,
    );
    expect(result.eligible).toBe(false);
    expect(result.blockers).toContain(PRODUCTION_LAUNCH_BLOCKERS[0]);
    expect(result.checks.ageAssurance).toBe("pending");
  });

  it("rejects expired or empty evidence references", async () => {
    const result = await collectLaunchReadiness(
      adapters({
        ageAssurance: {
          inspect: vi.fn().mockResolvedValue({
            status: "verified",
            evidenceId: "",
            expiresAt: "2027-01-01T00:00:00.000Z",
          }),
        },
        independentReviews: {
          inspect: vi.fn().mockResolvedValue({
            status: "verified",
            evidenceId: "expired-review",
            expiresAt: "2026-12-01T00:00:00.000Z",
          }),
        },
      }),
      now,
    );
    expect(result.eligible).toBe(false);
    expect(result.checks.ageAssurance).toBe("expired");
    expect(result.checks.teenSafety).toBe("expired");
    expect(result.checks.privacyJurisdiction).toBe("expired");
    expect(result.blockers).toEqual([...PRODUCTION_LAUNCH_BLOCKERS]);
  });

  it("treats provider exceptions as unavailable instead of opening a gate", async () => {
    const result = await collectLaunchReadiness(
      adapters({
        ageAssurance: {
          inspect: vi.fn().mockRejectedValue(new Error("provider offline")),
        },
      }),
      now,
    );
    expect(result.eligible).toBe(false);
    expect(result.checks.ageAssurance).toBe("unavailable");
    expect(result.blockers).toContain(PRODUCTION_LAUNCH_BLOCKERS[0]);
  });

  it("reports complete current evidence without changing immutable launch blockers", async () => {
    const result = await collectLaunchReadiness(adapters(), now);
    expect(result).toEqual({
      eligible: true,
      blockers: [],
      checks: {
        ageAssurance: "verified",
        teenSafety: "verified",
        privacyJurisdiction: "verified",
      },
    });
    expect(PRODUCTION_LAUNCH_BLOCKERS).toEqual([
      "AGE_ASSURANCE_PROVIDER_NOT_INTEGRATED",
      "TEEN_SAFETY_REVIEW_NOT_SIGNED_OFF",
      "PRIVACY_AND_JURISDICTION_REVIEW_NOT_SIGNED_OFF",
    ]);
  });
});
