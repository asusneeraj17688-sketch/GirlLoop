import { describe, expect, it } from "vitest";

import { handleApiRequest, verifyMutationCsrf } from "@/server/api-router";

function cookieMutation(headers: Record<string, string> = {}) {
  return new Request("https://girlloop.example/api/test/mutation", {
    method: "POST",
    headers: {
      cookie: "gl_session=test-session-token",
      ...headers,
    },
  });
}

describe("cookie-session CSRF protection", () => {
  it("treats malformed percent-encoded cookies as absent instead of returning a 500", async () => {
    const response = await handleApiRequest(
      new Request("https://girlloop.example/api/ready", {
        headers: { cookie: "gl_session=%E0%A4%A" },
      }),
    );

    expect(response).toBeInstanceOf(Response);
    expect(response?.status).not.toBe(500);
  });

  it("rejects cookie-authenticated mutations without an Origin header", () => {
    expect(() => verifyMutationCsrf(cookieMutation(), true)).toThrow(
      expect.objectContaining({ status: 403, code: "CSRF_FORBIDDEN" }),
    );
  });

  it("does not let the legacy custom header bypass a cross-origin check", () => {
    expect(() =>
      verifyMutationCsrf(
        cookieMutation({
          origin: "https://attacker.example",
          "x-requested-with": "GirlLoop",
        }),
        true,
      ),
    ).toThrow(expect.objectContaining({ status: 403, code: "CSRF_FORBIDDEN" }));
  });

  it("accepts an exact same-origin cookie mutation", () => {
    expect(() =>
      verifyMutationCsrf(cookieMutation({ origin: "https://girlloop.example" }), true),
    ).not.toThrow();
  });

  it("uses the forwarded host and protocol behind the production proxy", () => {
    expect(() =>
      verifyMutationCsrf(
        cookieMutation({
          origin: "https://girlloop.example",
          host: "internal-service.local",
          "x-forwarded-host": "girlloop.example",
          "x-forwarded-proto": "https",
        }),
        true,
      ),
    ).not.toThrow();
  });

  it("does not apply cookie CSRF checks to bearer-authenticated requests", () => {
    expect(() =>
      verifyMutationCsrf(cookieMutation({ origin: "https://attacker.example" }), false),
    ).not.toThrow();
  });
});
