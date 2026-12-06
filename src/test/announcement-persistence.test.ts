import { beforeAll, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  broadcastPersistentAnnouncement as mockedBroadcastPersistentAnnouncement,
  findPersistentAppSession,
  isPersistentAuthConfigured,
} from "@/server/supabase-admin";
import { handleApiRequest } from "@/server/api-router";
import { serverStore } from "@/server/store";

let broadcastPersistentAnnouncement: typeof import("@/server/supabase-admin")["broadcastPersistentAnnouncement"];

beforeAll(async () => {
  const actual = await vi.importActual<typeof import("@/server/supabase-admin")>(
    "@/server/supabase-admin",
  );
  broadcastPersistentAnnouncement = actual.broadcastPersistentAnnouncement;
});

type AccountRow = {
  app_user_id: string;
  profile_data: Record<string, unknown>;
};

function createFakeSupabase(
  accounts: AccountRow[],
  options: {
    failRecipientIds?: string[];
    accountReadError?: { code?: string } | null;
    auditError?: { code?: string } | null;
  } = {},
) {
  const rpcCalls: Array<Record<string, unknown>> = [];
  const auditRows: Array<Record<string, unknown>> = [];
  const rangeCalls: Array<{ from: number; to: number }> = [];
  const fake = {
    from(table: string) {
      if (table === "girlloop_app_accounts") {
        return {
          select: () => ({
            order: () => ({
              range: async (from: number, to: number) => {
                rangeCalls.push({ from, to });
                return {
                  data: accounts.slice(from, to + 1),
                  error: options.accountReadError ?? null,
                };
              },
            }),
          }),
        };
      }

      if (table === "girlloop_admin_audit") {
        return {
          insert: async (row: Record<string, unknown>) => {
            auditRows.push(row);
            return { error: options.auditError ?? null };
          },
        };
      }

      throw new Error(`Unexpected Supabase table: ${table}`);
    },
    rpc: async (name: string, args: Record<string, unknown>) => {
      rpcCalls.push({ name, ...args });
      const recipientId = String(args["p_recipient_user_id"]);
      if (options.failRecipientIds?.includes(recipientId)) {
        throw new Error("simulated notification persistence failure");
      }
      return {
        data: {
          id: `notification-${recipientId}`,
          recipient_user_id: recipientId,
          notification_type: args["p_notification_type"],
          title: args["p_title"],
          body: args["p_body"],
          target_url: args["p_target_url"],
          metadata: args["p_metadata"],
          read_at: null,
          created_at: "2026-12-06T12:00:00.000Z",
        },
        error: null,
      };
    },
  };

  return {
    client: fake as unknown as SupabaseClient,
    rpcCalls,
    auditRows,
    rangeCalls,
  };
}

const activeProfile = {
  role: "user",
  isBanned: false,
  accountStatus: "active",
  ageGroup: "adult",
  ageVerified: true,
  notificationPreferences: { announcements: true },
};

function account(appUserId: string, profile: Record<string, unknown> = {}): AccountRow {
  return {
    app_user_id: appUserId,
    profile_data: { ...activeProfile, ...profile },
  };
}

const broadcastInput = {
  adminUserId: "admin-user-id",
  adminEmail: "admin@girlloop.example",
  title: "Scheduled maintenance",
  body: "The service will have a short maintenance window.",
  targetUrl: "/notifications",
  idempotencyKey: "maintenance-20261206-01",
  notificationsEnabled: true,
  announcementsEnabled: true,
  premiumEnabled: true,
};

describe("durable administrator announcements", () => {
  it("persists notifications and an audit record for eligible active accounts", async () => {
    const fake = createFakeSupabase([
      account("account-1", { ageVerified: false, ageGroup: "teen" }),
      account("account-2", { notificationPreferences: { announcements: false } }),
      account("account-3", { isBanned: true }),
      account("account-4", { role: "super_admin" }),
    ]);

    const result = await broadcastPersistentAnnouncement(broadcastInput, fake.client);

    expect(result).toMatchObject({
      sentCount: 1,
      failedCount: 0,
      complete: true,
      deliveryEnabled: true,
      auditSaved: true,
    });
    expect(fake.rpcCalls).toHaveLength(1);
    expect(fake.rpcCalls[0]).toMatchObject({
      name: "gl_notification_create",
      p_recipient_user_id: "account-1",
      p_notification_type: "announcement",
      p_dedupe_key: "admin-announcement:maintenance-20261206-01:account-1",
    });
    expect(fake.auditRows).toHaveLength(1);
    expect(fake.auditRows[0]).toMatchObject({
      actor_email: "admin@girlloop.example",
      action: "broadcast_announcement",
      target_email: "*",
    });
  });

  it("requires provider-backed age status for age-specific audiences", async () => {
    const fake = createFakeSupabase([
      account("verified-adult", { ageGroup: "adult", ageVerified: true }),
      account("self-declared-adult", { ageGroup: "adult", ageVerified: false }),
      account("verified-teen", { ageGroup: "teen", ageVerified: true }),
    ]);

    const result = await broadcastPersistentAnnouncement(
      { ...broadcastInput, audience: "adult" },
      fake.client,
    );

    expect(result.sentCount).toBe(1);
    expect(fake.rpcCalls.map((call) => call["p_recipient_user_id"])).toEqual(["verified-adult"]);
  });

  it("returns partial delivery accurately and retains the same idempotency key", async () => {
    const fake = createFakeSupabase([account("account-1"), account("account-2")], {
      failRecipientIds: ["account-2"],
    });

    const result = await broadcastPersistentAnnouncement(broadcastInput, fake.client);

    expect(result).toMatchObject({
      sentCount: 1,
      failedCount: 1,
      complete: false,
      auditSaved: true,
    });
    expect(fake.rpcCalls.map((call) => call["p_dedupe_key"])).toEqual([
      "admin-announcement:maintenance-20261206-01:account-1",
      "admin-announcement:maintenance-20261206-01:account-2",
    ]);
    expect(fake.auditRows).toHaveLength(1);
  });

  it("does not scan accounts or send notifications when delivery is disabled", async () => {
    const fake = createFakeSupabase([account("account-1")]);

    const result = await broadcastPersistentAnnouncement(
      { ...broadcastInput, announcementsEnabled: false },
      fake.client,
    );

    expect(result).toMatchObject({
      sentCount: 0,
      failedCount: 0,
      complete: false,
      deliveryEnabled: false,
      auditSaved: true,
    });
    expect(fake.rpcCalls).toHaveLength(0);
    expect(fake.rangeCalls).toHaveLength(0);
    expect(fake.auditRows).toHaveLength(1);
  });


  it("requires an administrator before entering the persistent broadcast path", async () => {
    const signup = serverStore.signup({
      email: "announcement_nonadmin_api@example.com",
      password: "TestPassword123!",
      username: "AnnouncementNonAdmin",
      gender: "female",
      age: 24,
    });
    const snapshot = serverStore.getPersistentAccountSnapshot(signup.user.id);
    if (!snapshot) throw new Error("Test account snapshot was not created");
    const now = new Date().toISOString();

    vi.mocked(isPersistentAuthConfigured).mockReturnValue(true);
    vi.mocked(findPersistentAppSession).mockResolvedValue({
      app_user_id: signup.user.id,
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      account: {
        app_user_id: signup.user.id,
        email: signup.user.email,
        username: signup.user.username,
        password_hash: snapshot.passwordHash,
        is_guest: false,
        profile_data: snapshot.profileData,
        created_at: now,
        updated_at: now,
      },
    });

    try {
      const response = await handleApiRequest(
        new Request("https://girlloop.example/api/admin/announcements", {
          method: "POST",
          headers: {
            authorization: `Bearer ${signup.token}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            title: "Test notice",
            body: "This request must be rejected.",
          }),
        }),
      );

      expect(response?.status).toBe(403);
      await expect(response?.json()).resolves.toMatchObject({ code: "ADMIN_ONLY" });
      expect(mockedBroadcastPersistentAnnouncement).not.toHaveBeenCalled();
    } finally {
      vi.mocked(isPersistentAuthConfigured).mockReturnValue(false);
      vi.mocked(findPersistentAppSession).mockResolvedValue(null);
    }
  });

  it("reports account-scan and audit failures without claiming completion", async () => {
    const scanFailure = createFakeSupabase([account("account-1")], {
      accountReadError: { code: "PGRST000" },
    });
    const scanResult = await broadcastPersistentAnnouncement(broadcastInput, scanFailure.client);

    expect(scanResult.complete).toBe(false);
    expect(scanResult.failedCount).toBeGreaterThan(0);
    expect(scanResult.auditSaved).toBe(true);

    const auditFailure = createFakeSupabase([account("account-1")], {
      auditError: { code: "PGRST000" },
    });
    const auditResult = await broadcastPersistentAnnouncement(broadcastInput, auditFailure.client);

    expect(auditResult.complete).toBe(false);
    expect(auditResult.auditSaved).toBe(false);
    expect(auditResult.failedCount).toBe(1);
  });
});
