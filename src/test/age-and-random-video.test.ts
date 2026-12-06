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

  it("blocks under-13 entry, requires gender category, allows duplicate display names, and preserves verified details on signup upgrade", () => {
    // Under 13 must be blocked
    expect(() => serverStore.verifyAge({ age: 11, name: "Maya", gender: "female" })).toThrowError(
      AppError,
    );

    // Invalid age rejected
    expect(() => serverStore.verifyAge({ age: 0, name: "Maya", gender: "female" })).toThrowError(
      AppError,
    );

    // Missing or invalid gender category must be rejected
    expect(() => serverStore.verifyAge({ age: 24, name: "Maya" })).toThrowError(
      /select your category/i,
    );
    expect(() =>
      serverStore.verifyAge({ age: 24, name: "Maya", gender: "other_invalid" }),
    ).toThrowError(/select your category/i);
    expect(() =>
      serverStore.signup({
        email: "missing_gender@example.com",
        password: "password123",
        name: "Maya",
        age: 24,
      }),
    ).toThrowError(/select your category/i);

    expect(() =>
      serverStore.signup({
        email: "age_group_without_age@example.com",
        password: "password123",
        username: "MissingAge",
        gender: "female",
        ageGroup: "adult",
      }),
    ).toThrowError(/Enter your age or date of birth/i);

    // 15-year-old creates self-declared teen guest with Name + Age + Category
    const teenGuest = serverStore.verifyAge({ age: 15, name: "Maya", gender: "female" });
    expect(teenGuest.calculatedAge).toBe(15);
    expect(teenGuest.user.ageGroup).toBe("teen");
    expect(teenGuest.user.gender).toBe("female");
    expect(teenGuest.user.ageVerified).toBe(false);
    expect(() =>
      serverStore.verifyAge({
        age: 16,
        name: "Maya",
        gender: "female",
        existingToken: teenGuest.token,
      }),
    ).toThrowError(/declared age is locked/i);
    expect(teenGuest.user.isGuest).toBe(true);
    expect(teenGuest.user.username).toBe("Maya");

    // Duplicate Name ("Maya") at first time MUST be allowed (no unique username friction)
    const secondMaya = serverStore.verifyAge({ age: 24, name: "Maya", gender: "lesbian" });
    expect(secondMaya.calculatedAge).toBe(24);
    expect(secondMaya.user.id).not.toBe(teenGuest.user.id);
    expect(secondMaya.user.username).toBe("Maya");
    expect(secondMaya.user.ageGroup).toBe("adult");
    expect(secondMaya.user.gender).toBe("lesbian");

    // All 5 categories (male, female, gay, lesbian, both) are supported
    const gayGuest = serverStore.verifyAge({ age: 22, name: "Alex", gender: "gay" });
    const bothGuest = serverStore.verifyAge({ age: 23, name: "Sam", gender: "both" });
    const maleGuest = serverStore.verifyAge({ age: 25, name: "Leo", gender: "male" });
    expect(gayGuest.user.gender).toBe("gay");
    expect(bothGuest.user.gender).toBe("both");
    expect(maleGuest.user.gender).toBe("male");

    // Upgrading teen guest to registered account keeps verified teen age group, gender & display name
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
    expect(upgradedTeen.user.username).toBe("Maya");

    // 25-year-old creates self-declared adult guest with Name + Age + Category
    const adultGuest = serverStore.verifyAge({ age: 25, name: "Nova", gender: "both" });
    expect(adultGuest.calculatedAge).toBe(25);
    expect(adultGuest.user.ageGroup).toBe("adult");
    expect(adultGuest.user.gender).toBe("both");
    expect(adultGuest.user.ageVerified).toBe(false);
    expect(adultGuest.user.isGuest).toBe(true);
    expect(adultGuest.user.username).toBe("Nova");
  });

  it("blocks self-declared users and matches only verified-adult test fixtures with WebRTC signaling", () => {
    const teenRes = serverStore.verifyAge({ age: 16, name: "Chloe", gender: "female" });
    const teenUser = serverStore.requireUser(teenRes.token);

    // A typed age does not prove age and cannot authorize video matching.
    const teenAvail = serverStore.getRandomVideoAvailability(teenUser);
    expect(teenAvail.eligible).toBe(false);
    expect(teenAvail.reasonIfBlocked).toMatch(/age verification/i);
    expect(() => serverStore.joinRandomVideoQueue(teenUser)).toThrowError(
      /Age verification is required/i,
    );

    // Even a provider-verified teen remains ineligible for adult-only stranger video.
    teenUser.ageVerified = true;
    teenUser.ageVerifiedAt = new Date().toISOString();
    const verifiedTeenAvailability = serverStore.getRandomVideoAvailability(teenUser);
    expect(verifiedTeenAvailability.eligible).toBe(false);
    expect(verifiedTeenAvailability.reasonIfBlocked).toMatch(/18\+ only/i);
    expect(() => serverStore.joinRandomVideoQueue(teenUser)).toThrowError(
      /restricted to verified adults/i,
    );

    // Two separate eligible adults (one guest + one registered)
    const adult1Res = serverStore.verifyAge({ age: 24, name: "rv_guest_24", gender: "female" });
    const adult2Res = serverStore.signup({
      email: "rv_adult2@example.com",
      password: "password123",
      username: "rv_adult2",
      gender: "both",
      age: 25,
      interests: [],
    });

    const adult1 = serverStore.requireUser(adult1Res.token);
    const adult2 = serverStore.requireUser(adult2Res.token);

    // Self-declared adults are still blocked until a trusted provider has verified them.
    expect(adult1.ageVerified).toBe(false);
    expect(adult2.ageVerified).toBe(false);
    expect(() => serverStore.joinRandomVideoQueue(adult1)).toThrowError(
      /Age verification is required/i,
    );
    expect(() => serverStore.joinRandomVideoQueue(adult2)).toThrowError(
      /Age verification is required/i,
    );

    // Test-only fixture: simulate the trusted provider result to exercise the queue engine.
    adult1.ageVerified = true;
    adult1.ageVerifiedAt = new Date().toISOString();
    adult2.ageVerified = true;
    adult2.ageVerifiedAt = new Date().toISOString();

    const join1 = serverStore.joinRandomVideoQueue(adult1);
    expect(join1.status).toBe("searching");
    expect(join1.session).toBeNull();

    const join2 = serverStore.joinRandomVideoQueue(adult2);
    expect(join2.status).toBe("matched");
    expect(join2.session).not.toBeNull();
    const session = join2.session!;

    // Relay offer / answer / ice signals
    expect(() =>
      serverStore.relayRandomVideoSignal(adult1, session.id, "offer", {
        type: "offer",
        sdp: "fake-sdp-offer",
      }),
    ).not.toThrow();

    const connected = serverStore.markRandomVideoConnected(adult2, session.id);
    expect(connected.status).toBe("connected");

    // Next skips current partner cleanly & puts caller back to searching
    const afterNext = serverStore.nextRandomVideo(adult1, session.id);
    expect(afterNext.status).toBe("searching");

    // Clean up queue
    serverStore.leaveRandomVideoQueue(adult1);
  });

  it("supports admin age-request approval, moderation settings, active session termination, and toggling random video", () => {
    const adminRes = serverStore.signup({
      email: "super_admin@example.com",
      password: "password123",
      username: "super_admin",
      gender: "female",
      age: 28,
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
    const ageReq = serverStore.submitAgeSupportRequest(requester, {
      requestedAgeGroup: "adult",
      reason: "Entered wrong age number during onboarding.",
    });
    expect(ageReq.status).toBe("open");

    const approved = serverStore.reviewAgeSupportRequest(admin, ageReq.id, {
      status: "approved",
      adminNotes: "Verified correction",
    });
    expect(approved.status).toBe("approved");
    expect(serverStore.getProfile(requester).ageGroup).toBe("adult");
    expect(serverStore.getProfile(requester).ageVerified).toBe(false);

    // Admin can toggle random video off independently
    const settings = serverStore.updateCallingSettings(admin, {
      randomVideoEnabled: false,
      audioCallingEnabled: true,
    });
    expect(settings.randomVideoEnabled).toBe(false);
    expect(() => serverStore.joinRandomVideoQueue(requester)).toThrowError(/disabled/i);

    // Re-enable for live overview stats
    serverStore.updateCallingSettings(admin, { randomVideoEnabled: true });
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
