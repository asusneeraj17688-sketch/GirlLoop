import { describe, expect, it } from "vitest";
import { isPersistentAnnouncementRecipient } from "@/lib/announcement-targeting";

const base = {
  role: "user",
  isBanned: false,
  accountStatus: "active",
  ageGroup: "adult",
  ageVerified: true,
  notificationPreferences: { announcements: true },
};

describe("persistent announcement recipient targeting", () => {
  it("sends general announcements to active accounts regardless of unverified age", () => {
    expect(
      isPersistentAnnouncementRecipient(
        { ...base, ageVerified: false, ageGroup: "teen" },
        "all",
        { premiumEnabled: false },
      ),
    ).toBe(true);
  });

  it("requires provider verification for adult and teen audience segments", () => {
    expect(
      isPersistentAnnouncementRecipient(
        { ...base, ageVerified: false },
        "adult",
        { premiumEnabled: false },
      ),
    ).toBe(false);
    expect(
      isPersistentAnnouncementRecipient(
        { ...base, ageGroup: "teen", ageVerified: true },
        "teen",
        { premiumEnabled: false },
      ),
    ).toBe(true);
    expect(
      isPersistentAnnouncementRecipient(
        { ...base, ageGroup: "teen", ageVerified: false },
        "teen",
        { premiumEnabled: false },
      ),
    ).toBe(false);
  });

  it("excludes banned, suspended, operations, and opted-out accounts", () => {
    expect(
      isPersistentAnnouncementRecipient({ ...base, isBanned: true }, "all", {
        premiumEnabled: true,
      }),
    ).toBe(false);
    expect(
      isPersistentAnnouncementRecipient({ ...base, accountStatus: "suspended" }, "all", {
        premiumEnabled: true,
      }),
    ).toBe(false);
    expect(
      isPersistentAnnouncementRecipient({ ...base, role: "super_admin" }, "all", {
        premiumEnabled: true,
      }),
    ).toBe(false);
    expect(
      isPersistentAnnouncementRecipient(
        { ...base, notificationPreferences: { announcements: false } },
        "all",
        { premiumEnabled: true },
      ),
    ).toBe(false);
  });

  it("requires currently active premium status and a future expiry", () => {
    const expiresAt = "2030-01-01T00:00:00.000Z";
    expect(
      isPersistentAnnouncementRecipient(
        { ...base, premiumStatus: "active", premiumExpiresAt: expiresAt },
        "premium",
        { premiumEnabled: true, now: Date.parse("2029-01-01T00:00:00.000Z") },
      ),
    ).toBe(true);
    expect(
      isPersistentAnnouncementRecipient(
        { ...base, premiumStatus: "active", premiumExpiresAt: expiresAt },
        "premium",
        { premiumEnabled: false, now: Date.parse("2029-01-01T00:00:00.000Z") },
      ),
    ).toBe(false);
    expect(
      isPersistentAnnouncementRecipient(
        { ...base, premiumStatus: "active", premiumExpiresAt: "2020-01-01T00:00:00.000Z" },
        "premium",
        { premiumEnabled: true, now: Date.parse("2029-01-01T00:00:00.000Z") },
      ),
    ).toBe(false);
  });

  it("rejects malformed profile JSON and invalid audience values", () => {
    expect(isPersistentAnnouncementRecipient(null, "all", { premiumEnabled: false })).toBe(false);
    expect(
      isPersistentAnnouncementRecipient(base, "unknown" as "all", { premiumEnabled: false }),
    ).toBe(false);
  });
});
