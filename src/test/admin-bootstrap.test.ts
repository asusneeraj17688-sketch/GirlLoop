import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as secureAdmin from "@/server/supabase-admin";
import { handleApiRequest } from "@/server/api-router";
import { serverStore } from "@/server/store";

const BOOTSTRAP_TOKEN = "stage13-test-secret-".padEnd(48, "x");
let ownerEmail: string;

async function apiJson<T = Record<string, unknown>>(
  path: string,
  options: { method?: string; token?: string; body?: unknown; bootstrapToken?: string } = {},
): Promise<{ status: number; data: T; headers: Headers }> {
  const headers = new Headers();
  if (options.token) headers.set("authorization", `Bearer ${options.token}`);
  if (options.bootstrapToken) headers.set("x-girlloop-bootstrap-token", options.bootstrapToken);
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

describe("private initial Super Admin bootstrap", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ADMIN_BOOTSTRAP_TOKEN", BOOTSTRAP_TOKEN);
    ownerEmail = `initial-owner-${crypto.randomUUID()}@example.test`;
    vi.stubEnv("SUPER_ADMIN_EMAILS", ownerEmail);
    vi.stubEnv("ADMIN_EMAILS", "");
    vi.stubEnv("ADMIN_PASSCODE", "");

    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(true);
    vi.mocked(secureAdmin.findPersistentAppAccountByEmail).mockResolvedValue(null);
    vi.mocked(secureAdmin.persistInitialAdminBootstrap).mockResolvedValue(undefined);
    vi.mocked(secureAdmin.persistPersistentAppAccount).mockResolvedValue(undefined);
    vi.mocked(secureAdmin.persistPersistentAppSession).mockResolvedValue(undefined);
    vi.mocked(secureAdmin.findPersistentAppSession).mockResolvedValue(null);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(false);
    vi.mocked(secureAdmin.persistInitialAdminBootstrap).mockClear();
    vi.mocked(secureAdmin.findPersistentAppAccountByEmail).mockResolvedValue(null);
  });

  it("keeps public signup closed even when private bootstrap is configured", async () => {
    const result = await apiJson<{ code: string }>("/api/auth/signup", {
      method: "POST",
      body: {
        email: "ordinary-user@example.test",
        password: "LongTestPassword123!",
        age: 16,
      },
    });

    expect(result.status).toBe(503);
    expect(result.data.code).toBe("PUBLIC_LAUNCH_HOLD");
    expect(secureAdmin.persistInitialAdminBootstrap).not.toHaveBeenCalled();
  });

  it("rejects an incorrect bootstrap token before creating an account", async () => {
    const result = await apiJson<{ code: string }>("/api/admin/bootstrap", {
      method: "POST",
      bootstrapToken: "not-the-secret",
      body: {
        email: ownerEmail,
        password: "LongAdminPassword123!",
        username: "Initial Owner",
      },
    });

    expect(result.status).toBe(403);
    expect(result.data.code).toBe("ADMIN_BOOTSTRAP_FORBIDDEN");
    expect(secureAdmin.persistInitialAdminBootstrap).not.toHaveBeenCalled();
  });

  it("requires the initial email to be in the Super Admin allowlist", async () => {
    const result = await apiJson<{ code: string }>("/api/admin/bootstrap", {
      method: "POST",
      bootstrapToken: BOOTSTRAP_TOKEN,
      body: {
        email: "not-allowlisted@example.test",
        password: "LongAdminPassword123!",
        username: "Initial Owner",
      },
    });

    expect(result.status).toBe(403);
    expect(result.data.code).toBe("ADMIN_NOT_ALLOWLISTED");
    expect(secureAdmin.persistInitialAdminBootstrap).not.toHaveBeenCalled();
  });

  it("creates one persisted Super Admin without self-declaring an age", async () => {
    const result = await apiJson<{
      user: {
        email: string;
        role: string;
        ageGroup: string;
        ageVerified: boolean;
        ageYears: number | null;
        gender: string;
      };
      token: string;
      bootstrapComplete: boolean;
    }>("/api/admin/bootstrap", {
      method: "POST",
      bootstrapToken: BOOTSTRAP_TOKEN,
      body: {
        email: ownerEmail,
        password: "LongAdminPassword123!",
        username: "Initial Owner",
      },
    });

    expect(result.status).toBe(201);
    expect(result.data.bootstrapComplete).toBe(true);
    expect(result.data.user).toMatchObject({
      email: ownerEmail,
      role: "super_admin",
      ageGroup: "teen",
      ageVerified: false,
      ageYears: null,
      gender: "not_applicable",
    });
    expect(result.data.token).toBeTruthy();
    expect(result.headers.get("set-cookie")).toContain("HttpOnly");
    expect(secureAdmin.persistInitialAdminBootstrap).toHaveBeenCalledWith(
      expect.objectContaining({
        passwordHash: expect.any(String),
        token: result.data.token,
        profileData: expect.objectContaining({
          email: ownerEmail,
          role: "super_admin",
          ageGroup: "teen",
          ageVerified: false,
          isGuest: false,
        }),
        expiresAt: expect.any(String),
      }),
    );
  });

  it("rejects admin APIs for an ordinary account during the launch hold", async () => {
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(false);
    const account = serverStore.signup({
      email: "ordinary-api-user@example.test",
      password: "LongTestPassword123!",
      username: "OrdinaryUser",
      gender: "female",
    });

    const result = await apiJson<{ code: string }>("/api/admin/overview", {
      token: account.token,
    });

    expect(result.status).toBe(403);
    expect(result.data.code).toBe("ADMIN_ONLY");
  });

  it("exposes the restored session identity only to administrators during the launch hold", async () => {
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(false);
    const ordinary = serverStore.signup({
      email: "me-endpoint-ordinary@example.test",
      password: "LongTestPassword123!",
      username: "OrdinaryMe",
      gender: "female",
    });
    const hidden = await apiJson<{ user: unknown }>("/api/auth/me", { token: ordinary.token });
    expect(hidden.status).toBe(200);
    expect(hidden.data.user).toBeNull();

    const admin = serverStore.signup({
      email: ownerEmail,
      password: "LongAdminPassword123!",
      username: "AdminMe",
      gender: "female",
    });
    const visible = await apiJson<{ user: { role: string } }>("/api/auth/me", {
      token: admin.token,
    });
    expect(visible.status).toBe(200);
    expect(visible.data.user.role).toBe("super_admin");
  });

  it("allows an allowlisted Super Admin to sign in during the launch hold", async () => {
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(false);
    const account = serverStore.signup({
      email: ownerEmail,
      password: "LongAdminPassword123!",
      username: "Initial Owner",
      gender: "female",
    });

    const result = await apiJson<{ user: { role: string } }>("/api/auth/login", {
      method: "POST",
      body: { email: ownerEmail, password: "LongAdminPassword123!" },
    });

    expect(account.user.role).toBe("super_admin");
    expect(result.status).toBe(200);
    expect(result.data.user.role).toBe("super_admin");
  });

  it("keeps the Super Admin operations identity out of member-facing discovery after launch hold is lifted", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(false);
    const admin = serverStore.signup({
      email: ownerEmail,
      password: "LongAdminPassword123!",
      username: "OperationsOwner",
      gender: "female",
    });

    expect(admin.user.role).toBe("super_admin");
    const result = await apiJson<{ code: string }>("/api/discovery", {
      token: admin.token,
    });

    expect(result.status).toBe(403);
    expect(result.data.code).toBe("OPERATIONS_ACCOUNT_ONLY");
  });

  it("never returns operations accounts in either member discovery feed", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(false);
    const admin = serverStore.signup({
      email: ownerEmail,
      password: "LongAdminPassword123!",
      username: "HiddenOperations",
      gender: "female",
    });
    const member = serverStore.signup({
      email: "directory-member@example.test",
      password: "LongMemberPassword123!",
      username: "DirectoryMember",
      gender: "female",
    });

    expect(admin.user.role).toBe("super_admin");
    const general = await apiJson<{ users: Array<{ username: string }> }>("/api/discovery", {
      token: member.token,
    });
    expect(general.status).toBe(200);
    expect(general.data.users.some((user) => user.username === "HiddenOperations")).toBe(false);
  });

  it("excludes operations-account connections from public presence counts", () => {
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(false);
    const admin = serverStore.signup({
      email: ownerEmail,
      password: "LongAdminPassword123!",
      username: "PresenceOperations",
      gender: "female",
    });
    const before = serverStore.getPresenceSnapshot();
    const disconnect = serverStore.registerPresence(
      `user:${admin.user.id}`,
      "operations-presence-connection",
    );

    const after = serverStore.getPresenceSnapshot();
    expect(after.activeUsers).toBe(before.activeUsers);
    expect(after.activeLast5Min).toBe(before.activeLast5Min);
    disconnect();
  });

  it("does not let an authenticated user remove another visitor's anonymous presence", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(false);
    const member = serverStore.signup({
      email: "presence-owner@example.test",
      password: "LongMemberPassword123!",
      username: "PresenceMember",
      gender: "female",
    });
    const disconnect = serverStore.registerPresence("anon:other-visitor", "other-visitor-conn");
    const before = serverStore.getRealActiveUsersCount();

    const result = await apiJson("/api/presence/leave", {
      method: "POST",
      token: member.token,
      body: { clientId: "other-visitor", connectionId: "other-visitor-conn" },
    });

    expect(result.status).toBe(200);
    expect(serverStore.getRealActiveUsersCount()).toBe(before);
    disconnect();
  });

  it("allows an allowlisted staging test account to sign up during the launch hold", async () => {
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(false);
    vi.stubEnv("RENDER_SERVICE_ID", "srv-dca1vh6k1f9s738gec9g");
    vi.stubEnv("STAGING_LOGIN_ENABLED", "true");
    vi.stubEnv("STAGING_TEST_SIGNUP_ENABLED", "true");
    const email = `staging-test-${crypto.randomUUID()}@example.test`;
    vi.stubEnv("STAGING_LOGIN_EMAILS", email);
    vi.mocked(secureAdmin.assertAccountNotBanned).mockResolvedValue(undefined);

    const result = await apiJson<{
      user: { email: string; role: string };
      token: string;
    }>("/api/auth/signup", {
      method: "POST",
      body: {
        email,
        password: "LongMemberPassword123!",
        username: "StagingMember",
        gender: "female",
        age: 16,
        termsAccepted: true,
      },
    });

    expect(result.status).toBe(201);
    expect(result.data.user).toMatchObject({ email, role: "user" });
    expect(result.data.token).toBeTruthy();
    expect(result.headers.get("set-cookie")).toContain("HttpOnly");
  });

  it("does not allow the staging login exception on a different Render service", async () => {
    vi.stubEnv("RENDER_SERVICE_ID", "srv-production-placeholder");
    vi.stubEnv("STAGING_LOGIN_ENABLED", "true");
    const email = `not-production-enabled-${crypto.randomUUID()}@example.test`;
    vi.stubEnv("STAGING_LOGIN_EMAILS", email);
    const account = serverStore.signup({
      email,
      password: "LongMemberPassword123!",
      username: "WrongRenderService",
      gender: "female",
    });

    const result = await apiJson<{ code: string }>("/api/auth/login", {
      method: "POST",
      body: { email, password: "LongMemberPassword123!" },
    });

    expect(account.user.role).toBe("user");
    expect(result.status).toBe(503);
    expect(result.data.code).toBe("PUBLIC_LAUNCH_HOLD");
  });

  it("keeps staging sign-up closed for emails outside the staging allowlist", async () => {
    vi.stubEnv("STAGING_LOGIN_ENABLED", "true");
    vi.stubEnv("STAGING_TEST_SIGNUP_ENABLED", "true");
    vi.stubEnv("STAGING_LOGIN_EMAILS", "approved-staging@example.test");

    const result = await apiJson<{ code: string }>("/api/auth/signup", {
      method: "POST",
      body: {
        email: "not-approved@example.test",
        password: "LongMemberPassword123!",
        username: "NotApproved",
        gender: "female",
        age: 16,
      },
    });

    expect(result.status).toBe(503);
    expect(result.data.code).toBe("PUBLIC_LAUNCH_HOLD");
  });

  it("allows an allowlisted staging member to sign in during the launch hold", async () => {
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(false);
    vi.stubEnv("RENDER_SERVICE_ID", "srv-dca1vh6k1f9s738gec9g");
    vi.stubEnv("STAGING_LOGIN_ENABLED", "true");
    const email = `staging-login-${crypto.randomUUID()}@example.test`;
    vi.stubEnv("STAGING_LOGIN_EMAILS", email);
    const account = serverStore.signup({
      email,
      password: "LongMemberPassword123!",
      username: "StagingLogin",
      gender: "female",
    });

    const result = await apiJson<{ user: { email: string; role: string } }>("/api/auth/login", {
      method: "POST",
      body: { email, password: "LongMemberPassword123!" },
    });

    expect(account.user.role).toBe("user");
    expect(result.status).toBe(200);
    expect(result.data.user).toMatchObject({ email, role: "user" });
  });

  it("does not let an allowlisted regular account sign in during the launch hold", async () => {
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(false);
    const email = "old-regular-account@example.test";
    const account = serverStore.signup({
      email,
      password: "LongRegularPassword123!",
      username: "RegularAccount",
      gender: "female",
    });
    vi.stubEnv("ADMIN_EMAILS", email);

    const result = await apiJson<{ code: string }>("/api/auth/login", {
      method: "POST",
      body: { email, password: "LongRegularPassword123!" },
    });

    expect(account.user.role).toBe("user");
    expect(result.status).toBe(403);
    expect(result.data.code).toBe("ADMIN_LOGIN_ONLY");
  });
});
