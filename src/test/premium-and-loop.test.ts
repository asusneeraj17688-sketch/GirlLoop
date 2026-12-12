import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppError, serverStore } from "@/server/store";

describe("₹99/month Premium Membership, Feature Gating, Minor Safety, Admin Controls & Real Session Counts", () => {
  let savedPaymentSettings = structuredClone(serverStore.paymentBankSettings);

  beforeEach(() => {
    savedPaymentSettings = structuredClone(serverStore.paymentBankSettings);
  });

  afterEach(() => {
    serverStore.paymentBankSettings = structuredClone(savedPaymentSettings);
    vi.unstubAllEnvs();
  });
  it("keeps stranger-video availability disabled pending safety approval", () => {
    const avail = serverStore.getRandomVideoAvailability(null);
    expect(avail.enabled).toBe(false);
    expect(avail.eligible).toBe(false);
    expect(avail.activeSessionsCount).toBe(0);
  });

  it("enforces ₹99/mo verification without fake self-activation, gates Premium themes & filters, and enforces admin approval/revoke/expiry", () => {
    // 1. Default pricing is ₹99 / 30 days
    const initialSettings = serverStore.getPremiumSettings();
    expect(initialSettings.priceInr).toBe(99);
    expect(initialSettings.durationDays).toBe(30);

    // 2. Create Admin & Member + Teen Member
    const adminRes = serverStore.signup({
      email: "prem_admin@example.com",
      password: "password123",
      username: "prem_admin",
      gender: "female",
      age: 29,

      adultSelfDeclaration: true,
    });
    const admin = serverStore.requireUser(adminRes.token);
    vi.stubEnv("ADMIN_EMAILS", "prem_admin@example.com");
    serverStore.claimAdmin(admin);

    const memberRes = serverStore.signup({
      email: "prem_member@example.com",
      password: "password123",
      username: "prem_member",
      gender: "female",
      age: 24,

      adultSelfDeclaration: true,
      interests: ["Music", "Art"],
    });
    const member = serverStore.requireUser(memberRes.token);

    const candidateFreeRes = serverStore.verifyAge({
      age: 25,

      adultSelfDeclaration: true,
      name: "free_adult_peer",
      gender: "both",
    });
    const candidateFree = serverStore.requireUser(candidateFreeRes.token);
    serverStore.updateProfile(candidateFree, {
      interests: ["Music"],
      preferredLanguages: ["Hindi"],
    });

    const candidateTeenRes = serverStore.signup({
      email: "teen_member@example.com",
      password: "password123",
      username: "teen_member",
      gender: "female",
      age: 16,
    });
    const candidateTeen = serverStore.requireUser(candidateTeenRes.token);

    // 3. Free user is blocked from exclusive chat/profile themes and advanced filters
    expect(() => serverStore.updateProfile(member, { chatTheme: "royal-gold" })).toThrowError(
      AppError,
    );
    expect(() => serverStore.updateProfile(member, { profileTheme: "gold-aura" })).toThrowError(
      AppError,
    );
    expect(() => serverStore.getDiscovery(member, { language: "Hindi" })).toThrowError(AppError);

    // Configure a synthetic receiving account for this in-memory manual-UTR test.
    // No real payment or persistent settings are created.
    serverStore.paymentBankSettings.upiEnabled = true;
    serverStore.paymentBankSettings.upiId = "premium-test@upi";
    serverStore.paymentBankSettings.payeeName = "Synthetic Test Recipient";
    serverStore.paymentBankSettings.premiumEnabled = true;

    // 4. Submitting a UTR puts account in PENDING (no fake Premium access!)
    const submission = serverStore.submitPremiumPaymentRequest(member, {
      utrNumber: "429811223399",
      paymentApp: "Google Pay",
    });
    expect(submission.request.status).toBe("pending");
    expect(submission.request.amountInr).toBe(99);
    expect(submission.user.isPremium).toBe(false);
    expect(submission.user.premiumStatus).toBe("pending");

    // Duplicate UTR is rejected for registered accounts (and guests are blocked from Premium checkout)
    const member2Res = serverStore.signup({
      email: "prem_member2@example.com",
      password: "password123",
      username: "prem_member2",
      gender: "female",
      age: 25,

      adultSelfDeclaration: true,
    });
    const member2 = serverStore.requireUser(member2Res.token);
    expect(() =>
      serverStore.submitPremiumPaymentRequest(member2, {
        utrNumber: "429811223399",
        paymentApp: "PhonePe",
      }),
    ).toThrowError(/already been submitted/i);

    // 5. Admin approves UTR -> activates Premium for 30 days
    const approved = serverStore.reviewPremiumPaymentRequest(admin, submission.request.id, {
      status: "approved",
      adminNotes: "Verified UPI receipt",
    });
    expect(approved.request.status).toBe("approved");
    expect(approved.targetUser?.isPremium).toBe(true);
    expect(approved.targetUser?.premiumStatus).toBe("active");
    expect(approved.targetUser?.premiumExpiresAt).not.toBeNull();

    // 6. Active Premium user unlocks exclusive themes, languages, advanced filters, and priority ticket
    const updatedProfile = serverStore.updateProfile(member, {
      chatTheme: "royal-gold",
      profileTheme: "gold-aura",
      preferredLanguages: ["English", "Hindi"],
    });
    expect(updatedProfile.chatTheme).toBe("royal-gold");
    expect(updatedProfile.profileTheme).toBe("gold-aura");

    const filteredDiscovery = serverStore.getDiscovery(member, { language: "Hindi" });
    expect(filteredDiscovery.users.some((u) => u.id === candidateFree.id)).toBe(true);
    // Strict minor safety: adults NEVER see teens even with Premium
    expect(filteredDiscovery.users.some((u) => u.id === candidateTeen.id)).toBe(false);

    // Even if teen gets Premium, teen NEVER sees adults in discovery
    const teenPremium = serverStore.adminManageUserPremium(admin, candidateTeen.id, {
      action: "activate",
    });
    expect(teenPremium.isPremium).toBe(true);
    const teenDiscovery = serverStore.getDiscovery(candidateTeen);
    expect(teenDiscovery.users.some((u) => u.id === member.id)).toBe(false);
    expect(teenDiscovery.users.some((u) => u.id === candidateFree.id)).toBe(false);

    // Priority support ticket flags isPriority = true for active Premium members
    const ticket = serverStore.submitPremiumSupportTicket(member, {
      subject: "Theme check",
      message: "Confirming priority support queue works.",
    });
    expect(ticket.isPriority).toBe(true);
    const resolvedTicket = serverStore.replyPremiumSupportTicket(admin, ticket.id, {
      status: "resolved",
      adminReply: "All set!",
    });
    expect(resolvedTicket.status).toBe("resolved");
    expect(resolvedTicket.adminReply).toBe("All set!");

    // 7. Admin can toggle individual features & pricing
    const updatedCfg = serverStore.updatePremiumSettings(admin, {
      priceInr: 149,
      features: { advancedFilters: false },
    });
    expect(updatedCfg.priceInr).toBe(149);
    expect(updatedCfg.features.advancedFilters).toBe(false);
    expect(() => serverStore.getDiscovery(member, { language: "Hindi" })).toThrowError(
      /require an active Random Loop Premium/i,
    );

    // Restore ₹99 & advancedFilters
    serverStore.updatePremiumSettings(admin, {
      priceInr: 99,
      features: { advancedFilters: true },
    });

    // 8. Admin can extend and revoke Premium membership (revoke resets exclusive themes)
    const beforeExp = new Date(serverStore.getProfile(member).premiumExpiresAt!).getTime();
    const extended = serverStore.adminManageUserPremium(admin, member.id, {
      action: "extend",
      days: 30,
    });
    expect(new Date(extended.premiumExpiresAt!).getTime()).toBeGreaterThan(beforeExp);

    const revoked = serverStore.adminManageUserPremium(admin, member.id, {
      action: "revoke",
    });
    expect(revoked.isPremium).toBe(false);
    expect(revoked.premiumStatus).toBe("revoked");
    expect(revoked.chatTheme).toBe("default");
    expect(revoked.profileTheme).toBe("default");

    // 9. Automatic expiry check: backdating expiry triggers auto-expiration
    serverStore.adminManageUserPremium(admin, member.id, { action: "activate" });
    member.premiumExpiresAt = new Date(Date.now() - 60_000).toISOString();
    const expiredProfile = serverStore.getProfile(member);
    expect(expiredProfile.isPremium).toBe(false);
    expect(expiredProfile.premiumStatus).toBe("expired");
  });
});
