import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { handleApiRequest } from "@/server/api-router";
import * as secureAdmin from "@/server/supabase-admin";
import { AppError, serverStore } from "@/server/store";

async function apiJson<T = Record<string, unknown>>(
  path: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
  } = {},
): Promise<{ status: number; data: T }> {
  const headers = new Headers();
  if (options.token) headers.set("authorization", `Bearer ${options.token}`);
  if (options.body !== undefined) headers.set("content-type", "application/json");

  const response = await handleApiRequest(
    new Request(`https://girlloop.example${path}`, {
      method: options.method ?? "GET",
      headers,
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    }),
  );

  if (!response) throw new Error(`No API response for ${path}`);
  return { status: response.status, data: (await response.json()) as T };
}

function createUser(email: string, username: string) {
  return serverStore.signup({
    email,
    password: "TestPassword123!",
    username,
    gender: "female",
    age: 24,

    adultSelfDeclaration: true,
  });
}

function savedAccount(userId: string) {
  const snapshot = serverStore.getPersistentAccountSnapshot(userId);
  if (!snapshot) throw new Error("Account snapshot missing");
  const profile = snapshot.profileData;
  return {
    app_user_id: userId,
    email: typeof profile["email"] === "string" ? profile["email"] : null,
    username: String(profile["username"]),
    password_hash: snapshot.passwordHash,
    is_guest: Boolean(profile["isGuest"]),
    profile_data: profile,
    created_at: String(profile["createdAt"]),
    updated_at: new Date().toISOString(),
  };
}

describe("admin-approved wallet credits and persistent moderation", () => {
  afterAll(() => vi.unstubAllEnvs());
  let adminToken = "";

  beforeAll(() => {
    vi.stubEnv("ADMIN_EMAILS", "wallet_moderation_admin@example.com");
    const admin = createUser("wallet_moderation_admin@example.com", "WalletAdmin");
    serverStore.claimAdmin(serverStore.requireUser(admin.token));
    adminToken = admin.token;
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(false);
    vi.mocked(secureAdmin.findPersistentAppSession).mockResolvedValue(null);
    serverStore.paymentBankSettings.upiEnabled = false;
    serverStore.paymentBankSettings.upiId = "";
  });

  it("creates a pending wallet credit request without changing the account balance", async () => {
    const account = createUser("credit_request_user@example.com", "CreditRequester");
    const pendingRequest = {
      id: "request-001",
      userEmail: account.user.email,
      userId: account.user.id,
      username: account.user.username,
      amountInr: 250,
      reason: "UPI UTR: UPI1234567890 | Balance for community access",
      status: "pending" as const,
      adminNote: "",
      reviewedByEmail: null,
      reviewedAt: null,
      createdAt: new Date("2026-12-05T00:00:00.000Z").toISOString(),
    };
    vi.mocked(secureAdmin.requestWalletCredit).mockResolvedValue(pendingRequest);
    serverStore.paymentBankSettings.upiEnabled = true;
    serverStore.paymentBankSettings.upiId = "girl-loop-test@upi";

    const response = await apiJson<{ request: typeof pendingRequest }>(
      "/api/wallet/credit-requests",
      {
        method: "POST",
        token: account.token,
        body: {
          amountInr: 250,
          reason: "Balance for community access",
          utrNumber: "UPI1234567890",
        },
      },
    );

    expect(response.status).toBe(201);
    expect(response.data.request.status).toBe("pending");
    expect(response.data.request.amountInr).toBe(250);
    expect(secureAdmin.requestWalletCredit).toHaveBeenCalledWith({
      email: account.user.email,
      userId: account.user.id,
      username: account.user.username,
      amountInr: 250,
      reason: "Balance for community access",
      utrNumber: "UPI1234567890",
    });
    expect(serverStore.requireUser(account.token).walletBalanceInr).toBe(0);
  });

  it("allows only an administrator to approve a pending credit request", async () => {
    const request = {
      id: "request-approval-001",
      user_email: "approval_user@example.com",
      app_user_id: "app-user-approval",
      username: "ApprovalUser",
      amount_inr: 500,
      reason: "Requested wallet credit",
      status: "approved" as const,
      admin_note: "",
      reviewed_by_email: "wallet_moderation_admin@example.com",
      reviewed_at: new Date("2026-12-05T00:00:00.000Z").toISOString(),
      created_at: new Date("2026-12-04T00:00:00.000Z").toISOString(),
    };
    vi.mocked(secureAdmin.reviewWalletCreditRequest).mockResolvedValue({
      request,
      balanceInr: 500,
    });

    const response = await apiJson<{ balanceInr: number }>(
      "/api/admin/wallet/credit-requests/request-approval-001/review",
      {
        method: "POST",
        token: adminToken,
        body: { status: "approved", adminNote: "Reviewed", paymentVerified: true },
      },
    );

    expect(response.status).toBe(200);
    expect(response.data.balanceInr).toBe(500);
    expect(secureAdmin.reviewWalletCreditRequest).toHaveBeenCalledWith({
      requestId: "request-approval-001",
      approve: true,
      adminNote: "Reviewed",
      adminEmail: "wallet_moderation_admin@example.com",
      paymentVerified: true,
    });
  });

  it("records manual admin wallet credit and debit adjustments in the secure ledger service", async () => {
    const account = createUser("manual_wallet_user@example.com", "ManualWalletUser");
    vi.mocked(secureAdmin.findWalletAccountByAppUserId).mockResolvedValue(null);
    vi.mocked(secureAdmin.adjustWalletBalance).mockResolvedValue({
      transaction: {
        id: "ledger-001",
        userId: account.user.id,
        username: account.user.username,
        kind: "credit",
        purpose: "admin_adjustment",
        amountInr: 100,
        status: "succeeded",
        referenceId: "ledger-001",
        utrNumber: null,
        description: "Admin wallet credit",
        createdAt: new Date("2026-12-05T00:00:00.000Z").toISOString(),
        reviewedAt: null,
      },
      balanceInr: 100,
      deduplicated: false,
    });

    const response = await apiJson<{ balanceInr: number }>("/api/admin/wallet/adjust", {
      method: "POST",
      token: adminToken,
      body: {
        userId: account.user.id,
        kind: "credit",
        amountInr: 100,
        reason: "Approved community support",
        idempotencyKey: "admin-adjustment-key-001",
      },
    });

    expect(response.status).toBe(200);
    expect(response.data.balanceInr).toBe(100);
    expect(secureAdmin.adjustWalletBalance).toHaveBeenCalledWith({
      email: account.user.email,
      userId: account.user.id,
      username: account.user.username,
      kind: "credit",
      amountInr: 100,
      reason: "Approved community support",
      idempotencyKey: "admin-adjustment-key-001",
      adminEmail: "wallet_moderation_admin@example.com",
    });
  });

  it("persists ban and unban decisions through the administrator moderation service", async () => {
    const account = createUser("moderation_target@example.com", "ModerationTarget");
    vi.mocked(secureAdmin.setPersistentAccountBan).mockResolvedValue({
      user_email: account.user.email,
      is_banned: true,
      reason: "Repeated community rule violations",
      banned_by_email: "wallet_moderation_admin@example.com",
      banned_at: new Date("2026-12-05T00:00:00.000Z").toISOString(),
    });

    const ban = await apiJson<{ user: { accountStatus: string } }>(
      `/api/admin/users/${account.user.id}`,
      {
        method: "PATCH",
        token: adminToken,
        body: {
          accountStatus: "banned",
          moderationReason: "Repeated community rule violations",
        },
      },
    );

    expect(ban.status).toBe(200);
    expect(ban.data.user.accountStatus).toBe("banned");
    expect(secureAdmin.setPersistentAccountBan).toHaveBeenLastCalledWith({
      email: account.user.email,
      userId: account.user.id,
      username: account.user.username,
      isBanned: true,
      reason: "Repeated community rule violations",
      adminEmail: "wallet_moderation_admin@example.com",
    });

    vi.mocked(secureAdmin.setPersistentAccountBan).mockResolvedValue({
      user_email: account.user.email,
      is_banned: false,
      reason: "",
      banned_by_email: null,
      banned_at: null,
    });
    const unban = await apiJson<{ user: { accountStatus: string } }>(
      `/api/admin/users/${account.user.id}`,
      {
        method: "PATCH",
        token: adminToken,
        body: { accountStatus: "active" },
      },
    );

    expect(unban.status).toBe(200);
    expect(unban.data.user.accountStatus).toBe("active");
    expect(secureAdmin.setPersistentAccountBan).toHaveBeenLastCalledWith(
      expect.objectContaining({
        email: account.user.email,
        isBanned: false,
        adminEmail: "wallet_moderation_admin@example.com",
      }),
    );
  });

  it("loads the durable account directory into the administrator overview", async () => {
    const admin = serverStore.requireUser(adminToken);
    const expiry = serverStore.getSessionExpiry(adminToken);
    if (!expiry) throw new Error("Admin session expiry missing");
    const account = createUser("admin_directory_target@example.com", "AdminDirectoryTarget");

    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(true);
    vi.mocked(secureAdmin.findPersistentAppSession).mockResolvedValue({
      app_user_id: admin.id,
      expires_at: new Date(expiry).toISOString(),
      account: savedAccount(admin.id),
    });
    vi.mocked(secureAdmin.listPersistentAppAccountsForAdmin).mockResolvedValue([
      savedAccount(admin.id),
      savedAccount(account.user.id),
    ]);

    const response = await apiJson<{ users: Array<{ id: string; username: string }> }>(
      "/api/admin/overview",
      { token: adminToken },
    );

    expect(response.status).toBe(200);
    expect(response.data.users).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: account.user.id,
          username: account.user.username,
        }),
      ]),
    );
    expect(secureAdmin.listPersistentAppAccountsForAdmin).toHaveBeenCalledOnce();
  });

  it("persists manual Premium grants against the saved staging account", async () => {
    const admin = serverStore.requireUser(adminToken);
    const expiry = serverStore.getSessionExpiry(adminToken);
    if (!expiry) throw new Error("Admin session expiry missing");
    const account = createUser("premium_persist_target@example.com", "PremiumPersistTarget");

    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(true);
    vi.mocked(secureAdmin.findPersistentAppSession).mockResolvedValue({
      app_user_id: admin.id,
      expires_at: new Date(expiry).toISOString(),
      account: savedAccount(admin.id),
    });

    const response = await apiJson<{ user: { premiumStatus: string } }>(
      `/api/admin/users/${account.user.id}/premium`,
      {
        method: "POST",
        token: adminToken,
        body: { action: "activate", days: 30 },
      },
    );

    expect(response.status).toBe(200);
    expect(response.data.user.premiumStatus).toBe("active");
    expect(secureAdmin.persistPersistentAppAccount).toHaveBeenCalledWith(
      expect.objectContaining({
        profileData: expect.objectContaining({
          id: account.user.id,
          premiumStatus: "active",
        }),
      }),
    );
  });

  it("does not let moderators manually override an account age group", async () => {
    const account = createUser("age_override_target@example.com", "AgeOverrideTarget");
    const before = serverStore.users.get(account.user.id)?.ageVerified;

    const response = await apiJson<{ code: string }>(`/api/admin/users/${account.user.id}`, {
      method: "PATCH",
      token: adminToken,
      body: { ageGroup: "adult" },
    });

    expect(response.status).toBe(403);
    expect(response.data.code).toBe("AGE_ASSURANCE_REQUIRED");
    expect(serverStore.users.get(account.user.id)?.ageVerified).toBe(before);
  });

  it("blocks sign-in and protected wallet access when the persistent ban check rejects a user", async () => {
    const account = createUser("banned_login_user@example.com", "BannedLoginUser");
    vi.mocked(secureAdmin.assertAccountNotBanned).mockRejectedValue(
      new AppError(403, "This account is banned.", "ACCOUNT_BANNED"),
    );

    const login = await apiJson<{ code: string }>("/api/auth/login", {
      method: "POST",
      body: { email: account.user.email, password: "TestPassword123!" },
    });
    expect(login.status).toBe(403);
    expect(login.data.code).toBe("ACCOUNT_BANNED");

    const protectedRequest = await apiJson<{ code: string }>("/api/wallet", {
      token: account.token,
    });
    expect(protectedRequest.status).toBe(403);
    expect(protectedRequest.data.code).toBe("ACCOUNT_BANNED");
  });

  it("rejects manual wallet adjustments from a non-admin account", async () => {
    const account = createUser("ordinary_wallet_user@example.com", "OrdinaryWalletUser");

    const response = await apiJson<{ code: string }>("/api/admin/wallet/adjust", {
      method: "POST",
      token: account.token,
      body: {
        userId: account.user.id,
        kind: "credit",
        amountInr: 50,
        reason: "Not an administrator",
      },
    });

    expect(response.status).toBe(403);
    expect(secureAdmin.adjustWalletBalance).not.toHaveBeenCalled();
  });
});
