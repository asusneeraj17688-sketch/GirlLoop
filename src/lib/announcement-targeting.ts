export type AnnouncementAudience = "all" | "adult" | "teen" | "premium";

export type AnnouncementRecipientPolicy = {
  premiumEnabled: boolean;
  now?: number;
};

/**
 * Only active, unbanned non-operations accounts with announcements enabled
 * are eligible. Age-specific audiences require provider-backed age assurance;
 * a self-declared age group is not sufficient for adult/teen targeting.
 */
export function isPersistentAnnouncementRecipient(
  profileData: unknown,
  audience: AnnouncementAudience,
  policy: AnnouncementRecipientPolicy,
): boolean {
  if (!profileData || typeof profileData !== "object" || Array.isArray(profileData)) {
    return false;
  }

  const profile = profileData as Record<string, unknown>;
  if (
    profile.role === "super_admin" ||
    profile.isBanned === true ||
    profile.accountStatus !== "active"
  ) {
    return false;
  }

  const preferences = profile.notificationPreferences;
  if (
    preferences &&
    typeof preferences === "object" &&
    !Array.isArray(preferences) &&
    (preferences as Record<string, unknown>).announcements === false
  ) {
    return false;
  }

  if (audience === "adult") {
    return profile.ageVerified === true && profile.ageGroup === "adult";
  }

  if (audience === "teen") {
    return profile.ageVerified === true && profile.ageGroup === "teen";
  }

  if (audience === "premium") {
    if (!policy.premiumEnabled || profile.premiumStatus !== "active") return false;
    if (typeof profile.premiumExpiresAt !== "string") return false;
    const expiresAt = Date.parse(profile.premiumExpiresAt);
    return Number.isFinite(expiresAt) && expiresAt > (policy.now ?? Date.now());
  }

  return audience === "all";
}
