import { afterEach, describe, expect, it, vi } from "vitest";
import { AppError, serverStore } from "@/server/store";

describe("Age verification, non-unique Name + Age, guest access, live presence, Random Video Chat & Admin controls", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("tracks deduplicated real active users without any fake baseline offsets", () => {
    const baseCount = serverStore.getActiveUsersCount();
    expect(baseCount).toBe(0);
    expect(serverStore.getRealActiveUsersCount()).toBe(0);

    const stopAnon1 = serverStore.registerPresence("anon:visitor_1", "conn_a");
    const stopAnon2Tab = serverStore.registerPresence("anon:visitor_1", "conn_b");
    expect(serverStore.getRealActiveUsersCount()).toBe(1);
    expect(serverStore.getActiveUsersCount()).toBe(1);

    const stopUser2 = serverStore.registerPresence("user:member_2", "conn_c");
    expect(serverStore.getRealActiveUsersCount()).toBe(2);
    expect(serverStore.getActiveUsersCount()).toBe(2);

    // Transitioning anon visitor into verified user removes anon key without double-counting
    const stopUser1 = serverStore.registerPresence(
      "user:member_1",
      "conn_d",
      undefined,
      "anon:visitor_1",
    );
    expect(serverStore.getRealActiveUsersCount()).toBe(2);

    stopAnon1();
    stopAnon2Tab();
    stopUser2();
    expect(serverStore.getRealActiveUsersCount()).toBe(1);

    stopUser1();
    expect(serverStore.getRealActiveUsersCount()).toBe(0);
    expect(serverStore.getActiveUsersCount()).toBe(0);
  });

  it("blocks under-13 entry, supports minimal Guest declarations, requires registration category, allows duplicate display names, and preserves verified details on signup upgrade", () => {
    // Under 13 must be blocked
    expect(() => serverStore.verifyAge({ age: 11, name: "Maya", gender: "female" })).toThrowError(
      AppError,
    );

    // Invalid age rejected
    expect(() => serverStore.verifyAge({ age: 0, name: "Maya", gender: "female" })).toThrowError(
      AppError,
    );

    // Guest age declaration does not require a name or gender category.
    const minimalGuest = serverStore.verifyAge({
      age: 24,
      adultSelfDeclaration: true,
      termsAccepted: true,
    });
    expect(minimalGuest.user.isGuest).toBe(true);
    expect(minimalGuest.user.gender).toBe("not_applicable");
    expect(minimalGuest.user.ageVerified).toBe(false);
    expect(minimalGuest.user.username).toMatch(/^Guest \d{4}$/);

    // Invalid explicit gender values are still rejected; permanent registration requires a category.
    expect(() =>
      serverStore.verifyAge({
        age: 24,
        name: "Maya",
        gender: "other_invalid",
        adultSelfDeclaration: true,
      }),
    ).toThrowError(/select your category/i);
    expect(() =>
      serverStore.signup({
        email: "missing_gender@example.com",
        password: "password123",
        name: "Maya",
        age: 24,

        adultSelfDeclaration: true,
      }),
    ).toThrowError(/select your category/i);

    // 15-year-old records a self-declared teen age category with Name + Age + Category
    const teenGuest = serverStore.verifyAge({ age: 15, name: "Maya", gender: "female" });
    expect(teenGuest.calculatedAge).toBe(15);
    expect(teenGuest.user.ageGroup).toBe("teen");
    expect(teenGuest.user.gender).toBe("female");
    expect(teenGuest.user.ageVerified).toBe(false);
    expect(teenGuest.user.ageVerifiedAt).toBeNull();
    expect(teenGuest.user.ageDeclarationAt).toEqual(expect.any(String));
    expect(teenGuest.user.ageDeclarationConsentAt).toBeNull();
    expect(teenGuest.user.isGuest).toBe(true);
    expect(teenGuest.user.username).toBe("Maya");

    // Duplicate Name ("Maya") at first time MUST be allowed (no unique username friction)
    const secondMaya = serverStore.verifyAge({
      age: 24,
      name: "Maya",
      gender: "lesbian",
      adultSelfDeclaration: true,
    });
    expect(secondMaya.calculatedAge).toBe(24);
    expect(secondMaya.user.id).not.toBe(teenGuest.user.id);
    expect(secondMaya.user.username).toBe("Maya");
    expect(secondMaya.user.ageGroup).toBe("adult");
    expect(secondMaya.user.gender).toBe("lesbian");

    // All 5 categories (male, female, gay, lesbian, both) are supported
    const gayGuest = serverStore.verifyAge({
      age: 22,
      name: "Alex",
      gender: "gay",
      adultSelfDeclaration: true,
    });
    const bothGuest = serverStore.verifyAge({
      age: 23,
      name: "Sam",
      gender: "both",
      adultSelfDeclaration: true,
    });
    const maleGuest = serverStore.verifyAge({
      age: 25,
      name: "Leo",
      gender: "male",
      adultSelfDeclaration: true,
    });
    expect(gayGuest.user.gender).toBe("gay");
    expect(bothGuest.user.gender).toBe("both");
    expect(maleGuest.user.gender).toBe("male");

    // Upgrading teen guest preserves the self-declared teen age group, gender & display name
    const upgradedTeen = serverStore.signup({
      email: "upgraded_teen@example.com",
      password: "password123",
      existingToken: teenGuest.token,
    });
    expect(upgradedTeen.user.id).toBe(teenGuest.user.id);
    expect(upgradedTeen.user.isGuest).toBe(false);
    expect(upgradedTeen.user.ageGroup).toBe("teen");
    expect(upgradedTeen.user.gender).toBe("female");
    expect(upgradedTeen.user.ageVerified).toBe(false);
    expect(upgradedTeen.user.ageVerifiedAt).toBeNull();
    expect(upgradedTeen.user.ageDeclarationAt).toEqual(expect.any(String));
    expect(upgradedTeen.user.username).toBe("Maya");

    // 25-year-old records an adult age declaration and explicit 18+ consent
    const adultGuest = serverStore.verifyAge({
      age: 25,
      name: "Nova",
      gender: "both",
      adultSelfDeclaration: true,
    });
    expect(adultGuest.calculatedAge).toBe(25);
    expect(adultGuest.user.ageGroup).toBe("adult");
    expect(adultGuest.user.gender).toBe("both");
    expect(adultGuest.user.ageVerified).toBe(false);
    expect(adultGuest.user.ageVerifiedAt).toBeNull();
    expect(adultGuest.user.ageDeclarationAt).toEqual(expect.any(String));
    expect(adultGuest.user.ageDeclarationConsentAt).toEqual(expect.any(String));
    expect(adultGuest.user.ageDeclarationConsentVersion).toBe("age-declaration-v1");
    expect(adultGuest.user.isGuest).toBe(true);
    expect(adultGuest.user.username).toBe("Nova");
  });

  it("blocks stranger matching at the service boundary for guest, registered, and Premium accounts", () => {
    const guestRes = serverStore.verifyAge({
      age: 24,
      name: "GuestGuard",
      gender: "female",
      adultSelfDeclaration: true,
    });
    const premiumRes = serverStore.signup({
      email: "premium_guard@example.com",
      password: "password123",
      username: "PremiumGuard",
      gender: "male",
      age: 25,

      adultSelfDeclaration: true,
    });
    const guest = serverStore.requireUser(guestRes.token);
    const premium = serverStore.requireUser(premiumRes.token);

    vi.stubEnv("ADMIN_EMAILS", "premium_guard@example.com");
    serverStore.claimAdmin(premium);
    serverStore.adminManageUserPremium(premium, premium.id, { action: "activate" });

    expect(serverStore.getRandomVideoAvailability(guest)).toMatchObject({
      enabled: false,
      eligible: false,
      activeSessionsCount: 0,
    });
    for (const user of [guest, premium]) {
      expect(() => serverStore.joinRandomVideoQueue(user)).toThrowError(
        expect.objectContaining({ code: "SAFE_MODE_DISABLED" }),
      );
      expect(() => serverStore.leaveRandomVideoQueue(user)).toThrowError(
        expect.objectContaining({ code: "SAFE_MODE_DISABLED" }),
      );
      expect(() => serverStore.heartbeatRandomVideoQueue(user)).toThrowError(
        expect.objectContaining({ code: "SAFE_MODE_DISABLED" }),
      );
      expect(() => serverStore.nextRandomVideo(user)).toThrowError(
        expect.objectContaining({ code: "SAFE_MODE_DISABLED" }),
      );
      expect(() => serverStore.endRandomVideoSession(user, "not-a-session")).toThrowError(
        expect.objectContaining({ code: "SAFE_MODE_DISABLED" }),
      );
      expect(() => serverStore.markRandomVideoConnected(user, "not-a-session")).toThrowError(
        expect.objectContaining({ code: "SAFE_MODE_DISABLED" }),
      );
      expect(() => serverStore.markRandomVideoReconnecting(user, "not-a-session")).toThrowError(
        expect.objectContaining({ code: "SAFE_MODE_DISABLED" }),
      );
      expect(() => serverStore.heartbeatRandomVideoSession(user, "not-a-session")).toThrowError(
        expect.objectContaining({ code: "SAFE_MODE_DISABLED" }),
      );
      expect(() =>
        serverStore.relayRandomVideoSignal(user, "not-a-session", "offer", {}),
      ).toThrowError(expect.objectContaining({ code: "SAFE_MODE_DISABLED" }));
      expect(() => serverStore.joinRandomChatQueue(user)).toThrowError(
        expect.objectContaining({ code: "AGE_VERIFICATION_REQUIRED" }),
      );
      // Leaving the queue is always allowed, including after eligibility is revoked.
      expect(() => serverStore.leaveRandomChatQueue(user)).not.toThrow();
      expect(() => serverStore.heartbeatRandomChatQueue(user)).toThrowError(
        expect.objectContaining({ code: "AGE_VERIFICATION_REQUIRED" }),
      );
      expect(() => serverStore.nextRandomChat(user)).toThrowError(
        expect.objectContaining({ code: "AGE_VERIFICATION_REQUIRED" }),
      );
      expect(() => serverStore.sendRandomChatMessage(user, "not-a-session", "hello")).toThrowError(
        expect.objectContaining({ code: "AGE_VERIFICATION_REQUIRED" }),
      );
      expect(() => serverStore.endRandomChatSession(user, "not-a-session")).toThrowError(
        expect.objectContaining({ code: "SESSION_NOT_FOUND" }),
      );
    }
    expect(() => serverStore.getActiveRandomChat(guest)).toThrowError(
      expect.objectContaining({ code: "AGE_VERIFICATION_REQUIRED" }),
    );
    expect(serverStore.getRandomVideoAvailability(null)).toMatchObject({
      enabled: false,
      eligible: false,
      waitingCount: 0,
      activeSessionsCount: 0,
    });
  });

  it("supports admin age-request approval, moderation settings, active session termination, and toggling random video", () => {
    const adminRes = serverStore.signup({
      email: "super_admin@example.com",
      password: "password123",
      username: "super_admin",
      gender: "female",
      age: 28,

      adultSelfDeclaration: true,
    });
    const admin = serverStore.requireUser(adminRes.token);
    vi.stubEnv("SUPER_ADMIN_EMAILS", "super_admin@example.com");
    serverStore.claimAdmin(admin);

    const requesterRes = serverStore.verifyAge({
      age: 17,
      name: "age_fix_user",
      gender: "lesbian",
    });
    const requester = serverStore.requireUser(requesterRes.token);
    expect(() =>
      serverStore.submitAgeSupportRequest(requester, {
        requestedAgeGroup: "adult",
        reason: "Entered wrong age number during onboarding.",
      }),
    ).toThrowError(expect.objectContaining({ code: "AGE_DECLARATION_REQUIRED" }));

    const ageReq = serverStore.submitAgeSupportRequest(requester, {
      requestedAgeGroup: "adult",
      reason: "Entered wrong age number during onboarding.",
      adultSelfDeclaration: true,
    });
    expect(ageReq.status).toBe("open");
    expect(requester.ageVerified).toBe(false);
    expect(requester.ageVerifiedAt).toBeNull();
    expect(requester.ageDeclarationConsentAt).toEqual(expect.any(String));
    expect(requester.ageDeclarationConsentVersion).toBe("age-declaration-v1");

    const approved = serverStore.reviewAgeSupportRequest(admin, ageReq.id, {
      status: "approved",
      adminNotes: "Verified correction",
    });
    expect(approved.status).toBe("approved");
    expect(serverStore.getProfile(requester).ageGroup).toBe("adult");

    // Admin can toggle random video off independently
    const settings = serverStore.updateCallingSettings(admin, {
      randomVideoEnabled: false,
      audioCallingEnabled: true,
    });
    expect(settings.randomVideoEnabled).toBe(false);
    expect(() => serverStore.joinRandomVideoQueue(requester)).toThrowError(
      expect.objectContaining({ code: "SAFE_MODE_DISABLED" }),
    );

    // Re-enable for live overview stats
    serverStore.updateCallingSettings(admin, { randomVideoEnabled: true });
    expect(() => serverStore.joinRandomVideoQueue(requester)).toThrowError(
      expect.objectContaining({ code: "SAFE_MODE_DISABLED" }),
    );
    const mod = serverStore.updateModerationSettings(admin, {
      autoRestrictThreshold: 2,
      filterOffensiveLanguage: true,
      blockStrangersLinks: true,
    });
    expect(mod.autoRestrictThreshold).toBe(2);

    const overview = serverStore.getAdminOverview(admin);
    expect(overview.stats.totalUsers).toBeGreaterThan(0);
    expect(overview.stats.adultUsers).toBeGreaterThan(0);
  });
});
