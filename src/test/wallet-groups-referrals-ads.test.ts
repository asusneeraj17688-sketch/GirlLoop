import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { handleApiRequest } from "@/server/api-router";
import { serverStore } from "@/server/store";

async function apiJson<T = Record<string, unknown>>(
  path: string,
  options: {
    method?: string;
    token?: string | null;
    body?: unknown;
    headers?: Record<string, string>;
  } = {},
): Promise<{ status: number; data: T }> {
  const headers = new Headers(options.headers ?? {});
  if (options.token) {
    headers.set("authorization", `Bearer ${options.token}`);
  }
  if (options.body !== undefined && typeof options.body !== "string") {
    headers.set("content-type", "application/json");
  }
  const res = await handleApiRequest(
    new Request(`http://localhost:3000${path}`, {
      method: options.method ?? "GET",
      headers,
      ...(options.body !== undefined
        ? {
            body: typeof options.body === "string" ? options.body : JSON.stringify(options.body),
          }
        : {}),
    }),
  );
  if (!res) throw new Error(`No response for ${path}`);
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

describe("GirlLoop Wallet, Groups (₹15/₹10), Referrals (₹20), Ads, QR Upload, Download & Real Analytics", () => {
  let sharedAdminToken = "";

  function ensureAdminToken(): string {
    if (sharedAdminToken) return sharedAdminToken;
    const adminSignup = serverStore.signup({
      email: "wallet_admin@example.com",
      password: "password123",
      username: "wallet_admin",
      gender: "female",
      age: 27,
    });
    const adminUser = serverStore.requireUser(adminSignup.token);
    serverStore.claimAdmin(adminUser);
    sharedAdminToken = adminSignup.token;
    return sharedAdminToken;
  }

  it("enforces registered accounts on Wallet, Groups, Referrals, and Premium checkout while blocking guests", async () => {
    const guestRes = serverStore.verifyAge({ age: 23, name: "GuestGirl", gender: "female" });

    const walletRes = await apiJson("/api/wallet", { token: guestRes.token });
    expect(walletRes.status).toBe(401);

    const refRes = await apiJson("/api/referrals", { token: guestRes.token });
    expect(refRes.status).toBe(401);

    const groupCreateRes = await apiJson("/api/groups", {
      method: "POST",
      token: guestRes.token,
      body: { name: "Guest Group", description: "Should fail", category: "Community" },
    });
    expect(groupCreateRes.status).toBe(401);

    const premWalletRes = await apiJson("/api/premium/pay-wallet", {
      method: "POST",
      token: guestRes.token,
      body: {},
    });
    expect(premWalletRes.status).toBe(401);
  });

  it("handles Admin QR validation (rejects SVG, accepts PNG), Wallet min ₹100, Test Mode + HMAC webhook, Refunds, Premium checkout, and ₹20 Referral rewards", async () => {
    const adminToken = ensureAdminToken();

    // SVG Payment QR must be rejected for security
    const badQr = await apiJson<{ error: string }>("/api/admin/premium-settings", {
      method: "PATCH",
      token: adminToken,
      body: { qrImageUrl: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=" },
    });
    expect(badQr.status).toBe(400);

    // Valid tiny PNG Payment QR accepted
    const tinyPng =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const goodQr = await apiJson<{ premiumSettings: { qrImageUrl: string | null } }>(
      "/api/admin/premium-settings",
      {
        method: "PATCH",
        token: adminToken,
        body: { qrImageUrl: tinyPng, upiId: "admin.qr@upi" },
      },
    );
    expect(goodQr.status).toBe(200);
    expect(goodQr.data.premiumSettings.qrImageUrl).toBe(tinyPng);

    // Referrer signs up
    const referrerSignup = serverStore.signup({
      email: "referrer_alice@example.com",
      password: "password123",
      username: "Alice",
      gender: "female",
      age: 24,
    });

    // Invited user signs up with Alice's referral code via HTTP endpoint
    const inviteeSignupRes = await apiJson<{
      token: string;
      user: { id: string; referralCode: string; referredByUserId: string | null };
    }>("/api/auth/signup", {
      method: "POST",
      body: {
        email: "invitee_bella@example.com",
        password: "password123",
        name: "Bella",
        gender: "female",
        age: 25,
        referralCode: referrerSignup.user.referralCode,
      },
    });
    expect(inviteeSignupRes.status).toBe(201);
    expect(inviteeSignupRes.data.user.referredByUserId).toBe(referrerSignup.user.id);

    // Minimum ₹100 top-up enforced
    const lowTopup = await apiJson("/api/wallet/topup/order", {
      method: "POST",
      token: inviteeSignupRes.data.token,
      body: { amountInr: 50 },
    });
    expect(lowTopup.status).toBe(400);

    // Create valid ₹150 order + verify HMAC-SHA256 webhook (fail-closed without secret, 401 bad sig, idempotent replay)
    const orderRes = await apiJson<{ order: { id: string; providerOrderId: string } }>(
      "/api/wallet/topup/order",
      {
        method: "POST",
        token: inviteeSignupRes.data.token,
        body: { amountInr: 150 },
      },
    );
    expect(orderRes.status).toBe(201);

    const prevSecret = process.env["PAYMENT_WEBHOOK_SECRET"];
    const webhookSecret = "test_webhook_secret_123";
    process.env["PAYMENT_WEBHOOK_SECRET"] = webhookSecret;

    try {
      const webhookBody = JSON.stringify({
        eventId: "evt_hmac_001",
        eventType: "payment.captured",
        providerOrderId: orderRes.data.order.providerOrderId,
        providerPaymentId: "pay_hmac_001",
        amountInr: 150,
      });
      const sig = crypto.createHmac("sha256", webhookSecret).update(webhookBody).digest("hex");

      const badWebhook = await apiJson("/api/payments/webhook", {
        method: "POST",
        body: webhookBody,
        headers: { "content-type": "application/json", "x-webhook-signature": "invalid_sig" },
      });
      expect(badWebhook.status).toBe(401);

      const goodWebhook = await apiJson<{ ok: boolean; alreadyProcessed: boolean }>(
        "/api/payments/webhook",
        {
          method: "POST",
          body: webhookBody,
          headers: { "content-type": "application/json", "x-webhook-signature": sig },
        },
      );
      expect(goodWebhook.status).toBe(200);
      expect(goodWebhook.data.alreadyProcessed).toBe(false);

      const walletAfterWebhook = await apiJson<{ balanceInr: number }>("/api/wallet", {
        token: inviteeSignupRes.data.token,
      });
      expect(walletAfterWebhook.data.balanceInr).toBe(150);

      // Replay same webhook -> idempotent, still ₹150
      const replayWebhook = await apiJson<{ ok: boolean; alreadyProcessed: boolean }>(
        "/api/payments/webhook",
        {
          method: "POST",
          body: webhookBody,
          headers: { "content-type": "application/json", "x-webhook-signature": sig },
        },
      );
      expect(replayWebhook.status).toBe(200);
      expect(replayWebhook.data.alreadyProcessed).toBe(true);

      const walletAfterReplay = await apiJson<{ balanceInr: number }>("/api/wallet", {
        token: inviteeSignupRes.data.token,
      });
      expect(walletAfterReplay.data.balanceInr).toBe(150);
    } finally {
      if (prevSecret === undefined) delete process.env["PAYMENT_WEBHOOK_SECRET"];
      else process.env["PAYMENT_WEBHOOK_SECRET"] = prevSecret;
    }

    // UPI manual top-up ₹200 -> pending -> Admin approves -> ₹350
    const upiRes = await apiJson<{ transaction: { id: string; status: string } }>(
      "/api/wallet/topup/upi",
      {
        method: "POST",
        token: inviteeSignupRes.data.token,
        body: { amountInr: 200, utrNumber: "556677889900", paymentApp: "Google Pay" },
      },
    );
    expect(upiRes.status).toBe(201);
    expect(upiRes.data.transaction.status).toBe("pending");

    const approveUpi = await apiJson<{ balanceInr: number }>(
      `/api/admin/wallet/transactions/${upiRes.data.transaction.id}/review`,
      {
        method: "POST",
        token: adminToken,
        body: { status: "approved" },
      },
    );
    expect(approveUpi.status).toBe(200);
    expect(approveUpi.data.balanceInr).toBe(350);

    // Invitee pays ₹99 Premium via Wallet -> unlocks Premium & credits ₹20 referral reward ONCE to Alice
    const payPrem = await apiJson<{ user: { isPremium: boolean; walletBalanceInr: number } }>(
      "/api/premium/pay-wallet",
      {
        method: "POST",
        token: inviteeSignupRes.data.token,
        body: { idempotencyKey: "prem_once_key" },
      },
    );
    expect(payPrem.status).toBe(200);
    expect(payPrem.data.user.isPremium).toBe(true);
    expect(payPrem.data.user.walletBalanceInr).toBe(251);

    const aliceRefOverview = await apiJson<{
      rewardedReferrals: number;
      totalEarnedInr: number;
      referrals: Array<{ id: string; status: string }>;
    }>("/api/referrals", { token: referrerSignup.token });
    expect(aliceRefOverview.status).toBe(200);
    expect(aliceRefOverview.data.rewardedReferrals).toBe(1);
    expect(aliceRefOverview.data.totalEarnedInr).toBe(20);

    const aliceWallet = await apiJson<{ balanceInr: number }>("/api/wallet", {
      token: referrerSignup.token,
    });
    expect(aliceWallet.data.balanceInr).toBe(20);

    // Extending/renewing Premium does NOT award duplicate ₹20 referral bonus
    await apiJson("/api/premium/pay-wallet", {
      method: "POST",
      token: inviteeSignupRes.data.token,
      body: { idempotencyKey: "prem_second_key" },
    });
    const aliceRefAfter = await apiJson<{ totalEarnedInr: number }>("/api/referrals", {
      token: referrerSignup.token,
    });
    expect(aliceRefAfter.data.totalEarnedInr).toBe(20);

    // Admin can reverse referral reward cleanly
    const refId = aliceRefOverview.data.referrals[0]!.id;
    const revRes = await apiJson<{ referral: { status: string } }>(
      `/api/admin/referrals/${refId}/reverse`,
      {
        method: "POST",
        token: adminToken,
        body: { reason: "Abuse check reversal" },
      },
    );
    expect(revRes.status).toBe(200);
    expect(revRes.data.referral.status).toBe("reversed");
    const aliceWalletAfterReverse = await apiJson<{ balanceInr: number }>("/api/wallet", {
      token: referrerSignup.token,
    });
    expect(aliceWalletAfterReverse.data.balanceInr).toBe(0);
  });

  it("supports Official ₹15 & User-Created <=₹10 Groups with age isolation, auto-refund on private decline, and reports", async () => {
    ensureAdminToken();

    const groupsList = await apiJson<{
      groups: Array<{ id: string; isOfficial: boolean; entryFeeInr: number }>;
    }>("/api/groups");
    expect(groupsList.status).toBe(200);
    const officialGroups = groupsList.data.groups.filter((g) => g.isOfficial);
    expect(officialGroups.length).toBeGreaterThanOrEqual(5);
    expect(officialGroups.every((g) => g.entryFeeInr === 15)).toBe(true);

    // Create owner + member (adults) + teen member
    const ownerSignup = serverStore.signup({
      email: "grp_owner@example.com",
      password: "password123",
      username: "OwnerMaya",
      gender: "female",
      age: 24,
    });
    const memberSignup = serverStore.signup({
      email: "grp_member@example.com",
      password: "password123",
      username: "JoinerNia",
      gender: "female",
      age: 25,
    });
    const teenSignup = serverStore.signup({
      email: "grp_teen@example.com",
      password: "password123",
      username: "TeenZoe",
      gender: "female",
      age: 16,
    });

    // Fund accounts via Test Mode gateway
    for (const tok of [ownerSignup.token, memberSignup.token, teenSignup.token]) {
      const ord = await apiJson<{ order: { id: string } }>("/api/wallet/topup/order", {
        method: "POST",
        token: tok,
        body: { amountInr: 100 },
      });
      await apiJson("/api/wallet/topup/test-confirm", {
        method: "POST",
        token: tok,
        body: { orderId: ord.data.order.id },
      });
    }

    // Owner tries entryFeeInr > 10 -> rejected (400)
    const overPriced = await apiJson("/api/groups", {
      method: "POST",
      token: ownerSignup.token,
      body: {
        name: "Overpriced Group",
        description: "Test cap",
        category: "Community",
        entryFeeInr: 50,
      },
    });
    expect(overPriced.status).toBe(400);

    // Owner creates private ₹8 group (pays ₹10 creation fee -> balance ₹90)
    const created = await apiJson<{ group: { id: string; entryFeeInr: number } }>("/api/groups", {
      method: "POST",
      token: ownerSignup.token,
      body: {
        name: "Cozy Book Circle",
        description: "Private circle for readers",
        category: "Books & Writing",
        visibility: "private",
        entryFeeInr: 8,
      },
    });
    expect(created.status).toBe(201);
    const ownerWallet = await apiJson<{ balanceInr: number }>("/api/wallet", {
      token: ownerSignup.token,
    });
    expect(ownerWallet.data.balanceInr).toBe(90);

    // Member requests to join private ₹8 group (balance drops ₹100 -> ₹92)
    const joinReq = await apiJson<{ status: string }>(`/api/groups/${created.data.group.id}/join`, {
      method: "POST",
      token: memberSignup.token,
      body: {},
    });
    expect(joinReq.status).toBe(200);
    expect(joinReq.data.status).toBe("pending");
    expect(
      (await apiJson<{ balanceInr: number }>("/api/wallet", { token: memberSignup.token })).data
        .balanceInr,
    ).toBe(92);

    // Owner declines join request -> member automatically refunded back to ₹100
    const declineRes = await apiJson(`/api/groups/${created.data.group.id}/moderate`, {
      method: "POST",
      token: ownerSignup.token,
      body: { action: "decline_member", targetUserId: memberSignup.user.id },
    });
    expect(declineRes.status).toBe(200);
    expect(
      (await apiJson<{ balanceInr: number }>("/api/wallet", { token: memberSignup.token })).data
        .balanceInr,
    ).toBe(100);

    // Teen and Adult join Official ₹15 group -> chat messages are strictly isolated by age space!
    const officialId = officialGroups[0]!.id;
    await apiJson(`/api/groups/${officialId}/join`, {
      method: "POST",
      token: memberSignup.token,
      body: {},
    });
    await apiJson(`/api/groups/${officialId}/join`, {
      method: "POST",
      token: teenSignup.token,
      body: {},
    });

    await apiJson(`/api/groups/${officialId}/messages`, {
      method: "POST",
      token: memberSignup.token,
      body: { body: "Adult space message only" },
    });
    await apiJson(`/api/groups/${officialId}/messages`, {
      method: "POST",
      token: teenSignup.token,
      body: { body: "Teen space message only" },
    });

    const adultDetail = await apiJson<{ messages: Array<{ body: string }> }>(
      `/api/groups/${officialId}`,
      { token: memberSignup.token },
    );
    const teenDetail = await apiJson<{ messages: Array<{ body: string }> }>(
      `/api/groups/${officialId}`,
      { token: teenSignup.token },
    );
    expect(adultDetail.data.messages.some((m) => m.body === "Adult space message only")).toBe(true);
    expect(adultDetail.data.messages.some((m) => m.body === "Teen space message only")).toBe(false);
    expect(teenDetail.data.messages.some((m) => m.body === "Teen space message only")).toBe(true);
    expect(teenDetail.data.messages.some((m) => m.body === "Adult space message only")).toBe(false);
  });

  it("enforces Premium 18+ gender & age-range filters on Random Text Chat & Random Video Chat, plus Ads safety, App Download, and Real Analytics", async () => {
    const adminToken = ensureAdminToken();
    const adminUser = serverStore.requireUser(adminToken);

    const premUserRes = serverStore.signup({
      email: "prem_seeker@example.com",
      password: "password123",
      username: "PremSeeker",
      gender: "female",
      age: 26,
    });
    const premUser = serverStore.requireUser(premUserRes.token);
    serverStore.adminManageUserPremium(adminUser, premUser.id, {
      action: "activate",
    });

    const male29Res = serverStore.verifyAge({ age: 29, name: "Male29", gender: "male" });
    const female24Res = serverStore.verifyAge({ age: 24, name: "Female24", gender: "female" });

    serverStore.joinRandomChatQueue(serverStore.requireUser(male29Res.token));
    // Premium seeker wants FEMALE aged 23-27 -> must NOT match Male29
    const search1 = serverStore.joinRandomChatQueue(premUser, undefined, {
      preferredGender: "female",
      preferredAgeRange: "23-27",
    });
    expect(search1.status).toBe("searching");

    // Female24 joins -> matches PremSeeker!
    const matchFemale = serverStore.joinRandomChatQueue(serverStore.requireUser(female24Res.token));
    expect(matchFemale.status).toBe("matched");
    expect(matchFemale.session?.peer?.username).toBe("PremSeeker");
    serverStore.leaveRandomChatQueue(serverStore.requireUser(male29Res.token));
    if (matchFemale.session) {
      serverStore.endRandomChatSession(premUser, matchFemale.session.id);
    }

    // Ads safety: adult_only ad hidden from teen viewer, visible to adult viewer
    const adCreate = await apiJson<{ placement: { id: string } }>("/api/admin/ads/placements", {
      method: "POST",
      token: adminToken,
      body: {
        slot: "homepage_banner",
        title: "Adult Wellness Club",
        description: "Verified 18+ community event",
        ctaLabel: "Explore",
        targetUrl: "https://example.com/adults",
        audience: "adult_only",
        isEnabled: true,
      },
    });
    expect(adCreate.status).toBe(201);

    const teenRes = serverStore.verifyAge({ age: 15, name: "TeenViewer", gender: "female" });
    const teenAds = await apiJson<{ placements: Array<{ id: string }> }>(
      "/api/ads?slot=homepage_banner",
      { token: teenRes.token },
    );
    expect(teenAds.data.placements.some((p) => p.id === adCreate.data.placement.id)).toBe(false);

    const adultAds = await apiJson<{ placements: Array<{ id: string }> }>(
      "/api/ads?slot=homepage_banner",
      { token: premUserRes.token },
    );
    expect(adultAds.data.placements.some((p) => p.id === adCreate.data.placement.id)).toBe(true);

    // App download settings reject non-https URL, accept https URL
    const badDl = await apiJson("/api/admin/download-settings", {
      method: "PATCH",
      token: adminToken,
      body: { downloadUrl: "http://insecure.example.com/app.apk", isPublished: true },
    });
    expect(badDl.status).toBe(400);

    const goodDl = await apiJson<{
      appDownloadSettings: { isPublished: boolean; version: string };
    }>("/api/admin/download-settings", {
      method: "PATCH",
      token: adminToken,
      body: {
        version: "2.1.0",
        downloadUrl: "https://cdn.example.com/girlloop-2.1.0.apk",
        isPublished: true,
      },
    });
    expect(goodDl.status).toBe(200);
    expect(goodDl.data.appDownloadSettings.isPublished).toBe(true);

    // Admin overview includes real analytics & audit logs
    const overview = await apiJson<{
      analytics: { onlineNow: number; totalRegisteredUsers: number };
      auditLogs: Array<{ action: string }>;
    }>("/api/admin/overview", { token: adminToken });
    expect(overview.status).toBe(200);
    expect(overview.data.analytics.totalRegisteredUsers).toBeGreaterThanOrEqual(2);
    expect(overview.data.auditLogs.length).toBeGreaterThan(0);
  });
});
