import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { handleApiRequest } from "@/server/api-router";
import * as secureAdmin from "@/server/supabase-admin";
import { AppError, serverStore } from "@/server/store";
import type { CommunityGroup, GroupMessage } from "@/lib/types";

function createAccount(label: string, age = 24) {
  const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 10);
  return serverStore.signup({
    email: `${label}_${suffix}@example.com`,
    password: "LongTestPassword123!",
    username: `${label}${suffix}`,
    gender: "female",
    age,
    adultSelfDeclaration: age >= 18,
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

function enableStoredSession(account: ReturnType<typeof createAccount>) {
  const expiresAt = serverStore.getSessionExpiry(account.token);
  if (!expiresAt) throw new Error("Session expiry missing");
  vi.mocked(secureAdmin.findPersistentAppSession).mockResolvedValue({
    app_user_id: account.user.id,
    expires_at: new Date(expiresAt).toISOString(),
    account: savedAccount(account.user.id),
  });
}

function groupFixture(ownerId: string, id = crypto.randomUUID()): CommunityGroup {
  const now = new Date().toISOString();
  return {
    id,
    slug: null,
    name: "Persisted learning circle",
    description: "A friendly group for learning and shared interests.",
    category: "Education",
    coverImageUrl: null,
    rules: ["Be respectful"],
    isOfficial: false,
    visibility: "public",
    entryFeeInr: 0,
    creationFeeInr: 0,
    ownerUserId: ownerId,
    ownerUsername: "GroupOwner",
    status: "active",
    isEnabled: true,
    memberCount: 1,
    myMembershipStatus: "active",
    myRole: "owner",
    createdAt: now,
    updatedAt: now,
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

describe("persistent, age-separated community groups", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(true);
    vi.mocked(secureAdmin.requirePersistentAuthConfiguration).mockImplementation(() => {});
    vi.mocked(secureAdmin.assertAccountNotBanned).mockResolvedValue(undefined);
    vi.mocked(secureAdmin.findPersistentAppSession).mockResolvedValue(null);
    vi.mocked(secureAdmin.persistPersistentAppAccount).mockResolvedValue(undefined);
    vi.mocked(secureAdmin.listPersistentGroups).mockResolvedValue([]);
    vi.mocked(secureAdmin.getPersistentGroupDetail).mockRejectedValue(
      new AppError(404, "Group not found.", "GROUP_NOT_FOUND"),
    );
    vi.mocked(secureAdmin.createPersistentGroup).mockRejectedValue(
      new Error("Unexpected createPersistentGroup call"),
    );
    vi.mocked(secureAdmin.joinPersistentGroup).mockRejectedValue(
      new Error("Unexpected joinPersistentGroup call"),
    );
    vi.mocked(secureAdmin.leavePersistentGroup).mockResolvedValue(undefined);
    vi.mocked(secureAdmin.sendPersistentGroupMessage).mockRejectedValue(
      new Error("Unexpected sendPersistentGroupMessage call"),
    );
    vi.mocked(secureAdmin.reportPersistentGroup).mockRejectedValue(
      new Error("Unexpected reportPersistentGroup call"),
    );
    vi.mocked(secureAdmin.moderatePersistentGroup).mockResolvedValue(undefined);
    vi.mocked(secureAdmin.adminUpdatePersistentGroup).mockRejectedValue(
      new Error("Unexpected adminUpdatePersistentGroup call"),
    );
  });

  afterEach(() => {
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(false);
  });

  it("loads the signed-in user's groups from the persistent repository", async () => {
    const viewer = createAccount("GroupList", 16);
    const group = groupFixture(viewer.user.id);
    enableStoredSession(viewer);
    vi.mocked(secureAdmin.listPersistentGroups).mockResolvedValue([group]);

    const response = await apiJson<{ groups: CommunityGroup[] }>("/api/groups", {
      token: viewer.token,
    });

    expect(response.status).toBe(200);
    expect(response.data.groups).toEqual([group]);
    expect(secureAdmin.listPersistentGroups).toHaveBeenCalledWith(
      expect.objectContaining({ id: viewer.user.id, ageGroup: "teen" }),
    );
  });

  it("creates a free group using the database-backed service", async () => {
    const owner = createAccount("GroupOwner");
    const group = groupFixture(owner.user.id);
    enableStoredSession(owner);
    vi.mocked(secureAdmin.createPersistentGroup).mockResolvedValue({
      group,
      walletBalanceInr: 0,
    });

    const response = await apiJson<{ group: CommunityGroup; walletBalanceInr: number }>(
      "/api/groups",
      {
        method: "POST",
        token: owner.token,
        body: {
          name: group.name,
          description: group.description,
          category: group.category,
          visibility: "public",
          rules: ["Be respectful"],
          entryFeeInr: 0,
        },
      },
    );

    expect(response.status).toBe(201);
    expect(response.data.group.id).toBe(group.id);
    expect(secureAdmin.createPersistentGroup).toHaveBeenCalledWith(
      expect.objectContaining({
        user: expect.objectContaining({ id: owner.user.id }),
        visibility: "public",
        rules: ["Be respectful"],
      }),
    );
  });

  it("does not allow Group creators to set fees reserved for Admin configuration", async () => {
    const owner = createAccount("PaidGroup");
    enableStoredSession(owner);

    const response = await apiJson<{ code: string }>("/api/groups", {
      method: "POST",
      token: owner.token,
      body: {
        name: "Paid group attempt",
        description: "This group must remain free for this release.",
        entryFeeInr: 10,
      },
    });

    expect(response.status).toBe(400);
    expect(response.data.code).toBe("ADMIN_CONFIGURED_FEE_REQUIRED");
    expect(secureAdmin.createPersistentGroup).not.toHaveBeenCalled();
  });

  it("allows an allowlisted Admin to configure a persistent adult Group INR fee", async () => {
    const admin = createAccount("GroupFeeAdmin");
    vi.stubEnv("ADMIN_EMAILS", admin.user.email);
    serverStore.claimAdmin(serverStore.requireUser(admin.token));
    enableStoredSession(admin);

    const group = { ...groupFixture(admin.user.id), ageSpace: "adult" as const, entryFeeInr: 75 };
    vi.mocked(secureAdmin.adminUpdatePersistentGroup).mockResolvedValue(group);

    try {
      const response = await apiJson<{ group: CommunityGroup }>("/api/admin/groups/" + group.id, {
        method: "PATCH",
        token: admin.token,
        body: { entryFeeInr: 75 },
      });

      expect(response.status).toBe(200);
      expect(response.data.group.entryFeeInr).toBe(75);
      expect(secureAdmin.adminUpdatePersistentGroup).toHaveBeenCalledWith(
        expect.objectContaining({
          admin: expect.objectContaining({ id: admin.user.id, role: "admin" }),
          groupId: group.id,
          entryFeeInr: 75,
        }),
      );
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("keeps private group join requests pending in persistent storage", async () => {
    const viewer = createAccount("PrivateJoin", 17);
    const group = groupFixture(viewer.user.id);
    enableStoredSession(viewer);
    vi.mocked(secureAdmin.joinPersistentGroup).mockResolvedValue({
      group: { ...group, ownerUserId: "00000000-0000-4000-8000-000000000999" },
      status: "pending",
      walletBalanceInr: 0,
    });

    const response = await apiJson<{ status: string }>("/api/groups/" + group.id + "/join", {
      method: "POST",
      token: viewer.token,
      body: {},
    });

    expect(response.status).toBe(200);
    expect(response.data.status).toBe("pending");
    expect(secureAdmin.joinPersistentGroup).toHaveBeenCalledWith(
      expect.objectContaining({ id: viewer.user.id, ageGroup: "teen" }),
      group.id,
    );
  });

  it("denies details for a group in another age space", async () => {
    const teen = createAccount("TeenDetail", 16);
    enableStoredSession(teen);
    vi.mocked(secureAdmin.getPersistentGroupDetail).mockRejectedValue(
      new AppError(404, "Group not found.", "GROUP_NOT_FOUND"),
    );

    const response = await apiJson<{ code: string }>("/api/groups/" + crypto.randomUUID(), {
      token: teen.token,
    });

    expect(response.status).toBe(404);
    expect(response.data.code).toBe("GROUP_NOT_FOUND");
  });

  it("saves group messages before publishing local realtime events", async () => {
    const viewer = createAccount("GroupWriter");
    const secondMember = createAccount("GroupReader");
    const group = groupFixture(viewer.user.id);
    enableStoredSession(viewer);
    const message: GroupMessage = {
      id: crypto.randomUUID(),
      groupId: group.id,
      senderId: viewer.user.id,
      senderUsername: viewer.user.username,
      senderIsPremium: false,
      ageSpace: "adult",
      body: "A durable group message",
      createdAt: new Date().toISOString(),
    };
    vi.mocked(secureAdmin.sendPersistentGroupMessage).mockResolvedValue(message);
    vi.mocked(secureAdmin.getPersistentGroupDetail).mockResolvedValue({
      group,
      messages: [message],
      members: [
        {
          userId: viewer.user.id,
          username: viewer.user.username,
          avatarUrl: null,
          isPremium: false,
          role: "owner",
          status: "active",
          joinedAt: new Date().toISOString(),
        },
        {
          userId: secondMember.user.id,
          username: secondMember.user.username,
          avatarUrl: null,
          isPremium: false,
          role: "member",
          status: "active",
          joinedAt: new Date().toISOString(),
        },
      ],
      pendingRequests: [],
    });
    const broadcast = vi.spyOn(serverStore, "publishPersistentGroupMessage");

    const response = await apiJson<{ message: GroupMessage }>(`/api/groups/${group.id}/messages`, {
      method: "POST",
      token: viewer.token,
      body: { body: message.body },
    });

    expect(response.status).toBe(201);
    expect(response.data.message).toEqual(message);
    expect(secureAdmin.sendPersistentGroupMessage).toHaveBeenCalled();
    expect(broadcast).toHaveBeenCalledWith(message, [viewer.user.id, secondMember.user.id]);
    broadcast.mockRestore();
  });

  it("stores reports and applies owner moderation through the persistent service", async () => {
    const owner = createAccount("GroupModerator");
    const group = groupFixture(owner.user.id);
    enableStoredSession(owner);
    vi.mocked(secureAdmin.moderatePersistentGroup).mockResolvedValue(undefined);
    const report = {
      id: crypto.randomUUID(),
      groupId: group.id,
      groupName: group.name,
      messageId: null,
      reporterId: owner.user.id,
      reporterUsername: owner.user.username,
      reason: "Unsafe content",
      details: "Please review this group post.",
      status: "open" as const,
      adminNotes: "",
      createdAt: new Date().toISOString(),
      reviewedAt: null,
    };
    vi.mocked(secureAdmin.reportPersistentGroup).mockResolvedValue(report);

    const reportResponse = await apiJson<{ report: typeof report }>(
      `/api/groups/${group.id}/report`,
      {
        method: "POST",
        token: owner.token,
        body: { reason: report.reason, details: report.details },
      },
    );
    const moderateResponse = await apiJson<{ ok: boolean }>(`/api/groups/${group.id}/moderate`, {
      method: "POST",
      token: owner.token,
      body: { action: "delete_message", messageId: crypto.randomUUID() },
    });

    expect(reportResponse.status).toBe(201);
    expect(reportResponse.data.report).toEqual(report);
    expect(moderateResponse.status).toBe(200);
    expect(secureAdmin.reportPersistentGroup).toHaveBeenCalled();
    expect(secureAdmin.moderatePersistentGroup).toHaveBeenCalledWith(
      expect.objectContaining({ actor: expect.objectContaining({ id: owner.user.id }) }),
    );
  });
});
