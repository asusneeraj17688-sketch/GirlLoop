import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { handleApiRequest } from "@/server/api-router";
import * as secureAdmin from "@/server/supabase-admin";
import { serverStore } from "@/server/store";

function createAccount() {
  const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 10);
  return serverStore.signup({
    email: `profile-photo-${suffix}@example.com`,
    password: "LongTestPassword123!",
    username: `Photo${suffix}`,
    gender: "female",
    age: 24,
  });
}

async function patchAvatar(token: string, avatarUrl: string) {
  const response = await handleApiRequest(
    new Request("https://girlloop.example/api/profile", {
      method: "PATCH",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ avatarUrl }),
    }),
  );
  if (!response) throw new Error("No API response for profile update");
  return {
    status: response.status,
    data: (await response.json()) as {
      user?: { avatarUrl?: string | null };
      code?: string;
    },
  };
}

describe("profile photo upload size", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("NODE_ENV", "test");
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(false);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(false);
  });

  it("accepts an uploaded image of exactly 5 KB", async () => {
    const account = createAccount();
    const payload = "A".repeat(6827) + "="; // 6,828 base64 characters encode to 5,120 bytes.
    const result = await patchAvatar(account.token, `data:image/jpeg;base64,${payload}`);

    expect(result.status).toBe(200);
    expect(result.data.user?.avatarUrl).toBe(`data:image/jpeg;base64,${payload}`);
  });

  it("rejects an uploaded image larger than 5 KB", async () => {
    const account = createAccount();
    const payload = "A".repeat(6828); // 6,828 base64 characters encode to 5,121 bytes.
    const result = await patchAvatar(account.token, `data:image/jpeg;base64,${payload}`);

    expect(result.status).toBe(400);
    expect(result.data.code).toBe("IMAGE_TOO_LARGE");
  });
});
