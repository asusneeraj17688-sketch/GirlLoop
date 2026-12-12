import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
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
  afterAll(() => vi.unstubAllEnvs());
  let sharedAdminToken = "";

  beforeAll(() => {
    vi.stubEnv("ADMIN_EMAILS", "wallet_admin@example.com");
  });

  function ensureAdminToken(): string {
    if (sharedAdminToken) return sharedAdminToken;
    const adminSignup = serverStore.signup({
      email: "wallet_admin@example.com",
      password: "password123",
      username: "wallet_admin",
      gender: "female",
      age: 27,

      adultSelfDeclaration: true,
    });
    const adminUser = serverStore.requireUser(adminSignup.token);
    serverStore.claimAdmin(adminUser);
    sharedAdminToken = adminSignup.token;
    return sharedAdminToken;
  }

  it("enforces registered accounts on Wallet, Groups, Referrals, and Premium checkout while blocking guests", async () => {
    const guestRes = serverStore.verifyAge({
      age: 23,
      name: "GuestGirl",
      gender: "female",
      adultSelfDeclaration: true,
    });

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

  it("removes online checkout and keeps paid subscription mutations disabled", async () => {
    const account = serverStore.signup({
      email: "payments_paused@example.com",
      password: "password123",
      username: "PaymentsPaused",
      gender: "female",
      age: 24,

      adultSelfDeclaration: true,
    });

    const removedGatewayPaths = [
      "/api/wallet/topup/order",
      "/api/wallet/topup/test-confirm",
      "/api/wallet/topup/upi",
    ];

    for (const path of removedGatewayPaths) {
      const response = await apiJson<{ code: string }>(path, {
        method: "POST",
        token: account.token,
        body: {},
      });
      expect(response.status).toBe(410);
      expect(response.data.code).toBe("PAYMENT_GATEWAY_REMOVED");
    }

    const invalidUtr = await apiJson<{ code: string }>("/api/premium/requests", {
      method: "POST",
      token: account.token,
      body: {},
    });
    expect(invalidUtr.status).toBe(400);
    expect(invalidUtr.data.code).toBe("INVALID_UTR");

    const premiumPaused = await apiJson<{ code: string }>("/api/premium/pay-wallet", {
      method: "POST",
      token: account.token,
      body: { idempotencyKey: "premium-disabled-test" },
    });
    expect(premiumPaused.status).toBe(503);
    expect(premiumPaused.data.code).toBe("PAYMENTS_NOT_READY");

    const webhook = await apiJson<{ code: string }>("/api/payments/webhook", {
      method: "POST",
      body: JSON.stringify({ eventType: "payment.captured" }),
      headers: { "content-type": "application/json" },
    });
    expect(webhook.status).toBe(410);
    expect(webhook.data.code).toBe("PAYMENT_GATEWAY_REMOVED");
  });

  it("does not accept valid UTR requests until a manual UPI receiving account is configured", async () => {
    const account = serverStore.signup({
      email: "upi_not_configured@example.com",
      password: "password123",
      username: "UpiNotConfigured",
      gender: "female",
      age: 24,
      adultSelfDeclaration: true,
    });

    const premium = await apiJson<{ code: string }>("/api/premium/requests", {
      method: "POST",
      token: account.token,
      body: { utrNumber: "UPI1234567890" },
    });
    expect(premium.status).toBe(503);
    expect(premium.data.code).toBe("UPI_NOT_CONFIGURED");

    const wallet = await apiJson<{ code: string }>("/api/wallet/credit-requests", {
      method: "POST",
      token: account.token,
      body: {
        amountInr: 100,
        reason: "Wallet top-up",
        utrNumber: "WALLET123456",
      },
    });
    expect(wallet.status).toBe(503);
    expect(wallet.data.code).toBe("UPI_NOT_CONFIGURED");
  });

  it("keeps Premium pending after UTR submission and activates only after administrator approval", async () => {
    const previousUpiEnabled = serverStore.paymentBankSettings.upiEnabled;
    const previousUpiId = serverStore.paymentBankSettings.upiId;
    const previousPayeeName = serverStore.paymentBankSettings.payeeName;
    const previousPremiumEnabled = serverStore.paymentBankSettings.premiumEnabled;
    serverStore.paymentBankSettings.upiEnabled = true;
    serverStore.paymentBankSettings.upiId = "premium-test@upi";
    serverStore.paymentBankSettings.payeeName = "GirlLoop Test Payee";
    serverStore.paymentBankSettings.premiumEnabled = true;

    try {
      const account = serverStore.signup({
        email: "premium_manual_review@example.com",
        password: "password123",
        username: "PremiumManualReview",
        gender: "female",
        age: 24,
        adultSelfDeclaration: true,
      });

      const submitted = await apiJson<{
        request: { id: string; status: string; utrNumber: string; amountInr: number };
      }>("/api/premium/requests", {
        method: "POST",
        token: account.token,
        body: { utrNumber: "PREMIUM123456" },
      });

      expect(submitted.status).toBe(201);
      expect(submitted.data.request).toMatchObject({
        status: "pending",
        utrNumber: "PREMIUM123456",
        amountInr: 99,
      });
      expect(serverStore.requireUser(account.token).premiumStatus).toBe("pending");
      expect(serverStore.requireUser(account.token).isPremium).toBe(false);

      const secondRequest = await apiJson<{ code: string }>("/api/premium/requests", {
        method: "POST",
        token: account.token,
        body: { utrNumber: "PREMIUM654321" },
      });
      expect(secondRequest.status).toBe(409);
      expect(secondRequest.data.code).toBe("PAYMENT_REQUEST_PENDING");

      const adminToken = ensureAdminToken();
      const unverifiedApproval = await apiJson<{ code: string }>(
        "/api/admin/premium-requests/" + encodeURIComponent(submitted.data.request.id),
        {
          method: "PATCH",
          token: adminToken,
          body: { status: "approved", adminNotes: "UTR supplied but not verified." },
        },
      );
      expect(unverifiedApproval.status).toBe(400);
      expect(unverifiedApproval.data.code).toBe("PAYMENT_VERIFICATION_REQUIRED");
      expect(serverStore.requireUser(account.token).premiumStatus).toBe("pending");

      const reviewed = await apiJson<{
        request: { status: string };
        targetUser: { isPremium: boolean };
      }>("/api/admin/premium-requests/" + encodeURIComponent(submitted.data.request.id), {
        method: "PATCH",
        token: adminToken,
        body: {
          status: "approved",
          paymentVerified: true,
          adminNotes: "Payment checked in receiving account.",
        },
      });
      expect(reviewed.status).toBe(200);
      expect(reviewed.data.request.status).toBe("approved");
      expect(reviewed.data.targetUser.isPremium).toBe(true);
    } finally {
      serverStore.paymentBankSettings.upiEnabled = previousUpiEnabled;
      serverStore.paymentBankSettings.upiId = previousUpiId;
      serverStore.paymentBankSettings.payeeName = previousPayeeName;
      serverStore.paymentBankSettings.premiumEnabled = previousPremiumEnabled;
    }
  });

  it("requires a valid UTR before creating an administrator-reviewed wallet credit request", async () => {
    const account = serverStore.signup({
      email: "wallet_utr_validation@example.com",
      password: "password123",
      username: "WalletUtrValidation",
      gender: "female",
      age: 24,

      adultSelfDeclaration: true,
    });

    const missingUtr = await apiJson<{ code: string }>("/api/wallet/credit-requests", {
      method: "POST",
      token: account.token,
      body: { amountInr: 100, reason: "Wallet top-up" },
    });
    expect(missingUtr.status).toBe(400);
    expect(missingUtr.data.code).toBe("INVALID_UTR");

    const malformedUtr = await apiJson<{ code: string }>("/api/wallet/credit-requests", {
      method: "POST",
      token: account.token,
      body: { amountInr: 100, reason: "Wallet top-up", utrNumber: "not-a-valid-utr" },
    });
    expect(malformedUtr.status).toBe(400);
    expect(malformedUtr.data.code).toBe("INVALID_UTR");
  });

  it("requires explicit independent receipt verification before wallet credit approval", async () => {
    const rejected = await apiJson<{ code: string }>(
      "/api/admin/wallet/credit-requests/00000000-0000-4000-8000-000000000001/review",
      {
        method: "POST",
        token: ensureAdminToken(),
        body: { status: "approved" },
      },
    );
    expect(rejected.status).toBe(400);
    expect(rejected.data.code).toBe("PAYMENT_VERIFICATION_REQUIRED");
  });

  it("shows community groups but pauses paid group creation and entry", async () => {
    const groupsList = await apiJson<{
      groups: Array<{ id: string; isOfficial: boolean; entryFeeInr: number }>;
    }>("/api/groups");
    expect(groupsList.status).toBe(200);
    const officialGroups = groupsList.data.groups.filter((group) => group.isOfficial);
    expect(officialGroups.length).toBeGreaterThanOrEqual(5);

    const ownerSignup = serverStore.signup({
      email: "grp_owner_paused@example.com",
      password: "password123",
      username: "OwnerPaused",
      gender: "female",
      age: 24,

      adultSelfDeclaration: true,
    });

    const createPaused = await apiJson<{ code: string }>("/api/groups", {
      method: "POST",
      token: ownerSignup.token,
      body: {
        name: "Community Test Group",
        description: "Paid group creation remains paused",
        category: "Community",
        entryFeeInr: 5,
      },
    });
    expect(createPaused.status).toBe(503);
    expect(createPaused.data.code).toBe("PAYMENTS_NOT_READY");

    const entryPaused = await apiJson<{ code: string }>(
      `/api/groups/${officialGroups[0]!.id}/join`,
      {
        method: "POST",
        token: ownerSignup.token,
        body: {},
      },
    );
    expect(entryPaused.status).toBe(503);
    expect(entryPaused.data.code).toBe("PAYMENTS_NOT_READY");
  });

  it("blocks random stranger routes while preserving ad safety, app download, and analytics", async () => {
    const adminToken = ensureAdminToken();
    const priorNodeEnv = process.env["NODE_ENV"];
    vi.stubEnv("NODE_ENV", "production");

    const adultViewer = serverStore.signup({
      email: "ad_viewer@example.com",
      password: "password123",
      username: "AdViewer",
      gender: "female",
      age: 26,

      adultSelfDeclaration: true,
    });

    const randomChatBlocked = await apiJson<{ code: string }>("/api/random-chat/join", {
      method: "POST",
      token: adultViewer.token,
      body: {},
    });
    expect(randomChatBlocked.status).toBe(410);
    expect(randomChatBlocked.data.code).toBe("SAFE_MODE_DISABLED");

    const randomVideoBlocked = await apiJson<{ code: string }>("/api/random-video/join", {
      method: "POST",
      token: adultViewer.token,
      body: {},
    });
    expect(randomVideoBlocked.status).toBe(410);
    expect(randomVideoBlocked.data.code).toBe("SAFE_MODE_DISABLED");
    if (priorNodeEnv === undefined) {
      delete process.env["NODE_ENV"];
    } else {
      vi.stubEnv("NODE_ENV", priorNodeEnv);
    }

    // Adult-only ad inventory requires independent provider assurance; a self-declaration alone is insufficient.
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
      { token: adultViewer.token },
    );
    expect(adultAds.data.placements.some((p) => p.id === adCreate.data.placement.id)).toBe(false);

    // Active Premium suppresses the entire server ad response, not only a placement in the UI.
    const adminUser = serverStore.requireUser(adminToken);
    serverStore.adminManageUserPremium(adminUser, adultViewer.user.id, { action: "activate" });
    const premiumAds = await apiJson<{ adsEnabled: boolean; placements: Array<{ id: string }> }>(
      "/api/ads",
      { token: adultViewer.token },
    );
    expect(premiumAds.data.adsEnabled).toBe(false);
    expect(premiumAds.data.placements).toHaveLength(0);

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
