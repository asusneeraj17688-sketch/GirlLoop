import { afterEach, describe, expect, it, vi } from "vitest";
import { consumeApiRateLimit } from "@/server/api-rate-limit";
import { handleApiRequest } from "@/server/api-router";
import {
  findPersistentAppSession,
  isPersistentAuthConfigured,
  persistPersistentAppAccount,
  persistPersistentAppSession,
} from "@/server/supabase-admin";
import { serverStore } from "@/server/store";
import { AGE_DECLARATION_CONSENT_VERSION, TERMS_PRIVACY_CONSENT_VERSION } from "@/lib/types";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  vi.mocked(isPersistentAuthConfigured).mockReturnValue(false);
});

function ageDeclarationRequest(body: Record<string, unknown>, token?: string) {
  return handleApiRequest(
    new Request("https://girlloop.example/api/age/verify", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: "Bearer " + token } : {}),
      },
      body: JSON.stringify({ termsAccepted: true, ...body }),
    }),
  );
}

describe("18+ self-declaration and anonymous guest sessions", () => {
  it("requires explicit Terms and Privacy consent before creating a guest session", async () => {
    const response = await ageDeclarationRequest({
      age: 16,
      name: "TermsConsentMissing",
      gender: "female",
      termsAccepted: false,
    });

    expect(response?.status).toBe(400);
    await expect(response?.json()).resolves.toMatchObject({ code: "TERMS_CONSENT_REQUIRED" });
  });

  it("requires the explicit 18+ checkbox value for an adult guest", async () => {
    const response = await ageDeclarationRequest({
      age: 24,
      name: "GuestConsentMissing",
      gender: "female",
      adultSelfDeclaration: false,
    });

    expect(response?.status).toBe(400);
    await expect(response?.json()).resolves.toMatchObject({
      code: "AGE_DECLARATION_REQUIRED",
    });
  });

  it("creates an adult guest without registration and records consent separately from verification", async () => {
    const response = await ageDeclarationRequest({
      age: 24,
      name: "GuestConsentAccepted",
      gender: "female",
      adultSelfDeclaration: true,
    });

    expect(response?.status).toBe(200);
    const result = (await response?.json()) as {
      user: {
        email: string;
        isGuest: boolean;
        ageGroup: string;
        ageVerified: boolean;
        ageVerifiedAt: string | null;
        ageDeclarationAt: string | null;
        ageDeclarationConsentAt: string | null;
        ageDeclarationConsentVersion: string | null;
        termsConsentAt: string | null;
        termsConsentVersion: string | null;
      };
      token: string;
      calculatedAge: number;
    };

    expect(result.calculatedAge).toBe(24);
    expect(result.user).toMatchObject({
      email: "",
      isGuest: true,
      ageGroup: "adult",
      ageVerified: false,
      ageVerifiedAt: null,
      ageDeclarationConsentVersion: AGE_DECLARATION_CONSENT_VERSION,
      termsConsentVersion: TERMS_PRIVACY_CONSENT_VERSION,
    });
    expect(result.user.termsConsentAt).toEqual(expect.any(String));
    expect(result.user.ageDeclarationAt).toEqual(expect.any(String));
    expect(result.user.ageDeclarationConsentAt).toEqual(expect.any(String));
    expect(result.token).toEqual(expect.any(String));

    const cookie = response?.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("gl_session=");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Secure");

    // A returning visitor can restore the same anonymous session without login.
    const sessionResponse = await handleApiRequest(
      new Request("https://girlloop.example/api/auth/me", {
        headers: { cookie: cookie.split(";")[0] ?? "" },
      }),
    );
    expect(sessionResponse?.status).toBe(200);
    await expect(sessionResponse?.json()).resolves.toMatchObject({
      user: {
        id: expect.any(String),
        isGuest: true,
        ageVerified: false,
        ageDeclarationConsentVersion: AGE_DECLARATION_CONSENT_VERSION,
        termsConsentVersion: TERMS_PRIVACY_CONSENT_VERSION,
      },
    });
  });

  it("converts a Guest into the same permanent account identity and records versioned Terms consent", async () => {
    const guest = serverStore.verifyAge({
      age: 16,
      name: "GuestToMember",
      gender: "female",
      termsAccepted: true,
    });

    const denied = await handleApiRequest(
      new Request("https://girlloop.example/api/auth/signup", {
        method: "POST",
        headers: {
          authorization: "Bearer " + guest.token,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          email: "guest-conversion@example.test",
          password: "LongTestPassword123!",
          username: "GuestToMember",
          termsAccepted: false,
        }),
      }),
    );
    expect(denied?.status).toBe(400);
    await expect(denied?.json()).resolves.toMatchObject({ code: "TERMS_CONSENT_REQUIRED" });
    expect(serverStore.users.get(guest.user.id)?.isGuest).toBe(true);

    const converted = await handleApiRequest(
      new Request("https://girlloop.example/api/auth/signup", {
        method: "POST",
        headers: {
          authorization: "Bearer " + guest.token,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          email: "guest-conversion@example.test",
          password: "LongTestPassword123!",
          username: "GuestToMember",
          termsAccepted: true,
        }),
      }),
    );
    expect(converted?.status).toBe(201);
    await expect(converted?.json()).resolves.toMatchObject({
      user: {
        id: guest.user.id,
        isGuest: false,
        ageGroup: "teen",
        ageVerified: false,
        termsConsentVersion: TERMS_PRIVACY_CONSENT_VERSION,
      },
    });
    expect(serverStore.users.get(guest.user.id)?.termsConsentAt).toEqual(expect.any(String));
  });

  it("allows a teen guest age declaration without recording adult consent or verified adulthood", async () => {
    const response = await ageDeclarationRequest({
      age: 16,
      name: "TeenGuestDeclaration",
      gender: "male",
    });

    expect(response?.status).toBe(200);
    await expect(response?.json()).resolves.toMatchObject({
      user: {
        isGuest: true,
        ageGroup: "teen",
        ageVerified: false,
        ageVerifiedAt: null,
        ageDeclarationAt: expect.any(String),
        ageDeclarationConsentAt: null,
        ageDeclarationConsentVersion: null,
      },
    });
  });

  it("applies the shared per-IP rate limit policy to age declaration when persistent auth is enabled", async () => {
    vi.mocked(isPersistentAuthConfigured).mockReturnValue(true);
    vi.mocked(consumeApiRateLimit).mockResolvedValue({
      allowed: true,
      retryAfterSeconds: 3600,
    });

    const response = await ageDeclarationRequest({
      age: 19,
      name: "RateLimitedGuest",
      gender: "both",
      adultSelfDeclaration: true,
    });

    expect(response?.status).toBe(200);
    expect(consumeApiRateLimit).toHaveBeenCalledWith(
      expect.objectContaining({
        scope: "age-verify-ip",
        limit: 10,
        windowSeconds: 3600,
      }),
    );
  });

  it("does not unlock either stranger queue after adult self-declaration", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const guestResponse = await ageDeclarationRequest({
      age: 23,
      name: "GuestMatchingStillDisabled",
      gender: "female",
      adultSelfDeclaration: true,
    });
    const guest = (await guestResponse?.json()) as { token: string };

    for (const path of [
      "/api/random-chat/join",
      "/api/random-audio/join",
      "/api/random-video/join",
    ]) {
      const response = await handleApiRequest(
        new Request(new URL(path, "https://girlloop.example"), {
          method: "POST",
          headers: { authorization: "Bearer " + guest.token },
        }),
      );
      expect(response?.status).toBe(410);
      await expect(response?.json()).resolves.toMatchObject({
        code: "SAFE_MODE_DISABLED",
      });
    }
  });

  it("keeps anonymous age declaration closed during the production launch hold", async () => {
    vi.stubEnv("NODE_ENV", "production");

    const response = await ageDeclarationRequest({
      age: 22,
      name: "PublicHoldGuest",
      gender: "both",
      adultSelfDeclaration: true,
    });

    expect(response?.status).toBe(503);
    await expect(response?.json()).resolves.toMatchObject({
      code: "PUBLIC_LAUNCH_HOLD",
    });
    expect(findPersistentAppSession).not.toHaveBeenCalled();
  });

  it("allows an authenticated allowlisted Staging member to save a declaration without age verification", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("RENDER_SERVICE_ID", "srv-dca1vh6k1f9s738gec9g");
    vi.stubEnv("STAGING_LOGIN_ENABLED", "true");
    vi.stubEnv("STAGING_TESTER_FEATURES_ENABLED", "true");
    vi.stubEnv("STAGING_LOGIN_EMAILS", "staging-member@example.test");
    vi.mocked(isPersistentAuthConfigured).mockReturnValue(true);

    const created = serverStore.signup({
      email: "staging-member@example.test",
      password: "LongTestPassword123!",
      username: "StagingMember",
      gender: "female",
    });
    const stored = serverStore.users.get(created.user.id);
    if (!stored) throw new Error("Could not prepare the Staging account fixture");
    stored.ageLocked = true;
    stored.ageYears = 24;
    stored.ageGroup = "adult";
    stored.ageDeclarationAt = null;
    stored.ageDeclarationConsentAt = null;
    stored.ageDeclarationConsentVersion = null;
    const snapshot = serverStore.getPersistentAccountSnapshot(created.user.id);
    const expiry = serverStore.getSessionExpiry(created.token);
    if (!snapshot || !snapshot.passwordHash || expiry === null) {
      throw new Error("Could not prepare the persisted Staging fixture");
    }
    const savedAccount = {
      app_user_id: created.user.id,
      email: created.user.email,
      username: created.user.username,
      password_hash: snapshot.passwordHash,
      is_guest: false,
      profile_data: snapshot.profileData,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    vi.mocked(findPersistentAppSession).mockResolvedValue({
      app_user_id: created.user.id,
      expires_at: new Date(expiry).toISOString(),
      account: savedAccount,
    });

    const response = await ageDeclarationRequest(
      {
        age: 24,
        name: "StagingMember",
        gender: "female",
        adultSelfDeclaration: true,
      },
      created.token,
    );

    expect(response?.status).toBe(200);
    await expect(response?.json()).resolves.toMatchObject({
      user: {
        id: created.user.id,
        email: "staging-member@example.test",
        ageGroup: "adult",
        ageYears: 24,
        gender: "female",
        ageVerified: false,
        ageVerifiedAt: null,
        ageDeclarationAt: expect.any(String),
        ageDeclarationConsentAt: expect.any(String),
        ageDeclarationConsentVersion: AGE_DECLARATION_CONSENT_VERSION,
      },
    });
    expect(persistPersistentAppAccount).toHaveBeenCalledWith(
      expect.objectContaining({
        profileData: expect.objectContaining({
          id: created.user.id,
          ageVerified: false,
          ageVerifiedAt: null,
          ageDeclarationAt: expect.any(String),
        }),
      }),
    );
    expect(persistPersistentAppSession).toHaveBeenCalledWith(
      created.token,
      created.user.id,
      expect.any(String),
    );
  });

  it("refuses to overwrite a previously locked age on an existing Staging account", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("RENDER_SERVICE_ID", "srv-dca1vh6k1f9s738gec9g");
    vi.stubEnv("STAGING_LOGIN_ENABLED", "true");
    vi.stubEnv("STAGING_TESTER_FEATURES_ENABLED", "true");
    vi.stubEnv("STAGING_LOGIN_EMAILS", "locked-member@example.test");
    vi.mocked(isPersistentAuthConfigured).mockReturnValue(true);

    const created = serverStore.signup({
      email: "locked-member@example.test",
      password: "LongTestPassword123!",
      username: "LockedMember",
      gender: "female",
    });
    const stored = serverStore.users.get(created.user.id);
    if (!stored) throw new Error("Could not prepare the locked Staging account fixture");
    stored.ageLocked = true;
    stored.ageYears = 24;
    stored.ageGroup = "adult";
    const snapshot = serverStore.getPersistentAccountSnapshot(created.user.id);
    const expiry = serverStore.getSessionExpiry(created.token);
    if (!snapshot || !snapshot.passwordHash || expiry === null) {
      throw new Error("Could not prepare the persisted Staging fixture");
    }
    vi.mocked(findPersistentAppSession).mockResolvedValue({
      app_user_id: created.user.id,
      expires_at: new Date(expiry).toISOString(),
      account: {
        app_user_id: created.user.id,
        email: created.user.email,
        username: created.user.username,
        password_hash: snapshot.passwordHash,
        is_guest: false,
        profile_data: snapshot.profileData,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    });

    const response = await ageDeclarationRequest(
      {
        age: 25,
        name: "ChangedAgeAttempt",
        gender: "male",
        adultSelfDeclaration: true,
      },
      created.token,
    );

    expect(response?.status).toBe(409);
    await expect(response?.json()).resolves.toMatchObject({
      code: "AGE_DECLARATION_LOCKED",
    });
    expect(serverStore.users.get(created.user.id)?.ageYears).toBe(24);
    expect(persistPersistentAppAccount).not.toHaveBeenCalled();
  });

  it("does not allow an authenticated non-allowlisted account through the Staging declaration exception", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("RENDER_SERVICE_ID", "srv-dca1vh6k1f9s738gec9g");
    vi.stubEnv("STAGING_LOGIN_ENABLED", "true");
    vi.stubEnv("STAGING_TESTER_FEATURES_ENABLED", "true");
    vi.stubEnv("STAGING_LOGIN_EMAILS", "another-tester@example.test");
    vi.mocked(isPersistentAuthConfigured).mockReturnValue(true);

    const created = serverStore.signup({
      email: "not-allowlisted@example.test",
      password: "LongTestPassword123!",
      username: "NotAllowlisted",
      gender: "female",
    });
    const snapshot = serverStore.getPersistentAccountSnapshot(created.user.id);
    const expiry = serverStore.getSessionExpiry(created.token);
    if (!snapshot || !snapshot.passwordHash || expiry === null) {
      throw new Error("Could not prepare the persisted Staging fixture");
    }
    vi.mocked(findPersistentAppSession).mockResolvedValue({
      app_user_id: created.user.id,
      expires_at: new Date(expiry).toISOString(),
      account: {
        app_user_id: created.user.id,
        email: created.user.email,
        username: created.user.username,
        password_hash: snapshot.passwordHash,
        is_guest: false,
        profile_data: snapshot.profileData,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    });

    const response = await ageDeclarationRequest(
      {
        age: 24,
        name: "NotAllowlisted",
        gender: "female",
        adultSelfDeclaration: true,
      },
      created.token,
    );

    expect(response?.status).toBe(503);
    await expect(response?.json()).resolves.toMatchObject({
      code: "PUBLIC_LAUNCH_HOLD",
    });
    expect(persistPersistentAppAccount).not.toHaveBeenCalled();
  });
});
