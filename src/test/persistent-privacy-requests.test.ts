import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { handleApiRequest } from "@/server/api-router";
import * as secureAdmin from "@/server/supabase-admin";
import { serverStore } from "@/server/store";

function createAccount(label: string) {
  const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 10);
  return serverStore.signup({
    email: `${label}_${suffix}@example.com`,
    password: "LongTestPassword123!",
    username: `P${suffix}`,
    gender: "female",
    age: 24,
  });
}

function enableStoredSession(account: ReturnType<typeof createAccount>, guest = false) {
  const expiresAt = serverStore.getSessionExpiry(account.token);
  if (!expiresAt) throw new Error("Session expiry missing");
  const snapshot = serverStore.getPersistentAccountSnapshot(account.user.id);
  if (!snapshot?.passwordHash) throw new Error("Account snapshot missing");
  const profileData = guest
    ? { ...snapshot.profileData, isGuest: true, email: "" }
    : snapshot.profileData;
  vi.mocked(secureAdmin.findPersistentAppSession).mockResolvedValue({
    app_user_id: account.user.id,
    expires_at: new Date(expiresAt).toISOString(),
    account: {
      app_user_id: account.user.id,
      email: guest ? null : account.user.email,
      username: account.user.username,
      password_hash: guest ? null : snapshot.passwordHash,
      is_guest: guest,
      profile_data: profileData,
      created_at: account.user.createdAt,
      updated_at: new Date().toISOString(),
    },
  });
}

async function apiJson<T = Record<string, unknown>>(
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {},
): Promise<{ status: number; data: T; headers: Headers }> {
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
  return {
    status: response.status,
    data: (await response.json()) as T,
    headers: response.headers,
  };
}

describe("persistent privacy requests and basic account export", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(true);
    vi.mocked(secureAdmin.requirePersistentAuthConfiguration).mockImplementation(() => {});
    vi.mocked(secureAdmin.assertAccountNotBanned).mockResolvedValue(undefined);
    vi.mocked(secureAdmin.findPersistentAppSession).mockResolvedValue(null);
    vi.mocked(secureAdmin.createPersistentPrivacyRequest).mockImplementation(async (input) => ({
      created: true,
      request: {
        id: crypto.randomUUID(),
        requestType: input.requestType,
        status: "pending_review",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    }));
    vi.mocked(secureAdmin.listPersistentPrivacyRequests).mockResolvedValue([]);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(false);
  });

  it("accepts an authenticated full data-access request during the production launch hold", async () => {
    const member = createAccount("PrivacyAccess");
    enableStoredSession(member);
    vi.stubEnv("NODE_ENV", "production");

    const response = await apiJson<{
      request: { requestType: string; status: string };
      alreadyOpen: boolean;
    }>("/api/privacy/requests", {
      method: "POST",
      token: member.token,
      body: { requestType: "access_export" },
    });

    expect(response.status).toBe(201);
    expect(response.data.request).toMatchObject({
      requestType: "access_export",
      status: "pending_review",
    });
    expect(response.data.alreadyOpen).toBe(false);
    expect(secureAdmin.createPersistentPrivacyRequest).toHaveBeenCalledWith({
      userId: member.user.id,
      requestType: "access_export",
    });
  });

  it("returns an existing active request without creating a duplicate", async () => {
    const member = createAccount("PrivacyDuplicate");
    enableStoredSession(member);
    vi.mocked(secureAdmin.createPersistentPrivacyRequest).mockResolvedValue({
      created: false,
      request: {
        id: crypto.randomUUID(),
        requestType: "deletion",
        status: "pending_review",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });

    const response = await apiJson<{ alreadyOpen: boolean }>("/api/privacy/requests", {
      method: "POST",
      token: member.token,
      body: { requestType: "deletion" },
    });

    expect(response.status).toBe(200);
    expect(response.data.alreadyOpen).toBe(true);
  });

  it.each([
    { requestType: "erase_everything" },
    { requestType: "deletion", email: "different@example.com" },
    null,
    ["deletion"],
  ])("rejects invalid or over-specified privacy request payloads", async (body) => {
    const member = createAccount("PrivacyInvalid");
    enableStoredSession(member);

    const response = await apiJson<{ code: string }>("/api/privacy/requests", {
      method: "POST",
      token: member.token,
      body,
    });

    expect(response.status).toBe(400);
    expect(response.data.code).toBe("INVALID_PRIVACY_REQUEST");
    expect(secureAdmin.createPersistentPrivacyRequest).not.toHaveBeenCalled();
  });

  it("lists only the authenticated account's own privacy requests", async () => {
    const member = createAccount("PrivacyHistory");
    enableStoredSession(member);
    const rows = [
      {
        id: crypto.randomUUID(),
        requestType: "deletion" as const,
        status: "pending_review" as const,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ];
    vi.mocked(secureAdmin.listPersistentPrivacyRequests).mockResolvedValue(rows);

    const response = await apiJson<{ requests: typeof rows }>("/api/privacy/requests", {
      token: member.token,
    });

    expect(response.status).toBe(200);
    expect(response.data.requests).toEqual(rows);
    expect(secureAdmin.listPersistentPrivacyRequests).toHaveBeenCalledWith(member.user.id);
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("exports only the signed-in member's profile and preference fields", async () => {
    const member = createAccount("PrivacyExport");
    enableStoredSession(member);
    const stored = serverStore.users.get(member.user.id);
    if (!stored) throw new Error("Test account missing");
    stored.moderationNotes = "private moderator note";
    stored.moderationReason = "private moderation reason";

    const response = await apiJson<{
      account: { id: string; email: string };
      profile: Record<string, unknown>;
      privacySettings: Record<string, unknown>;
      notificationPreferences: Record<string, unknown>;
      scope: string;
    }>("/api/privacy/export", { token: member.token });

    expect(response.status).toBe(200);
    expect(response.data.account).toMatchObject({
      id: member.user.id,
      email: member.user.email,
    });
    expect(response.data.profile).toHaveProperty("username", member.user.username);
    expect(response.data).not.toHaveProperty("messages");
    expect(response.data).not.toHaveProperty("moderationNotes");
    expect(response.data.profile).not.toHaveProperty("moderationNotes");
    expect(response.data.profile).not.toHaveProperty("moderationReason");
    expect(response.data.profile).not.toHaveProperty("walletBalanceInr");
    expect(response.data.profile).not.toHaveProperty("referralCode");
    expect(response.data.scope).toContain("self-declared");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("content-disposition")).toContain("attachment");
  });

  it("requires a registered authenticated account for privacy endpoints", async () => {
    const request = await apiJson<{ code: string }>("/api/privacy/requests");
    expect(request.status).toBe(401);
    expect(request.data.code).toBe("UNAUTHORIZED");

    const member = createAccount("PrivacyGuest");
    enableStoredSession(member, true);

    const guest = await apiJson<{ code: string }>("/api/privacy/export", {
      token: member.token,
    });
    expect(guest.status).toBe(401);
    expect(guest.data.code).toBe("ACCOUNT_REQUIRED");
  });
});
