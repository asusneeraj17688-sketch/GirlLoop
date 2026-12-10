import { afterEach, describe, expect, it, vi } from "vitest";
import { handleApiRequest } from "@/server/api-router";
import type { RandomChatMessage, RandomChatSession } from "@/lib/types";
import { serverStore } from "@/server/store";

function createProviderVerifiedAdultGuest(name: string, gender: "male" | "female" = "female") {
  const result = serverStore.verifyAge({
    age: 27,
    name,
    gender,
    adultSelfDeclaration: true,
  });
  const user = serverStore.requireUser(result.token);

  // Synthetic fixture representing a successful independent provider callback.
  // No application flow can set these fields from the self-declaration form.
  user.ageVerified = true;
  user.ageVerifiedAt = new Date().toISOString();
  user.ageVerificationSource = "independent_provider";
  return user;
}

function tokenFor(userId: string): string {
  const session = [...serverStore.sessions.values()].find((entry) => entry.userId === userId);
  if (!session) throw new Error("Synthetic test session was not found.");
  return session.token;
}

function createProviderVerifiedAdultMember(name: string, gender: "male" | "female" = "female") {
  const result = serverStore.signup({
    email: `${name.toLowerCase()}@example.com`,
    password: "random-chat-test-password",
    username: name,
    gender,
    age: 27,
    adultSelfDeclaration: true,
  });
  const user = serverStore.requireUser(result.token);
  // Synthetic fixture only: this is not an application-facing age-verification flow.
  user.ageVerified = true;
  user.ageVerifiedAt = new Date().toISOString();
  user.ageVerificationSource = "independent_provider";
  user.isPremium = true;
  user.premiumStatus = "active";
  user.premiumPlanName = "GirlLoop Premium";
  user.premiumActivatedAt = new Date().toISOString();
  user.premiumExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  return user;
}

async function randomChatApi<T = Record<string, unknown>>(
  path: string,
  token: string,
  method = "GET",
  body?: unknown,
): Promise<{ status: number; data: T }> {
  const headers = new Headers({ authorization: `Bearer ${token}` });
  if (body !== undefined) headers.set("content-type", "application/json");
  const response = await handleApiRequest(
    new Request(`http://localhost:3000${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    }),
  );
  if (!response) throw new Error(`No response for ${path}`);
  return { status: response.status, data: (await response.json()) as T };
}

afterEach(() => {
  for (const session of serverStore.randomChatSessions.values()) {
    if (session.status !== "connected") continue;
    const participant = serverStore.users.get(session.userAId);
    if (participant) serverStore.endRandomChatSession(participant, session.id, "ended");
  }
  serverStore.randomChatQueue = [];
  vi.unstubAllEnvs();
});

describe("Random Chat development engine", () => {
  it("does not treat an adult self-declaration as independent age assurance", () => {
    const result = serverStore.verifyAge({
      age: 26,
      name: "DeclarationOnly",
      gender: "male",
      adultSelfDeclaration: true,
    });
    const user = serverStore.requireUser(result.token);

    expect(user.ageGroup).toBe("adult");
    expect(user.ageVerified).toBe(false);
    expect(user.ageVerifiedAt).toBeNull();
    expect(() => serverStore.joinRandomChatQueue(user)).toThrowError(
      expect.objectContaining({ code: "AGE_VERIFICATION_REQUIRED" }),
    );
    expect(serverStore.randomChatQueue.some((entry) => entry.userId === user.id)).toBe(false);
  });

  it("queues a provider-verified adult guest once and atomically matches a second eligible account", () => {
    const first = createProviderVerifiedAdultGuest("MatchFirst");
    const second = createProviderVerifiedAdultGuest("MatchSecond");
    const firstEvents: string[] = [];
    const secondEvents: string[] = [];
    const unsubscribeFirst = serverStore.subscribe(first.id, (event) =>
      firstEvents.push(event.type),
    );
    const unsubscribeSecond = serverStore.subscribe(second.id, (event) =>
      secondEvents.push(event.type),
    );

    try {
      expect(serverStore.joinRandomChatQueue(first)).toEqual({
        status: "searching",
        session: null,
      });
      expect(serverStore.joinRandomChatQueue(first)).toEqual({
        status: "searching",
        session: null,
      });
      expect(serverStore.randomChatQueue.filter((entry) => entry.userId === first.id)).toHaveLength(
        1,
      );

      const matched = serverStore.joinRandomChatQueue(second);
      expect(matched.status).toBe("matched");
      expect(matched.session).toMatchObject({
        status: "connected",
        userAId: first.id,
        userBId: second.id,
        messages: [],
      });
      expect(matched.session?.id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      );
      expect(serverStore.getActiveRandomChat(first)?.id).toBe(matched.session?.id);
      expect(serverStore.getActiveRandomChat(second)?.id).toBe(matched.session?.id);
      expect(serverStore.randomChatQueue.some((entry) => entry.userId === first.id)).toBe(false);
      expect(serverStore.randomChatQueue.some((entry) => entry.userId === second.id)).toBe(false);
      expect(firstEvents.filter((type) => type === "random-chat:matched")).toHaveLength(1);
      expect(secondEvents.filter((type) => type === "random-chat:matched")).toHaveLength(1);
    } finally {
      unsubscribeFirst();
      unsubscribeSecond();
    }
  });

  it("authorizes session members only and broadcasts validated text messages to both participants", () => {
    const first = createProviderVerifiedAdultGuest("MessageFirst");
    const second = createProviderVerifiedAdultGuest("MessageSecond");
    const outsider = createProviderVerifiedAdultGuest("MessageOutsider");
    const receiverEvents: string[] = [];
    const unsubscribe = serverStore.subscribe(second.id, (event) => {
      if (event.type === "random-chat:message") receiverEvents.push(event.message.body);
    });

    try {
      serverStore.joinRandomChatQueue(first);
      const match = serverStore.joinRandomChatQueue(second);
      const sessionId = match.session?.id;
      expect(sessionId).toBeTruthy();

      const message = serverStore.sendRandomChatMessage(first, sessionId!, "  Hello there  ");
      expect(message).toMatchObject({
        sessionId,
        senderId: first.id,
        body: "Hello there",
      });
      expect(receiverEvents).toEqual(["Hello there"]);
      expect(() => serverStore.sendRandomChatMessage(outsider, sessionId!, "intrude")).toThrowError(
        expect.objectContaining({ code: "SESSION_FORBIDDEN" }),
      );
      expect(() => serverStore.sendRandomChatMessage(first, sessionId!, "   ")).toThrowError(
        expect.objectContaining({ code: "INVALID_MESSAGE" }),
      );
      expect(() =>
        serverStore.sendRandomChatMessage(first, sessionId!, "x".repeat(2001)),
      ).toThrowError(expect.objectContaining({ code: "INVALID_MESSAGE" }));
      for (let index = 0; index < 19; index += 1) {
        serverStore.sendRandomChatMessage(first, sessionId!, `message ${index}`);
      }
      expect(() =>
        serverStore.sendRandomChatMessage(first, sessionId!, "one too many"),
      ).toThrowError(expect.objectContaining({ code: "RATE_LIMITED" }));
    } finally {
      unsubscribe();
    }
  });

  it("skips the current peer, prevents immediate rematching, and finds the next queued partner", () => {
    const first = createProviderVerifiedAdultGuest("SkipFirst");
    const skipped = createProviderVerifiedAdultGuest("SkipSecond");
    const next = createProviderVerifiedAdultGuest("SkipThird");

    serverStore.joinRandomChatQueue(first);
    const original = serverStore.joinRandomChatQueue(skipped);
    expect(original.status).toBe("matched");

    const transition = serverStore.nextRandomChat(first, original.session!.id);
    expect(transition.status).toBe("searching");
    expect(transition.chatSkipCount).toBe(1);
    expect(serverStore.getActiveRandomChat(skipped)).toBeNull();

    const nextMatch = serverStore.joinRandomChatQueue(next);
    expect(nextMatch.status).toBe("matched");
    expect(nextMatch.session?.userAId).toBe(first.id);
    expect(nextMatch.session?.userBId).toBe(next.id);
    expect(nextMatch.session?.userBId).not.toBe(skipped.id);
  });

  it("uses the existing friend-request and acceptance flow for matched peers", async () => {
    vi.stubEnv("NODE_ENV", "test");
    const first = createProviderVerifiedAdultGuest("RandomChatFriendFirst", "male");
    const second = createProviderVerifiedAdultGuest("RandomChatFriendSecond", "female");
    expect(serverStore.joinRandomChatQueue(first).status).toBe("searching");
    const match = serverStore.joinRandomChatQueue(second);
    expect(match.status).toBe("matched");

    const request = await randomChatApi<{ request: { id: string; status: string } }>(
      "/api/friends/request",
      tokenFor(first.id),
      "POST",
      { target: second.id },
    );
    expect(request.status).toBe(201);
    expect(request.data.request.status).toBe("pending");

    const accepted = await randomChatApi("/api/friends/respond", tokenFor(second.id), "POST", {
      friendshipId: request.data.request.id,
      action: "accept",
    });
    expect(accepted.status).toBe(200);

    const friends = await randomChatApi<{ friends: Array<{ id: string }> }>(
      "/api/friends",
      tokenFor(first.id),
    );
    expect(friends.data.friends.some((friend) => friend.id === second.id)).toBe(true);
  });

  it("disconnects both sides, prevents blocked pairs from rematching, and removes stale queue entries", () => {
    const first = createProviderVerifiedAdultGuest("BlockFirst");
    const second = createProviderVerifiedAdultGuest("BlockSecond");

    serverStore.joinRandomChatQueue(first);
    const matched = serverStore.joinRandomChatQueue(second);
    const sessionId = matched.session!.id;

    serverStore.blockUser(first, second.id);
    expect(serverStore.randomChatSessions.get(sessionId)?.status).toBe("ended");
    expect(serverStore.getActiveRandomChat(first)).toBeNull();
    expect(serverStore.getActiveRandomChat(second)).toBeNull();

    expect(serverStore.joinRandomChatQueue(first).status).toBe("searching");
    expect(serverStore.joinRandomChatQueue(second).status).toBe("searching");
    expect(serverStore.randomChatQueue).toHaveLength(2);

    for (const entry of serverStore.randomChatQueue) {
      entry.lastSeenAt = Date.now() - 36_000;
    }
    serverStore.cleanupStaleRandomChat();
    expect(serverStore.randomChatQueue).toHaveLength(0);
  });

  it("rejects teen accounts and moderation-restricted accounts even with a synthetic verified marker", () => {
    const teenResult = serverStore.verifyAge({
      age: 16,
      name: "TeenBlocked",
      gender: "female",
    });
    const teen = serverStore.requireUser(teenResult.token);
    teen.ageVerified = true;
    teen.ageVerifiedAt = new Date().toISOString();
    teen.ageVerificationSource = "independent_provider";
    expect(() => serverStore.joinRandomChatQueue(teen)).toThrowError(
      expect.objectContaining({ code: "AGE_VERIFICATION_REQUIRED" }),
    );

    const restricted = createProviderVerifiedAdultGuest("RestrictedChat");
    restricted.chatRestricted = true;
    expect(() => serverStore.joinRandomChatQueue(restricted)).toThrowError(
      expect.objectContaining({ code: "CHAT_RESTRICTED" }),
    );
  });

  it("falls back from a Premium gender preference after two unsuccessful queue heartbeats", () => {
    const seeker = createProviderVerifiedAdultMember("PremiumFallbackSeeker", "female");
    const other = createProviderVerifiedAdultGuest("PremiumFallbackCandidate", "female");
    seeker.preferredMatchGender = "male";

    expect(serverStore.joinRandomChatQueue(seeker).status).toBe("searching");
    expect(serverStore.joinRandomChatQueue(other).status).toBe("searching");

    const firstHeartbeat = serverStore.heartbeatRandomChatQueue(seeker);
    expect(firstHeartbeat.waiting).toBe(true);
    expect(firstHeartbeat.session).toBeNull();

    const secondHeartbeat = serverStore.heartbeatRandomChatQueue(seeker);
    expect(secondHeartbeat.waiting).toBe(false);
    expect(secondHeartbeat.session?.status).toBe("connected");
    expect(new Set([secondHeartbeat.session?.userAId, secondHeartbeat.session?.userBId])).toEqual(
      new Set([seeker.id, other.id]),
    );
  });

  it("keeps a Premium preferred gender ahead of older FIFO candidates after broad fallback", () => {
    const seeker = createProviderVerifiedAdultMember("PremiumPrefSeeker", "male");
    const olderFallback = createProviderVerifiedAdultGuest("FallbackOlder", "male");
    const preferredCandidate = createProviderVerifiedAdultGuest("FallbackPreferred", "female");
    seeker.preferredMatchGender = "female";

    expect(serverStore.joinRandomChatQueue(olderFallback).status).toBe("searching");
    expect(serverStore.joinRandomChatQueue(seeker).status).toBe("searching");

    const seekerQueueEntry = serverStore.randomChatQueue.find(
      (entry) => entry.userId === seeker.id,
    );
    expect(seekerQueueEntry).toBeDefined();
    seekerQueueEntry!.searchAttempts = 2;

    // This entry represents a later queue arrival. Direct queue seeding avoids
    // the incoming user being paired before the fallback-priority assertion.
    serverStore.randomChatQueue.push({
      userId: preferredCandidate.id,
      joinedAt: Date.now() + 1_000,
      lastSeenAt: Date.now(),
      preferredGender: "any",
      preferredAgeRange: "any",
      recentSkippedIds: new Map(),
      searchAttempts: 0,
    });

    const result = serverStore.heartbeatRandomChatQueue(seeker);
    expect(result.session?.status).toBe("connected");
    expect(new Set([result.session?.userAId, result.session?.userBId])).toEqual(
      new Set([seeker.id, preferredCandidate.id]),
    );
    expect(result.session?.userAId).not.toBe(olderFallback.id);
    expect(result.session?.userBId).not.toBe(olderFallback.id);
  });

  it("falls back to general matching when a saved Premium preference outlives its entitlement", () => {
    const expiredPremium = createProviderVerifiedAdultMember("ExpiredPremiumPreference", "female");
    const basicEligible = createProviderVerifiedAdultGuest("BasicEligibleCandidate", "female");
    expiredPremium.premiumStatus = "expired";
    expiredPremium.premiumExpiresAt = new Date(Date.now() - 1000).toISOString();
    expiredPremium.preferredMatchGender = "male";
    expiredPremium.preferredMatchAgeRange = "18-22";

    expect(serverStore.joinRandomChatQueue(expiredPremium).status).toBe("searching");
    const match = serverStore.joinRandomChatQueue(basicEligible);
    expect(match.status).toBe("matched");
    expect(new Set([match.session?.userAId, match.session?.userBId])).toEqual(
      new Set([expiredPremium.id, basicEligible.id]),
    );
  });

  it("enforces 10 free skips per rolling day and promotes free users on their tenth skip", () => {
    const skipHistory = Reflect.get(serverStore, "randomChatSkipHistory") as Map<string, number[]>;
    const free = createProviderVerifiedAdultGuest("FreeSkipCap");
    skipHistory.set(
      free.id,
      Array.from({ length: 10 }, () => Date.now() - 1000),
    );
    expect(() => serverStore.nextRandomChat(free)).toThrowError(
      expect.objectContaining({ code: "FREE_SKIP_LIMIT_REACHED" }),
    );

    const premium = createProviderVerifiedAdultMember("PremiumUnlimitedSkips");
    skipHistory.set(
      premium.id,
      Array.from({ length: 25 }, () => Date.now() - 1000),
    );
    expect(serverStore.nextRandomChat(premium).status).toBe("searching");
    serverStore.leaveRandomChatQueue(premium);

    const tenthSkip = createProviderVerifiedAdultGuest("FreeTenthSkip");
    const partner = createProviderVerifiedAdultGuest("FreeTenthSkipPartner");
    tenthSkip.chatSkipCount = 9;
    skipHistory.set(
      tenthSkip.id,
      Array.from({ length: 9 }, () => Date.now() - 1000),
    );
    serverStore.joinRandomChatQueue(tenthSkip);
    const match = serverStore.joinRandomChatQueue(partner);
    expect(match.status).toBe("matched");

    const next = serverStore.nextRandomChat(tenthSkip, match.session!.id);
    expect(next.chatSkipCount).toBe(10);
    expect(next.showPremiumPromo).toBe(true);
  });

  it("connects the existing Random Chat API to queue, live messages, and disconnect events", async () => {
    vi.stubEnv("NODE_ENV", "test");
    const first = createProviderVerifiedAdultGuest("RandomApiFirst");
    const second = createProviderVerifiedAdultGuest("RandomApiSecond");
    const delivered: string[] = [];
    const unsubscribe = serverStore.subscribe(second.id, (event) => {
      if (event.type === "random-chat:message") delivered.push(event.message.body);
    });

    try {
      const firstJoin = await randomChatApi<{
        status: string;
        session: RandomChatSession | null;
      }>("/api/random-chat/join", tokenFor(first.id), "POST", {});
      expect(firstJoin.status).toBe(200);
      expect(firstJoin.data.status).toBe("searching");

      const secondJoin = await randomChatApi<{
        status: string;
        session: RandomChatSession | null;
      }>("/api/random-chat/join", tokenFor(second.id), "POST", {});
      expect(secondJoin.status).toBe(200);
      expect(secondJoin.data.status).toBe("matched");
      const sessionId = secondJoin.data.session?.id;
      expect(sessionId).toBeTruthy();

      const sent = await randomChatApi<{ message: RandomChatMessage }>(
        `/api/random-chat/${sessionId}/message`,
        tokenFor(first.id),
        "POST",
        { body: "hello through the API" },
      );
      expect(sent.status).toBe(201);
      expect(delivered).toEqual(["hello through the API"]);

      const ended = await randomChatApi(
        `/api/random-chat/${sessionId}/end`,
        tokenFor(second.id),
        "POST",
        { reason: "disconnected" },
      );
      expect(ended.status).toBe(200);
      expect(serverStore.getActiveRandomChat(first)).toBeNull();
      expect(serverStore.getActiveRandomChat(second)).toBeNull();
    } finally {
      unsubscribe();
    }
  });

  it("keeps production store methods and the public API fail-closed", async () => {
    const adult = createProviderVerifiedAdultGuest("ProductionBlocked");
    vi.stubEnv("NODE_ENV", "production");

    expect(() => serverStore.joinRandomChatQueue(adult)).toThrowError(
      expect.objectContaining({ code: "SAFE_MODE_DISABLED" }),
    );

    for (const path of ["/api/random-chat/active", "/api/random-chat/join"]) {
      const response = await handleApiRequest(
        new Request(`https://girlloop.example${path}`, {
          method: path.endsWith("/active") ? "GET" : "POST",
        }),
      );
      expect(response?.status).toBe(410);
      await expect(response?.json()).resolves.toMatchObject({ code: "SAFE_MODE_DISABLED" });
    }
  });
});
