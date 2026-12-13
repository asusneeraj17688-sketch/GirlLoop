import { afterEach, describe, expect, it, vi } from "vitest";
import { serverStore, AppError } from "@/server/store";
import { getSafeCallingEnvStatus } from "@/server/ice-config";

describe("Optional interests & Real-time calling backend", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("reports the exact missing TURN configuration names without exposing secret values", () => {
    vi.stubEnv("TURN_SERVER_URLS", "");
    vi.stubEnv("TURN_STATIC_SECRET", "");
    vi.stubEnv("TURN_USERNAME", "");
    vi.stubEnv("TURN_CREDENTIAL", "");

    const missing = getSafeCallingEnvStatus();
    expect(missing.turnEnvConfigured).toBe(false);
    expect(missing.turnMissingEnvironmentVariables).toEqual([
      "TURN_SERVER_URLS",
      "TURN_STATIC_SECRET or both TURN_USERNAME and TURN_CREDENTIAL",
    ]);
    expect(JSON.stringify(missing)).not.toContain("test-secret");
  });

  it("recognizes a complete TURN environment without returning relay credentials", () => {
    vi.stubEnv("TURN_SERVER_URLS", "turn:relay.example.test:3478");
    vi.stubEnv("TURN_STATIC_SECRET", "test-secret-not-a-real-credential");
    vi.stubEnv("TURN_USERNAME", "");
    vi.stubEnv("TURN_CREDENTIAL", "");

    const configured = getSafeCallingEnvStatus();
    expect(configured.turnEnvConfigured).toBe(true);
    expect(configured.turnMissingEnvironmentVariables).toEqual([]);
    expect(JSON.stringify(configured)).not.toContain("test-secret-not-a-real-credential");
  });
  it("rejects malformed TURN URL entries even when another relay URL is valid", () => {
    vi.stubEnv("TURN_SERVER_URLS", "turn:relay.example.test:70000,https://not-a-turn-server.test");
    vi.stubEnv("TURN_STATIC_SECRET", "not-a-real-secret");
    vi.stubEnv("TURN_USERNAME", "");
    vi.stubEnv("TURN_CREDENTIAL", "");

    const status = getSafeCallingEnvStatus();
    expect(status.turnEnvConfigured).toBe(false);
    expect(status.turnInvalidUrlCount).toBe(2);
    expect(status.turnMissingEnvironmentVariables).toContain("TURN_SERVER_URLS");
    expect(JSON.stringify(status)).not.toContain("not-a-real-secret");
  });

  it("requires both static TURN username and credential when no shared secret is configured", () => {
    vi.stubEnv("TURN_SERVER_URLS", "turn:relay.example.test:3478?transport=udp");
    vi.stubEnv("TURN_STATIC_SECRET", "");
    vi.stubEnv("TURN_USERNAME", "relay-user");
    vi.stubEnv("TURN_CREDENTIAL", "");

    const status = getSafeCallingEnvStatus();
    expect(status.turnEnvConfigured).toBe(false);
    expect(status.turnInvalidUrlCount).toBe(0);
    expect(status.turnMissingEnvironmentVariables).toEqual([
      "TURN_STATIC_SECRET or both TURN_USERNAME and TURN_CREDENTIAL",
    ]);
  });

  it("allows registration and discovery with zero interests, and switches cleanly when interests are added", () => {
    const u1 = serverStore.signup({
      email: "opt1@example.com",
      password: "password123",
      username: "opt_user_1",
      gender: "female",
      ageGroup: "adult",
      adultSelfDeclaration: true,
      interests: [],
    });
    const u2 = serverStore.signup({
      email: "opt2@example.com",
      password: "password123",
      username: "opt_user_2",
      gender: "lesbian",
      ageGroup: "adult",
      adultSelfDeclaration: true,
      interests: ["Music", "Art"],
    });

    expect(u1.user.interests).toEqual([]);

    const s1 = serverStore.requireUser(u1.token);
    const generalDisc = serverStore.getDiscovery(s1);
    expect(generalDisc.mode).toBe("general-discovery");
    expect(generalDisc.users.some((u) => u.id === u2.user.id)).toBe(true);

    serverStore.updateProfile(s1, { interests: ["Music"] });
    const matchedDisc = serverStore.getDiscovery(s1);
    expect(matchedDisc.mode).toBe("interest-matched");
    const foundU2 = matchedDisc.users.find((u) => u.id === u2.user.id);
    expect(foundU2?.sharedInterests).toEqual(["Music"]);

    // Can clear interests back to empty without error
    const cleared = serverStore.updateProfile(s1, { interests: [] });
    expect(cleared.interests).toEqual([]);
  });

  it("enforces accepted-friends-only, teen/adult separation, busy, missed, audio & video calls, and admin controls", () => {
    const aliceAuth = serverStore.signup({
      email: "alice_call@example.com",
      password: "password123",
      username: "alice_call",
      gender: "female",
      ageGroup: "adult",
      adultSelfDeclaration: true,
    });
    const bobAuth = serverStore.signup({
      email: "bob_call@example.com",
      password: "password123",
      username: "bob_call",
      gender: "male",
      ageGroup: "adult",
      adultSelfDeclaration: true,
    });
    const charlieAuth = serverStore.signup({
      email: "charlie_call@example.com",
      password: "password123",
      username: "charlie_call",
      gender: "gay",
      ageGroup: "adult",
      adultSelfDeclaration: true,
    });
    const teenAuth = serverStore.signup({
      email: "teen_call@example.com",
      password: "password123",
      username: "teen_call",
      gender: "both",
      ageGroup: "teen",
    });

    const alice = serverStore.requireUser(aliceAuth.token);
    const bob = serverStore.requireUser(bobAuth.token);
    const charlie = serverStore.requireUser(charlieAuth.token);
    const teen = serverStore.requireUser(teenAuth.token);

    // 1. Teen and adult cannot connect or call
    expect(() => serverStore.sendFriendRequest(alice, teen.username)).toThrowError(AppError);
    expect(() => serverStore.startCall(alice, teen.id, "audio")).toThrowError(AppError);

    // 2. Non-friends cannot call
    expect(() => serverStore.startCall(alice, bob.id, "audio")).toThrowError(AppError);

    // 3. Become accepted friends (alice <-> bob, alice <-> charlie, bob <-> charlie)
    const req1 = serverStore.sendFriendRequest(alice, bob.username);
    serverStore.respondFriendRequest(bob, req1.id, "accept");
    const req2 = serverStore.sendFriendRequest(alice, charlie.username);
    serverStore.respondFriendRequest(charlie, req2.id, "accept");
    const req3 = serverStore.sendFriendRequest(charlie, bob.username);
    serverStore.respondFriendRequest(bob, req3.id, "accept");

    // 4. Audio call lifecycle + busy user check
    const audioCall = serverStore.startCall(alice, bob.id, "audio");
    expect(audioCall.callType).toBe("audio");
    expect(audioCall.status).toBe("calling");

    // Charlie tries calling Bob while Bob is in a call -> busy
    expect(() => serverStore.startCall(charlie, bob.id, "audio")).toThrowError(
      /busy on another call/i,
    );

    serverStore.markRinging(bob, audioCall.id);
    const accepted = serverStore.acceptCall(bob, audioCall.id);
    expect(accepted.status).toBe("connecting");
    const connected = serverStore.markConnected(alice, audioCall.id);
    expect(connected.status).toBe("connected");
    const ended = serverStore.endCall(alice, audioCall.id);
    expect(ended.status).toBe("ended");

    // 5. Video call + missed call notification when caller cancels before answer
    const videoCall = serverStore.startCall(alice, bob.id, "video");
    expect(videoCall.callType).toBe("video");
    const missed = serverStore.endCall(alice, videoCall.id);
    expect(missed.status).toBe("missed");

    const bobNotifications = serverStore.listNotifications(bob);
    expect(bobNotifications.some((n) => n.type === "missed_video_call")).toBe(true);

    // 6. Admin controls: disable video calling independently while audio remains enabled
    vi.stubEnv("ADMIN_EMAILS", "alice_call@example.com");
    const admin = serverStore.claimAdmin(alice);
    expect(admin.role).toBe("admin");
    serverStore.updateCallingSettings(alice, {
      audioCallingEnabled: true,
      videoCallingEnabled: false,
    });
    expect(() => serverStore.startCall(alice, bob.id, "video")).toThrowError(
      /Video calling is currently disabled/i,
    );
    const audioOnlyCall = serverStore.startCall(alice, bob.id, "audio");
    serverStore.declineCall(bob, audioOnlyCall.id);

    // Re-enable video calling and test call report + restriction
    serverStore.updateCallingSettings(alice, { videoCallingEnabled: true });
    const report = serverStore.submitCallReport(bob, {
      reportedUserId: charlie.id,
      callType: "video",
      reason: "Inappropriate behavior",
    });
    serverStore.reviewCallReport(alice, report.id, {
      status: "action_taken",
      restrictCalls: true,
    });
    expect(() => serverStore.startCall(charlie, alice.id, "audio")).toThrowError(
      /calling access is restricted/i,
    );
  });

  it("rejects malformed friend-call SDP and ICE signals before relaying them", () => {
    const senderAuth = serverStore.signup({
      email: "signal_sender@example.com",
      password: "password123",
      username: "SignalSender",
      gender: "female",
      age: 24,

      adultSelfDeclaration: true,
    });
    const recipientAuth = serverStore.signup({
      email: "signal_recipient@example.com",
      password: "password123",
      username: "SignalRecipient",
      gender: "male",
      age: 24,

      adultSelfDeclaration: true,
    });
    const sender = serverStore.requireUser(senderAuth.token);
    const recipient = serverStore.requireUser(recipientAuth.token);
    const request = serverStore.sendFriendRequest(sender, recipient.username);
    serverStore.respondFriendRequest(recipient, request.id, "accept");
    const call = serverStore.startCall(sender, recipient.id, "video");

    expect(() => serverStore.relaySignal(sender, call.id, "offer", {})).toThrowError(
      expect.objectContaining({ code: "INVALID_SIGNAL_PAYLOAD" }),
    );
    expect(() =>
      serverStore.relaySignal(sender, call.id, "ice-candidate", {
        candidate: { candidate: "x".repeat(9 * 1024) },
      }),
    ).toThrowError(expect.objectContaining({ code: "INVALID_SIGNAL_PAYLOAD" }));
    expect(() =>
      serverStore.relaySignal(sender, call.id, "offer", {
        sdp: { type: "offer", sdp: "x".repeat(65 * 1024) },
      }),
    ).toThrowError(expect.objectContaining({ code: "SIGNAL_TOO_LARGE" }));

    expect(() =>
      serverStore.relaySignal(sender, call.id, "offer", {
        sdp: { type: "offer", sdp: "v=0\\r\\no=- 1 1 IN IP4 127.0.0.1" },
      }),
    ).not.toThrow();
  });
});
