import { afterEach, describe, expect, it, vi } from "vitest";
import serverEntry from "@/server";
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
  if (!res) throw new Error(`No API response for ${path}`);
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

describe("GirlLoop Final Functional Upgrade, Super Admin RBAC, Legal Pages & Dynamic Sitemap", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("enforces Super Admin hierarchical RBAC, sensitive re-auth, and last-super-admin protection", async () => {
    const ownerSignup = serverStore.signup({
      email: "sa_owner@example.com",
      password: "OwnerPassword123!",
      username: "SuperOwner",
      gender: "female",
      age: 28,

      adultSelfDeclaration: true,
    });

    // Only the configured Super Admin email may bootstrap the Super Admin role.
    vi.stubEnv("SUPER_ADMIN_EMAILS", "sa_owner@example.com");
    const claimRes = await apiJson<{ user: { role: string } }>("/api/admin/claim", {
      method: "POST",
      token: ownerSignup.token,
      body: {},
    });
    expect(claimRes.status).toBe(200);
    expect(claimRes.data.user.role).toBe("super_admin");

    const modSignup = serverStore.signup({
      email: "mod_staff@example.com",
      password: "ModPassword123!",
      username: "ModElena",
      gender: "female",
      age: 25,

      adultSelfDeclaration: true,
    });

    // Role change without confirmSecret must be rejected (403)
    const missingSecretRole = await apiJson("/api/admin/roles/" + modSignup.user.id, {
      method: "PATCH",
      token: ownerSignup.token,
      body: { role: "moderator" },
    });
    expect(missingSecretRole.status).toBe(403);

    // Role change with wrong secret must be rejected (403)
    const wrongSecretRole = await apiJson("/api/admin/roles/" + modSignup.user.id, {
      method: "PATCH",
      token: ownerSignup.token,
      body: { role: "moderator", confirmSecret: "wrong_password" },
    });
    expect(wrongSecretRole.status).toBe(403);

    // Role change with valid password succeeds
    const validRoleRes = await apiJson<{ user: { role: string } }>(
      "/api/admin/roles/" + modSignup.user.id,
      {
        method: "PATCH",
        token: ownerSignup.token,
        body: { role: "moderator", confirmSecret: "OwnerPassword123!" },
      },
    );
    expect(validRoleRes.status).toBe(200);
    expect(validRoleRes.data.user.role).toBe("moderator");

    // Cannot demote the last active Super Admin
    const demoteLastSa = await apiJson<{ code?: string }>(
      "/api/admin/roles/" + ownerSignup.user.id,
      {
        method: "PATCH",
        token: ownerSignup.token,
        body: { role: "admin", confirmSecret: "OwnerPassword123!" },
      },
    );
    expect(demoteLastSa.status).toBe(400);
    expect(demoteLastSa.data.code).toBe("LAST_SUPER_ADMIN");

    // Moderator can inspect overview, but cannot edit financial drafts or assign roles
    const modOverview = await apiJson<{ viewerRole: string }>("/api/admin/overview", {
      token: modSignup.token,
    });
    expect(modOverview.status).toBe(200);
    expect(modOverview.data.viewerRole).toBe("moderator");

    const modBankEdit = await apiJson("/api/admin/website-settings/payments_bank", {
      method: "PATCH",
      token: modSignup.token,
      body: { patch: { upiId: "hacked@upi" }, confirmSecret: "ModPassword123!" },
    });
    expect(modBankEdit.status).toBe(403);
    expect(modBankEdit.data["code"]).toBe("ADMIN_ONLY");

    const modRoleEdit = await apiJson("/api/admin/roles/" + ownerSignup.user.id, {
      method: "PATCH",
      token: modSignup.token,
      body: { role: "user", confirmSecret: "ModPassword123!" },
    });
    expect(modRoleEdit.status).toBe(403);

    // Moderator CAN suspend a regular user and require reason for ban
    const regularUser = serverStore.signup({
      email: "regular_rachel@example.com",
      password: "password123",
      username: "Rachel",
      gender: "female",
      age: 24,

      adultSelfDeclaration: true,
    });
    const banNoReason = await apiJson("/api/admin/users/" + regularUser.user.id, {
      method: "PATCH",
      token: modSignup.token,
      body: { accountStatus: "banned" },
    });
    expect(banNoReason.status).toBe(400);

    const suspendOk = await apiJson<{ user: { accountStatus: string; chatRestricted: boolean } }>(
      "/api/admin/users/" + regularUser.user.id,
      {
        method: "PATCH",
        token: modSignup.token,
        body: {
          accountStatus: "suspended",
          suspendedHours: 12,
          chatRestricted: true,
          moderationReason: "Spam warning",
        },
      },
    );
    expect(suspendOk.status).toBe(200);
    expect(suspendOk.data.user.accountStatus).toBe("suspended");
    expect(suspendOk.data.user.chatRestricted).toBe(true);
  });

  it("respects voluntary profileIdentity opt-in/out privacy, notification DM preview privacy, and strict friend-only calling", async () => {
    const aliceSignup = serverStore.signup({
      email: "id_alice@example.com",
      password: "password123",
      username: "IdAlice",
      gender: "female",
      age: 25,

      adultSelfDeclaration: true,
    });
    const bobSignup = serverStore.signup({
      email: "id_bob@example.com",
      password: "password123",
      username: "IdBob",
      gender: "male",
      age: 26,

      adultSelfDeclaration: true,
    });
    const strangerAdult = serverStore.signup({
      email: "id_stranger@example.com",
      password: "password123",
      username: "StrangerSam",
      gender: "male",
      age: 27,

      adultSelfDeclaration: true,
    });

    // Alice sets voluntary identity to non_binary with showIdentityOnProfile: false (private)
    await apiJson("/api/profile", {
      method: "PATCH",
      token: aliceSignup.token,
      body: {
        profileIdentity: "non_binary",
        showIdentityOnProfile: false,
        interests: ["Coding", "Music"],
      },
    });

    // Bob discovers/views friends -> first send friend request & accept
    const reqRes = await apiJson<{ request: { id: string } }>("/api/friends/request", {
      method: "POST",
      token: bobSignup.token,
      body: { target: "IdAlice" },
    });
    await apiJson("/api/friends/respond", {
      method: "POST",
      token: aliceSignup.token,
      body: { friendshipId: reqRes.data.request.id, action: "accept" },
    });

    // While showIdentityOnProfile is false, Bob must NOT see Alice's profileIdentity
    const bobFriendsBefore = await apiJson<{
      friends: Array<{
        username: string;
        profileIdentity?: string | null;
        showIdentityOnProfile?: boolean;
      }>;
    }>("/api/friends", { token: bobSignup.token });
    const aliceInBobBefore = bobFriendsBefore.data.friends.find((f) => f.username === "IdAlice");
    expect(aliceInBobBefore?.showIdentityOnProfile).toBe(false);
    expect(aliceInBobBefore?.profileIdentity).toBeFalsy();

    // Alice opts IN to showIdentityOnProfile: true
    await apiJson("/api/profile", {
      method: "PATCH",
      token: aliceSignup.token,
      body: { showIdentityOnProfile: true },
    });
    const bobFriendsAfter = await apiJson<{
      friends: Array<{
        username: string;
        profileIdentity?: string | null;
        showIdentityOnProfile?: boolean;
      }>;
    }>("/api/friends", { token: bobSignup.token });
    const aliceInBobAfter = bobFriendsAfter.data.friends.find((f) => f.username === "IdAlice");
    expect(aliceInBobAfter?.showIdentityOnProfile).toBe(true);
    expect(aliceInBobAfter?.profileIdentity).toBe("non_binary");

    // Non-friend calling must be rejected
    const strangerCall = await apiJson("/api/calls/start", {
      method: "POST",
      token: strangerAdult.token,
      body: { calleeId: aliceSignup.user.id, callType: "audio" },
    });
    expect(strangerCall.status).toBe(403);

    // Accepted friend calling succeeds
    const friendCall = await apiJson<{ call: { id: string } }>("/api/calls/start", {
      method: "POST",
      token: bobSignup.token,
      body: { calleeId: aliceSignup.user.id, callType: "audio" },
    });
    expect(friendCall.status).toBe(201);
    await apiJson(`/api/calls/${friendCall.data.call.id}/end`, {
      method: "POST",
      token: bobSignup.token,
      body: { reason: "test_cleanup" },
    });

    // Direct message notifications hide message body by default (showMessagePreview: false)
    const dmRes1 = await apiJson("/api/messages/" + bobSignup.user.id, {
      method: "POST",
      token: aliceSignup.token,
      body: { body: "Top secret message text" },
    });
    expect(dmRes1.status).toBe(201);

    const bobNotifs1 = await apiJson<{ notifications: Array<{ type: string; body: string }> }>(
      "/api/notifications",
      { token: bobSignup.token },
    );
    const dmNotif1 = bobNotifs1.data.notifications.find((n) => n.type === "direct_message");
    expect(dmNotif1).toBeDefined();
    expect(dmNotif1?.body).not.toContain("Top secret message text");

    // When Bob opts in to showMessagePreview: true, preview appears
    await apiJson("/api/settings/notifications", {
      method: "PATCH",
      token: bobSignup.token,
      body: { showMessagePreview: true },
    });
    await apiJson("/api/messages/" + bobSignup.user.id, {
      method: "POST",
      token: aliceSignup.token,
      body: { body: "Visible preview message" },
    });
    const bobNotifs2 = await apiJson<{ notifications: Array<{ type: string; body: string }> }>(
      "/api/notifications",
      { token: bobSignup.token },
    );
    expect(bobNotifs2.data.notifications[0]?.body).toContain("Visible preview message");
  });

  it("supports interest discovery, blocks stranger connections and paid wallet actions, and preserves referral attribution & settings rollback", async () => {
    const adminUser = Array.from(serverStore.users.values()).find((u) => u.role === "super_admin")!;
    const adminLogin = await apiJson<{ token: string }>("/api/auth/login", {
      method: "POST",
      body: { email: "sa_owner@example.com", password: "OwnerPassword123!" },
    });
    const adminToken = adminLogin.data.token;

    const seeker = serverStore.signup({
      email: "disc_seeker@example.com",
      password: "password123",
      username: "DiscSeeker",
      gender: "female",
      age: 24,

      adultSelfDeclaration: true,
      interests: ["Coding", "Gaming", "Music"],
    });
    const coderPeer = serverStore.signup({
      email: "disc_coder@example.com",
      password: "password123",
      username: "DiscCoder",
      gender: "male",
      age: 27,

      adultSelfDeclaration: true,
      interests: ["Coding", "Gaming"],
    });
    const teenPeer = serverStore.signup({
      email: "disc_teen@example.com",
      password: "password123",
      username: "DiscTeen",
      gender: "female",
      age: 16,
      interests: ["Coding", "Gaming"],
    });

    // Non-premium blocked from /api/discover/interests
    const freeDiscover = await apiJson("/api/discover/interests", { token: seeker.token });
    expect(freeDiscover.status).toBe(403);

    // Activate Premium for seeker -> ranked shared interests, teen strictly excluded
    serverStore.adminManageUserPremium(adminUser, seeker.user.id, { action: "activate" });
    const premDiscover = await apiJson<{
      users: Array<{ username: string; sharedInterests: string[] }>;
    }>("/api/discover/interests?interests=Coding,Gaming", { token: seeker.token });
    expect(premDiscover.status).toBe(200);
    expect(premDiscover.data.users.some((u) => u.username === coderPeer.user.username)).toBe(true);
    expect(premDiscover.data.users.some((u) => u.username === teenPeer.user.username)).toBe(false);

    // Production stranger connection routes stay disabled even when local development
    // can exercise the synthetic provider-verified text matching engine.
    const priorNodeEnv = process.env["NODE_ENV"];
    vi.stubEnv("NODE_ENV", "production");
    const randomChatBlocked = await apiJson<{ code: string }>("/api/random-chat/next", {
      method: "POST",
      token: seeker.token,
      body: { countSkip: true },
    });
    expect(randomChatBlocked.status).toBe(410);
    expect(randomChatBlocked.data.code).toBe("SAFE_MODE_DISABLED");

    const randomVideoBlocked = await apiJson<{ code: string }>("/api/random-video/join", {
      method: "POST",
      token: seeker.token,
      body: {},
    });
    expect(randomVideoBlocked.status).toBe(410);
    expect(randomVideoBlocked.data.code).toBe("SAFE_MODE_DISABLED");
    if (priorNodeEnv === undefined) {
      delete process.env["NODE_ENV"];
    } else {
      vi.stubEnv("NODE_ENV", priorNodeEnv);
    }

    // Referral attribution can be created, but rewards cannot be paid while the ledger is paused.
    const referrer = serverStore.signup({
      email: "ref_link_host@example.com",
      password: "password123",
      username: "RefHost",
      gender: "female",
      age: 25,

      adultSelfDeclaration: true,
    });
    const referred = await apiJson<{ token: string; user: { id: string } }>("/api/auth/signup", {
      method: "POST",
      body: {
        email: "ref_link_guest@example.com",
        password: "password123",
        name: "RefJoiner",
        gender: "female",
        age: 24,

        adultSelfDeclaration: true,
        termsAccepted: true,
        referralCode: referrer.user.referralCode,
      },
    });
    expect(referred.status).toBe(201);

    const beforePayRef = await apiJson<{ totalEarnedInr: number }>("/api/referrals", {
      token: referrer.token,
    });
    expect(beforePayRef.data.totalEarnedInr).toBe(0);

    const topupPaused = await apiJson<{ code: string }>("/api/wallet/topup/order", {
      method: "POST",
      token: referred.data.token,
      body: { amountInr: 200 },
    });
    expect(topupPaused.status).toBe(410);
    expect(topupPaused.data.code).toBe("PAYMENT_GATEWAY_REMOVED");

    const premiumPaused = await apiJson<{ code: string }>("/api/premium/pay-wallet", {
      method: "POST",
      token: referred.data.token,
      body: { idempotencyKey: "ref_unlock_prem" },
    });
    expect(premiumPaused.status).toBe(503);
    expect(premiumPaused.data.code).toBe("PAYMENTS_NOT_READY");

    // Admins can save UPI draft settings, but all payment acceptance remains disabled.
    const savedBankDraft = await apiJson<{
      websiteConfig: {
        paymentBank: {
          upiEnabled: boolean;
          gatewayEnabled: boolean;
          bankTransferEnabled: boolean;
        };
      };
    }>("/api/admin/website-settings/payments_bank", {
      method: "PATCH",
      token: adminToken,
      body: {
        patch: { upiId: "draft-only@upi", bankTransferEnabled: true },
        confirmSecret: "OwnerPassword123!",
      },
    });
    expect(savedBankDraft.status).toBe(200);
    expect(savedBankDraft.data.websiteConfig.paymentBank).toMatchObject({
      upiEnabled: false,
      gatewayEnabled: false,
      bankTransferEnabled: false,
    });

    const disabledPremiumPaymentSettings = await apiJson<{ code: string }>(
      "/api/admin/premium-settings",
      {
        method: "PATCH",
        token: adminToken,
        body: { upiId: "not-a-real-payment@upi", qrImageUrl: null },
      },
    );
    expect(disabledPremiumPaymentSettings.status).toBe(410);
    expect(disabledPremiumPaymentSettings.data.code).toBe("PAYMENT_GATEWAY_REMOVED");

    const publicSiteCfg = await apiJson<{
      config: {
        paymentSummary: {
          bankTransferEnabled: boolean;
          upiEnabled: boolean;
          gatewayEnabled: boolean;
          upiId: string;
          maskedBankAccountNumber: string;
          qrImageUrl: string | null;
        };
      };
    }>("/api/site-config");
    expect(publicSiteCfg.status).toBe(200);
    expect(publicSiteCfg.data.config.paymentSummary.bankTransferEnabled).toBe(false);
    expect(publicSiteCfg.data.config.paymentSummary.upiEnabled).toBe(false);
    expect(publicSiteCfg.data.config.paymentSummary.gatewayEnabled).toBe(false);
    expect(publicSiteCfg.data.config.paymentSummary.upiId).toBe("");
    expect(publicSiteCfg.data.config.paymentSummary.maskedBankAccountNumber).toBe("");
    expect(publicSiteCfg.data.config.paymentSummary.qrImageUrl).toBeNull();

    // Branding update + rollback to v1
    const brandV2 = await apiJson<{
      websiteConfig: {
        branding: { appName: string };
        history: Array<{ id: string; section: string; version: number }>;
      };
    }>("/api/admin/website-settings/branding", {
      method: "PATCH",
      token: adminToken,
      body: { patch: { appName: "GirlLoop Studio" }, note: "Temp rename" },
    });
    expect(brandV2.status).toBe(200);
    expect(brandV2.data.websiteConfig.branding.appName).toBe("GirlLoop Studio");

    const v1Snapshot = brandV2.data.websiteConfig.history.find(
      (h) => h.section === "branding" && h.version === 1,
    );
    expect(v1Snapshot).toBeDefined();

    const restored = await apiJson<{
      websiteConfig: { branding: { appName: string } };
    }>(`/api/admin/website-settings/restore/${v1Snapshot!.id}`, {
      method: "POST",
      token: adminToken,
      body: {},
    });
    expect(restored.status).toBe(200);
    expect(restored.data.websiteConfig.branding.appName).toBe("Random Loop");
  });

  it("serves dynamic /sitemap.xml including legal pages and strictly excluding /admin and /api/*", async () => {
    const res = await serverEntry.fetch(
      new Request("https://girlloop.online/sitemap.xml"),
      undefined,
      undefined,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/xml");
    const xml = await res.text();
    expect(xml).toContain("<loc>https://girlloop.online/</loc>");
    expect(xml).toContain("<loc>https://girlloop.online/about</loc>");
    expect(xml).toContain("<loc>https://girlloop.online/safety</loc>");
    expect(xml).toContain("<loc>https://girlloop.online/terms</loc>");
    expect(xml).toContain("<loc>https://girlloop.online/privacy</loc>");
    expect(xml).not.toContain("/admin");
    expect(xml).not.toContain("/api/");
  });
});
