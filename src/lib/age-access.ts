export type AgeAccessProfile =
  | {
      ageGroup?: "teen" | "adult" | null;
      ageVerified?: boolean;
      ageDeclarationAt?: string | null;
    }
  | null
  | undefined;

/**
 * Only a declared teen profile may enter the teen-safe application area
 * without independent provider verification. Adult and unclassified profiles
 * remain in the age gate until trusted provider evidence is recorded.
 */
export function requiresAgeGate(profile: AgeAccessProfile): boolean {
  if (!profile) return true;
  if (profile.ageVerified) return false;
  return !profile.ageDeclarationAt || profile.ageGroup !== "teen";
}

export function requiresIndependentAgeAssurance(profile: AgeAccessProfile): boolean {
  return Boolean(
    profile && !profile.ageVerified && profile.ageDeclarationAt && profile.ageGroup !== "teen",
  );
}
