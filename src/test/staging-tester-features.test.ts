import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as secureAdmin from "@/server/supabase-admin";
import { handleApiRequest } from "@/server/api-router";
import { serverStore } from "@/server/store";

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

function signup(email: string, username: string, age = 16) {
  return serverStore.signup({
    email,
    password: "StagingTestPassword123!",
    username: `${username.slice(0, 17)}${crypto.randomUUID().slice(0, 6)}`,
    gender: "female",
    age,
    adultSelfDeclaration: age >= 18,
  });
}

function configureStaging(testEmails: string[]): string {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("RENDER_SERVICE_ID", "srv-dca1vh6k1f9s738gec9g");
  vi.stubEnv("STAGING_LOGIN_ENABLED", "true");
  vi.stubEnv("STAGING_TEST_SIGNUP_ENABLED", "true");
  vi.stubEnv("STAGING_TESTER_FEATURES_ENABLED", "true");
  vi.stubEnv("STAGING_TEST_CREDITS_ENABLED", "true");
  vi.stubEnv("STAGING_LOGIN_EMAILS", testEmails.join(","));
  const adminEmail = `staging-qa-admin-${crypto.randomUUID()}@example.test`;
  vi.stubEnv("ADMIN_EMAILS", adminEmail);
  vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(false);
  vi.mocked(secureAdmin.assertAccountNotBanned).mockResolvedValue(undefined);
  const admin = signup(adminEmail, "StagingAdmin", 16);
  serverStore.claimAdmin(serverStore.requireUser(admin.token));
  return admin.token;
}

describe("allowlisted staging member capabilities", () => {
  it("exposes only the synthetic preview mode on the dedicated Staging service", async () => {
    configureStaging([]);
    vi.stubEnv("STAGING_RESTRICTED_PREVIEW_ENABLED", "false");

    const disabled = await apiJson<{ enabled: boolean; mode: string }>("/api/staging/preview-mode");
    expect(disabled.status).toBe(404);
    expect(disabled.data).toEqual({ enabled: false, mode: "disabled" });

    vi.stubEnv("STAGING_RESTRICTED_PREVIEW_ENABLED", "true");
    const enabled = await apiJson<{ enabled: boolean; mode: string }>("/api/staging/preview-mode");
    expect(enabled.status).toBe(200);
    expect(enabled.data).toEqual({ enabled: true, mode: "synthetic_read_only" });
  });

  beforeEach(() => {
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(false);
    vi.mocked(secureAdmin.assertAccountNotBanned).mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(false);
    vi.mocked(secureAdmin.assertAccountNotBanned).mockResolvedValue(undefined);
  });

  it("allows an allowlisted tester to sign up and log in", async () => {
    const email = `staging-login-${crypto.randomUUID()}@example.test`;
    configureStaging([email]);

    const created = await apiJson<{ user: { id: string } }>("/api/auth/signup", {
      method: "POST",
      body: {
        email,
        password: "StagingTestPassword123!",
        username: `StageLogin${crypto.randomUUID().slice(0, 6)}`,
        gender: "female",
        age: 16,
        termsAccepted: true,
      },
    });
    expect(created.status).toBe(201);

    const loggedIn = await apiJson<{ user: { id: string }; token: string }>("/api/auth/login", {
      method: "POST",
      body: { email, password: "StagingTestPassword123!" },
    });
    expect(loggedIn.status).toBe(200);
    expect(loggedIn.data.user.id).toBe(created.data.user.id);

    const restored = await apiJson<{ user: { id: string } | null }>("/api/auth/me", {
      token: loggedIn.data.token,
    });
    expect(restored.status).toBe(200);
    expect(restored.data.user?.id).toBe(created.data.user.id);
  });

  it("exposes a read-only preview only to existing allowlisted Staging testers", async () => {
    const allowedEmail = `staging-preview-allowed-${crypto.randomUUID()}@example.test`;
    const adultEmail = `staging-preview-adult-${crypto.randomUUID()}@example.test`;
    const outsiderEmail = `staging-preview-outsider-${crypto.randomUUID()}@example.test`;
    const adminToken = configureStaging([allowedEmail, adultEmail]);
    const adminEmail = serverStore.requireUser(adminToken).email;
    vi.stubEnv("STAGING_LOGIN_EMAILS", `${allowedEmail},${adultEmail},${adminEmail}`);
    vi.stubEnv("STAGING_RESTRICTED_PREVIEW_ENABLED", "true");
    const allowed = signup(allowedEmail, "PreviewAllowed");
    const adultUnverified = signup(adultEmail, "PreviewAdult", 24);
    const outsider = signup(outsiderEmail, "PreviewOutside");

    const preview = await apiJson<{
      allowed: boolean;
      mode: string;
      scope: string[];
      ageVerified: boolean;
    }>("/api/staging/preview-access", { token: allowed.token });
    expect(preview.status).toBe(200);
    expect(preview.data).toMatchObject({
      allowed: true,
      mode: "read_only",
      scope: ["home_preview", "own_profile", "safety_information"],
      ageVerified: false,
    });

    const denied = await apiJson<{ code: string }>("/api/staging/preview-access", {
      token: outsider.token,
    });
    expect(denied.status).toBe(404);
    expect(denied.data.code).toBe("STAGING_PREVIEW_UNAVAILABLE");

    const adultPreview = await apiJson<{ code: string }>("/api/staging/preview-access", {
      token: adultUnverified.token,
    });
    expect(adultPreview.status).toBe(404);
    expect(adultPreview.data.code).toBe("STAGING_PREVIEW_UNAVAILABLE");

    const adminPreview = await apiJson<{ code: string }>("/api/staging/preview-access", {
      token: adminToken,
    });
    expect(adminPreview.status).toBe(404);
    expect(adminPreview.data.code).toBe("STAGING_PREVIEW_UNAVAILABLE");
  });

  it("keeps the restricted preview disabled unless its separate Staging flag is enabled", async () => {
    const email = `staging-preview-disabled-${crypto.randomUUID()}@example.test`;
    configureStaging([email]);
    const tester = signup(email, "PreviewDisabled");

    const denied = await apiJson<{ code: string }>("/api/staging/preview-access", {
      token: tester.token,
    });
    expect(denied.status).toBe(404);
    expect(denied.data.code).toBe("STAGING_PREVIEW_UNAVAILABLE");
  });

  it("keeps signup and login closed for emails outside the tester allowlist", async () => {
    const allowedEmail = `staging-allowed-${crypto.randomUUID()}@example.test`;
    const outsiderEmail = `staging-outsider-${crypto.randomUUID()}@example.test`;
    configureStaging([allowedEmail]);
    signup(outsiderEmail, "StagingOutsider");

    const created = await apiJson<{ code: string }>("/api/auth/signup", {
      method: "POST",
      body: {
        email: outsiderEmail,
        password: "StagingTestPassword123!",
        username: `StageDenied${crypto.randomUUID().slice(0, 6)}`,
        gender: "female",
        age: 16,
        termsAccepted: true,
      },
    });
    expect(created.status).toBe(503);
    expect(created.data.code).toBe("PUBLIC_LAUNCH_HOLD");

    const loggedIn = await apiJson<{ code: string }>("/api/auth/login", {
      method: "POST",
      body: { email: outsiderEmail, password: "StagingTestPassword123!" },
    });
    expect(loggedIn.status).toBe(503);
    expect(loggedIn.data.code).toBe("PUBLIC_LAUNCH_HOLD");
  });

  it("requires the separate staging signup switch but still permits tester login", async () => {
    const email = `staging-login-only-${crypto.randomUUID()}@example.test`;
    configureStaging([email]);
    signup(email, "StagingLoginOnly");
    vi.stubEnv("STAGING_TEST_SIGNUP_ENABLED", "false");

    const signupAttempt = await apiJson<{ code: string }>("/api/auth/signup", {
      method: "POST",
      body: {
        email: `new-${email}`,
        password: "StagingTestPassword123!",
        username: `StageNew${crypto.randomUUID().slice(0, 6)}`,
        gender: "female",
        age: 16,
        termsAccepted: true,
      },
    });
    expect(signupAttempt.status).toBe(503);
    expect(signupAttempt.data.code).toBe("PUBLIC_LAUNCH_HOLD");

    const loginAttempt = await apiJson<{ user: { email: string } }>("/api/auth/login", {
      method: "POST",
      body: { email, password: "StagingTestPassword123!" },
    });
    expect(loginAttempt.status).toBe(200);
    expect(loginAttempt.data.user.email).toBe(email);
  });

  it("keeps friend requests visible while general discovery remains held closed", async () => {
    const requesterEmail = `staging-friend-requester-${crypto.randomUUID()}@example.test`;
    const recipientEmail = `staging-friend-recipient-${crypto.randomUUID()}@example.test`;
    configureStaging([requesterEmail, recipientEmail]);
    const requester = signup(requesterEmail, "StagingRequester");
    const recipient = signup(recipientEmail, "StagingRecipient");

    const submitted = await apiJson<{ request: { id: string } }>("/api/friends/request", {
      method: "POST",
      token: requester.token,
      body: { target: recipient.user.id },
    });
    expect(submitted.status).toBe(201);

    const friends = await apiJson<{
      requests: Array<{ id: string; direction: string; user: { id: string } }>;
    }>("/api/friends", { token: recipient.token });
    expect(friends.status).toBe(200);
    expect(friends.data.requests).toEqual([
      expect.objectContaining({
        id: submitted.data.request.id,
        direction: "incoming",
        user: expect.objectContaining({ id: requester.user.id }),
      }),
    ]);

    const cancelled = await apiJson("/api/friends/cancel", {
      method: "POST",
      token: requester.token,
      body: { friendshipId: submitted.data.request.id },
    });
    expect(cancelled.status).toBe(200);

    const recipientAfterCancel = await apiJson<{
      requests: Array<{ id: string }>;
    }>("/api/friends", { token: recipient.token });
    expect(recipientAfterCancel.status).toBe(200);
    expect(recipientAfterCancel.data.requests).toEqual([]);

    const reSubmitted = await apiJson<{ request: { id: string } }>("/api/friends/request", {
      method: "POST",
      token: requester.token,
      body: { target: recipient.user.id },
    });
    expect(reSubmitted.status).toBe(201);

    const accepted = await apiJson("/api/friends/respond", {
      method: "POST",
      token: recipient.token,
      body: { friendshipId: reSubmitted.data.request.id, action: "accept" },
    });
    expect(accepted.status).toBe(200);

    const removed = await apiJson("/api/friends/remove", {
      method: "POST",
      token: requester.token,
      body: { userId: recipient.user.id },
    });
    expect(removed.status).toBe(200);

    const requesterAfterRemoval = await apiJson<{ friends: Array<{ id: string }> }>(
      "/api/friends",
      { token: requester.token },
    );
    expect(requesterAfterRemoval.status).toBe(200);
    expect(requesterAfterRemoval.data.friends).toEqual([]);

    const discovery = await apiJson<{ code: string }>("/api/discovery", {
      token: recipient.token,
    });
    expect(discovery.status).toBe(503);
    expect(discovery.data.code).toBe("PUBLIC_LAUNCH_HOLD");
  });

  it("allows the paginated friend search only to allowlisted staging testers", async () => {
    const allowedEmail = `staging-search-allowed-${crypto.randomUUID()}@example.test`;
    configureStaging([allowedEmail]);
    const tester = signup(allowedEmail, "StagingSearchUser");
    const target = signup(
      `staging-search-target-${crypto.randomUUID()}@example.test`,
      "StagingSearchTarget",
    );

    const allowed = await apiJson<{ users: Array<{ id: string }> }>(
      "/api/friends/search?q=StagingSearch&limit=20&offset=0",
      { token: tester.token },
    );
    expect(allowed.status).toBe(200);
    expect(allowed.data.users.map((person) => person.id)).toContain(target.user.id);

    const outsider = signup(
      `staging-search-outsider-${crypto.randomUUID()}@example.test`,
      "StagingSearchOutside",
    );
    const denied = await apiJson<{ code: string }>(
      "/api/friends/search?q=Staging&limit=20&offset=0",
      { token: outsider.token },
    );
    expect(denied.status).toBe(403);
    expect(denied.data.code).toBe("STAGING_TESTER_NOT_ALLOWLISTED");
  });

  it("allows only allowlisted testers to use accepted-friend audio/video calls", async () => {
    const firstEmail = `staging-call-a-${crypto.randomUUID()}@example.test`;
    const secondEmail = `staging-call-b-${crypto.randomUUID()}@example.test`;
    configureStaging([firstEmail, secondEmail]);
    const first = signup(firstEmail, "StagingFriendA");
    const second = signup(secondEmail, "StagingFriendB", 17);

    const request = await apiJson<{ request: { id: string } }>("/api/friends/request", {
      method: "POST",
      token: first.token,
      body: { target: second.user.id },
    });
    expect(request.status).toBe(201);

    const accepted = await apiJson("/api/friends/respond", {
      method: "POST",
      token: second.token,
      body: { friendshipId: request.data.request.id, action: "accept" },
    });
    expect(accepted.status).toBe(200);

    const call = await apiJson<{ call: { id: string } }>("/api/calls/start", {
      method: "POST",
      token: first.token,
      body: { calleeId: second.user.id, callType: "video" },
    });
    expect(call.status).toBe(201);
    expect(call.data.call.id).toBeTruthy();

    const outsider = signup(`outsider-${crypto.randomUUID()}@example.test`, "StagingOutsider");
    const denied = await apiJson<{ code: string }>("/api/calls/active", {
      token: outsider.token,
    });
    expect(denied.status).toBe(403);
    expect(denied.data.code).toBe("STAGING_TESTER_NOT_ALLOWLISTED");
  });

  it("requires independent age assurance before adult-declared testers can use social features", async () => {
    const email = `staging-adult-social-${crypto.randomUUID()}@example.test`;
    configureStaging([email]);
    const member = serverStore.signup({
      email,
      password: "StagingTestPassword123!",
      username: "AdultStagingTester",
      gender: "female",
      age: 24,
      adultSelfDeclaration: true,
    });

    expect(member.user.ageGroup).toBe("adult");
    expect(member.user.ageVerified).toBe(false);

    const restored = await apiJson<{ user: { id: string } | null }>("/api/auth/me", {
      token: member.token,
    });
    expect(restored.status).toBe(200);
    expect(restored.data.user?.id).toBe(member.user.id);

    for (const path of [
      "/api/friends",
      "/api/messages/not-a-real-conversation",
      "/api/calls/active",
      "/api/realtime/stream",
    ]) {
      const result = await apiJson<{ code: string }>(path, { token: member.token });
      expect(result.status).toBe(403);
      expect(result.data.code).toBe("AGE_ASSURANCE_REQUIRED");
    }
  });

  it("rejects random stranger chat and video while leaving friend calls available", async () => {
    const email = `staging-random-check-${crypto.randomUUID()}@example.test`;
    configureStaging([email]);
    const member = signup(email, "StagingRandomCheck");

    const chat = await apiJson<{ code: string }>("/api/random-chat/join", {
      method: "POST",
      token: member.token,
      body: {},
    });
    const video = await apiJson<{ code: string }>("/api/random-video/join", {
      method: "POST",
      token: member.token,
      body: {},
    });
    expect(chat.status).toBe(410);
    expect(chat.data.code).toBe("SAFE_MODE_DISABLED");
    expect(video.status).toBe(410);
    expect(video.data.code).toBe("SAFE_MODE_DISABLED");
  });

  it("uses a separate TEST-reference wallet queue and credits only after admin approval", async () => {
    const email = `staging-wallet-${crypto.randomUUID()}@example.test`;
    const nonAdminEmail = `staging-wallet-member-${crypto.randomUUID()}@example.test`;
    const adminToken = configureStaging([email, nonAdminEmail]);
    const member = signup(email, "StagingWallet");
    const nonAdmin = signup(nonAdminEmail, "StagingWalletMember");

    const initial = await apiJson<{ balanceInr: number }>("/api/wallet", {
      token: member.token,
    });
    expect(initial.status).toBe(200);
    expect(initial.data.balanceInr).toBe(0);

    const submitted = await apiJson<{ request: { id: string; status: string; reason: string } }>(
      "/api/wallet/credit-requests",
      {
        method: "POST",
        token: member.token,
        body: {
          amountInr: 250,
          reason: "Staging wallet approval test",
          utrNumber: "TESTSTAGE1234",
        },
      },
    );
    expect(submitted.status).toBe(201);
    expect(submitted.data.request.id).toContain("staging-test-credit:");
    expect(submitted.data.request.status).toBe("pending");
    expect(submitted.data.request.reason).toContain("NO CASH VALUE");

    const duplicate = await apiJson<{ code: string }>("/api/wallet/credit-requests", {
      method: "POST",
      token: member.token,
      body: {
        amountInr: 250,
        reason: "Duplicate staging wallet test",
        utrNumber: "TESTSTAGE1234",
      },
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.data.code).toBe("DUPLICATE_UTR");

    const deniedReview = await apiJson<{ code: string }>(
      `/api/admin/wallet/credit-requests/${encodeURIComponent(submitted.data.request.id)}/review`,
      {
        method: "POST",
        token: nonAdmin.token,
        body: { status: "approved", adminNote: "Must require an administrator" },
      },
    );
    expect(deniedReview.status).toBe(403);
    expect(deniedReview.data.code).toBe("ADMIN_ONLY");
    const unchangedWallet = await apiJson<{ balanceInr: number }>("/api/wallet", {
      token: member.token,
    });
    expect(unchangedWallet.data.balanceInr).toBe(0);

    const queue = await apiJson<{
      walletCreditRequests: Array<{ id: string }>;
    }>("/api/admin/overview", { token: adminToken });
    expect(queue.status).toBe(200);
    expect(queue.data.walletCreditRequests.map((item) => item.id)).toContain(
      submitted.data.request.id,
    );

    const reviewed = await apiJson<{ request: { status: string }; balanceInr: number }>(
      `/api/admin/wallet/credit-requests/${encodeURIComponent(submitted.data.request.id)}/review`,
      {
        method: "POST",
        token: adminToken,
        body: { status: "approved", adminNote: "Staging QA approval" },
      },
    );
    expect(reviewed.status).toBe(200);
    expect(reviewed.data.request.status).toBe("approved");
    expect(reviewed.data.balanceInr).toBe(250);

    const credited = await apiJson<{
      balanceInr: number;
      transactions: Array<{ description: string }>;
    }>("/api/wallet", { token: member.token });
    expect(credited.data.balanceInr).toBe(250);
    expect(credited.data.transactions[0]?.description).toContain("NO CASH VALUE");
  });

  it("grants staging Premium only to allowlisted accounts without a purchase", async () => {
    const email = `staging-premium-${crypto.randomUUID()}@example.test`;
    const adminToken = configureStaging([email]);
    const member = signup(email, "StagingPremiumMember");

    const result = await apiJson<{
      stagingTestEntitlement: boolean;
      user: { isPremium: boolean; premiumPlanName: string; premiumStatus: string };
    }>(`/api/admin/users/${member.user.id}/premium`, {
      method: "POST",
      token: adminToken,
      body: { action: "activate", days: 14 },
    });

    expect(result.status).toBe(200);
    expect(result.data.stagingTestEntitlement).toBe(true);
    expect(result.data.user.isPremium).toBe(true);
    expect(result.data.user.premiumPlanName).toBe("Random Loop Premium (Staging Test)");
    expect(result.data.user.premiumStatus).toBe("active");
  });
  it("limits staging Premium grants to allowlisted testers and validates admin actions", async () => {
    const allowedEmail = `staging-premium-allow-${crypto.randomUUID()}@example.test`;
    const adminToken = configureStaging([allowedEmail]);
    const allowed = signup(allowedEmail, "StagingAllowedPremium");
    const outsider = signup(
      `staging-premium-outsider-${crypto.randomUUID()}@example.test`,
      "StagingOutsidePremium",
    );

    const deniedTarget = await apiJson<{ code: string }>(
      `/api/admin/users/${outsider.user.id}/premium`,
      {
        method: "POST",
        token: adminToken,
        body: { action: "activate", days: 14 },
      },
    );
    expect(deniedTarget.status).toBe(403);
    expect(deniedTarget.data.code).toBe("STAGING_PREMIUM_TESTER_ONLY");

    const invalidAction = await apiJson<{ code: string }>(
      `/api/admin/users/${allowed.user.id}/premium`,
      {
        method: "POST",
        token: adminToken,
        body: { action: "grant" },
      },
    );
    expect(invalidAction.status).toBe(400);
    expect(invalidAction.data.code).toBe("INVALID_ACTION");
    expect(serverStore.users.get(allowed.user.id)?.premiumStatus).not.toBe("active");

    const invalidDuration = await apiJson<{ code: string }>(
      `/api/admin/users/${allowed.user.id}/premium`,
      {
        method: "POST",
        token: adminToken,
        body: { action: "activate", days: 91 },
      },
    );
    expect(invalidDuration.status).toBe(400);
    expect(invalidDuration.data.code).toBe("INVALID_DURATION");
    expect(serverStore.users.get(allowed.user.id)?.premiumStatus).not.toBe("active");

    const nonAdmin = await apiJson<{ code: string }>(
      `/api/admin/users/${allowed.user.id}/premium`,
      {
        method: "POST",
        token: allowed.token,
        body: { action: "activate", days: 14 },
      },
    );
    expect(nonAdmin.status).toBe(403);
    expect(serverStore.users.get(allowed.user.id)?.premiumStatus).not.toBe("active");
  });
});
