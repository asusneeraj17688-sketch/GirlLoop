import { describe, expect, it } from "vitest";

import { isSafeDuringProductionLaunchHold } from "@/server/launch-gates";

describe("friend messaging routes during the production launch hold", () => {
  it.each([
    ["GET", "/api/auth/me"],
    ["GET", "/api/friends"],
    ["GET", "/api/friends/search"],
    ["POST", "/api/friends/request"],
    ["POST", "/api/friends/respond"],
    ["POST", "/api/friends/cancel"],
    ["POST", "/api/friends/remove"],
    ["POST", "/api/friends/block"],
    ["POST", "/api/friends/unblock"],
    ["GET", "/api/realtime/stream"],
    ["GET", "/api/messages/00000000-0000-4000-8000-000000000001"],
    ["POST", "/api/messages/00000000-0000-4000-8000-000000000001"],
  ])("allows %s %s", (method, path) => {
    expect(isSafeDuringProductionLaunchHold(method, path)).toBe(true);
  });

  it.each([
    ["POST", "/api/auth/signup"],
    ["POST", "/api/age/verify"],
    ["POST", "/api/auth/login"],
    ["GET", "/api/random-chat"],
    ["POST", "/api/random-chat/join"],
    ["POST", "/api/random-video"],
    ["POST", "/api/calls/start"],
    ["DELETE", "/api/messages/00000000-0000-4000-8000-000000000001"],
    ["GET", "/api/messages"],
    ["POST", "/api/messages/user/nested"],
  ])("keeps %s %s outside the allowlist", (method, path) => {
    expect(isSafeDuringProductionLaunchHold(method, path)).toBe(false);
  });
});

[executed on device: Neeraj-PC (219657e7-5196-4486-98c9-ee60c1241523)]