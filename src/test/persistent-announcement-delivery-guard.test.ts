import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { handleApiRequest } from "@/server/api-router";
import * as secureAdmin from "@/server/supabase-admin";
import { serverStore } from "@/server/store";

describe("persistent admin announcement delivery guard", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("ADMIN_EMAILS", "");
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(true);
    vi.mocked(secureAdmin.findPersistentAppSession).mockResolvedValue(null);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(false);
    vi.mocked(secureAdmin.findPersistentAppSession).mockResolvedValue(null);
    vi.restoreAllMocks();
  });

  it("rejects persistent-mode broadcasts instead of counting only in-memory users", async () => {
    const email = `announcement-admin-${crypto.randomUUID()}@example.test`;
    vi.stubEnv("SUPER_ADMIN_EMAILS", email);
    const admin = serverStore.createInitialSuperAdmin({
      email,
      password: "LongAdminPassword123!",
      username: "AnnouncementAdmin",
    });
    const snapshot = serverStore.getPersistentAccountSnapshot(admin.user.id);
    const expiresAt = serverStore.getSessionExpiry(admin.token);
    if (!snapshot || expiresAt === null) {
      throw new Error("The announcement admin session could not be prepared.");
    }

    vi.mocked(secureAdmin.findPersistentAppSession).mockResolvedValue({
      app_user_id: admin.user.id,
      expires_at: new Date(expiresAt).toISOString(),
      account: {
        app_user_id: admin.user.id,
        email: admin.user.email,
        username: admin.user.username,
        password_hash: snapshot.passwordHash,
        is_guest: false,
        profile_data: snapshot.profileData,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    });

    const broadcastSpy = vi.spyOn(serverStore, "adminBroadcastAnnouncement");
    const response = await handleApiRequest(
      new Request("https://girlloop.example/api/admin/announcements", {
        method: "POST",
        headers: {
          authorization: `Bearer ${admin.token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          title: "Important update",
          body: "A platform update for members.",
          audience: "all",
        }),
      }),
    );

    expect(response).not.toBeNull();
    expect(response?.status).toBe(503);
    await expect(response?.json()).resolves.toMatchObject({
      code: "ANNOUNCEMENT_PERSISTENCE_REQUIRED",
    });
    expect(broadcastSpy).not.toHaveBeenCalled();
  });
});
