import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { handleApiRequest } from "@/server/api-router";
import * as secureAdmin from "@/server/supabase-admin";
import { serverStore } from "@/server/store";

function uniqueIdentity() {
  const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  return {
    email: `persistent_${suffix}@example.com`,
    username: `Persist${suffix}`,
  };
}

async function apiJson<T = Record<string, unknown>>(
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {},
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

function makePersistedAccount(profileData: Record<string, unknown>, passwordHash: string) {
  const id = String(profileData["id"]);
  const email = String(profileData["email"]);
  const username = String(profileData["username"]);
  return {
    app_user_id: id,
    email,
    username,
    password_hash: passwordHash,
    is_guest: false,
    profile_data: profileData,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

function removeInMemoryAccount(input: {
  id: string;
  email: string;
  username: string;
  token?: string;
}) {
  serverStore.users.delete(input.id);
  serverStore.emailToUserId.delete(input.email.toLowerCase());
  serverStore.usernameToUserId.delete(input.username.toLowerCase());
  if (input.token) serverStore.sessions.delete(input.token);
}

describe("persistent app accounts and hashed sessions", () => {
  beforeEach(() => {
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(true);
    vi.mocked(secureAdmin.findPersistentAppAccountByEmail).mockResolvedValue(null);
    vi.mocked(secureAdmin.findPersistentAppSession).mockResolvedValue(null);
    vi.mocked(secureAdmin.persistPersistentAppAccount).mockResolvedValue(undefined);
    vi.mocked(secureAdmin.persistPersistentAppSession).mockResolvedValue(undefined);
    vi.mocked(secureAdmin.createPersistentReferralClaim).mockResolvedValue(null);
    vi.mocked(secureAdmin.getPersistentReferralRecordsForUser).mockResolvedValue([]);
    vi.mocked(secureAdmin.deletePersistentAppSession).mockResolvedValue(undefined);
    vi.mocked(secureAdmin.revokePersistentAppSessions).mockClear();
    vi.mocked(secureAdmin.revokePersistentAppSessions).mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(false);
  });

  it("rehydrates an account and validates a session after in-memory state is cleared", () => {
    const identity = uniqueIdentity();
    const created = serverStore.signup({
      email: identity.email,
      password: "LongTestPassword123!",
      username: identity.username,
      gender: "female",
      age: 24,

      adultSelfDeclaration: true,
    });
    const snapshot = serverStore.getPersistentAccountSnapshot(created.user.id);
    const expiry = serverStore.getSessionExpiry(created.token);

    expect(snapshot).not.toBeNull();
    expect(snapshot?.profileData).not.toHaveProperty("passwordHash");
    expect(snapshot?.passwordHash).toBeTruthy();
    expect(Number(expiry)).toBeGreaterThan(Date.now());

    removeInMemoryAccount({
      id: created.user.id,
      email: identity.email,
      username: identity.username,
      token: created.token,
    });

    serverStore.hydratePersistentAccount(snapshot!.profileData, snapshot!.passwordHash);
    serverStore.restorePersistentSession(created.token, created.user.id, expiry!);

    const restored = serverStore.requireUser(created.token);
    expect(restored.id).toBe(created.user.id);
    expect(restored.email).toBe(identity.email);
    expect(restored.username).toBe(identity.username);
  });

  it("persists a new registered account and session during signup", async () => {
    const identity = uniqueIdentity();
    const result = await apiJson<{ user: { id: string }; token: string }>("/api/auth/signup", {
      method: "POST",
      body: {
        email: identity.email,
        password: "LongTestPassword123!",
        username: identity.username,
        gender: "female",
        age: 24,

        adultSelfDeclaration: true,
        termsAccepted: true,
      },
    });

    expect(result.status).toBe(201);
    expect(secureAdmin.persistPersistentAppAccount).toHaveBeenCalledWith(
      expect.objectContaining({
        passwordHash: expect.any(String),
        profileData: expect.objectContaining({
          id: result.data.user.id,
          email: identity.email,
        }),
      }),
    );
    expect(secureAdmin.persistPersistentAppSession).toHaveBeenCalledWith(
      result.data.token,
      result.data.user.id,
      expect.any(String),
    );
  });

  it("loads the durable account before login instead of relying on process memory", async () => {
    const identity = uniqueIdentity();
    const created = serverStore.signup({
      email: identity.email,
      password: "LongTestPassword123!",
      username: identity.username,
      gender: "female",
      age: 24,

      adultSelfDeclaration: true,
    });
    const snapshot = serverStore.getPersistentAccountSnapshot(created.user.id)!;
    const savedAccount = makePersistedAccount(snapshot.profileData, snapshot.passwordHash!);
    removeInMemoryAccount({
      id: created.user.id,
      email: identity.email,
      username: identity.username,
      token: created.token,
    });
    vi.mocked(secureAdmin.findPersistentAppAccountByEmail).mockResolvedValue(savedAccount);

    const result = await apiJson<{ user: { id: string }; token: string }>("/api/auth/login", {
      method: "POST",
      body: { email: identity.email, password: "LongTestPassword123!" },
    });

    expect(result.status).toBe(200);
    expect(result.data.user.id).toBe(created.user.id);
    expect(secureAdmin.persistPersistentAppSession).toHaveBeenCalledWith(
      result.data.token,
      created.user.id,
      expect.any(String),
    );
  });

  it("revokes every persisted and in-process session for the authenticated account", async () => {
    const identity = uniqueIdentity();
    const first = serverStore.signup({
      email: identity.email,
      password: "LongTestPassword123!",
      username: identity.username,
      gender: "female",
      age: 24,

      adultSelfDeclaration: true,
    });
    const second = serverStore.login({
      email: identity.email,
      password: "LongTestPassword123!",
    });
    const snapshot = serverStore.getPersistentAccountSnapshot(first.user.id)!;
    const savedAccount = makePersistedAccount(snapshot.profileData, snapshot.passwordHash!);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    vi.mocked(secureAdmin.findPersistentAppSession).mockResolvedValue({
      app_user_id: first.user.id,
      expires_at: expiresAt,
      account: savedAccount,
    });

    const result = await apiJson<{ ok: boolean }>("/api/auth/logout-all", {
      method: "POST",
      token: first.token,
    });

    expect(result.status).toBe(200);
    expect(result.data.ok).toBe(true);
    expect(secureAdmin.revokePersistentAppSessions).toHaveBeenCalledWith(first.user.id);
    expect(() => serverStore.requireUser(first.token)).toThrow();
    expect(() => serverStore.requireUser(second.token)).toThrow();
  });

  it("does not allow unauthenticated users to revoke account sessions", async () => {
    const result = await apiJson<{ code: string }>("/api/auth/logout-all", {
      method: "POST",
    });

    expect(result.status).toBe(401);
    expect(result.data.code).toBe("UNAUTHORIZED");
    expect(secureAdmin.revokePersistentAppSessions).not.toHaveBeenCalled();
  });

  it("restores a hashed database session for /api/auth/me", async () => {
    const identity = uniqueIdentity();
    const created = serverStore.signup({
      email: identity.email,
      password: "LongTestPassword123!",
      username: identity.username,
      gender: "female",
      age: 24,

      adultSelfDeclaration: true,
    });
    const snapshot = serverStore.getPersistentAccountSnapshot(created.user.id)!;
    const savedAccount = makePersistedAccount(snapshot.profileData, snapshot.passwordHash!);
    const expiry = serverStore.getSessionExpiry(created.token)!;
    removeInMemoryAccount({
      id: created.user.id,
      email: identity.email,
      username: identity.username,
      token: created.token,
    });
    vi.mocked(secureAdmin.findPersistentAppSession).mockResolvedValue({
      app_user_id: created.user.id,
      expires_at: new Date(expiry).toISOString(),
      account: savedAccount,
    });

    const result = await apiJson<{ user: { id: string; email: string } }>("/api/auth/me", {
      token: created.token,
    });

    expect(result.status).toBe(200);
    expect(result.data.user.id).toBe(created.user.id);
    expect(result.data.user.email).toBe(identity.email);
    expect(secureAdmin.persistPersistentAppAccount).toHaveBeenCalled();
  });

  it("saves a durable referral claim after the new account is persisted", async () => {
    const identity = uniqueIdentity();
    const referral = {
      id: crypto.randomUUID(),
      referrerUserId: crypto.randomUUID(),
      referrerUsername: "Referrer",
      referredUserId: "",
      referredUsername: identity.username,
      referralCode: "INVITE2026",
      status: "pending" as const,
      rewardAmountInr: 20,
      qualifyingPaymentRef: null,
      reversedReason: null,
      createdAt: new Date().toISOString(),
      rewardedAt: null,
      reversedAt: null,
    };
    vi.mocked(secureAdmin.createPersistentReferralClaim).mockImplementation(async (input) => ({
      ...referral,
      referredUserId: input.referredUserId,
    }));

    const result = await apiJson<{
      user: { id: string };
      token: string;
      referralApplied: boolean;
    }>("/api/auth/signup", {
      method: "POST",
      body: {
        email: identity.email,
        password: "LongTestPassword123!",
        username: identity.username,
        gender: "female",
        age: 24,

        adultSelfDeclaration: true,
        termsAccepted: true,
        referralCode: " invite2026 ",
      },
    });

    expect(result.status).toBe(201);
    expect(result.data.referralApplied).toBe(true);
    expect(secureAdmin.createPersistentReferralClaim).toHaveBeenCalledWith({
      referredUserId: result.data.user.id,
      referralCode: "invite2026",
    });
    const accountPersist = vi.mocked(secureAdmin.persistPersistentAppAccount);
    const referralClaim = vi.mocked(secureAdmin.createPersistentReferralClaim);
    expect(accountPersist.mock.invocationCallOrder[0]).toBeLessThan(
      referralClaim.mock.invocationCallOrder[0]!,
    );
  });

  it("rejects a non-string referral code before persisting the new account", async () => {
    vi.mocked(secureAdmin.persistPersistentAppAccount).mockClear();
    vi.mocked(secureAdmin.createPersistentReferralClaim).mockClear();
    const identity = uniqueIdentity();
    const result = await apiJson<{ code: string }>("/api/auth/signup", {
      method: "POST",
      body: {
        email: identity.email,
        password: "LongTestPassword123!",
        username: identity.username,
        gender: "female",
        age: 24,

        adultSelfDeclaration: true,
        termsAccepted: true,
        referralCode: { unexpected: "object" },
      },
    });

    expect(result.status).toBe(400);
    expect(result.data.code).toBe("INVALID_REFERRAL");
    expect(secureAdmin.persistPersistentAppAccount).not.toHaveBeenCalled();
    expect(secureAdmin.createPersistentReferralClaim).not.toHaveBeenCalled();
  });

  it("rejects an oversized referral code before persisting the new account", async () => {
    vi.mocked(secureAdmin.persistPersistentAppAccount).mockClear();
    vi.mocked(secureAdmin.createPersistentReferralClaim).mockClear();
    const identity = uniqueIdentity();
    const result = await apiJson<{ code: string }>("/api/auth/signup", {
      method: "POST",
      body: {
        email: identity.email,
        password: "LongTestPassword123!",
        username: identity.username,
        gender: "female",
        age: 24,

        adultSelfDeclaration: true,
        termsAccepted: true,
        referralCode: "A".repeat(65),
      },
    });

    expect(result.status).toBe(400);
    expect(result.data.code).toBe("INVALID_REFERRAL");
    expect(secureAdmin.persistPersistentAppAccount).not.toHaveBeenCalled();
    expect(secureAdmin.createPersistentReferralClaim).not.toHaveBeenCalled();
  });

  it("returns referral history from durable storage for persistent accounts", async () => {
    const identity = uniqueIdentity();
    const signup = await apiJson<{ user: { id: string }; token: string }>("/api/auth/signup", {
      method: "POST",
      body: {
        email: identity.email,
        password: "LongTestPassword123!",
        username: identity.username,
        gender: "female",
        age: 24,

        adultSelfDeclaration: true,
        termsAccepted: true,
      },
    });
    expect(signup.status).toBe(201);

    const snapshot = serverStore.getPersistentAccountSnapshot(signup.data.user.id)!;
    const savedAccount = makePersistedAccount(snapshot.profileData, snapshot.passwordHash!);
    const expiry = serverStore.getSessionExpiry(signup.data.token)!;
    vi.mocked(secureAdmin.findPersistentAppSession).mockResolvedValue({
      app_user_id: signup.data.user.id,
      expires_at: new Date(expiry).toISOString(),
      account: savedAccount,
    });
    const referral = {
      id: crypto.randomUUID(),
      referrerUserId: signup.data.user.id,
      referrerUsername: identity.username,
      referredUserId: crypto.randomUUID(),
      referredUsername: "ReferredMember",
      referralCode: "PERSISTED1",
      status: "pending" as const,
      rewardAmountInr: 20,
      qualifyingPaymentRef: null,
      reversedReason: null,
      createdAt: new Date().toISOString(),
      rewardedAt: null,
      reversedAt: null,
    };
    vi.mocked(secureAdmin.getPersistentReferralRecordsForUser).mockResolvedValue([referral]);

    const result = await apiJson<{
      totalReferrals: number;
      pendingReferrals: number;
      referrals: Array<{ id: string; referralCode: string }>;
    }>("/api/referrals", { token: signup.data.token });

    expect(result.status).toBe(200);
    expect(result.data.totalReferrals).toBe(1);
    expect(result.data.pendingReferrals).toBe(1);
    expect(result.data.referrals[0]).toMatchObject({
      id: referral.id,
      referralCode: "PERSISTED1",
    });
    expect(secureAdmin.getPersistentReferralRecordsForUser).toHaveBeenCalledWith(
      signup.data.user.id,
    );
  });

  it("persists a Guest session across a cold restore and converts it in place", async () => {
    const guestResponse = await handleApiRequest(
      new Request("https://girlloop.example/api/age/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          age: 16,
          name: "PersistentGuestRoundTrip",
          gender: "female",
          termsAccepted: true,
        }),
      }),
    );

    expect(guestResponse?.status).toBe(200);
    const guestPayload = (await guestResponse?.json()) as {
      user: { id: string; username: string; isGuest: boolean; ageVerified: boolean };
    };
    const cookie = guestResponse?.headers.get("set-cookie") ?? "";
    const rawToken = cookie.match(/gl_session=([^;]+)/)?.[1];
    expect(rawToken).toBeTruthy();
    const token = decodeURIComponent(rawToken!);
    const guestId = guestPayload.user.id;
    const expiry = serverStore.getSessionExpiry(token);
    const guestSnapshot = serverStore.getPersistentAccountSnapshot(guestId);

    expect(guestPayload.user).toMatchObject({ isGuest: true, ageVerified: false });
    expect(guestSnapshot).not.toBeNull();
    expect(guestSnapshot?.passwordHash).toBeNull();
    expect(guestSnapshot?.profileData).toMatchObject({
      id: guestId,
      email: "",
      isGuest: true,
      ageGroup: "teen",
      ageVerified: false,
    });
    expect(Number(expiry)).toBeGreaterThan(Date.now());
    expect(secureAdmin.persistPersistentAppSession).toHaveBeenCalledWith(
      token,
      guestId,
      expect.any(String),
    );

    const savedGuestAccount = {
      app_user_id: guestId,
      email: "",
      username: guestPayload.user.username,
      password_hash: null,
      is_guest: true,
      profile_data: guestSnapshot!.profileData,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    removeInMemoryAccount({
      id: guestId,
      email: "",
      username: guestPayload.user.username,
      token,
    });
    vi.mocked(secureAdmin.findPersistentAppSession).mockResolvedValue({
      app_user_id: guestId,
      expires_at: new Date(expiry!).toISOString(),
      account: savedGuestAccount,
    });

    const restored = await apiJson<{
      user: { id: string; isGuest: boolean; ageVerified: boolean } | null;
    }>("/api/auth/me", { token });
    expect(restored.status).toBe(200);
    expect(restored.data.user).toMatchObject({
      id: guestId,
      isGuest: true,
      ageVerified: false,
    });

    const converted = await apiJson<{
      user: {
        id: string;
        email: string;
        isGuest: boolean;
        ageGroup: string;
        ageVerified: boolean;
      };
      token: string;
    }>("/api/auth/signup", {
      method: "POST",
      token,
      body: {
        email: "persistent-guest-conversion@example.test",
        password: "LongTestPassword123!",
        username: guestPayload.user.username,
        termsAccepted: true,
      },
    });

    expect(converted.status).toBe(201);
    expect(converted.data.user).toMatchObject({
      id: guestId,
      email: "persistent-guest-conversion@example.test",
      isGuest: false,
      ageGroup: "teen",
      ageVerified: false,
    });
    expect(converted.data.token).toBe(token);
    expect(secureAdmin.persistPersistentAppAccount).toHaveBeenLastCalledWith(
      expect.objectContaining({
        passwordHash: expect.any(String),
        profileData: expect.objectContaining({
          id: guestId,
          email: "persistent-guest-conversion@example.test",
          isGuest: false,
          ageGroup: "teen",
          ageVerified: false,
        }),
      }),
    );
    expect(secureAdmin.persistPersistentAppSession).toHaveBeenLastCalledWith(
      token,
      guestId,
      expect.any(String),
    );
  });
});

[executed on device: Neeraj-PC (219657e7-5196-4486-98c9-ee60c1241523)]