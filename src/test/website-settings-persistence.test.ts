import { beforeAll, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { handleApiRequest } from "@/server/api-router";
import * as secureAdmin from "@/server/supabase-admin";
import { serverStore } from "@/server/store";

let getPersistentWebsiteSettingsState: (typeof import("@/server/supabase-admin"))["getPersistentWebsiteSettingsState"];
let updatePersistentWebsiteSettingsSection: (typeof import("@/server/supabase-admin"))["updatePersistentWebsiteSettingsSection"];

beforeAll(async () => {
  const actual =
    await vi.importActual<typeof import("@/server/supabase-admin")>("@/server/supabase-admin");
  getPersistentWebsiteSettingsState = actual.getPersistentWebsiteSettingsState;
  updatePersistentWebsiteSettingsSection = actual.updatePersistentWebsiteSettingsSection;
});

function makeSupabaseClient(input: {
  settings?: Array<Record<string, unknown>>;
  history?: Array<Record<string, unknown>>;
  rpcData?: Record<string, unknown>;
  rpcError?: { code?: string; message?: string } | null;
}) {
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const client = {
    from(table: string) {
      if (table === "girlloop_website_settings") {
        return {
          select: () => ({
            order: async () => ({ data: input.settings ?? [], error: null }),
          }),
        };
      }
      if (table === "girlloop_website_settings_history") {
        return {
          select: () => ({
            order: () => ({
              order: () => ({
                limit: async () => ({ data: input.history ?? [], error: null }),
              }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
    rpc: async (name: string, args: Record<string, unknown>) => {
      calls.push({ name, args });
      return {
        data: input.rpcData ?? {
          section: args["p_section"],
          version: Number(args["p_expected_version"]) + 1,
        },
        error: input.rpcError ?? null,
      };
    },
  };
  return { client: client as unknown as SupabaseClient, calls };
}

describe("persistent website settings", () => {
  it("loads only valid section records and maps immutable history", async () => {
    const fake = makeSupabaseClient({
      settings: [
        {
          section: "branding",
          version: 3,
          value: { appName: "Durable GirlLoop", primaryColor: "#123abc" },
        },
        { section: "unknown_section", version: 1, value: { unsafe: true } },
        { section: "group_config", version: 0, value: { officialEntryFeeInr: 10 } },
        { section: "content_pages", version: 2, value: [] },
      ],
      history: [
        {
          id: "history-1",
          section: "branding",
          version: 2,
          value: { appName: "Previous GirlLoop" },
          changed_by_user_id: "admin-1",
          changed_by_label: "Admin",
          change_note: "Previous version",
          created_at: "2026-12-05T10:00:00.000Z",
        },
      ],
    });

    const state = await getPersistentWebsiteSettingsState(fake.client);

    expect(state.sections).toEqual({
      branding: {
        version: 3,
        value: { appName: "Durable GirlLoop", primaryColor: "#123abc" },
      },
    });
    expect(state.history).toEqual([
      {
        id: "history-1",
        section: "branding",
        version: 2,
        value: { appName: "Previous GirlLoop" },
        changedByUserId: "admin-1",
        changedByLabel: "Admin",
        changeNote: "Previous version",
        createdAt: "2026-12-05T10:00:00.000Z",
      },
    ]);
  });

  it("writes updates through the atomic versioned RPC", async () => {
    const fake = makeSupabaseClient({});
    const result = await updatePersistentWebsiteSettingsSection(
      {
        section: "branding",
        expectedVersion: 3,
        previousValue: { appName: "Old name" },
        value: { appName: "New name" },
        changedByUserId: "admin-1",
        changedByLabel: "Admin",
        actorEmail: "admin@example.com",
        changeNote: "Updated branding",
      },
      fake.client,
    );

    expect(result).toEqual({ section: "branding", version: 4 });
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0]).toMatchObject({
      name: "gl_website_settings_update",
      args: {
        p_section: "branding",
        p_expected_version: 3,
        p_previous_value: { appName: "Old name" },
        p_value: { appName: "New name" },
        p_changed_by_user_id: "admin-1",
        p_changed_by_label: "Admin",
        p_actor_email: "admin@example.com",
        p_change_note: "Updated branding",
      },
    });
  });

  it("turns cross-instance version conflicts into a clear 409", async () => {
    const fake = makeSupabaseClient({
      rpcError: {
        code: "40001",
        message: "Website settings changed on another server.",
      },
    });

    await expect(
      updatePersistentWebsiteSettingsSection(
        {
          section: "branding",
          expectedVersion: 3,
          previousValue: { appName: "Old name" },
          value: { appName: "New name" },
          changedByUserId: "admin-1",
          changedByLabel: "Admin",
          actorEmail: "admin@example.com",
          changeNote: "Update",
        },
        fake.client,
      ),
    ).rejects.toMatchObject({
      status: 409,
      code: "SETTINGS_VERSION_CONFLICT",
    });
  });

  it("restores the previous in-memory snapshot when a later field fails validation", async () => {
    const email = "website-settings-rollback@example.test";
    vi.stubEnv("ADMIN_EMAILS", email);
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(true);
    const signup = serverStore.signup({
      email,
      password: "LongWebsiteSettingsPassword123!",
      username: "SettingsRollbackAdmin",
      gender: "female",
      age: 25,
    });
    const admin = serverStore.requireUser(signup.token);
    serverStore.claimAdmin(admin);
    const accountSnapshot = serverStore.getPersistentAccountSnapshot(signup.user.id);
    if (!accountSnapshot) throw new Error("Admin account snapshot was not created");
    const now = new Date().toISOString();
    const savedSession = {
      app_user_id: signup.user.id,
      expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      account: {
        app_user_id: signup.user.id,
        email,
        username: signup.user.username,
        password_hash: accountSnapshot.passwordHash,
        is_guest: false,
        profile_data: accountSnapshot.profileData,
        created_at: now,
        updated_at: now,
      },
    };
    vi.mocked(secureAdmin.findPersistentAppSession).mockResolvedValue(savedSession);

    const initialState = serverStore.getWebsiteSettingsPersistenceState();
    try {
      const loaded = await handleApiRequest(
        new Request("https://girlloop.example/api/admin/website-settings", {
          headers: { authorization: `Bearer ${signup.token}` },
        }),
      );
      expect(loaded?.status).toBe(200);
      const before = serverStore.getWebsiteSettingsPersistenceSnapshot("branding");
      const response = await handleApiRequest(
        new Request("https://girlloop.example/api/admin/website-settings/branding", {
          method: "PATCH",
          headers: {
            authorization: `Bearer ${signup.token}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            patch: {
              appName: "Partially changed name",
              primaryColor: "not-a-valid-color",
            },
          }),
        }),
      );

      expect(response?.status).toBe(400);
      await expect(response?.json()).resolves.toMatchObject({ code: "INVALID_COLOR" });
      expect(serverStore.brandingSettings.appName).toBe(before.value["appName"]);
      expect(serverStore.settingsVersions.branding).toBe(before.version);
      expect(serverStore.getWebsiteSettingsPersistenceSnapshot("branding").history).toEqual(
        before.history,
      );
      expect(secureAdmin.updatePersistentWebsiteSettingsSection).not.toHaveBeenCalled();
    } finally {
      serverStore.logout(signup.token);
      serverStore.hydratePersistentWebsiteSettingsState(initialState);
      vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(false);
      vi.mocked(secureAdmin.findPersistentAppSession).mockResolvedValue(null);
      vi.unstubAllEnvs();
    }
  });

  it("hydrates and restores section snapshots without changing other sections", () => {
    const initial = serverStore.getWebsiteSettingsPersistenceState();
    const initialBranding = initial.sections.branding;
    if (!initialBranding) throw new Error("Default branding snapshot is missing");

    try {
      serverStore.hydratePersistentWebsiteSettingsState({
        sections: {
          branding: {
            version: 8,
            value: {
              ...initialBranding.value,
              appName: "Loaded From Supabase",
            },
          },
        },
        history: [
          {
            id: "persistent-history-1",
            section: "branding",
            version: 7,
            value: { ...initialBranding.value, appName: "Previous name" },
            changedByUserId: "admin-1",
            changedByLabel: "Admin",
            changeNote: "Previous version",
            createdAt: "2026-12-06T08:00:00.000Z",
          },
        ],
      });

      expect(serverStore.brandingSettings.appName).toBe("Loaded From Supabase");
      expect(serverStore.settingsVersions.branding).toBe(8);
      expect(serverStore.getWebsiteSettingsHistoryEntry("persistent-history-1")?.version).toBe(7);

      const changed = serverStore.getWebsiteSettingsPersistenceSnapshot("branding");
      serverStore.restoreWebsiteSettingsPersistenceSnapshot({
        section: "branding",
        version: initialBranding.version,
        value: initialBranding.value,
        history: initial.history.filter((entry) => entry.section === "branding"),
      });

      expect(serverStore.brandingSettings.appName).toBe(initialBranding.value["appName"]);
      expect(serverStore.settingsVersions.branding).toBe(initialBranding.version);
      expect(changed.version).toBe(8);
    } finally {
      serverStore.hydratePersistentWebsiteSettingsState(initial);
    }
  });
});
