import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { handleApiRequest } from "@/server/api-router";
import { consumeApiRateLimit } from "@/server/api-rate-limit";
import * as secureAdmin from "@/server/supabase-admin";
import { serverStore } from "@/server/store";

function createAuthenticatedAccount() {
  const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 8);
  const created = serverStore.signup({
    email: `rate-limit-${suffix}@example.test`,
    password: "ValidTestPassword123!",
    username: `RateUser${suffix}`,
    gender: "female",
    age: 24,

    adultSelfDeclaration: true,
  });
  const expiresAt = serverStore.getSessionExpiry(created.token);
  const snapshot = serverStore.getPersistentAccountSnapshot(created.user.id);
  if (!expiresAt || !snapshot) throw new Error("Test account session could not be created.");

  vi.mocked(secureAdmin.findPersistentAppSession).mockResolvedValue({
    app_user_id: created.user.id,
    expires_at: new Date(expiresAt).toISOString(),
    account: {
      app_user_id: created.user.id,
      email: String(snapshot.profileData["email"]),
      username: String(snapshot.profileData["username"]),
      password_hash: snapshot.passwordHash,
      is_guest: Boolean(snapshot.profileData["isGuest"]),
      profile_data: snapshot.profileData,
      created_at: String(snapshot.profileData["createdAt"]),
      updated_at: String(snapshot.profileData["updatedAt"]),
    },
  });
  return created;
}

describe("API rate-limit enforcement", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(true);
    vi.mocked(secureAdmin.findPersistentAppSession).mockResolvedValue(null);
    vi.mocked(consumeApiRateLimit).mockResolvedValue({
      allowed: false,
      retryAfterSeconds: 137,
    });
  });

  afterEach(() => {
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(false);
    vi.mocked(secureAdmin.findPersistentAppSession).mockResolvedValue(null);
    vi.mocked(consumeApiRateLimit).mockResolvedValue({
      allowed: true,
      retryAfterSeconds: 60,
    });
  });

  it("blocks excessive login attempts before account lookup and returns Retry-After", async () => {
    const response = await handleApiRequest(
      new Request("https://girlloop.example/api/auth/login", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "198.51.100.10, 203.0.113.8",
        },
        body: JSON.stringify({ email: "person@example.com", password: "wrong" }),
      }),
    );

    expect(response?.status).toBe(429);
    expect(response?.headers.get("retry-after")).toBe("137");
    await expect(response?.json()).resolves.toMatchObject({ code: "RATE_LIMITED" });
    expect(consumeApiRateLimit).toHaveBeenCalledWith(
      expect.objectContaining({
        scope: "auth-login-ip",
        identifier: "203.0.113.8",
        limit: 10,
        windowSeconds: 900,
      }),
    );
  });

  it("blocks login attempts against one normalized email across different IPs", async () => {
    vi.mocked(consumeApiRateLimit)
      .mockResolvedValueOnce({ allowed: true, retryAfterSeconds: 60 })
      .mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 211 });

    const response = await handleApiRequest(
      new Request("https://girlloop.example/api/auth/login", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "198.51.100.44",
        },
        body: JSON.stringify({ email: "  Person@Example.com  ", password: "wrong" }),
      }),
    );

    expect(response?.status).toBe(429);
    expect(response?.headers.get("retry-after")).toBe("211");
    await expect(response?.json()).resolves.toMatchObject({ code: "RATE_LIMITED" });
    expect(consumeApiRateLimit).toHaveBeenNthCalledWith(2, {
      scope: "auth-login-email",
      identifier: "person@example.com",
      limit: 10,
      windowSeconds: 900,
    });
  });

  it("rate limits friend search by authenticated account before querying profiles", async () => {
    const account = createAuthenticatedAccount();
    const response = await handleApiRequest(
      new Request("https://girlloop.example/api/friends/search?q=ab", {
        headers: { authorization: `Bearer ${account.token}` },
      }),
    );

    expect(response?.status).toBe(429);
    expect(response?.headers.get("retry-after")).toBe("137");
    await expect(response?.json()).resolves.toMatchObject({ code: "RATE_LIMITED" });
    expect(consumeApiRateLimit).toHaveBeenCalledWith({
      scope: "friend-search-user",
      identifier: account.user.id,
      limit: 30,
      windowSeconds: 60,
    });
    expect(secureAdmin.searchPersistentFriendAccounts).not.toHaveBeenCalled();
  });

  it("does not apply auth IP limits to ordinary health checks", async () => {
    const response = await handleApiRequest(new Request("https://girlloop.example/api/health"));
    expect(response?.status).toBe(200);
    expect(consumeApiRateLimit).not.toHaveBeenCalled();
  });
});
