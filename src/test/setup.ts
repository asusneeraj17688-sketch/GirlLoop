import { vi } from "vitest";
import type { AppNotification, AppNotificationType } from "@/lib/types";
import "@testing-library/jest-dom/vitest";

vi.mock("@/server/api-rate-limit", () => ({
  consumeApiRateLimit: vi.fn(async () => ({ allowed: true, retryAfterSeconds: 60 })),
}));

vi.mock("@/server/supabase-admin", () => ({
  assertAccountNotBanned: vi.fn(async () => undefined),
  createPersistentReferralClaim: vi.fn(async () => null),
  getPersistentReferralRecordsForUser: vi.fn(async () => []),
  listPersistentReferralRecordsForAdmin: vi.fn(async () => []),
  reversePersistentReferralReward: vi.fn(),
  getPersistentWebsiteSettings: vi.fn(async () => ({ settings: [], history: [] })),
  updatePersistentWebsiteSettings: vi.fn(async () => ({
    section: "branding",
    version: 2,
    value: {},
    updatedAt: new Date().toISOString(),
  })),
  isPersistentAuthConfigured: vi.fn(() => false),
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
  searchPersistentFriendAccounts: vi.fn(async () => []),
  getPersistentAppAccountsByIds: vi.fn(async () => []),
  cleanupPersistentStaleFriendCalls: vi.fn(async () => 0),
  getPersistentActiveFriendCallForUser: vi.fn(async () => null),
  getPersistentCallSignalCursor: vi.fn(async () => 0),
  getPersistentLatestFriendCallForUser: vi.fn(async () => null),
  listPersistentFriendCallHistory: vi.fn(async () => []),
  listPersistentFriendCallSignalsAfter: vi.fn(async () => []),
  startPersistentFriendCall: vi.fn(),
  transitionPersistentFriendCall: vi.fn(),
  createPersistentFriendCallSignal: vi.fn(),
  listPersistentAppAccountsForAdmin: vi.fn(async () => []),
  listPersistentFriendshipsForUser: vi.fn(async () => []),
  listPersistentBlocksForUser: vi.fn(async () => ({ outgoing: [], incoming: [] })),
  listPersistentlyBannedAppAccountIds: vi.fn(async () => new Set()),
  requestPersistentFriendship: vi.fn(),
  respondPersistentFriendship: vi.fn(),
  cancelPersistentFriendRequest: vi.fn(),
  removePersistentFriendship: vi.fn(),
  createPersistentUserBlock: vi.fn(async () => undefined),
  removePersistentUserBlock: vi.fn(async () => undefined),
  createPersistentUserReport: vi.fn(),
  listPersistentUserReports: vi.fn(async () => []),
  reviewPersistentUserReport: vi.fn(),
  listPersistentDirectMessages: vi.fn(async () => []),
  listPersistentNotifications: vi.fn(async () => []),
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
  markPersistentDirectMessagesRead: vi.fn(async () => undefined),
  listPersistentGroups: vi.fn(async () => []),
  getPersistentGroupDetail: vi.fn(),
  joinPersistentRandomChat: vi.fn(async () => ({ status: "searching", session: null })),
  getPersistentActiveRandomChat: vi.fn(async () => null),
  heartbeatPersistentRandomChat: vi.fn(async () => ({
    waiting: false,
    queueCount: 0,
    session: null,
  })),
  leavePersistentRandomChatQueue: vi.fn(async () => undefined),
  nextPersistentRandomChat: vi.fn(async () => ({
    status: "searching",
    session: null,
    chatSkipCount: 0,
    showPremiumPromo: false,
    skipMessage: null,
    skipDurationMs: 3200,
  })),
  sendPersistentRandomChatMessage: vi.fn(),
  endPersistentRandomChatSession: vi.fn(async () => undefined),
  getPersistentRandomChatEventCursor: vi.fn(async () => 0),
  listPersistentRandomChatEventsAfter: vi.fn(async () => []),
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
  listPersistentPremiumPaymentRequests: vi.fn(async () => []),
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
