import { afterEach, describe, expect, it, vi } from "vitest";

import { applySecurityHeaders } from "@/server/response-security";

describe("HTTP security headers", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("adds safe baseline headers to every response", () => {
    const response = applySecurityHeaders(
      new Response("ok"),
      new Request("https://girlloop.example/"),
    );

    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("x-frame-options")).toBe("DENY");
    expect(response.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(response.headers.get("permissions-policy")).toContain("camera=(self)");
  });

  it("adds HSTS only for HTTPS production requests", () => {
    vi.stubEnv("NODE_ENV", "production");

    const httpsResponse = applySecurityHeaders(
      new Response("ok"),
      new Request("https://girlloop.example/"),
    );
    const httpResponse = applySecurityHeaders(
      new Response("ok"),
      new Request("http://girlloop.example/"),
    );

    expect(httpsResponse.headers.get("strict-transport-security")).toBe(
      "max-age=31536000; includeSubDomains",
    );
    expect(httpResponse.headers.get("strict-transport-security")).toBeNull();
  });
});
