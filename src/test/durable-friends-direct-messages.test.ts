import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { handleApiRequest } from "@/server/api-router";
import * as secureAdmin from "@/server/supabase-admin";
import { AppError, serverStore } from "@/server/store";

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

describe("durable friend, block and direct-message routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(true);
    vi.mocked(secureAdmin.requirePersistentAuthConfiguration).mockImplementation(() => {});
    vi.mocked(secureAdmin.assertAccountNotBanned).mockResolvedValue(undefined);
    vi.mocked(secureAdmin.findPersistentAppSession).mockResolvedValue(null);
    vi.mocked(secureAdmin.persistPersistentAppAccount).mockResolvedValue(undefined);
    vi.mocked(secureAdmin.resolvePersistentAppAccount).mockResolvedValue(null);
    vi.mocked(secureAdmin.searchPersistentFriendAccounts).mockResolvedValue([]);
    vi.mocked(secureAdmin.getPersistentAppAccountsByIds).mockResolvedValue([]);
    vi.mocked(secureAdmin.cleanupPersistentStaleFriendCalls).mockResolvedValue(0);
    vi.mocked(secureAdmin.getPersistentActiveFriendCallForUser).mockResolvedValue(null);
    vi.mocked(secureAdmin.getPersistentLatestFriendCallForUser).mockResolvedValue(null);
    vi.mocked(secureAdmin.getPersistentCallSignalCursor).mockResolvedValue(0);
    vi.mocked(secureAdmin.listPersistentFriendCallSignalsAfter).mockResolvedValue([]);
    vi.mocked(secureAdmin.listPersistentFriendCallHistory).mockResolvedValue([]);
    vi.mocked(secureAdmin.startPersistentFriendCall).mockResolvedValue({
      id: "00000000-0000-4000-8000-000000000010",
      callerId: "00000000-0000-4000-8000-000000000001",
      calleeId: "00000000-0000-4000-8000-000000000002",
      callType: "audio",
      status: "calling",
      startedAt: new Date().toISOString(),
      answeredAt: null,
      endedAt: null,
      durationSeconds: 0,
      endReason: null,
    });
    vi.mocked(secureAdmin.transitionPersistentFriendCall).mockResolvedValue({
      id: "00000000-0000-4000-8000-000000000010",
      callerId: "00000000-0000-4000-8000-000000000001",
      calleeId: "00000000-0000-4000-8000-000000000002",
      callType: "audio",
      status: "ringing",
      startedAt: new Date().toISOString(),
      answeredAt: null,
      endedAt: null,
      durationSeconds: 0,
      endReason: null,
    });
    vi.mocked(secureAdmin.createPersistentFriendCallSignal).mockResolvedValue({
      id: 1,
      signal: {
        callId: "00000000-0000-4000-8000-000000000010",
        senderId: "00000000-0000-4000-8000-000000000001",
        recipientId: "00000000-0000-4000-8000-000000000002",
        signalType: "ringing",
        payload: {},
        createdAt: new Date().toISOString(),
      },
    });
    vi.mocked(secureAdmin.listPersistentFriendshipsForUser).mockResolvedValue([]);
    vi.mocked(secureAdmin.listPersistentBlocksForUser).mockResolvedValue({
      outgoing: [],
      incoming: [],
    });
    vi.mocked(secureAdmin.listPersistentlyBannedAppAccountIds).mockResolvedValue(new Set());
    vi.mocked(secureAdmin.requestPersistentFriendship).mockResolvedValue({
      id: "saved-friend-request",
      requester_user_id: "00000000-0000-4000-8000-000000000001",
      addressee_user_id: "00000000-0000-4000-8000-000000000002",
      status: "pending",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    vi.mocked(secureAdmin.respondPersistentFriendship).mockResolvedValue({
      id: "saved-friend-request",
      requester_user_id: "00000000-0000-4000-8000-000000000001",
      addressee_user_id: "00000000-0000-4000-8000-000000000002",
      status: "accepted",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    vi.mocked(secureAdmin.cancelPersistentFriendRequest).mockResolvedValue({
      id: "00000000-0000-4000-8000-000000000101",
      requester_user_id: "00000000-0000-4000-8000-000000000001",
      addressee_user_id: "00000000-0000-4000-8000-000000000002",
      status: "pending",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    vi.mocked(secureAdmin.removePersistentFriendship).mockResolvedValue({
      id: "00000000-0000-4000-8000-000000000102",
      requester_user_id: "00000000-0000-4000-8000-000000000001",
      addressee_user_id: "00000000-0000-4000-8000-000000000002",
      status: "accepted",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    vi.mocked(secureAdmin.createPersistentUserBlock).mockResolvedValue(undefined);
    vi.mocked(secureAdmin.removePersistentUserBlock).mockResolvedValue(undefined);
    vi.mocked(secureAdmin.listPersistentDirectMessages).mockResolvedValue([]);
    vi.mocked(secureAdmin.listPersistentNotificationsPage).mockResolvedValue({
      notifications: [],
      nextCursor: null,
      hasMore: false,
    });
    vi.mocked(secureAdmin.sendPersistentDirectMessage).mockResolvedValue({
      id: "persisted-message",
      senderId: "00000000-0000-4000-8000-000000000001",
      recipientId: "00000000-0000-4000-8000-000000000002",
      body: "Hello",
      createdAt: new Date().toISOString(),
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(false);
  });

  it("keeps adult friend APIs behind independent age assurance during the production launch hold", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("RENDER_SERVICE_ID", "srv-dca1vh6k1f9s738gec9g");
    vi.stubEnv("STAGING_LOGIN_ENABLED", "true");
    vi.stubEnv("STAGING_TESTER_FEATURES_ENABLED", "true");

    const adult = createAccount("AgeHoldAdult", 24);
    vi.stubEnv("STAGING_LOGIN_EMAILS", adult.user.email);
    enableStoredSession(adult);

    expect(adult.user.ageVerified).toBe(false);

    const response = await apiJson<{ code: string }>("/api/friends", {
      token: adult.token,
    });

    expect(response.status).toBe(403);
    expect(response.data.code).toBe("AGE_ASSURANCE_REQUIRED");
    expect(secureAdmin.listPersistentFriendshipsForUser).not.toHaveBeenCalled();
  });

  it("keeps adult friend search behind independent age assurance during the production launch hold", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("RENDER_SERVICE_ID", "srv-dca1vh6k1f9s738gec9g");
    vi.stubEnv("STAGING_LOGIN_ENABLED", "true");
    vi.stubEnv("STAGING_TESTER_FEATURES_ENABLED", "true");

    const adult = createAccount("AgeSearch", 24);
    vi.stubEnv("STAGING_LOGIN_EMAILS", adult.user.email);
    enableStoredSession(adult);

    const response = await apiJson<{ code: string }>("/api/friends/search?q=maya", {
      token: adult.token,
    });

    expect(response.status).toBe(403);
    expect(response.data.code).toBe("AGE_ASSURANCE_REQUIRED");
    expect(secureAdmin.searchPersistentFriendAccounts).not.toHaveBeenCalled();
  });
  it("builds friends and pending requests from saved relationships", async () => {
    const viewer = createAccount("Viewer");
    const friend = createAccount("Friend");
    const requester = createAccount("Requester");
    enableStoredSession(viewer);
    const createdAt = new Date().toISOString();
    vi.mocked(secureAdmin.listPersistentFriendshipsForUser).mockResolvedValue([
      {
        id: "friend-1",
        requester_user_id: viewer.user.id,
        addressee_user_id: friend.user.id,
        status: "accepted",
        created_at: createdAt,
        updated_at: createdAt,
      },
      {
        id: "friend-2",
        requester_user_id: requester.user.id,
        addressee_user_id: viewer.user.id,
        status: "pending",
        created_at: createdAt,
        updated_at: createdAt,
      },
    ]);
    vi.mocked(secureAdmin.getPersistentAppAccountsByIds).mockResolvedValue([
      savedAccount(friend.user.id),
      savedAccount(requester.user.id),
    ]);

    const response = await apiJson<{
      friends: Array<{ id: string }>;
      requests: Array<{ id: string; direction: string }>;
    }>("/api/friends", { token: viewer.token });

    expect(response.status).toBe(200);
    expect(response.data.friends.map((user) => user.id)).toContain(friend.user.id);
    expect(response.data.requests).toEqual([
      expect.objectContaining({ id: "friend-2", direction: "incoming" }),
    ]);
  });

  it("returns display names in safe public summaries without exposing contact data", async () => {
    const viewer = createAccount("SearchViewer");
    const match = createAccount("SearchTarget");
    enableStoredSession(viewer);
    const matchAccount = savedAccount(match.user.id);
    matchAccount.profile_data["displayName"] = "Maya Rao";
    vi.mocked(secureAdmin.searchPersistentFriendAccounts).mockResolvedValue([matchAccount]);

    const response = await apiJson<{
      users: Array<{
        id: string;
        username: string;
        displayName?: string;
        email?: string;
        phone?: string;
        passwordHash?: string;
      }>;
      hasMore: boolean;
      nextOffset: number | null;
    }>("/api/friends/search?q=  MAYA&limit=20&offset=0", { token: viewer.token });

    expect(response.status).toBe(200);
    expect(response.data.users).toEqual([
      expect.objectContaining({
        id: match.user.id,
        username: match.user.username,
        displayName: "Maya Rao",
      }),
    ]);
    expect(response.data.users[0]).not.toHaveProperty("email");
    expect(response.data.users[0]).not.toHaveProperty("phone");
    expect(response.data.users[0]).not.toHaveProperty("passwordHash");
    expect(response.data.hasMore).toBe(false);
    expect(response.data.nextOffset).toBeNull();
    expect(secureAdmin.searchPersistentFriendAccounts).toHaveBeenCalledWith(
      viewer.user.id,
      "MAYA",
      21,
      0,
    );
  });

  it("saves a public display name without replacing the unique username", async () => {
    const account = createAccount("DisplayName");
    enableStoredSession(account);

    const response = await apiJson<{ user: { username: string; displayName?: string } }>(
      "/api/profile",
      {
        method: "PATCH",
        token: account.token,
        body: { displayName: "  Maya   Rao  " },
      },
    );

    expect(response.status).toBe(200);
    expect(response.data.user.username).toBe(account.user.username);
    expect(response.data.user.displayName).toBe("Maya Rao");
    const publicSummary = serverStore.getPublicUserSummary(
      serverStore.requireUser(account.token),
      account.user.id,
    );
    expect(publicSummary.displayName).toBe("Maya Rao");
    expect(publicSummary).not.toHaveProperty("email");
    expect(secureAdmin.persistPersistentAppAccount).toHaveBeenLastCalledWith(
      expect.objectContaining({
        profileData: expect.objectContaining({
          username: account.user.username,
          displayName: "Maya Rao",
        }),
      }),
    );
  });

  it("rejects invalid display names without changing the saved profile", async () => {
    const account = createAccount("BadDisplayName");
    enableStoredSession(account);

    const response = await apiJson<{ code: string }>("/api/profile", {
      method: "PATCH",
      token: account.token,
      body: { displayName: `Name${String.fromCharCode(0)}Injected` },
    });

    expect(response.status).toBe(400);
    expect(response.data.code).toBe("INVALID_DISPLAY_NAME");
    expect(serverStore.getProfile(serverStore.requireUser(account.token)).username).toBe(
      account.user.username,
    );
  });

  it("rejects invalid friend search terms and page bounds before querying the database", async () => {
    const viewer = createAccount("SrchValid");
    enableStoredSession(viewer);

    const tooShort = await apiJson<{ code: string }>("/api/friends/search?q=a", {
      token: viewer.token,
    });
    const invalidPage = await apiJson<{ code: string }>("/api/friends/search?q=ab&limit=100", {
      token: viewer.token,
    });

    expect(tooShort.status).toBe(400);
    expect(tooShort.data.code).toBe("INVALID_SEARCH_QUERY");
    expect(invalidPage.status).toBe(400);
    expect(invalidPage.data.code).toBe("INVALID_SEARCH_PAGE");
    expect(secureAdmin.searchPersistentFriendAccounts).not.toHaveBeenCalled();
  });

  it("hides a friend with a persistent account ban", async () => {
    const viewer = createAccount("ViewerBan");
    const bannedFriend = createAccount("BannedFriend");
    enableStoredSession(viewer);
    const createdAt = new Date().toISOString();
    vi.mocked(secureAdmin.listPersistentFriendshipsForUser).mockResolvedValue([
      {
        id: "friend-banned",
        requester_user_id: viewer.user.id,
        addressee_user_id: bannedFriend.user.id,
        status: "accepted",
        created_at: createdAt,
        updated_at: createdAt,
      },
    ]);
    vi.mocked(secureAdmin.getPersistentAppAccountsByIds).mockResolvedValue([
      savedAccount(bannedFriend.user.id),
    ]);
    vi.mocked(secureAdmin.listPersistentlyBannedAppAccountIds).mockResolvedValue(
      new Set([bannedFriend.user.id]),
    );

    const response = await apiJson<{ friends: Array<{ id: string }> }>("/api/friends", {
      token: viewer.token,
    });

    expect(response.status).toBe(200);
    expect(response.data.friends).toEqual([]);
  });

  it("creates a friend request through the persistent database service", async () => {
    const viewer = createAccount("RequestSender");
    const target = createAccount("RequestTarget");
    enableStoredSession(viewer);
    vi.mocked(secureAdmin.resolvePersistentAppAccount).mockResolvedValue(
      savedAccount(target.user.id),
    );
    vi.mocked(secureAdmin.requestPersistentFriendship).mockResolvedValue({
      id: "db-friend-request",
      requester_user_id: viewer.user.id,
      addressee_user_id: target.user.id,
      status: "pending",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    const response = await apiJson<{ request: { id: string; status: string } }>(
      "/api/friends/request",
      { method: "POST", token: viewer.token, body: { target: target.user.username } },
    );

    expect(response.status).toBe(201);
    expect(response.data.request).toMatchObject({ id: "db-friend-request", status: "pending" });
    expect(secureAdmin.requestPersistentFriendship).toHaveBeenCalledWith(
      viewer.user.id,
      target.user.id,
    );
    expect(secureAdmin.createPersistentNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientUserId: target.user.id,
        type: "friend_request",
        targetUrl: "/friends",
        dedupeKey: "friend-request:db-friend-request",
      }),
    );
  });

  it("marks incoming direct messages read for the signed-in accepted-friend conversation", async () => {
    const viewer = createAccount("ReadView");
    const friend = createAccount("ReadPeer");
    enableStoredSession(viewer);

    const response = await apiJson<{ ok: boolean }>("/api/messages/" + friend.user.id + "/read", {
      method: "POST",
      token: viewer.token,
    });

    expect(response.status).toBe(200);
    expect(response.data.ok).toBe(true);
    expect(secureAdmin.markPersistentDirectMessagesRead).toHaveBeenCalledWith(
      viewer.user.id,
      friend.user.id,
    );
  });

  it("cancels only the authenticated sender's pending friend request", async () => {
    const viewer = createAccount("CancelSender");
    const recipient = createAccount("CancelRecip");
    enableStoredSession(viewer);
    const friendshipId = "00000000-0000-4000-8000-000000000101";

    const response = await apiJson("/api/friends/cancel", {
      method: "POST",
      token: viewer.token,
      body: { friendshipId },
    });

    expect(response.status).toBe(200);
    expect(secureAdmin.cancelPersistentFriendRequest).toHaveBeenCalledWith({
      friendshipId,
      requesterUserId: viewer.user.id,
    });
    expect(serverStore.notifyPersistentFriendshipChanged).toBeDefined();
    expect(secureAdmin.removePersistentFriendship).not.toHaveBeenCalled();
    expect(recipient.user.id).not.toBe(viewer.user.id);
  });

  it("removes an accepted friend using the authenticated account identity", async () => {
    const viewer = createAccount("RemoveViewer");
    const friend = createAccount("RemoveFriend");
    enableStoredSession(viewer);

    const response = await apiJson("/api/friends/remove", {
      method: "POST",
      token: viewer.token,
      body: { userId: friend.user.id },
    });

    expect(response.status).toBe(200);
    expect(secureAdmin.removePersistentFriendship).toHaveBeenCalledWith(
      viewer.user.id,
      friend.user.id,
    );
    expect(secureAdmin.cancelPersistentFriendRequest).not.toHaveBeenCalled();
  });

  it("supports cancellation and removal in the in-memory store without allowing another sender to cancel", () => {
    const sender = createAccount("MemorySender");
    const recipient = createAccount("MemoryRecip");
    const senderUser = serverStore.requireUser(sender.token);
    const recipientUser = serverStore.requireUser(recipient.token);

    const outgoing = serverStore.sendFriendRequest(senderUser, recipientUser.username);
    expect(() => serverStore.cancelFriendRequest(recipientUser, outgoing.id)).toThrowError(
      AppError,
    );
    serverStore.cancelFriendRequest(senderUser, outgoing.id);
    expect(() => serverStore.cancelFriendRequest(senderUser, outgoing.id)).toThrowError(AppError);

    const secondRequest = serverStore.sendFriendRequest(senderUser, recipientUser.username);
    serverStore.respondFriendRequest(recipientUser, secondRequest.id, "accept");
    expect(serverStore.areAcceptedFriends(senderUser.id, recipientUser.id)).toBe(true);
    serverStore.removeFriend(senderUser, recipientUser.id);
    expect(serverStore.areAcceptedFriends(senderUser.id, recipientUser.id)).toBe(false);
  });

  it("enforces blocks in both directions across friend requests, messages, and calls", () => {
    const first = createAccount("BlockGuardA");
    const second = createAccount("BlockGuardB");
    const firstUser = serverStore.requireUser(first.token);
    const secondUser = serverStore.requireUser(second.token);

    const request = serverStore.sendFriendRequest(firstUser, secondUser.username);
    serverStore.respondFriendRequest(secondUser, request.id, "accept");
    serverStore.blockUser(firstUser, secondUser.id);

    expect(serverStore.areBlocked(firstUser.id, secondUser.id)).toBe(true);
    expect(serverStore.areBlocked(secondUser.id, firstUser.id)).toBe(true);
    expect(() => serverStore.sendFriendRequest(secondUser, firstUser.username)).toThrowError(
      AppError,
    );
    expect(() => serverStore.getDirectMessages(firstUser, secondUser.id)).toThrowError(AppError);
    expect(() =>
      serverStore.sendDirectMessage(secondUser, firstUser.id, "This must remain blocked."),
    ).toThrowError(AppError);
    expect(() => serverStore.startCall(firstUser, secondUser.id, "audio")).toThrowError(AppError);

    serverStore.unblockUser(firstUser, secondUser.id);
    expect(serverStore.areBlocked(firstUser.id, secondUser.id)).toBe(false);
    const allowedMessage = serverStore.sendDirectMessage(
      firstUser,
      secondUser.id,
      "Messaging is available after unblocking.",
    );
    expect(allowedMessage.body).toBe("Messaging is available after unblocking.");
  });

  it("persists a block and applies it to local realtime state", async () => {
    const viewer = createAccount("Blocker");
    const target = createAccount("Blocked");
    enableStoredSession(viewer);
    vi.mocked(secureAdmin.resolvePersistentAppAccount).mockResolvedValue(
      savedAccount(target.user.id),
    );

    const response = await apiJson("/api/friends/block", {
      method: "POST",
      token: viewer.token,
      body: { userId: target.user.id },
    });

    expect(response.status).toBe(200);
    expect(secureAdmin.createPersistentUserBlock).toHaveBeenCalledWith(
      viewer.user.id,
      target.user.id,
    );
    expect(serverStore.areBlocked(viewer.user.id, target.user.id)).toBe(true);
  });

  it("loads saved direct messages for accepted friends", async () => {
    const viewer = createAccount("Reader");
    const friend = createAccount("Writer");
    enableStoredSession(viewer);
    const messages = [
      {
        id: "db-message",
        senderId: friend.user.id,
        recipientId: viewer.user.id,
        body: "Saved message",
        createdAt: new Date().toISOString(),
      },
    ];
    vi.mocked(secureAdmin.listPersistentDirectMessages).mockResolvedValue(messages);

    const response = await apiJson<{ messages: typeof messages }>(
      `/api/messages/${friend.user.id}`,
      { token: viewer.token },
    );

    expect(response.status).toBe(200);
    expect(response.data.messages).toEqual(messages);
    expect(secureAdmin.listPersistentDirectMessages).toHaveBeenCalledWith(
      viewer.user.id,
      friend.user.id,
    );
  });

  it("rejects direct-message history reads without an authenticated session", async () => {
    const friendId = crypto.randomUUID();

    const response = await apiJson<{ code: string }>(`/api/messages/${friendId}`);

    expect(response.status).toBe(401);
    expect(response.data.code).toBe("UNAUTHORIZED");
    expect(secureAdmin.listPersistentDirectMessages).not.toHaveBeenCalled();
  });

  it("stores direct messages before publishing their realtime event", async () => {
    const viewer = createAccount("Sender");
    const friend = createAccount("Recipient");
    enableStoredSession(viewer);
    vi.mocked(secureAdmin.resolvePersistentAppAccount).mockResolvedValue(
      savedAccount(friend.user.id),
    );
    const message = {
      id: "saved-before-broadcast",
      senderId: viewer.user.id,
      recipientId: friend.user.id,
      body: "Hello from persistent storage",
      createdAt: new Date().toISOString(),
    };
    vi.mocked(secureAdmin.sendPersistentDirectMessage).mockResolvedValue(message);

    const response = await apiJson<{ message: typeof message }>(`/api/messages/${friend.user.id}`, {
      method: "POST",
      token: viewer.token,
      body: { body: message.body },
    });

    expect(response.status).toBe(201);
    expect(response.data.message).toEqual(message);
    expect(secureAdmin.sendPersistentDirectMessage).toHaveBeenCalledWith({
      senderUserId: viewer.user.id,
      recipientUserId: friend.user.id,
      body: message.body,
    });
    expect(serverStore.messages.some((entry) => entry.id === message.id)).toBe(true);
  });

  it("preserves the database age-separation denial for messaging", async () => {
    const teen = createAccount("TeenSender", 16);
    const adult = createAccount("AdultPeer", 24);
    enableStoredSession(teen);
    vi.mocked(secureAdmin.resolvePersistentAppAccount).mockResolvedValue(
      savedAccount(adult.user.id),
    );
    vi.mocked(secureAdmin.sendPersistentDirectMessage).mockRejectedValue(
      new AppError(403, "Age-group separation prevents this message.", "FORBIDDEN"),
    );

    const response = await apiJson<{ code: string }>(`/api/messages/${adult.user.id}`, {
      method: "POST",
      token: teen.token,
      body: { body: "Must be blocked" },
    });

    expect(response.status).toBe(403);
    expect(response.data.code).toBe("FORBIDDEN");
  });

  it("replays persistent notifications with a stable cursor scoped to the signed-in user", async () => {
    const viewer = createAccount("NotifyRead", 20);
    enableStoredSession(viewer);
    const page = {
      notifications: [
        {
          id: "00000000-0000-4000-8000-000000000010",
          userId: viewer.user.id,
          type: "direct_message" as const,
          title: "New message",
          body: "Open Messages to read your new direct message.",
          targetUrl: "/messages",
          metadata: {},
          readAt: null,
          createdAt: "2026-12-05T10:00:00.000Z",
        },
      ],
      nextCursor: "next-page-cursor",
      hasMore: true,
    };
    vi.mocked(secureAdmin.listPersistentNotificationsPage).mockResolvedValue(page);

    const response = await apiJson<typeof page>("/api/notifications?limit=20", {
      token: viewer.token,
    });

    expect(response.status).toBe(200);
    expect(response.data).toEqual(page);
    expect(secureAdmin.listPersistentNotificationsPage).toHaveBeenCalledWith(
      viewer.user.id,
      null,
      20,
    );
  });

  it("rejects invalid notification page sizes before querying storage", async () => {
    const viewer = createAccount("NotifyLimit", 20);
    enableStoredSession(viewer);

    const response = await apiJson<{ code: string }>("/api/notifications?limit=101", {
      token: viewer.token,
    });

    expect(response.status).toBe(400);
    expect(response.data.code).toBe("INVALID_NOTIFICATION_LIMIT");
    expect(secureAdmin.listPersistentNotificationsPage).not.toHaveBeenCalled();
  });

  it("delivers a friend message to the second user's SSE stream during the production launch hold", async () => {
    const originalNodeEnv = process.env["NODE_ENV"];
    process.env["NODE_ENV"] = "production";
    let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;

    try {
      const sender = createAccount("HoldSender", 16);
      const recipient = createAccount("HoldRecipient", 16);
      const sessions = new Map<
        string,
        {
          app_user_id: string;
          expires_at: string;
          account: ReturnType<typeof savedAccount>;
        }
      >();

      for (const account of [sender, recipient]) {
        const expiresAt = serverStore.getSessionExpiry(account.token);
        if (!expiresAt) throw new Error("Session expiry missing");
        sessions.set(account.token, {
          app_user_id: account.user.id,
          expires_at: new Date(expiresAt).toISOString(),
          account: savedAccount(account.user.id),
        });
      }

      vi.mocked(secureAdmin.findPersistentAppSession).mockImplementation(
        async (token) => sessions.get(token) ?? null,
      );
      vi.mocked(secureAdmin.resolvePersistentAppAccount).mockResolvedValue(
        savedAccount(recipient.user.id),
      );

      const streamResponse = await handleApiRequest(
        new Request("https://girlloop.example/api/realtime/stream", {
          headers: { authorization: `Bearer ${recipient.token}` },
        }),
      );
      if (!streamResponse?.body) throw new Error("Recipient SSE stream did not open");
      expect(streamResponse.status).toBe(200);
      expect(streamResponse.headers.get("content-type")).toContain("text/event-stream");

      reader = streamResponse.body.getReader();
      const decoder = new TextDecoder();

      const friends = await apiJson<{ friends: unknown[] }>("/api/friends", {
        token: sender.token,
      });
      expect(friends.status).toBe(200);

      const message = {
        id: "launch-hold-sse-message",
        senderId: sender.user.id,
        recipientId: recipient.user.id,
        body: "Live friend message",
        createdAt: new Date().toISOString(),
      };
      vi.mocked(secureAdmin.sendPersistentDirectMessage).mockResolvedValue(message);

      const sent = await apiJson<{ message: typeof message }>(
        `/api/messages/${recipient.user.id}`,
        {
          method: "POST",
          token: sender.token,
          body: { body: message.body },
        },
      );

      expect(sent.status).toBe(201);
      expect(sent.data.message).toEqual(message);
      expect(secureAdmin.sendPersistentDirectMessage).toHaveBeenCalledWith({
        senderUserId: sender.user.id,
        recipientUserId: recipient.user.id,
        body: message.body,
      });

      let recipientEvent = "";
      for (
        let attempt = 0;
        attempt < 6 && !recipientEvent.includes('"type":"dm:new"');
        attempt += 1
      ) {
        const next = await reader.read();
        if (next.done) break;
        recipientEvent += decoder.decode(next.value);
      }
      expect(recipientEvent).toContain('"type":"dm:new"');
      expect(recipientEvent).toContain(message.id);

      const randomChat = await handleApiRequest(
        new Request("https://girlloop.example/api/random-chat/join", {
          method: "POST",
          headers: { authorization: `Bearer ${sender.token}` },
        }),
      );
      expect(randomChat?.status).toBe(410);
    } finally {
      await reader?.cancel().catch(() => undefined);
      if (originalNodeEnv === undefined) {
        delete process.env["NODE_ENV"];
      } else {
        process.env["NODE_ENV"] = originalNodeEnv;
      }
    }
  });
  it("normalizes profile interests and languages and rejects malformed list entries", async () => {
    const viewer = createAccount("ProfList");
    enableStoredSession(viewer);

    const saved = await apiJson<{
      user: { interests: string[]; preferredLanguages: string[] };
    }>("/api/profile", {
      method: "PATCH",
      token: viewer.token,
      body: {
        interests: ["  Drawing ", "drawing", "Astronomy", ""],
        preferredLanguages: [" Hindi ", "hindi", "English"],
      },
    });

    expect(saved.status).toBe(200);
    expect(saved.data.user.interests).toEqual(["Drawing", "Astronomy"]);
    expect(saved.data.user.preferredLanguages).toEqual(["Hindi", "English"]);

    const malformed = createAccount("ProfBad");
    enableStoredSession(malformed);
    const beforeInvalidPatch = serverStore.users.get(malformed.user.id);
    if (!beforeInvalidPatch) throw new Error("Profile test account missing");
    const originalUsername = beforeInvalidPatch.username;
    const originalBio = beforeInvalidPatch.bio;
    const attemptedUsername = `Changed${crypto.randomUUID().slice(0, 8)}`;
    vi.mocked(secureAdmin.persistPersistentAppAccount).mockClear();

    const rejected = await apiJson<{ code: string }>("/api/profile", {
      method: "PATCH",
      token: malformed.token,
      body: {
        username: attemptedUsername,
        bio: "This must not be applied when another field is invalid.",
        interests: ["Reading", 42],
      },
    });

    expect(rejected.status).toBe(400);
    expect(rejected.data.code).toBe("INVALID_INTERESTS");
    const afterInvalidPatch = serverStore.users.get(malformed.user.id);
    expect(afterInvalidPatch?.username).toBe(originalUsername);
    expect(afterInvalidPatch?.bio).toBe(originalBio);
    expect(afterInvalidPatch?.interests).toEqual([]);
    expect(secureAdmin.persistPersistentAppAccount).toHaveBeenLastCalledWith(
      expect.objectContaining({
        profileData: expect.objectContaining({
          username: originalUsername,
          bio: originalBio,
          interests: [],
        }),
      }),
    );
  });

  it("removes old username aliases and rejects collisions after a successful rename", async () => {
    const renamed = createAccount("RenameTarget");
    const requester = createAccount("RenReq");
    enableStoredSession(renamed);

    const oldUsername = renamed.user.username;
    const newUsername = `Renamed${crypto.randomUUID().slice(0, 8)}`;
    const update = await apiJson<{ user: { username: string } }>("/api/profile", {
      method: "PATCH",
      token: renamed.token,
      body: { username: newUsername },
    });

    expect(update.status).toBe(200);
    expect(update.data.user.username).toBe(newUsername);
    expect(serverStore.usernameToUserId.get(oldUsername.toLowerCase())).toBeUndefined();
    expect(serverStore.usernameToUserId.get(newUsername.toLowerCase())).toBe(renamed.user.id);

    const requesterUser = serverStore.requireUser(requester.token);
    expect(() => serverStore.sendFriendRequest(requesterUser, oldUsername)).toThrowError(AppError);
    const request = serverStore.sendFriendRequest(requesterUser, newUsername);
    expect(request.status).toBe("pending");

    const collision = createAccount("RenCol");
    enableStoredSession(collision);
    const collisionResponse = await apiJson<{ code: string }>("/api/profile", {
      method: "PATCH",
      token: collision.token,
      body: { username: newUsername },
    });
    expect(collisionResponse.status).toBe(409);
    expect(collisionResponse.data.code).toBe("USERNAME_TAKEN");
    expect(serverStore.users.get(collision.user.id)?.username).toBe(collision.user.username);
  });

  it("rejects non-boolean privacy and notification preference values", async () => {
    const viewer = createAccount("PrefValid");
    enableStoredSession(viewer);

    const privacy = await apiJson<{ code: string }>("/api/settings/privacy", {
      method: "PATCH",
      token: viewer.token,
      body: { online: "false" },
    });
    expect(privacy.status).toBe(400);
    expect(privacy.data.code).toBe("INVALID_PRIVACY_SETTINGS");
    expect(serverStore.users.get(viewer.user.id)?.privacySettings.online).toBe(true);

    const notifications = await apiJson<{ code: string }>("/api/settings/notifications", {
      method: "PATCH",
      token: viewer.token,
      body: { showMessagePreview: 1 },
    });
    expect(notifications.status).toBe(400);
    expect(notifications.data.code).toBe("INVALID_NOTIFICATION_PREFERENCES");
    expect(serverStore.users.get(viewer.user.id)?.notificationPreferences.showMessagePreview).toBe(
      false,
    );
  });

  it("keeps adult-only preference filters unavailable to teen profiles", async () => {
    const teen = createAccount("TeenProfile", 16);
    enableStoredSession(teen);

    const response = await apiJson<{ code: string }>("/api/profile", {
      method: "PATCH",
      token: teen.token,
      body: { preferredMatchGender: "female" },
    });

    expect(response.status).toBe(403);
    expect(response.data.code).toBe("ADULT_ONLY_FEATURE");
    expect(serverStore.users.get(teen.user.id)?.preferredMatchGender).toBe("any");
  });

  it("rejects self-block requests before contacting persistent storage", async () => {
    const viewer = createAccount("SelfBlock");
    enableStoredSession(viewer);

    const response = await apiJson<{ code: string }>("/api/friends/block", {
      method: "POST",
      token: viewer.token,
      body: { userId: viewer.user.id },
    });

    expect(response.status).toBe(400);
    expect(response.data.code).toBe("INVALID_TARGET");
    expect(secureAdmin.createPersistentUserBlock).not.toHaveBeenCalled();
  });

  it("rejects unknown friend-request response actions instead of silently declining", async () => {
    const viewer = createAccount("BadAct");
    enableStoredSession(viewer);

    const response = await apiJson<{ code: string }>("/api/friends/respond", {
      method: "POST",
      token: viewer.token,
      body: { friendshipId: crypto.randomUUID(), action: "approve" },
    });

    expect(response.status).toBe(400);
    expect(response.data.code).toBe("INVALID_ACTION");
    expect(secureAdmin.respondPersistentFriendship).not.toHaveBeenCalled();
  });

  it("preserves persistent age-separation denials for friend requests", async () => {
    const adult = createAccount("AdultReq", 24);
    const teen = createAccount("TeenReq", 16);
    enableStoredSession(adult);
    vi.mocked(secureAdmin.resolvePersistentAppAccount).mockResolvedValue(
      savedAccount(teen.user.id),
    );
    vi.mocked(secureAdmin.requestPersistentFriendship).mockRejectedValue(
      new AppError(403, "Teens and adults use separate spaces.", "AGE_GROUP_MISMATCH"),
    );

    const response = await apiJson<{ code: string }>("/api/friends/request", {
      method: "POST",
      token: adult.token,
      body: { target: teen.user.id },
    });

    expect(response.status).toBe(403);
    expect(response.data.code).toBe("AGE_GROUP_MISMATCH");
    expect(secureAdmin.requestPersistentFriendship).toHaveBeenCalledWith(
      adult.user.id,
      teen.user.id,
    );
    expect(serverStore.areAcceptedFriends(adult.user.id, teen.user.id)).toBe(false);
  });

  it("starts a persistent friend call after a cold store and canonicalizes username targets", async () => {
    const caller = createAccount("PersistCallA");
    const friend = createAccount("PersistCallB");
    enableStoredSession(caller);
    vi.mocked(secureAdmin.resolvePersistentAppAccount).mockResolvedValue(
      savedAccount(friend.user.id),
    );
    vi.mocked(secureAdmin.getPersistentAppAccountsByIds).mockResolvedValue([
      savedAccount(friend.user.id),
    ]);
    vi.mocked(secureAdmin.startPersistentFriendCall).mockResolvedValue({
      id: "persistent-call-after-restart",
      callerId: caller.user.id,
      calleeId: friend.user.id,
      callType: "video",
      status: "calling",
      startedAt: new Date().toISOString(),
      answeredAt: null,
      endedAt: null,
      durationSeconds: 0,
      endReason: null,
    });

    const response = await apiJson<{
      call: { id: string; callerId: string; calleeId: string; callType: string };
    }>("/api/calls/start", {
      method: "POST",
      token: caller.token,
      body: { calleeId: friend.user.username, callType: "video" },
    });

    expect(response.status).toBe(201);
    expect(response.data.call).toMatchObject({
      id: "persistent-call-after-restart",
      callerId: caller.user.id,
      calleeId: friend.user.id,
      callType: "video",
    });
    expect(secureAdmin.startPersistentFriendCall).toHaveBeenCalledWith(
      caller.user.id,
      friend.user.id,
      "video",
      35,
    );
    expect(secureAdmin.listPersistentFriendshipsForUser).not.toHaveBeenCalled();
    expect(secureAdmin.listPersistentBlocksForUser).not.toHaveBeenCalled();
  });

  it("passes caller-side block decisions to the atomic persistent call guard", async () => {
    const caller = createAccount("PersistBlockA");
    const friend = createAccount("PersistBlockB");
    enableStoredSession(caller);
    vi.mocked(secureAdmin.resolvePersistentAppAccount).mockResolvedValue(
      savedAccount(friend.user.id),
    );
    vi.mocked(secureAdmin.startPersistentFriendCall).mockRejectedValue(
      new AppError(403, "Calls are blocked between these accounts.", "USER_BLOCKED"),
    );

    const response = await apiJson<{ code: string }>("/api/calls/start", {
      method: "POST",
      token: caller.token,
      body: { calleeId: friend.user.id, callType: "audio" },
    });

    expect(response.status).toBe(403);
    expect(response.data.code).toBe("USER_BLOCKED");
    expect(secureAdmin.startPersistentFriendCall).toHaveBeenCalledWith(
      caller.user.id,
      friend.user.id,
      "audio",
      35,
    );
  });

  it("passes recipient-side block decisions to the atomic persistent call guard", async () => {
    const caller = createAccount("IncomingBlockA");
    const friend = createAccount("IncomingBlockB");
    enableStoredSession(caller);
    vi.mocked(secureAdmin.resolvePersistentAppAccount).mockResolvedValue(
      savedAccount(friend.user.id),
    );
    vi.mocked(secureAdmin.startPersistentFriendCall).mockRejectedValue(
      new AppError(403, "Calls are blocked between these accounts.", "USER_BLOCKED"),
    );

    const response = await apiJson<{ code: string }>("/api/calls/start", {
      method: "POST",
      token: caller.token,
      body: { calleeId: friend.user.id, callType: "audio" },
    });

    expect(response.status).toBe(403);
    expect(response.data.code).toBe("USER_BLOCKED");
    expect(secureAdmin.startPersistentFriendCall).toHaveBeenCalledWith(
      caller.user.id,
      friend.user.id,
      "audio",
      35,
    );
  });

  it("rejects calls when the persistent friendship is no longer accepted", async () => {
    const caller = createAccount("NoFriendA");
    const formerFriend = createAccount("NoFriendB");
    enableStoredSession(caller);
    vi.mocked(secureAdmin.resolvePersistentAppAccount).mockResolvedValue(
      savedAccount(formerFriend.user.id),
    );
    vi.mocked(secureAdmin.startPersistentFriendCall).mockRejectedValue(
      new AppError(
        403,
        "Calls require an active, accepted friend in the same age group.",
        "FRIENDS_ONLY",
      ),
    );

    const response = await apiJson<{ code: string }>("/api/calls/start", {
      method: "POST",
      token: caller.token,
      body: { calleeId: formerFriend.user.id, callType: "audio" },
    });

    expect(response.status).toBe(403);
    expect(response.data.code).toBe("FRIENDS_ONLY");
  });

  it("rejects malformed call types instead of silently treating them as audio", async () => {
    const caller = createAccount("CallTypeGuard");
    enableStoredSession(caller);

    const response = await apiJson<{ code: string }>("/api/calls/start", {
      method: "POST",
      token: caller.token,
      body: { calleeId: crypto.randomUUID(), callType: "random" },
    });

    expect(response.status).toBe(400);
    expect(response.data.code).toBe("INVALID_CALL_TYPE");
    expect(secureAdmin.resolvePersistentAppAccount).not.toHaveBeenCalled();
  });

  it("cleans stale persistent calls before returning the active call", async () => {
    const viewer = createAccount("CallSweepA");
    enableStoredSession(viewer);
    vi.mocked(secureAdmin.getPersistentActiveFriendCallForUser).mockResolvedValue(null);

    const response = await apiJson<{ call: null }>("/api/calls/active", {
      token: viewer.token,
    });

    expect(response.status).toBe(200);
    expect(response.data.call).toBeNull();
    expect(secureAdmin.cleanupPersistentStaleFriendCalls).toHaveBeenCalledWith(viewer.user.id);
    expect(secureAdmin.getPersistentActiveFriendCallForUser).toHaveBeenCalledWith(viewer.user.id);
  });

  it("routes call transitions and WebRTC signals through persistent storage", async () => {
    const caller = createAccount("CallActA");
    const friend = createAccount("CallActB");
    enableStoredSession(caller);
    const callId = crypto.randomUUID();
    const persistedCall = {
      id: callId,
      callerId: caller.user.id,
      calleeId: friend.user.id,
      callType: "video" as const,
      status: "connecting" as const,
      startedAt: new Date().toISOString(),
      answeredAt: new Date().toISOString(),
      endedAt: null,
      durationSeconds: 0,
      endReason: null,
    };
    vi.mocked(secureAdmin.transitionPersistentFriendCall).mockResolvedValue(persistedCall);
    vi.mocked(secureAdmin.createPersistentFriendCallSignal).mockResolvedValue({
      id: 12,
      signal: {
        callId,
        senderId: caller.user.id,
        recipientId: friend.user.id,
        signalType: "ringing",
        payload: {},
        createdAt: new Date().toISOString(),
      },
    });

    const transition = await apiJson<{ call: { id: string; status: string } }>(
      "/api/calls/" + callId + "/accept",
      { method: "POST", token: caller.token },
    );
    expect(transition.status).toBe(200);
    expect(transition.data.call).toMatchObject({ id: callId, status: "connecting" });
    expect(secureAdmin.transitionPersistentFriendCall).toHaveBeenCalledWith(
      caller.user.id,
      callId,
      "accept",
      undefined,
    );

    const signal = await apiJson<{ ok: boolean }>("/api/calls/" + callId + "/signal", {
      method: "POST",
      token: caller.token,
      body: { signalType: "ringing", payload: {} },
    });
    expect(signal.status).toBe(200);
    expect(signal.data.ok).toBe(true);
    expect(secureAdmin.createPersistentFriendCallSignal).toHaveBeenCalledWith(
      callId,
      caller.user.id,
      "ringing",
      {},
    );
  });

  it("streams persisted incoming friend calls and recipient-scoped signals", async () => {
    const caller = createAccount("StreamCallA");
    const recipient = createAccount("StreamCallB");
    enableStoredSession(recipient);
    const callId = crypto.randomUUID();
    const startedAt = new Date().toISOString();
    vi.mocked(secureAdmin.getPersistentLatestFriendCallForUser).mockResolvedValue({
      call: {
        id: callId,
        callerId: caller.user.id,
        calleeId: recipient.user.id,
        callType: "audio",
        status: "calling",
        startedAt,
        answeredAt: null,
        endedAt: null,
        durationSeconds: 0,
        endReason: null,
      },
      updatedAt: startedAt,
    });
    vi.mocked(secureAdmin.getPersistentCallSignalCursor).mockResolvedValue(0);
    vi.mocked(secureAdmin.getPersistentAppAccountsByIds).mockResolvedValue([
      savedAccount(caller.user.id),
    ]);
    vi.mocked(secureAdmin.listPersistentFriendCallSignalsAfter)
      .mockResolvedValueOnce([
        {
          id: 7,
          signal: {
            callId,
            senderId: caller.user.id,
            recipientId: recipient.user.id,
            signalType: "ringing",
            payload: {},
            createdAt: startedAt,
          },
        },
      ])
      .mockResolvedValue([]);

    let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
    try {
      const streamResponse = await handleApiRequest(
        new Request("https://girlloop.example/api/realtime/stream", {
          headers: { authorization: "Bearer " + recipient.token },
        }),
      );
      if (!streamResponse?.body) throw new Error("Persistent SSE stream did not open");
      expect(streamResponse.status).toBe(200);
      reader = streamResponse.body.getReader();

      const decoder = new TextDecoder();
      let received = "";
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const next = await reader.read();
        if (next.done) break;
        received += decoder.decode(next.value);
        if (
          received.includes('"type":"call:incoming"') &&
          received.includes('"type":"call:signal"')
        ) {
          break;
        }
      }

      expect(received).toContain('"type":"call:incoming"');
      expect(received).toContain('"type":"call:signal"');
      expect(received).toContain("id: 7");
      expect(received).toContain(caller.user.username);
    } finally {
      await reader?.cancel().catch(() => undefined);
    }
  });
});
