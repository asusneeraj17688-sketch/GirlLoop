import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { handleApiRequest } from "@/server/api-router";
import * as secureAdmin from "@/server/supabase-admin";
import type { PersistentWebsiteSettings } from "@/server/supabase-admin";
import { AppError, serverStore } from "@/server/store";

async function apiJson<T = Record<string, unknown>>(
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {},
): Promise<{ status: number; data: T }> {
  const headers = new Headers();
  if (options.token) headers.set("authorization", `Bearer ${options.token}`);
  if (options.body !== undefined) headers.set("content-type", "application/json");
  const response = await handleApiRequest(
    new Request(`https://girlloop.example${path}`, {
      method: options.method ?? "GET",
      headers,
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    }),
  );
  if (!response) throw new Error(`No API response for ${path}`);
  return { status: response.status, data: (await response.json()) as T };
}

function emptySettings(): PersistentWebsiteSettings {
  return { settings: [], history: [] };
}

function makeSettingsAdmin() {
  const email = `settings-admin-${crypto.randomUUID()}@example.test`;
  vi.stubEnv("SUPER_ADMIN_EMAILS", email);
  vi.stubEnv("ADMIN_EMAILS", "");
  const admin = serverStore.createInitialSuperAdmin({
    email,
    password: "LongAdminPassword123!",
    username: "SettingsAdmin",
  });
  const snapshot = serverStore.getPersistentAccountSnapshot(admin.user.id);
  const expiresAt = serverStore.getSessionExpiry(admin.token);
  if (!snapshot || expiresAt === null) {
    throw new Error("The settings admin session could not be prepared for persistence.");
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
  return admin;
}

describe("persistent website settings", () => {
  let persisted: PersistentWebsiteSettings;

  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "test");
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(true);
    persisted = emptySettings();
    vi.mocked(secureAdmin.getPersistentWebsiteSettings).mockImplementation(async () =>
      structuredClone(persisted),
    );
    vi.mocked(secureAdmin.updatePersistentWebsiteSettings).mockImplementation(async (input) => {
      const current = persisted.settings.find((row) => row.section === input.section);
      const currentVersion = current?.version ?? 1;
      if (currentVersion !== input.expectedVersion) {
        throw new AppError(
          409,
          "Website settings changed on another server. Reload the settings before saving.",
          "SETTINGS_VERSION_CONFLICT",
        );
      }

      const nextVersion = currentVersion + 1;
      const now = new Date().toISOString();
      if (!current) {
        persisted.history.unshift({
          id: crypto.randomUUID(),
          section: input.section,
          version: 1,
          value: structuredClone(input.previousValue),
          changedByUserId: input.changedByUserId,
          changedByLabel: input.changedByLabel,
          changeNote: "Initial defaults",
          createdAt: now,
        });
      } else {
        persisted.history.unshift({
          id: crypto.randomUUID(),
          section: input.section,
          version: current.version,
          value: structuredClone(current.value),
          changedByUserId: input.changedByUserId,
          changedByLabel: input.changedByLabel,
          changeNote: "Snapshot before update",
          createdAt: now,
        });
      }

      persisted.settings = [
        ...persisted.settings.filter((row) => row.section !== input.section),
        {
          section: input.section,
          version: nextVersion,
          value: structuredClone(input.value),
        },
      ];
      persisted.history.unshift({
        id: crypto.randomUUID(),
        section: input.section,
        version: nextVersion,
        value: structuredClone(input.value),
        changedByUserId: input.changedByUserId,
        changedByLabel: input.changedByLabel,
        changeNote: input.changeNote,
        createdAt: now,
      });

      return {
        section: input.section,
        version: nextVersion,
        value: structuredClone(input.value),
        updatedAt: now,
      };
    });
    serverStore.hydratePersistentWebsiteSettings(emptySettings());
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.mocked(secureAdmin.isPersistentAuthConfigured).mockReturnValue(false);
    serverStore.hydratePersistentWebsiteSettings(emptySettings());
  });

  it("hydrates the public website configuration from durable settings", async () => {
    persisted.settings = [
      {
        section: "branding",
        version: 7,
        value: {
          appName: "Persisted GirlLoop",
          tagline: "A durable configuration",
          updatedAt: new Date().toISOString(),
        },
      },
    ];

    const result = await apiJson<{
      config: {
        branding: { appName: string; tagline: string };
        versions: { branding: number };
      };
    }>("/api/site-config");

    expect(result.status).toBe(200);
    expect(result.data.config.branding.appName).toBe("Persisted GirlLoop");
    expect(result.data.config.branding.tagline).toBe("A durable configuration");
    expect(result.data.config.versions.branding).toBe(7);
    expect(secureAdmin.getPersistentWebsiteSettings).toHaveBeenCalledWith({
      includeHistory: false,
    });
  });

  it("persists an admin settings update with optimistic versioning", async () => {
    const admin = makeSettingsAdmin();
    const result = await apiJson<{
      websiteConfig: { branding: { appName: string }; versions: { branding: number } };
    }>("/api/admin/website-settings/branding", {
      method: "PATCH",
      token: admin.token,
      body: {
        patch: { appName: "Durable GirlLoop" },
        note: "Update brand title",
      },
    });

    expect(result.status).toBe(200);
    expect(result.data.websiteConfig.branding.appName).toBe("Durable GirlLoop");
    expect(secureAdmin.updatePersistentWebsiteSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        section: "branding",
        expectedVersion: 1,
        changedByUserId: admin.user.id,
        actorEmail: admin.user.email,
        changeNote: "Update brand title",
        value: expect.objectContaining({ appName: "Durable GirlLoop" }),
      }),
    );
    expect(persisted.settings).toEqual([
      expect.objectContaining({
        section: "branding",
        version: 2,
        value: expect.objectContaining({ appName: "Durable GirlLoop" }),
      }),
    ]);

    const publicConfig = await apiJson<{ config: { branding: { appName: string } } }>(
      "/api/site-config",
    );
    expect(publicConfig.data.config.branding.appName).toBe("Durable GirlLoop");
  });

  it("persists configured manual UPI details while keeping gateway and bank-transfer payments disabled", async () => {
    const admin = makeSettingsAdmin();

    const first = await apiJson<{
      websiteConfig: {
        paymentBank: {
          upiId: string;
          payeeName: string;
          upiEnabled: boolean;
          gatewayEnabled: boolean;
        };
        versions: { payments_bank: number };
      };
    }>("/api/admin/website-settings/payments_bank", {
      method: "PATCH",
      token: admin.token,
      body: {
        patch: {
          upiId: "first-stage@upi",
          payeeName: "GirlLoop Draft One",
          upiEnabled: true,
          gatewayEnabled: true,
          bankTransferEnabled: true,
          qrImageUrl: "https://cdn.girlloop.example/payment-qr.png",
          upiInstructions: "Pay using the QR and submit your UTR.",
          bankAccountNumber: "DO-NOT-STORE",
        },
        note: "First UPI draft",
        confirmSecret: "LongAdminPassword123!",
      },
    });

    expect(first.status).toBe(200);
    expect(first.data.websiteConfig.paymentBank).toMatchObject({
      upiId: "first-stage@upi",
      payeeName: "GirlLoop Draft One",
      upiEnabled: true,
      gatewayEnabled: false,
      bankTransferEnabled: false,
      qrImageUrl: "https://cdn.girlloop.example/payment-qr.png",
    });
    expect(first.data.websiteConfig.versions.payments_bank).toBe(2);
    expect(persisted.settings[0]?.value).toMatchObject({
      upiId: "first-stage@upi",
      upiEnabled: true,
      gatewayEnabled: false,
      bankTransferEnabled: false,
      bankAccountNumber: "",
    });
    expect(JSON.stringify(persisted.settings)).not.toContain("DO-NOT-STORE");

    const second = await apiJson<{
      websiteConfig: {
        paymentBank: {
          upiId: string;
          payeeName: string;
          upiEnabled: boolean;
        };
        versions: { payments_bank: number };
      };
    }>("/api/admin/website-settings/payments_bank", {
      method: "PATCH",
      token: admin.token,
      body: {
        patch: { upiId: "second-stage@upi", payeeName: "GirlLoop Draft Two" },
        note: "Second UPI draft",
        confirmSecret: "LongAdminPassword123!",
      },
    });

    expect(second.status).toBe(200);
    expect(second.data.websiteConfig.paymentBank).toMatchObject({
      upiId: "second-stage@upi",
      payeeName: "GirlLoop Draft Two",
      upiEnabled: true,
      gatewayEnabled: false,
    });
    expect(second.data.websiteConfig.versions.payments_bank).toBe(3);
    expect(persisted.settings).toEqual([
      expect.objectContaining({
        section: "payments_bank",
        version: 3,
        value: expect.objectContaining({
          upiId: "second-stage@upi",
          gatewayEnabled: false,
          bankTransferEnabled: false,
        }),
      }),
    ]);

    const publicConfig = await apiJson<{
      config: {
        paymentSummary: {
          upiId: string;
          upiEnabled: boolean;
          qrImageUrl: string | null;
          gatewayEnabled: boolean;
          bankTransferEnabled: boolean;
          bankAccountNumber?: string;
        };
      };
    }>("/api/site-config");
    expect(publicConfig.data.config.paymentSummary).toMatchObject({
      upiId: "second-stage@upi",
      upiEnabled: true,
      qrImageUrl: "https://cdn.girlloop.example/payment-qr.png",
      gatewayEnabled: false,
      bankTransferEnabled: false,
    });
    expect(publicConfig.data.config.paymentSummary).not.toHaveProperty("bankAccountNumber");
  });

  it("reloads durable state when an optimistic update conflicts", async () => {
    const admin = makeSettingsAdmin();
    persisted.settings = [
      {
        section: "branding",
        version: 5,
        value: {
          appName: "Saved Brand",
          tagline: "Database source of truth",
          updatedAt: new Date().toISOString(),
        },
      },
    ];
    vi.mocked(secureAdmin.updatePersistentWebsiteSettings).mockRejectedValue(
      new AppError(
        409,
        "Website settings changed on another server. Reload the settings before saving.",
        "SETTINGS_VERSION_CONFLICT",
      ),
    );

    const result = await apiJson<{ code: string }>("/api/admin/website-settings/branding", {
      method: "PATCH",
      token: admin.token,
      body: { patch: { appName: "Stale Local Update" } },
    });

    expect(result.status).toBe(409);
    expect(result.data.code).toBe("SETTINGS_VERSION_CONFLICT");
    const publicConfig = await apiJson<{
      config: { branding: { appName: string; tagline: string } };
    }>("/api/site-config");
    expect(publicConfig.data.config.branding.appName).toBe("Saved Brand");
    expect(publicConfig.data.config.branding.tagline).toBe("Database source of truth");
  });

  it("persists support channels and homepage announcement bar settings", async () => {
    const admin = makeSettingsAdmin();
    const patch = {
      contactEmail: "help@example.test",
      supportPhone: "+91 98765 43210",
      telegramUrl: "https://t.me/girlloop_support",
      instagramUrl: "https://instagram.com/girlloop",
      twitterUrl: "https://x.com/girlloop",
      redditUrl: "https://reddit.com/r/girlloop",
      announcementBarEnabled: true,
      announcementBarText: "Community update: read the latest safety notes.",
      announcementBarUrl: "/support",
    };

    const result = await apiJson<{
      websiteConfig: {
        branding: typeof patch;
      };
    }>("/api/admin/website-settings/branding", {
      method: "PATCH",
      token: admin.token,
      body: { patch, note: "Configure support channels and homepage announcement" },
    });

    expect(result.status).toBe(200);
    expect(result.data.websiteConfig.branding).toMatchObject(patch);
    expect(secureAdmin.updatePersistentWebsiteSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        section: "branding",
        value: expect.objectContaining(patch),
      }),
    );

    const publicConfig = await apiJson<{
      config: { branding: typeof patch };
    }>("/api/site-config");
    expect(publicConfig.data.config.branding).toMatchObject(patch);
  });

  it("rejects external redirect targets for the homepage announcement bar", async () => {
    const admin = makeSettingsAdmin();
    const result = await apiJson<{ code: string }>("/api/admin/website-settings/branding", {
      method: "PATCH",
      token: admin.token,
      body: { patch: { announcementBarUrl: "https://example.test/outside" } },
    });

    expect(result.status).toBe(400);
    expect(result.data.code).toBe("INVALID_ANNOUNCEMENT_URL");
  });

  it("rejects malformed support phone numbers and non-boolean announcement switches", async () => {
    const admin = makeSettingsAdmin();
    const badPhone = await apiJson<{ code: string }>("/api/admin/website-settings/branding", {
      method: "PATCH",
      token: admin.token,
      body: { patch: { supportPhone: "call me maybe" } },
    });
    expect(badPhone.status).toBe(400);
    expect(badPhone.data.code).toBe("INVALID_SUPPORT_PHONE");

    const badToggle = await apiJson<{ code: string }>("/api/admin/website-settings/branding", {
      method: "PATCH",
      token: admin.token,
      body: { patch: { announcementBarEnabled: "true" } },
    });
    expect(badToggle.status).toBe(400);
    expect(badToggle.data.code).toBe("INVALID_ANNOUNCEMENT");
  });

  it("persists APK release settings in the existing download-maintenance section and exposes only published data", async () => {
    const admin = makeSettingsAdmin();
    const url = "https://downloads.example.test/releases/girlloop-2.4.0.apk";

    const saved = await apiJson<{
      appDownloadSettings: {
        version: string;
        downloadUrl: string | null;
        isPublished: boolean;
      };
    }>("/api/admin/download-settings", {
      method: "PATCH",
      token: admin.token,
      body: {
        version: "2.4.0",
        downloadUrl: url,
        isPublished: true,
        releaseNotes: "Staging release integration fixture.",
        installInstructions: "Test fixture only.",
      },
    });

    expect(saved.status).toBe(200);
    expect(saved.data.appDownloadSettings).toMatchObject({
      version: "2.4.0",
      downloadUrl: url,
      isPublished: true,
    });

    const persistedDownloadSettings = persisted.settings.find(
      (row) => row.section === "download_maintenance",
    );
    expect(persistedDownloadSettings?.value["appDownloadSettings"]).toMatchObject({
      version: "2.4.0",
      downloadUrl: url,
      isPublished: true,
    });

    // Simulate a fresh process hydrating the existing persistent settings row.
    serverStore.hydratePersistentWebsiteSettings(structuredClone(persisted));
    const publicConfig = serverStore.getPublicWebsiteConfig();
    expect("appDownloadSettings" in publicConfig.downloadMaintenance).toBe(false);

    const published = await apiJson<{
      settings: {
        version: string;
        downloadUrl: string | null;
        isPublished: boolean;
      };
    }>("/api/download");
    expect(published.status).toBe(200);
    expect(published.data.settings).toMatchObject({
      version: "2.4.0",
      downloadUrl: url,
      isPublished: true,
    });

    const removed = await apiJson<{
      appDownloadSettings: {
        version: string;
        downloadUrl: string | null;
        isPublished: boolean;
      };
    }>("/api/admin/download-settings", {
      method: "PATCH",
      token: admin.token,
      body: { downloadUrl: null, isPublished: true },
    });
    expect(removed.status).toBe(200);
    expect(removed.data.appDownloadSettings.downloadUrl).toBeNull();
    expect(removed.data.appDownloadSettings.isPublished).toBe(false);

    const unavailable = await apiJson<{
      settings: {
        version: string;
        downloadUrl: string | null;
        isPublished: boolean;
      };
    }>("/api/download");
    expect(unavailable.data.settings.downloadUrl).toBeNull();
    expect(unavailable.data.settings.isPublished).toBe(false);
    expect(unavailable.data.settings.version).toBe("");
  });

  it("rejects unsafe or non-HTTPS APK download URLs before persistence", async () => {
    const admin = makeSettingsAdmin();
    for (const downloadUrl of [
      "http://downloads.example.test/girlloop.apk",
      "https://user:password@downloads.example.test/girlloop.apk",
      "https://localhost/girlloop.apk",
      "https://192.168.1.10/girlloop.apk",
    ]) {
      const result = await apiJson("/api/admin/download-settings", {
        method: "PATCH",
        token: admin.token,
        body: { downloadUrl, isPublished: true },
      });
      expect(result.status).toBe(400);
    }
    expect(persisted.settings.some((row) => row.section === "download_maintenance")).toBe(false);
  });

  it("does not expose payment-account details through settings history", async () => {
    const admin = makeSettingsAdmin();
    const secretAccountNumber = "BANK-ACCOUNT-PRIVATE";
    persisted.settings = [
      {
        section: "payments_bank",
        version: 2,
        value: {
          bankAccountNumber: secretAccountNumber,
          upiId: "private-upi@example",
          updatedAt: new Date().toISOString(),
        },
      },
    ];
    persisted.history = [
      {
        id: crypto.randomUUID(),
        section: "payments_bank",
        version: 1,
        value: {
          bankAccountNumber: secretAccountNumber,
          upiId: "private-upi@example",
        },
        changedByUserId: admin.user.id,
        changedByLabel: "SettingsAdmin",
        changeNote: "Old configuration",
        createdAt: new Date().toISOString(),
      },
    ];

    const result = await apiJson<{
      websiteConfig: {
        paymentBank: { bankAccountNumber: string };
        history: Array<{ section: string; value: Record<string, unknown> }>;
      };
    }>("/api/admin/website-settings", { token: admin.token });

    expect(result.status).toBe(200);
    expect(result.data.websiteConfig.paymentBank.bankAccountNumber).toBe("");
    expect(secureAdmin.getPersistentWebsiteSettings).toHaveBeenCalledWith({
      includeHistory: true,
    });
    const paymentHistory = result.data.websiteConfig.history.find(
      (entry) => entry.section === "payments_bank",
    );
    expect(paymentHistory?.value).toEqual({});
    expect(JSON.stringify(result.data)).not.toContain(secretAccountNumber);
  });
  it("validates, persists and clears quick recharge presets without creating payment records", async () => {
    const admin = makeSettingsAdmin();
    vi.mocked(secureAdmin.updatePersistentWebsiteSettings).mockClear();
    const initialPresets = serverStore.getPublicWebsiteConfig().paymentSummary.quickTopupAmounts;
    const invalid = await apiJson<{ code: string }>("/api/admin/website-settings/payments_bank", {
      method: "PATCH",
      token: admin.token,
      body: {
        patch: { quickTopupAmounts: [100, 100] },
        note: "Reject duplicate recharge presets",
        confirmSecret: "LongAdminPassword123!",
      },
    });

    expect(invalid.status).toBe(400);
    expect(invalid.data.code).toBe("INVALID_RECHARGE_AMOUNTS");
    expect(secureAdmin.updatePersistentWebsiteSettings).not.toHaveBeenCalled();
    expect(serverStore.getPublicWebsiteConfig().paymentSummary.quickTopupAmounts).toEqual(
      initialPresets,
    );

    const saved = await apiJson<{
      websiteConfig: { paymentBank: { quickTopupAmounts: number[] } };
    }>("/api/admin/website-settings/payments_bank", {
      method: "PATCH",
      token: admin.token,
      body: {
        patch: { quickTopupAmounts: [100, 200, 500, 1000] },
        note: "Save quick recharge presets",
        confirmSecret: "LongAdminPassword123!",
      },
    });

    expect(saved.status).toBe(200);
    expect(saved.data.websiteConfig.paymentBank.quickTopupAmounts).toEqual([100, 200, 500, 1000]);
    expect(serverStore.getPublicWebsiteConfig().paymentSummary.quickTopupAmounts).toEqual([
      100, 200, 500, 1000,
    ]);
    expect(persisted.settings).toEqual([
      expect.objectContaining({
        section: "payments_bank",
        value: expect.objectContaining({ quickTopupAmounts: [100, 200, 500, 1000] }),
      }),
    ]);

    const cleared = await apiJson<{
      websiteConfig: { paymentBank: { quickTopupAmounts: number[] } };
    }>("/api/admin/website-settings/payments_bank", {
      method: "PATCH",
      token: admin.token,
      body: {
        patch: { quickTopupAmounts: [] },
        note: "Clear quick recharge presets",
        confirmSecret: "LongAdminPassword123!",
      },
    });

    expect(cleared.status).toBe(200);
    expect(cleared.data.websiteConfig.paymentBank.quickTopupAmounts).toEqual([]);
    expect(serverStore.getPublicWebsiteConfig().paymentSummary.quickTopupAmounts).toEqual([]);
    expect(persisted.settings[0]?.value).toMatchObject({ quickTopupAmounts: [] });
  });

  // New paid entitlements require explicit manual UPI configuration; pending UTRs never activate Premium.
  it("persists Premium package settings and only enables purchases with a configured manual UPI recipient", async () => {
    const admin = makeSettingsAdmin();
    vi.mocked(secureAdmin.updatePersistentWebsiteSettings).mockClear();

    expect(serverStore.getPremiumSettings()).toMatchObject({
      premiumEnabled: false,
      priceInr: 99,
      durationDays: 30,
    });

    const rejected = await apiJson<{ code: string }>("/api/admin/website-settings/payments_bank", {
      method: "PATCH",
      token: admin.token,
      body: {
        patch: { premiumEnabled: true },
        note: "Reject Premium without a receiving account",
        confirmSecret: "LongAdminPassword123!",
      },
    });
    expect(rejected.status).toBe(400);
    expect(rejected.data.code).toBe("PREMIUM_UPI_REQUIRED");
    expect(secureAdmin.updatePersistentWebsiteSettings).not.toHaveBeenCalled();

    const enabled = await apiJson<{
      websiteConfig: {
        paymentBank: {
          upiEnabled: boolean;
          upiId: string;
          payeeName: string;
          premiumEnabled: boolean;
          premiumPriceInr: number;
          premiumDurationDays: number;
          premiumFeatures: { prioritySupport: boolean };
          gatewayEnabled: boolean;
          bankTransferEnabled: boolean;
        };
      };
    }>("/api/admin/website-settings/payments_bank", {
      method: "PATCH",
      token: admin.token,
      body: {
        patch: {
          upiEnabled: true,
          upiId: "staging-test@upi",
          payeeName: "Staging Test Recipient",
          premiumEnabled: true,
          premiumPriceInr: 149,
          premiumDurationDays: 45,
          premiumFeatures: { prioritySupport: false },
          gatewayEnabled: true,
          bankTransferEnabled: true,
        },
        note: "Configure manual UPI and Premium test package",
        confirmSecret: "LongAdminPassword123!",
      },
    });

    expect(enabled.status).toBe(200);
    expect(enabled.data.websiteConfig.paymentBank).toMatchObject({
      upiEnabled: true,
      upiId: "staging-test@upi",
      payeeName: "Staging Test Recipient",
      premiumEnabled: true,
      premiumPriceInr: 149,
      premiumDurationDays: 45,
      premiumFeatures: { prioritySupport: false },
      gatewayEnabled: false,
      bankTransferEnabled: false,
    });
    expect(persisted.settings).toEqual([
      expect.objectContaining({
        section: "payments_bank",
        version: 2,
        value: expect.objectContaining({
          premiumEnabled: true,
          premiumPriceInr: 149,
          premiumDurationDays: 45,
          premiumFeatures: expect.objectContaining({ prioritySupport: false }),
          gatewayEnabled: false,
          bankTransferEnabled: false,
        }),
      }),
    ]);
    expect(serverStore.getPremiumSettings()).toMatchObject({
      premiumEnabled: true,
      priceInr: 149,
      durationDays: 45,
      upiId: "staging-test@upi",
      payeeName: "Staging Test Recipient",
      features: { prioritySupport: false },
    });

    // Simulate a cold process restart and reload only the durable settings snapshot.
    serverStore.hydratePersistentWebsiteSettings(emptySettings());
    expect(serverStore.getPremiumSettings().premiumEnabled).toBe(false);
    serverStore.hydratePersistentWebsiteSettings(structuredClone(persisted));
    expect(serverStore.getPremiumSettings()).toMatchObject({
      premiumEnabled: true,
      priceInr: 149,
      durationDays: 45,
    });

    const disabled = await apiJson<{
      websiteConfig: { paymentBank: { upiEnabled: boolean; premiumEnabled: boolean } };
    }>("/api/admin/website-settings/payments_bank", {
      method: "PATCH",
      token: admin.token,
      body: {
        patch: { upiEnabled: false },
        note: "Disable UPI and pause Premium",
        confirmSecret: "LongAdminPassword123!",
      },
    });
    expect(disabled.status).toBe(200);
    expect(disabled.data.websiteConfig.paymentBank).toMatchObject({
      upiEnabled: false,
      premiumEnabled: false,
    });
    expect(serverStore.getPremiumSettings().premiumEnabled).toBe(false);
  });
});
