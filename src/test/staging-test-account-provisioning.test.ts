import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleApiRequest } from "@/server/api-router";
import * as secureAdmin from "@/server/supabase-admin";
import { serverStore } from "@/server/store";

const STAGING_TOKEN = "staging-qa-provisioning-token-0123456789abcdef";
const EMAIL_ONE = "qa-one@example.test";
const EMAIL_TWO = "qa-two@example.test";
const PASSWORD = "QaMemberPassword-2026!";

async function apiJson<T = Record<string, unknown>>(
  path: string,
  options: { method?: string; body?: unknown; stagingToken?: string; token?: string } = {},
): Promise<{ status: number; data: T; headers: Headers }> {
  const headers = new Headers();
  if (options.token) headers.set("authorization", `Bearer ${options.token}`);
  if (options.stagingToken) {
    headers.set("x-girlloop-staging-test-account-token", options.stagingToken);
  }
  if (options.body !== undefined) headers.set("content-type", "application/json");
  const response = await handleApiRequest(
    new Request(`https://girlloop-staging.example${path}`, {
      method: options.method ?? "GET",
      headers,
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    }),
  );
  if (!response) throw new Error(`No API response for ${path}`);
  return {
    status: response.status,
    data: (await response.json()) as T,
    headers: response.headers,
  };
}

function cleanupQaAccount(email: string) {
  const userId = serverStore.emailToUserId.get(email);
  if (userId) serverStore.discardStagingTestAccount(userId);
}

function getPersistedAccount(email: string) {
  const userId = serverStore.emailToUserId.get(email);
  if (!userId) throw new Error("QA account is missing from the in-memory store.");
  const snapshot = serverStore.getPersistentAccountSnapshot(userId);
  if (!snapshot?.passwordHash) throw new Error("QA account password hash is missing.");
  return {
    app_user_id: userId,
    email,
    username: String(snapshot.profileData["username"]),
    password_hash: snapshot.passwordHash,
    is_guest: false,
    profile_data: snapshot.profileData,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

describe("controlled staging QA account provisioning", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SUPABASE_URL", "https://suciwzjforsnhklfwcvm.supabase.co");
    vi.stubEnv("STAGING_LOGIN_ENABLED", "true");
    vi.stubEnv("STAGING_LOGIN_EMAILS", `${EMAIL_ONE},${EMAIL_TWO}`);
    vi.stubEnv("STAGING_TEST_ACCOUNT_PROVISIONING_ENABLED", "true");
    vi.stubEnv("STAGING_TEST_ACCOUNT_TOKEN", STAGING_TOKEN);
    vi.stubEnv("STAGING_TEST_ACCOUNT_EMAILS", `${EMAIL_ONE},${EMAIL_TWO}`);
    vi.stubEnv("ADMIN_EMAILS", "");
    vi.stubEnv("SUPER_ADMIN_EMAILS", "");

    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(true);
    vi.mocked(secureAdmin.findPersistentAppAccountByEmail).mockResolvedValue(null);
    vi.mocked(secureAdmin.findPersistentAppSession).mockResolvedValue(null);
    vi.mocked(secureAdmin.persistPersistentAppAccount).mockResolvedValue(undefined);
    vi.mocked(secureAdmin.persistPersistentAppSession).mockResolvedValue(undefined);
  });

  afterEach(() => {
    cleanupQaAccount(EMAIL_ONE);
    cleanupQaAccount(EMAIL_TWO);
    vi.unstubAllEnvs();
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(false);
    vi.mocked(secureAdmin.findPersistentAppAccountByEmail).mockResolvedValue(null);
    vi.mocked(secureAdmin.findPersistentAppSession).mockResolvedValue(null);
    vi.mocked(secureAdmin.persistPersistentAppAccount).mockClear();
    vi.mocked(secureAdmin.persistPersistentAppSession).mockClear();
  });

  it("creates an allowlisted non-admin member without self-verifying age", async () => {
    const result = await apiJson<{
      account: {
        email: string;
        role: string;
        ageGroup: string;
        ageVerified: boolean;
        isStagingTestAccount: boolean;
      };
      provisioningComplete: boolean;
    }>("/api/staging/test-accounts", {
      method: "POST",
      stagingToken: STAGING_TOKEN,
      body: { email: EMAIL_ONE, username: "QaMemberOne", password: PASSWORD },
    });

    expect(result.status).toBe(201);
    expect(result.data).toMatchObject({
      provisioningComplete: true,
      account: {
        email: EMAIL_ONE,
        role: "user",
        ageGroup: "teen",
        ageVerified: false,
        isStagingTestAccount: true,
      },
    });
    expect(result.data).not.toHaveProperty("token");
    expect(result.headers.get("set-cookie")).toBeNull();
    expect(secureAdmin.persistPersistentAppAccount).toHaveBeenCalledWith(
      expect.objectContaining({
        profileData: expect.objectContaining({
          email: EMAIL_ONE,
          isStagingTestAccount: true,
          ageVerified: false,
          ageGroup: "teen",
        }),
        passwordHash: expect.any(String),
      }),
    );
    expect(secureAdmin.persistPersistentAppSession).not.toHaveBeenCalled();
  });

  it("rejects an incorrect token and any email outside the exact two-account allowlist", async () => {
    const badToken = await apiJson<{ code: string }>("/api/staging/test-accounts", {
      method: "POST",
      stagingToken: "wrong",
      body: { email: EMAIL_ONE, username: "QaMemberOne", password: PASSWORD },
    });
    expect(badToken.status).toBe(403);
    expect(badToken.data.code).toBe("STAGING_TEST_ACCOUNT_FORBIDDEN");

    const unlisted = await apiJson<{ code: string }>("/api/staging/test-accounts", {
      method: "POST",
      stagingToken: STAGING_TOKEN,
      body: { email: "outside@example.test", username: "Outside", password: PASSWORD },
    });
    expect(unlisted.status).toBe(403);
    expect(unlisted.data.code).toBe("STAGING_TEST_ACCOUNT_NOT_ALLOWLISTED");
    expect(secureAdmin.persistPersistentAppAccount).not.toHaveBeenCalled();
  });

  it("allows a created QA member to sign in and load its staging wallet", async () => {
    const provision = await apiJson("/api/staging/test-accounts", {
      method: "POST",
      stagingToken: STAGING_TOKEN,
      body: { email: EMAIL_ONE, username: "QaMemberOne", password: PASSWORD },
    });
    expect(provision.status).toBe(201);

    const persisted = getPersistedAccount(EMAIL_ONE);
    vi.mocked(secureAdmin.findPersistentAppAccountByEmail).mockResolvedValue(persisted as never);
    const login = await apiJson<{
      user: { email: string; role: string; ageVerified: boolean; isStagingTestAccount: boolean };
      token: string;
    }>("/api/auth/login", {
      method: "POST",
      body: { email: EMAIL_ONE, password: PASSWORD },
    });

    expect(login.status).toBe(200);
    expect(login.data.user).toMatchObject({
      email: EMAIL_ONE,
      role: "user",
      ageVerified: false,
      isStagingTestAccount: true,
    });
    expect(login.data.token).toBeTruthy();

    const session = {
      app_user_id: persisted.app_user_id,
      expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      account: persisted,
    };
    vi.mocked(secureAdmin.findPersistentAppSession).mockResolvedValue(session as never);
    vi.mocked(secureAdmin.getWalletOverviewData).mockResolvedValue({
      balanceInr: 0,
      totalCreditedInr: 0,
      totalDebitedInr: 0,
      pendingRequest: null,
      creditRequests: [],
      transactions: [],
    } as never);

    const wallet = await apiJson<{ balanceInr: number }>("/api/wallet", {
      token: login.data.token,
    });
    expect(wallet.status).toBe(200);
    expect(wallet.data.balanceInr).toBe(0);
  });
});
