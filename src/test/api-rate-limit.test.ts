import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { handleApiRequest } from "@/server/api-router";
import { consumeApiRateLimit } from "@/server/api-rate-limit";
import * as secureAdmin from "@/server/supabase-admin";

describe("API rate-limit enforcement", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(true);
    vi.mocked(consumeApiRateLimit).mockResolvedValue({
      allowed: false,
      retryAfterSeconds: 137,
    });
  });

  afterEach(() => {
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(false);
    vi.mocked(consumeApiRateLimit).mockResolvedValue({
      allowed: true,
      retryAfterSeconds: 60,
    });
  });

  it("blocks excessive login attempts before account lookup and returns Retry-After", async () => {
    const response = await handleApiRequest(
      new Request("https://girlloop.example/api/auth/login", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "198.51.100.10, 203.0.113.8",
        },
        body: JSON.stringify({ email: "person@example.com", password: "wrong" }),
      }),
    );

    expect(response?.status).toBe(429);
    expect(response?.headers.get("retry-after")).toBe("137");
    await expect(response?.json()).resolves.toMatchObject({ code: "RATE_LIMITED" });
    expect(consumeApiRateLimit).toHaveBeenCalledWith(
      expect.objectContaining({
        scope: "auth-login-ip",
        identifier: "203.0.113.8",
        limit: 10,
        windowSeconds: 900,
      }),
    );
  });

  it("blocks login attempts against one normalized email across different IPs", async () => {
    vi.mocked(consumeApiRateLimit)
      .mockResolvedValueOnce({ allowed: true, retryAfterSeconds: 60 })
      .mockResolvedValueOnce({ allowed: false, retryAfterSeconds: 211 });

    const response = await handleApiRequest(
      new Request("https://girlloop.example/api/auth/login", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "198.51.100.44",
        },
        body: JSON.stringify({ email: "  Person@Example.com  ", password: "wrong" }),
      }),
    );

    expect(response?.status).toBe(429);
    expect(response?.headers.get("retry-after")).toBe("211");
    await expect(response?.json()).resolves.toMatchObject({ code: "RATE_LIMITED" });
    expect(consumeApiRateLimit).toHaveBeenNthCalledWith(
      2,
      {
        scope: "auth-login-email",
        identifier: "person@example.com",
        limit: 10,
        windowSeconds: 900,
      },
    );
  });

  it("does not apply auth IP limits to ordinary health checks", async () => {
    const response = await handleApiRequest(new Request("https://girlloop.example/api/health"));
    expect(response?.status).toBe(200);
    expect(consumeApiRateLimit).not.toHaveBeenCalled();
  });
});
