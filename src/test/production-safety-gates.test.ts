import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { checkPersistentAuthStorage, isPersistentAuthConfigured } from "@/server/supabase-admin";

import { handleApiRequest } from "@/server/api-router";
import { serverStore } from "@/server/store";

describe("production safety gates", () => {
  beforeEach(() => {
    vi.mocked(isPersistentAuthConfigured).mockReturnValue(false);
    vi.mocked(checkPersistentAuthStorage).mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("keeps the liveness endpoint independent of database readiness", async () => {
    const response = await handleApiRequest(new Request("https://girlloop.example/api/health"));

    expect(response?.status).toBe(200);
    await expect(response?.json()).resolves.toEqual({ ok: true, status: "alive" });
  });

  it("fails readiness when persistent storage is not configured", async () => {
    vi.mocked(isPersistentAuthConfigured).mockReturnValue(false);

    const response = await handleApiRequest(new Request("https://girlloop.example/api/ready"));

    expect(response?.status).toBe(503);
    await expect(response?.json()).resolves.toEqual({
      ready: false,
      blockers: ["PERSISTENT_AUTH_NOT_CONFIGURED"],
    });
    expect(checkPersistentAuthStorage).not.toHaveBeenCalled();
  });

  it("reports readiness only when persistent account storage responds", async () => {
    vi.mocked(isPersistentAuthConfigured).mockReturnValue(true);
    vi.mocked(checkPersistentAuthStorage).mockResolvedValue(undefined);

    const response = await handleApiRequest(new Request("https://girlloop.example/api/ready"));

    expect(response?.status).toBe(200);
    await expect(response?.json()).resolves.toEqual({ ready: true, blockers: [] });
    expect(checkPersistentAuthStorage).toHaveBeenCalledOnce();
  });

  it("fails readiness when persistent account storage is unavailable", async () => {
    vi.mocked(isPersistentAuthConfigured).mockReturnValue(true);
    vi.mocked(checkPersistentAuthStorage).mockRejectedValue(new Error("database unavailable"));

    const response = await handleApiRequest(new Request("https://girlloop.example/api/ready"));

    expect(response?.status).toBe(503);
    await expect(response?.json()).resolves.toEqual({
      ready: false,
      blockers: ["DATABASE_SCHEMA_NOT_READY"],
    });
  });

  it.each([
    "/api/random-chat/active",
    "/api/random-chat/join",
    "/api/random-chat/next",
    "/api/random-audio/availability",
    "/api/random-audio/join",
    "/api/random-video/availability",
    "/api/random-video/join",
  ])("rejects stranger connection endpoint %s", async (path) => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("RANDOM_CHAT_PERSISTENCE_ENABLED", "true");
    const response = await handleApiRequest(
      new Request(`https://girlloop.example${path}`, { method: "POST" }),
    );

    expect(response?.status).toBe(410);
    await expect(response?.json()).resolves.toMatchObject({
      code: "SAFE_MODE_DISABLED",
    });
  });

  it("rejects stranger entry points for anonymous, guest, authenticated, and Premium access", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const guest = serverStore.verifyAge({
      age: 24,
      name: "RouteGuest",
      gender: "female",
      adultSelfDeclaration: true,
    });
    const member = serverStore.signup({
      email: "route_member@example.com",
      password: "password123",
      username: "RouteMember",
      gender: "male",
      age: 24,

      adultSelfDeclaration: true,
    });
    const adminAuth = serverStore.signup({
      email: "route_admin@example.com",
      password: "password123",
      username: "RouteAdmin",
      gender: "female",
      age: 30,

      adultSelfDeclaration: true,
    });
    const premium = serverStore.signup({
      email: "route_premium@example.com",
      password: "password123",
      username: "RoutePremium",
      gender: "female",
      age: 27,

      adultSelfDeclaration: true,
    });
    const admin = serverStore.requireUser(adminAuth.token);
    const storedAdmin = serverStore.users.get(admin.id);
    if (!storedAdmin) throw new Error("Test administrator account missing");
    storedAdmin.role = "admin";
    serverStore.adminManageUserPremium(admin, premium.user.id, { action: "activate" });

    const tokens = [null, guest.token, member.token, premium.token];
    const routes = [
      ["GET", "/api/random-chat/active"],
      ["POST", "/api/random-chat/join"],
      ["POST", "/api/random-chat/next"],
      ["GET", "/api/random-audio/availability"],
      ["POST", "/api/random-audio/join"],
      ["GET", "/api/random-video/availability"],
      ["POST", "/api/random-video/join"],
    ] as const;
    for (const token of tokens) {
      for (const [method, path] of routes) {
        const response = await handleApiRequest(
          new Request(`https://girlloop.example${path}`, {
            method,
            ...(token ? { headers: { authorization: `Bearer ${token}` } } : {}),
          }),
        );
        expect(response?.status).toBe(410);
        await expect(response?.json()).resolves.toMatchObject({ code: "SAFE_MODE_DISABLED" });
      }
    }
  });

  it("keeps the existing realtime transport authenticated SSE, not a WebSocket matching path", async () => {
    const member = serverStore.signup({
      email: "sse_member@example.com",
      password: "password123",
      username: "SseMember",
      gender: "female",
      age: 24,

      adultSelfDeclaration: true,
    });
    const response = await handleApiRequest(
      new Request("https://girlloop.example/api/realtime/stream", {
        headers: { authorization: `Bearer ${member.token}` },
      }),
    );
    expect(response?.status).toBe(200);
    expect(response?.headers.get("content-type")).toContain("text/event-stream");
    await response?.body?.cancel();
  });

  it.each([
    "/api/payments/webhook",
    "/api/wallet/topup/order",
    "/api/wallet/topup/test-confirm",
    "/api/wallet/topup/upi",
  ])("rejects removed checkout endpoint %s", async (path) => {
    const response = await handleApiRequest(
      new Request(`https://girlloop.example${path}`, { method: "POST" }),
    );

    expect(response?.status).toBe(410);
    await expect(response?.json()).resolves.toMatchObject({
      code: "PAYMENT_GATEWAY_REMOVED",
    });
  });

  it.each([
    "/api/premium/pay-wallet",
    "/api/admin/wallet/transactions/tx_1/review",
    "/api/admin/wallet/transactions/tx_1/refund",
    "/api/admin/users/user_1/premium",
  ])("keeps unfinished paid feature mutation disabled: %s", async (path) => {
    const account = serverStore.signup({
      email: `paid_gate_${path.replace(/[^a-z0-9]/gi, "_")}@example.com`,
      password: "TestPassword123!",
      username: "PaidGate",
      gender: "female",
      age: 24,

      adultSelfDeclaration: true,
    });

    const response = await handleApiRequest(
      new Request(`https://girlloop.example${path}`, {
        method: "POST",
        headers: { authorization: `Bearer ${account.token}` },
      }),
    );

    expect(response?.status).toBe(503);
    await expect(response?.json()).resolves.toMatchObject({
      code: "PAYMENTS_NOT_READY",
    });
  });

  it("holds public account APIs in production until age assurance and safety reviews exist", async () => {
    vi.stubEnv("NODE_ENV", "production");
    try {
      const response = await handleApiRequest(
        new Request("https://girlloop.example/api/auth/signup", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            email: "new@example.com",
            password: "ValidPassword123!",
            age: 24,

            adultSelfDeclaration: true,
          }),
        }),
      );

      expect(response?.status).toBe(503);
      await expect(response?.json()).resolves.toMatchObject({
        code: "PUBLIC_LAUNCH_HOLD",
        blockers: [
          "AGE_ASSURANCE_PROVIDER_NOT_INTEGRATED",
          "TEEN_SAFETY_REVIEW_NOT_SIGNED_OFF",
          "PRIVACY_AND_JURISDICTION_REVIEW_NOT_SIGNED_OFF",
        ],
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it.each([
    ["GET", "/api/friends"],
    ["POST", "/api/friends/request"],
    ["POST", "/api/friends/respond"],
    ["POST", "/api/friends/block"],
    ["POST", "/api/friends/unblock"],
    ["GET", "/api/realtime/stream"],
    ["GET", "/api/messages/00000000-0000-4000-8000-000000000001"],
    ["POST", "/api/messages/00000000-0000-4000-8000-000000000001"],
  ])(
    "passes %s %s through the launch hold but still requires authentication",
    async (method, path) => {
      vi.stubEnv("NODE_ENV", "production");
      try {
        const response = await handleApiRequest(
          new Request(`https://girlloop.example${path}`, { method }),
        );

        expect(response?.status).toBe(401);
        await expect(response?.json()).resolves.toMatchObject({
          code: "UNAUTHORIZED",
        });
      } finally {
        vi.unstubAllEnvs();
      }
    },
  );

  it("keeps age declaration closed to anonymous requests during production launch hold", async () => {
    vi.stubEnv("NODE_ENV", "production");
    try {
      const response = await handleApiRequest(
        new Request("https://girlloop.example/api/age/verify", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            age: 22,
            name: "LaunchHoldGuest",
            gender: "female",
            adultSelfDeclaration: true,
          }),
        }),
      );
      expect(response?.status).toBe(503);
      await expect(response?.json()).resolves.toMatchObject({
        code: "PUBLIC_LAUNCH_HOLD",
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it.each(["/api/messages", "/api/groups", "/api/groups/group_1/join", "/api/notifications/read"])(
    "keeps public social mutation closed during the production launch hold: %s",
    async (path) => {
      vi.stubEnv("NODE_ENV", "production");
      try {
        const response = await handleApiRequest(
          new Request(`https://girlloop.example${path}`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({}),
          }),
        );

        expect(response?.status).toBe(503);
        await expect(response?.json()).resolves.toMatchObject({
          code: "PUBLIC_LAUNCH_HOLD",
          blockers: [
            "AGE_ASSURANCE_PROVIDER_NOT_INTEGRATED",
            "TEEN_SAFETY_REVIEW_NOT_SIGNED_OFF",
            "PRIVACY_AND_JURISDICTION_REVIEW_NOT_SIGNED_OFF",
          ],
        });
      } finally {
        vi.unstubAllEnvs();
      }
    },
  );

  it("allows account session revocation while the public production launch is held", async () => {
    vi.stubEnv("NODE_ENV", "production");
    try {
      const response = await handleApiRequest(
        new Request("https://girlloop.example/api/auth/logout-all", { method: "POST" }),
      );

      expect(response?.status).toBe(401);
      await expect(response?.json()).resolves.toMatchObject({
        code: "UNAUTHORIZED",
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("reports operational readiness separately from public launch eligibility in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.mocked(isPersistentAuthConfigured).mockReturnValue(true);
    vi.mocked(checkPersistentAuthStorage).mockResolvedValue(undefined);
    try {
      const response = await handleApiRequest(new Request("https://girlloop.example/api/ready"));

      expect(response?.status).toBe(200);
      await expect(response?.json()).resolves.toEqual({
        ready: true,
        blockers: [],
        launchEligible: false,
        launchBlockers: [
          "AGE_ASSURANCE_PROVIDER_NOT_INTEGRATED",
          "TEEN_SAFETY_REVIEW_NOT_SIGNED_OFF",
          "PRIVACY_AND_JURISDICTION_REVIEW_NOT_SIGNED_OFF",
        ],
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("rejects API JSON bodies above the 128 KiB limit", async () => {
    const oversized = JSON.stringify({ name: "x".repeat(132 * 1024) });
    const response = await handleApiRequest(
      new Request("https://girlloop.example/api/age/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: oversized,
      }),
    );

    expect(response?.status).toBe(413);
    await expect(response?.json()).resolves.toMatchObject({
      code: "REQUEST_BODY_TOO_LARGE",
    });
  });

  it("blocks arbitrary first-user admin bootstrap when no allowlist or passcode is configured", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("ADMIN_EMAILS", "");
    vi.stubEnv("SUPER_ADMIN_EMAILS", "");
    vi.stubEnv("ADMIN_PASSCODE", "");
    try {
      const account = serverStore.signup({
        email: "unlisted_admin_bootstrap@example.com",
        password: "TestPassword123!",
        username: "UnlistedBootstrap",
        gender: "female",
        age: 24,

        adultSelfDeclaration: true,
      });

      const response = await handleApiRequest(
        new Request("https://girlloop.example/api/admin/claim", {
          method: "POST",
          headers: { authorization: `Bearer ${account.token}` },
        }),
      );

      expect(response?.status).toBe(403);
      await expect(response?.json()).resolves.toMatchObject({
        code: "ADMIN_NOT_ALLOWLISTED",
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("allows only the configured admin email to bootstrap a normal admin role", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("ADMIN_EMAILS", "allowlisted_admin@example.com");
    vi.stubEnv("SUPER_ADMIN_EMAILS", "");
    vi.stubEnv("ADMIN_PASSCODE", "");
    try {
      const account = serverStore.signup({
        email: "allowlisted_admin@example.com",
        password: "TestPassword123!",
        username: "AllowlistedAdmin",
        gender: "female",
        age: 24,

        adultSelfDeclaration: true,
      });

      const response = await handleApiRequest(
        new Request("https://girlloop.example/api/admin/claim", {
          method: "POST",
          headers: { authorization: `Bearer ${account.token}` },
        }),
      );

      expect(response?.status).toBe(200);
      await expect(response?.json()).resolves.toMatchObject({
        user: { role: "admin" },
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("requires administrator authorization for a manual wallet adjustment", async () => {
    const account = serverStore.signup({
      email: "regular_wallet_user@example.com",
      password: "TestPassword123!",
      username: "RegularWalletUser",
      gender: "female",
      age: 24,

      adultSelfDeclaration: true,
    });

    const response = await handleApiRequest(
      new Request("https://girlloop.example/api/admin/wallet/adjust", {
        method: "POST",
        headers: { authorization: `Bearer ${account.token}` },
        body: JSON.stringify({
          userId: account.user.id,
          kind: "credit",
          amountInr: 10,
          reason: "Test request",
        }),
      }),
    );

    expect(response?.status).toBe(403);
  });
});
