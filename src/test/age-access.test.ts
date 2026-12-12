import { describe, expect, it } from "vitest";
import { requiresAgeGate, requiresIndependentAgeAssurance } from "@/lib/age-access";

describe("age-appropriate application access", () => {
  it("allows a declared teen profile into the teen-safe application area", () => {
    const profile = {
      ageGroup: "teen" as const,
      ageVerified: false,
      ageDeclarationAt: "2026-12-10T12:00:00.000Z",
    };

    expect(requiresAgeGate(profile)).toBe(false);
    expect(requiresIndependentAgeAssurance(profile)).toBe(false);
  });

  it("allows ordinary account navigation after declaration but keeps adult social eligibility unverified", () => {
    const profile = {
      ageGroup: "adult" as const,
      ageVerified: false,
      ageDeclarationAt: "2026-12-10T12:00:00.000Z",
    };

    expect(requiresAgeGate(profile)).toBe(false);
    expect(requiresIndependentAgeAssurance(profile)).toBe(true);
  });

  it("keeps an unclassified declaration gated", () => {
    const profile = {
      ageGroup: null,
      ageVerified: false,
      ageDeclarationAt: "2026-12-10T12:00:00.000Z",
    };

    expect(requiresAgeGate(profile)).toBe(true);
    expect(requiresIndependentAgeAssurance(profile)).toBe(true);
  });

  it("allows provider-verified adult profiles", () => {
    const profile = {
      ageGroup: "adult" as const,
      ageVerified: true,
      ageDeclarationAt: "2026-12-10T12:00:00.000Z",
    };

    expect(requiresAgeGate(profile)).toBe(false);
    expect(requiresIndependentAgeAssurance(profile)).toBe(false);
  });

  it("keeps profiles without a declaration in onboarding", () => {
    expect(requiresAgeGate({ ageGroup: null, ageVerified: false })).toBe(true);
  });
});
