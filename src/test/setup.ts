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
  getPersistentAppAccountsByIds: vi.fn(async () => []),
  listPersistentFriendshipsForUser: vi.fn(async () => []),
  listPersistentBlocksForUser: vi.fn(async () => ({ outgoing: [], incoming: [] })),
  listPersistentlyBannedAppAccountIds: vi.fn(async () => new Set()),
  requestPersistentFriendship: vi.fn(),
  respondPersistentFriendship: vi.fn(),
  createPersistentUserBlock: vi.fn(async () => undefined),
  removePersistentUserBlock: vi.fn(async () => undefined),
  createPersistentUserReport: vi.fn(),
  listPersistentUserReports: vi.fn(async () => []),
  createPersistentPrivacyRequest: vi.fn(
    async (input: { userId: string; requestType: "access_export" | "deletion" }) => ({
      created: true,
      request: {
        id: crypto.randomUUID(),
        requestType: input.requestType,
        status: "pending_review" as const,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    }),
  ),
  listPersistentPrivacyRequests: vi.fn(async () => []),
  listPersistentPrivacyRequestsForReview: vi.fn(async () => []),
  listPersistentPrivacyRequestEvents: vi.fn(async () => []),
  reviewPersistentPrivacyRequest: vi.fn(
    async (input: {
      admin: { id: string };
      requestId: string;
      action: "claim" | "release" | "resume" | "await_external_action";
      reasonCode?: string;
    }) => ({
      id: input.requestId,
      requestType: "deletion" as const,
      status:
        input.action === "claim" || input.action === "resume"
          ? ("in_review" as const)
          : input.action === "await_external_action"
            ? ("awaiting_external_action" as const)
            : ("pending_review" as const),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      requesterUserId: "00000000-0000-4000-8000-000000000001",
      assignedToUserId: input.action === "release" ? null : input.admin.id,
      reviewedByUserId: input.admin.id,
      reviewReasonCode: input.reasonCode ?? null,
      reviewedAt: new Date().toISOString(),
    }),
  ),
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
  unsendPersistentDirectMessage: vi.fn(),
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
