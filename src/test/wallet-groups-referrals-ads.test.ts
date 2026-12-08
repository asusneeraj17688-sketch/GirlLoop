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

  it("removes online checkout and keeps paid subscription mutations disabled", async () => {
    const account = serverStore.signup({
      email: "payments_paused@example.com",
      password: "password123",
      username: "PaymentsPaused",
      gender: "female",
      age: 24,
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

  it("requires a valid UTR before creating an administrator-reviewed wallet credit request", async () => {
    const account = serverStore.signup({
      email: "wallet_utr_validation@example.com",
      password: "password123",
      username: "WalletUtrValidation",
      gender: "female",
      age: 24,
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

    const adultViewer = serverStore.signup({
      email: "ad_viewer@example.com",
      password: "password123",
      username: "AdViewer",
      gender: "female",
      age: 26,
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
      { token: adultViewer.token },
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
