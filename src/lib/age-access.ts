export type AgeAccessProfile =
  | {
      ageGroup?: "teen" | "adult" | null;
      ageVerified?: boolean;
      ageDeclarationAt?: string | null;
    }
  | null
  | undefined;

/**
 * The one-time age declaration permits ordinary account navigation. It is not
 * independent age verification: sensitive social APIs enforce provider-backed
 * assurance for adult accounts separately on the server.
 */
export function requiresAgeGate(profile: AgeAccessProfile): boolean {
  if (!profile) return true;
  if (profile.ageVerified) return false;
  return !profile.ageDeclarationAt || !profile.ageGroup;
}

/** True when a declared adult still lacks an independent provider result. */
export function requiresIndependentAgeAssurance(profile: AgeAccessProfile): boolean {
  return Boolean(
    profile && !profile.ageVerified && profile.ageDeclarationAt && profile.ageGroup !== "teen",
  );
}
