import { vi } from "vitest";
import type { AppNotification, AppNotificationType, WebsiteSettingsSection } from "@/lib/types";
import "@testing-library/jest-dom/vitest";

vi.mock("@/server/api-rate-limit", () => ({
  consumeApiRateLimit: vi.fn(async () => ({ allowed: true, retryAfterSeconds: 60 })),
}));

vi.mock("@/server/supabase-admin", () => ({
  assertAccountNotBanned: vi.fn(async () => undefined),
  isPersistentAuthConfigured: vi.fn(() => false),
  getPersistentWebsiteSettingsState: vi.fn(async () => ({ sections: {}, history: [] })),
  updatePersistentWebsiteSettingsSection: vi.fn(
    async (input: { section: WebsiteSettingsSection; expectedVersion: number }) => ({
      section: input.section,
      version: input.expectedVersion + 1,
    }),
  ),
  createPersistentReferralClaim: vi.fn(async () => null),
  getPersistentReferralRecordsForUser: vi.fn(async () => []),
  listPersistentReferralRecordsForAdmin: vi.fn(async () => []),
  qualifyPersistentReferralReward: vi.fn(),
  reversePersistentReferralReward: vi.fn(),
  checkPersistentAuthStorage: vi.fn(async () => undefined),
  requirePersistentAuthConfiguration: vi.fn(),
  findPersistentAppAccountByEmail: vi.fn(async () => null),
  findPersistentAppSession: vi.fn(async () => null),
  persistPersistentAppAccount: vi.fn(async () => undefined),
  persistPersistentAppSession: vi.fn(async () => undefined),
  persistInitialAdminBootstrap: vi.fn(async () => undefined),
  deletePersistentAppSession: vi.fn(async () => undefined),
  revokePersistentAppSessions: vi.fn(async () => undefined),
  resolvePersistentAppAccount: vi.fn(async () => null),
  getPersistentAppAccountsByIds: vi.fn(async () => []),
  listPersistentFriendshipsForUser: vi.fn(async () => []),
  listPersistentBlocksForUser: vi.fn(async () => ({ outgoing: [], incoming: [] })),
  listPersistentlyBannedAppAccountIds: vi.fn(async () => new Set()),
  requestPersistentFriendship: vi.fn(),
  respondPersistentFriendship: vi.fn(),
  createPersistentUserBlock: vi.fn(async () => undefined),
  removePersistentUserBlock: vi.fn(async () => undefined),
  listPersistentDirectMessages: vi.fn(async () => []),
  listPersistentNotifications: vi.fn(async () => []),
  broadcastPersistentAnnouncement: vi.fn(async () => ({
    broadcastId: "test-announcement",
    sentCount: 0,
    failedCount: 0,
    complete: true,
    deliveryEnabled: true,
    auditSaved: true,
  })),
  createPersistentNotification: vi.fn(
    async (input: {
      recipientUserId: string;
      type: AppNotificationType;
      title: string;
      body: string;
      targetUrl?: string | null;
      metadata?: Record<string, unknown>;
      dedupeKey: string;
    }): Promise<AppNotification> => ({
      id: input.dedupeKey,
      userId: input.recipientUserId,
      type: input.type,
      title: input.title,
      body: input.body,
      targetUrl: input.targetUrl ?? null,
      metadata: input.metadata ?? {},
      readAt: null,
      createdAt: new Date().toISOString(),
    }),
  ),
  listPersistentNotificationsPage: vi.fn(async () => ({
    notifications: [],
    nextCursor: null,
    hasMore: false,
  })),
  sendPersistentDirectMessage: vi.fn(),
  listPersistentGroups: vi.fn(async () => []),
  getPersistentGroupDetail: vi.fn(),
  createPersistentGroup: vi.fn(),
  joinPersistentGroup: vi.fn(),
  leavePersistentGroup: vi.fn(async () => undefined),
  sendPersistentGroupMessage: vi.fn(),
  reportPersistentGroup: vi.fn(),
  moderatePersistentGroup: vi.fn(async () => undefined),
  adminUpdatePersistentGroup: vi.fn(),
  listPersistentGroupReports: vi.fn(async () => []),
  reviewPersistentGroupReport: vi.fn(),
  adjustWalletBalance: vi.fn(),
  findWalletAccountByAppUserId: vi.fn(),
  getWalletOverviewData: vi.fn(),
  listAdminWalletData: vi.fn(),
  requestWalletCredit: vi.fn(),
  reviewWalletCreditRequest: vi.fn(),
  setPersistentAccountBan: vi.fn(),
}));

Object.defineProperty(window, "scrollTo", {
  writable: true,
  value: () => {},
});

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});
