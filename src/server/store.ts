import crypto from "node:crypto";
import {
  createDefaultBrandingSettings,
  createDefaultChatExperienceSettings,
  createDefaultContentPagesSettings,
  createDefaultDownloadMaintenanceSettings,
  createDefaultGroupConfigSettings,
  createDefaultNotificationConfigSettings,
  createDefaultPaymentBankSettings,
  createDefaultReferralConfigSettings,
  DEFAULT_NOTIFICATION_PREFERENCES,
  OFFICIAL_PREMIUM_GROUP_SEEDS,
} from "../lib/demo-data";
import { AGE_DECLARATION_CONSENT_VERSION, TERMS_PRIVACY_CONSENT_VERSION } from "../lib/types";
import { BRAND_NAME } from "../lib/brand";
import type {
  AccountStatus,
  AdConfig,
  AdPlacement,
  AdProviderMode,
  AdSlotLocation,
  AdminAuditLog,
  AdminWebsiteConfig,
  AgeGroup,
  AgeSupportRequest,
  AppDownloadSettings,
  AppNotification,
  AppNotificationType,
  BrandingSettings,
  CallingProviderMode,
  CallingSettings,
  CallReport,
  CallReportStatus,
  CallSession,
  CallSignalPayload,
  CallSignalType,
  CallStats,
  CallStatus,
  CallType,
  ChatExperienceSettings,
  ChatTheme,
  CommunityGroup,
  ContentPagesSettings,
  DirectMessage,
  DownloadMaintenanceSettings,
  FriendRequestItem,
  GenderCategory,
  GroupConfigSettings,
  GroupMemberSummary,
  GroupMessage,
  GroupReport,
  GroupStatus,
  GroupVisibility,
  ModerationSettings,
  NotificationConfigSettings,
  NotificationPreferences,
  PaymentBankSettings,
  PaymentOrder,
  PreferredAdultAgeRange,
  PreferredMatchGender,
  PremiumFeatureFlags,
  PremiumPaymentRequest,
  PremiumSettings,
  PremiumStats,
  PremiumSupportTicket,
  PrivacySettings,
  ProfileIdentity,
  ProfileTheme,
  PublicUserSummary,
  PublicWebsiteConfig,
  RandomChatMessage,
  RandomChatSession,
  RandomChatSkipResult,
  RandomVideoAvailability,
  RandomVideoSession,
  RandomVideoSignalPayload,
  RealActiveUserAnalytics,
  RealtimeEvent,
  ReferralConfigSettings,
  ReferralOverview,
  ReferralRecord,
  UserProfile,
  UserRole,
  WalletOverview,
  WalletTransaction,
  WalletTransactionKind,
  WalletTransactionPurpose,
  WebsiteSettingsHistoryEntry,
  WebsiteSettingsSection,
} from "../lib/types";

type StoredUser = UserProfile & {
  passwordHash: string;
  moderationNotes: string;
};

type StoredSession = {
  token: string;
  userId: string;
  expiresAt: number;
};

type StoredFriendship = {
  id: string;
  requesterId: string;
  addresseeId: string;
  status: "pending" | "accepted" | "declined";
  createdAt: string;
  updatedAt: string;
};

type StoredCall = CallSession & {
  callerLastSeenAt: number;
  calleeLastSeenAt: number | null;
};

type QueueEntry = {
  userId: string;
  joinedAt: number;
  lastSeenAt: number;
  preferredGender: PreferredMatchGender;
  preferredAgeRange: PreferredAdultAgeRange;
  recentSkippedIds: Map<string, number>;
  searchAttempts?: number;
};

type StoredRandomVideoSession = RandomVideoSession & {
  callerLastSeenAt: number;
  calleeLastSeenAt: number;
};

type StoredRandomChatSession = RandomChatSession & {
  userALastSeenAt: number;
  userBLastSeenAt: number;
};

type StoredWallet = {
  userId: string;
  balanceInr: number;
  totalCreditedInr: number;
  totalDebitedInr: number;
  updatedAt: string;
};

type StoredGroupMembership = {
  id: string;
  groupId: string;
  userId: string;
  ageSpace: AgeGroup;
  role: "owner" | "member";
  status: "active" | "pending" | "declined" | "removed" | "left";
  paidFeeInr: number;
  walletTxId: string | null;
  joinedAt: string;
  updatedAt: string;
};

type StoredGroup = {
  id: string;
  slug: string | null;
  name: string;
  description: string;
  category: string;
  coverImageUrl: string | null;
  rules: string[];
  isOfficial: boolean;
  visibility: GroupVisibility;
  entryFeeInr: number;
  creationFeeInr: number;
  ownerUserId: string | null;
  status: GroupStatus;
  isEnabled: boolean;
  createdAt: string;
  updatedAt: string;
};

type StoredGroupMessage = {
  id: string;
  groupId: string;
  senderId: string;
  ageSpace: AgeGroup;
  body: string;
  deletedAt: string | null;
  createdAt: string;
};

const ACTIVE_CALL_STATUSES = new Set<CallStatus>([
  "calling",
  "ringing",
  "connecting",
  "connected",
  "reconnecting",
]);

const ACTIVE_RANDOM_VIDEO_STATUSES = new Set(["connecting", "connected", "reconnecting"]);

const DEFAULT_PRIVACY: PrivacySettings = {
  dms: true,
  online: true,
  interests: true,
  filter: true,
  links: true,
};

const VALID_PROFILE_IDENTITIES = new Set<ProfileIdentity>([
  "male",
  "female",
  "transgender",
  "non_binary",
  "prefer_not_to_say",
  "self_described",
]);

const VALID_ROLES = new Set<UserRole>([
  "super_admin",
  "admin",
  "moderator",
  "support_agent",
  "user",
]);

function maskBankAccountNumber(raw: string): string {
  const clean = raw.replace(/\s+/g, "");
  if (!clean) return "";
  if (clean.length <= 4) return `XXXX${clean}`;
  return `${"X".repeat(clean.length - 4)}${clean.slice(-4)}`;
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(":");
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(keyHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function constantTimeMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function parseAgeValue(ageInput: unknown, dobFallback?: string): number {
  if (ageInput !== undefined && ageInput !== null && ageInput !== "") {
    const num = typeof ageInput === "number" ? ageInput : Number(String(ageInput).trim());
    if (!Number.isFinite(num) || !Number.isInteger(num) || num < 1 || num > 120) {
      throw new AppError(
        400,
        "Please enter a valid age as a whole number (e.g. 24, 25).",
        "INVALID_AGE",
      );
    }
    return num;
  }
  if (dobFallback) {
    return calculateAgeFromDob(dobFallback);
  }
  throw new AppError(400, "Please enter your age as a number (e.g. 24).", "INVALID_AGE");
}

const VALID_GENDERS = new Set<GenderCategory>(["male", "female", "gay", "lesbian", "both"]);

export function parseGenderCategory(raw: unknown): GenderCategory {
  if (typeof raw === "string") {
    const clean = raw.trim().toLowerCase() as GenderCategory;
    if (VALID_GENDERS.has(clean)) {
      return clean;
    }
  }
  throw new AppError(
    400,
    "Please select your category (Male, Female, Gay, Lesbian, or Both).",
    "INVALID_GENDER",
  );
}

export function calculateAgeFromDob(dobString: string, now = new Date()): number {
  const match = dobString.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    throw new AppError(400, "Please enter a valid date of birth (YYYY-MM-DD).", "INVALID_DOB");
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dob = new Date(Date.UTC(year, month - 1, day));
  if (
    dob.getUTCFullYear() !== year ||
    dob.getUTCMonth() !== month - 1 ||
    dob.getUTCDate() !== day
  ) {
    throw new AppError(400, "The entered date is not a valid calendar date.", "INVALID_DOB");
  }

  const todayYear = now.getUTCFullYear();
  const todayMonth = now.getUTCMonth() + 1;
  const todayDay = now.getUTCDate();

  let age = todayYear - year;
  if (todayMonth < month || (todayMonth === month && todayDay < day)) {
    age--;
  }

  if (age < 0 || age > 120) {
    throw new AppError(400, "Please enter a valid birth year.", "INVALID_DOB");
  }
  return age;
}

export class AppError extends Error {
  status: number;
  code: string;
  extra?: Record<string, unknown>;

  constructor(status: number, message: string, code = "ERROR", extra?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    if (extra) this.extra = extra;
  }
}

function normalizeProfileTextList(
  value: unknown,
  label: string,
  maxItems: number,
  maxLength: number,
  errorCode: string,
): string[] {
  if (!Array.isArray(value) || value.length > 100) {
    throw new AppError(400, `${label} must be a list with no more than 100 entries.`, errorCode);
  }

  const normalized: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== "string") {
      throw new AppError(400, `${label} entries must be text.`, errorCode);
    }
    const clean = item.trim();
    if (!clean) continue;
    const containsControlCharacter = Array.from(clean).some((character) => {
      const codePoint = character.codePointAt(0) ?? 0;
      return codePoint < 32 || codePoint === 127;
    });
    if (clean.length > maxLength || containsControlCharacter) {
      throw new AppError(
        400,
        `${label} entries must be no more than ${maxLength} characters.`,
        errorCode,
      );
    }
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      normalized.push(clean);
    }
  }
  return normalized.slice(0, maxItems);
}

function mergeBooleanPreferences<T extends object>(
  current: T,
  patch: Partial<T>,
  errorCode: string,
  label: string,
): T {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
    throw new AppError(400, `${label} must be an object.`, errorCode);
  }

  const allowedKeys = new Set(Object.keys(current));
  for (const [key, value] of Object.entries(patch as Record<string, unknown>)) {
    if (!allowedKeys.has(key) || typeof value !== "boolean") {
      throw new AppError(400, `${label} contains an invalid setting.`, errorCode);
    }
  }
  return { ...current, ...patch };
}

type EventListener = (event: RealtimeEvent) => void;

class GirlLoopStore {
  users = new Map<string, StoredUser>();
  emailToUserId = new Map<string, string>();
  usernameToUserId = new Map<string, string>();
  sessions = new Map<string, StoredSession>();
  friendships = new Map<string, StoredFriendship>();
  blockedPairs = new Set<string>();
  messages: DirectMessage[] = [];
  calls = new Map<string, StoredCall>();
  randomVideoQueue: QueueEntry[] = [];
  randomVideoSessions = new Map<string, StoredRandomVideoSession>();
  reports = new Map<string, CallReport>();
  ageSupportRequests = new Map<string, AgeSupportRequest>();
  notifications = new Map<string, AppNotification[]>();
  listeners = new Map<string, Set<EventListener>>();
  presenceEntries = new Map<string, Map<string, number>>();
  presenceListeners = new Map<string, EventListener>();
  premiumRequests = new Map<string, PremiumPaymentRequest>();
  premiumSupportTickets = new Map<string, PremiumSupportTicket>();

  // New server-authoritative collections
  randomChatQueue: QueueEntry[] = [];
  randomChatSessions = new Map<string, StoredRandomChatSession>();
  private randomChatSkipExclusions = new Map<string, Map<string, number>>();
  private randomChatRateLimits = new Map<string, Map<string, number[]>>();
  private randomChatSkipHistory = new Map<string, number[]>();
  wallets = new Map<string, StoredWallet>();
  walletTransactions: WalletTransaction[] = [];
  usedIdempotencyKeys = new Set<string>();
  paymentOrders = new Map<string, PaymentOrder>();
  processedWebhookEvents = new Set<string>();
  groups = new Map<string, StoredGroup>();
  groupMemberships = new Map<string, StoredGroupMembership>();
  groupMessages: StoredGroupMessage[] = [];
  groupReports = new Map<string, GroupReport>();
  groupCreationFeeInr = 10;
  referrals = new Map<string, ReferralRecord>();
  referralCodeToUserId = new Map<string, string>();
  referredUserIds = new Set<string>();
  adSettings: { adsEnabled: boolean; providerMode: AdProviderMode; updatedAt: string } = {
    adsEnabled: true,
    providerMode: "custom_sponsor",
    updatedAt: new Date().toISOString(),
  };
  adPlacements = new Map<string, AdPlacement>();
  appDownloadSettings: AppDownloadSettings = {
    version: "",
    releaseNotes: "",
    installInstructions: "",
    announcement: `The official ${BRAND_NAME} Android app is not yet available.`,
    downloadUrl: null,
    isPublished: false,
    updatedAt: new Date().toISOString(),
  };
  auditLogs: AdminAuditLog[] = [];

  // Centralized Super Admin Website Settings + History
  brandingSettings: BrandingSettings = createDefaultBrandingSettings();
  chatExperienceSettings: ChatExperienceSettings = createDefaultChatExperienceSettings();
  paymentBankSettings: PaymentBankSettings = createDefaultPaymentBankSettings();
  referralConfigSettings: ReferralConfigSettings = createDefaultReferralConfigSettings();
  groupConfigSettings: GroupConfigSettings = createDefaultGroupConfigSettings();
  downloadMaintenanceSettings: DownloadMaintenanceSettings =
    createDefaultDownloadMaintenanceSettings();
  contentPagesSettings: ContentPagesSettings = createDefaultContentPagesSettings();
  notificationConfigSettings: NotificationConfigSettings =
    createDefaultNotificationConfigSettings();
  settingsVersions: Record<WebsiteSettingsSection, number> = {
    branding: 1,
    chat_experience: 1,
    payments_bank: 1,
    referral_config: 1,
    group_config: 1,
    download_maintenance: 1,
    content_pages: 1,
    notification_config: 1,
  };
  settingsHistory: WebsiteSettingsHistoryEntry[] = [];
  private lastSkipPromoAtCount = new Map<string, number>();
  private friendOnlineNotifiedAt = new Map<string, number>();

  callingSettings: CallingSettings = {
    audioCallingEnabled: true,
    videoCallingEnabled: true,
    randomVideoEnabled: true,
    providerMode: "webrtc-stun-turn",
    stunUrls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"],
    turnUrls: [],
    maxRingSeconds: 35,
    updatedAt: new Date().toISOString(),
  };

  moderationSettings: ModerationSettings = {
    minAge: 13,
    strictAgeSeparation: true,
    randomVideoAdultOnly: true,
    filterOffensiveLanguage: true,
    blockStrangersLinks: true,
    autoRestrictThreshold: 3,
    updatedAt: new Date().toISOString(),
  };

  premiumSettings: PremiumSettings = {
    priceInr: 99,
    durationDays: 30,
    upiId: "",
    payeeName: "",
    qrImageUrl: null,
    premiumEnabled: false,
    features: {
      advancedMatching: true,
      interestConnections: true,
      advancedFilters: true,
      priorityConnections: true,
      premiumBadge: true,
      exclusiveChatThemes: true,
      enhancedProfileCustomization: true,
      prioritySupport: true,
    },
    updatedAt: new Date().toISOString(),
  };

  private cleanupTimer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.seedOfficialGroups();
    if (typeof setInterval !== "undefined") {
      this.cleanupTimer = setInterval(() => {
        this.cleanupStaleCalls();
        this.cleanupStaleRandomVideo();
        this.cleanupStaleRandomChat();
        this.cleanupStalePresence();
      }, 5000);
      if (typeof this.cleanupTimer.unref === "function") {
        this.cleanupTimer.unref();
      }
    }
  }

  private blockKey(blockerId: string, blockedId: string): string {
    return `${blockerId}:${blockedId}`;
  }

  private syncAccountSuspension(u: StoredUser) {
    if (
      (u.accountStatus === "suspended" || u.accountStatus === "temp_blocked") &&
      u.suspendedUntil
    ) {
      if (Date.now() >= new Date(u.suspendedUntil).getTime()) {
        u.accountStatus = "active";
        u.suspendedUntil = null;
        u.moderationReason = "";
      }
    }
  }

  private syncUserPremiumExpiration(u: StoredUser): boolean {
    this.syncAccountSuspension(u);
    if (u.premiumStatus === "active") {
      if (!u.premiumExpiresAt || new Date(u.premiumExpiresAt).getTime() <= Date.now()) {
        u.premiumStatus = "expired";
        u.chatTheme = "default";
        u.profileTheme = "default";
        return false;
      }
      // Existing approved entitlements remain valid while new purchases are paused.
      return !u.isBanned && u.accountStatus === "active";
    }
    return false;
  }

  isUserPremiumActive(u: StoredUser): boolean {
    return this.syncUserPremiumExpiration(u);
  }

  private sanitizeUser(u: StoredUser, includeModerationNotes = false): UserProfile {
    const isPremium = this.syncUserPremiumExpiration(u);
    const { passwordHash: _, moderationNotes, ...rest } = u;
    const wallet = this.wallets.get(u.id);
    return {
      ...rest,
      ...(includeModerationNotes ? { moderationNotes } : {}),
      walletBalanceInr: wallet ? wallet.balanceInr : u.walletBalanceInr,
      isPremium,
      interests: [...rest.interests],
      preferredLanguages: [...rest.preferredLanguages],
      privacySettings: { ...rest.privacySettings },
      notificationPreferences: { ...rest.notificationPreferences },
    };
  }

  private isUserOnline(userId: string): boolean {
    return (
      (this.listeners.get(userId)?.size ?? 0) > 0 ||
      (this.presenceEntries.get(`user:${userId}`)?.size ?? 0) > 0
    );
  }

  private countActiveWithin(windowMs: number): number {
    const cutoff = Date.now() - windowMs;
    const activeIds = new Set<string>();
    for (const key of this.presenceEntries.keys()) {
      if (key.startsWith("user:")) {
        const user = this.users.get(key.slice(5));
        if (user && (user.role === "super_admin" || user.isBanned)) continue;
      }
      activeIds.add(key);
    }
    for (const u of this.users.values()) {
      if (u.isBanned || u.role === "super_admin") continue;
      if (new Date(u.lastActiveAt).getTime() >= cutoff) {
        activeIds.add(`user:${u.id}`);
      }
    }
    return activeIds.size;
  }

  getRealActiveUsersCount(): number {
    this.cleanupStalePresence(false);
    let count = 0;
    for (const key of this.presenceEntries.keys()) {
      if (key.startsWith("user:")) {
        const user = this.users.get(key.slice(5));
        if (user && (user.role === "super_admin" || user.isBanned)) continue;
      }
      count += 1;
    }
    return count;
  }

  getActiveUsersCount(): number {
    return this.getRealActiveUsersCount();
  }

  getPresenceSnapshot(): { activeUsers: number; activeLast5Min: number; updatedAt: string } {
    return {
      activeUsers: this.getRealActiveUsersCount(),
      activeLast5Min: this.countActiveWithin(5 * 60 * 1000),
      updatedAt: new Date().toISOString(),
    };
  }

  recordUserActivity(userId: string) {
    const user = this.users.get(userId);
    if (user) {
      user.lastActiveAt = new Date().toISOString();
    }
  }

  private broadcastPresenceCount() {
    const snapshot = this.getPresenceSnapshot();
    const event: RealtimeEvent = {
      type: "presence:count",
      activeUsers: snapshot.activeUsers,
      activeLast5Min: snapshot.activeLast5Min,
      updatedAt: snapshot.updatedAt,
    };
    for (const fn of this.presenceListeners.values()) {
      try {
        fn(event);
      } catch {
        // Ignore closed stream listener
      }
    }
    for (const subs of this.listeners.values()) {
      for (const fn of subs) {
        try {
          fn(event);
        } catch {
          // Ignore closed stream listener
        }
      }
    }
  }

  registerPresence(
    presenceKey: string,
    connectionId: string,
    emitFn?: EventListener,
    replaceAnonKey?: string,
  ): () => void {
    const prevCount = this.presenceEntries.size;
    if (replaceAnonKey && replaceAnonKey !== presenceKey) {
      this.presenceEntries.delete(replaceAnonKey);
    }
    let conns = this.presenceEntries.get(presenceKey);
    if (!conns) {
      conns = new Map<string, number>();
      this.presenceEntries.set(presenceKey, conns);
    }
    conns.set(connectionId, Date.now());
    if (presenceKey.startsWith("user:")) {
      this.recordUserActivity(presenceKey.slice(5));
    }
    if (emitFn) {
      this.presenceListeners.set(connectionId, emitFn);
      const snapshot = this.getPresenceSnapshot();
      emitFn({
        type: "presence:count",
        activeUsers: snapshot.activeUsers,
        activeLast5Min: snapshot.activeLast5Min,
        updatedAt: snapshot.updatedAt,
      });
    }
    if (this.presenceEntries.size !== prevCount) {
      this.broadcastPresenceCount();
    }
    return () => {
      this.unregisterPresence(presenceKey, connectionId);
    };
  }

  touchPresence(presenceKey: string, connectionId: string) {
    let conns = this.presenceEntries.get(presenceKey);
    const prevCount = this.presenceEntries.size;
    if (!conns) {
      conns = new Map<string, number>();
      this.presenceEntries.set(presenceKey, conns);
    }
    conns.set(connectionId, Date.now());
    if (presenceKey.startsWith("user:")) {
      this.recordUserActivity(presenceKey.slice(5));
    }
    if (this.presenceEntries.size !== prevCount) {
      this.broadcastPresenceCount();
    }
  }

  unregisterPresence(presenceKey: string, connectionId: string) {
    this.presenceListeners.delete(connectionId);
    const conns = this.presenceEntries.get(presenceKey);
    if (!conns) return;
    conns.delete(connectionId);
    if (conns.size === 0) {
      this.presenceEntries.delete(presenceKey);
      this.broadcastPresenceCount();
    }
  }

  cleanupStalePresence(broadcast = true) {
    const now = Date.now();
    const timeoutMs = 45_000;
    const prevCount = this.presenceEntries.size;
    for (const [key, conns] of this.presenceEntries.entries()) {
      for (const [connId, lastSeenAt] of conns.entries()) {
        if (now - lastSeenAt > timeoutMs) {
          conns.delete(connId);
          this.presenceListeners.delete(connId);
        }
      }
      if (conns.size === 0) {
        this.presenceEntries.delete(key);
      }
    }
    if (broadcast && this.presenceEntries.size !== prevCount) {
      this.broadcastPresenceCount();
    }
  }

  private toSummary(viewer: StoredUser | null, target: StoredUser): PublicUserSummary {
    const sharedInterests =
      viewer && viewer.interests.length > 0
        ? target.interests.filter((item) => viewer.interests.includes(item))
        : [];
    const activePremium = this.isUserPremiumActive(target);
    const showIdentity = Boolean(target.showIdentityOnProfile && target.profileIdentity);
    const showOnline = target.privacySettings.online !== false;
    return {
      id: target.id,
      username: target.username,
      displayName: target.displayName?.trim() || target.username,
      bio: target.bio,
      avatarUrl: target.avatarUrl,
      ageGroup: target.ageGroup,
      gender: target.gender,
      profileIdentity: showIdentity ? target.profileIdentity : null,
      profileIdentityCustom:
        showIdentity && target.profileIdentity === "self_described"
          ? target.profileIdentityCustom
          : "",
      showIdentityOnProfile: showIdentity,
      interests: target.privacySettings.interests ? [...target.interests] : [],
      sharedInterests,
      preferredLanguages: [...target.preferredLanguages],
      isPremium: activePremium && this.paymentBankSettings.premiumFeatures.premiumBadge,
      profileTheme:
        activePremium && this.paymentBankSettings.premiumFeatures.enhancedProfileCustomization
          ? target.profileTheme
          : "default",
      online: showOnline ? this.isUserOnline(target.id) : false,
      lastActiveAt: showOnline ? target.lastActiveAt : null,
      isGuest: target.isGuest,
      callRestricted: target.callRestricted,
      randomVideoRestricted: target.randomVideoRestricted,
      isBanned: target.isBanned,
    };
  }

  getPublicUserSummary(viewer: StoredUser, targetUserId: string): PublicUserSummary {
    const target = this.users.get(targetUserId);
    if (!target) {
      throw new AppError(404, "User not found.", "USER_NOT_FOUND");
    }
    return this.toSummary(viewer, target);
  }

  notifyPersistentFriendshipChanged(firstUserId: string, secondUserId: string) {
    this.emit(firstUserId, { type: "friend:update" });
    this.emit(secondUserId, { type: "friend:update" });
  }

  publishPersistentGroupMessage(message: GroupMessage, memberUserIds: string[]) {
    for (const userId of new Set(memberUserIds)) {
      this.emit(userId, { type: "group:message", message });
    }
  }

  publishPersistentDirectMessage(
    sender: StoredUser,
    recipient: StoredUser,
    message: DirectMessage,
    notify = true,
  ) {
    if (!this.messages.some((existing) => existing.id === message.id)) {
      this.messages.push(message);
    }

    this.emit(sender.id, { type: "dm:new", message });
    this.emit(recipient.id, { type: "dm:new", message });

    if (notify) {
      const previewAllowed = Boolean(recipient.notificationPreferences?.showMessagePreview);
      this.pushNotification(recipient.id, {
        type: "direct_message",
        title: `New message from ${sender.username}`,
        body: previewAllowed
          ? message.body.slice(0, 110) + (message.body.length > 110 ? "…" : "")
          : "Open Messages to read your new direct message.",
        targetUrl: `/messages?friend=${encodeURIComponent(sender.id)}`,
        metadata: { senderId: sender.id, messageId: message.id },
      });
    }
  }

  publishPersistentNotification(notification: AppNotification) {
    this.emit(notification.userId, { type: "notification:new", notification });
  }

  private emit(userId: string, event: RealtimeEvent) {
    const subs = this.listeners.get(userId);
    if (!subs) return;
    for (const fn of subs) {
      try {
        fn(event);
      } catch {
        // Ignore closed stream listener
      }
    }
  }

  subscribe(userId: string, fn: EventListener): () => void {
    const connId = `rt_${crypto.randomUUID()}`;
    const wasOnline = this.isUserOnline(userId);
    let subs = this.listeners.get(userId);
    if (!subs) {
      subs = new Set();
      this.listeners.set(userId, subs);
    }
    subs.add(fn);
    const cleanupPresence = this.registerPresence(`user:${userId}`, connId);
    const snapshot = this.getPresenceSnapshot();
    fn({ type: "connected", userId });
    fn({
      type: "presence:count",
      activeUsers: snapshot.activeUsers,
      activeLast5Min: snapshot.activeLast5Min,
      updatedAt: snapshot.updatedAt,
    });
    if (!wasOnline) {
      this.notifyFriendsPresenceChange(userId, true);
    }
    return () => {
      subs?.delete(fn);
      if (subs && subs.size === 0) {
        this.listeners.delete(userId);
      }
      cleanupPresence();
      if (!this.isUserOnline(userId)) {
        this.notifyFriendsPresenceChange(userId, false);
      }
    };
  }

  private notifyFriendsPresenceChange(userId: string, online: boolean) {
    const subject = this.users.get(userId);
    if (!subject || subject.privacySettings.online === false) return;
    const nowIso = new Date().toISOString();
    const nowMs = Date.now();
    for (const f of this.friendships.values()) {
      if (f.status !== "accepted") continue;
      const friendId =
        f.requesterId === userId ? f.addresseeId : f.addresseeId === userId ? f.requesterId : null;
      if (!friendId) continue;
      this.emit(friendId, {
        type: "presence:friend",
        userId,
        online,
        lastActiveAt: nowIso,
      });
      if (online && this.notificationConfigSettings.friendOnlineNotificationsEnabled) {
        const throttleKey = `${friendId}:${userId}`;
        const prevAt = this.friendOnlineNotifiedAt.get(throttleKey) ?? 0;
        if (nowMs - prevAt > 10 * 60 * 1000) {
          this.friendOnlineNotifiedAt.set(throttleKey, nowMs);
          this.pushNotification(friendId, {
            type: "friend_online",
            title: `${subject.username} is online`,
            body: `${subject.username} just came online on ${this.brandingSettings.appName}.`,
            targetUrl: `/messages?friend=${encodeURIComponent(userId)}`,
            metadata: { friendId: userId },
          });
        }
      }
    }
  }

  private isAdminEmail(email: string): boolean {
    if (!email) return false;
    const raw = process.env["ADMIN_EMAILS"] ?? "";
    const allowed = raw
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    return allowed.includes(email.trim().toLowerCase());
  }

  private isSuperAdminEmail(email: string): boolean {
    if (!email) return false;
    const raw = process.env["SUPER_ADMIN_EMAILS"] ?? "";
    const allowed = raw
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    return allowed.includes(email.trim().toLowerCase());
  }

  private hasAnyAdmin(): boolean {
    for (const u of this.users.values()) {
      if ((u.role === "admin" || u.role === "super_admin") && !u.isBanned) return true;
    }
    return false;
  }

  private hasAnySuperAdmin(): boolean {
    for (const u of this.users.values()) {
      if (u.role === "super_admin" && !u.isBanned) return true;
    }
    return false;
  }

  private validateDisplayName(rawName: string): string {
    const clean = rawName.trim().replace(/\s+/g, " ");
    if (clean.length < 2 || clean.length > 24) {
      throw new AppError(400, "Name must be 2–24 characters.", "INVALID_NAME");
    }
    return clean;
  }

  private fallbackGuestName(): string {
    return `Guest ${crypto.randomInt(1000, 9999)}`;
  }

  private generateReferralCode(): string {
    for (let i = 0; i < 10; i++) {
      const code = `GL${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
      if (!this.referralCodeToUserId.has(code)) return code;
    }
    return `GL${crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`;
  }

  private validateUploadedImageUrl(
    raw: string | null | undefined,
    allowHttps = false,
    maxDataBytes?: number,
  ): string | null {
    if (raw === undefined || raw === null || raw.trim() === "") return null;
    const trimmed = raw.trim();
    if (/^data:image\/svg\+xml/i.test(trimmed)) {
      throw new AppError(
        400,
        "SVG uploads are not allowed. Please upload PNG, JPEG, or WebP.",
        "INVALID_IMAGE_FORMAT",
      );
    }
    if (/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(trimmed)) {
      if (maxDataBytes !== undefined) {
        const payload = trimmed.slice(trimmed.indexOf(",") + 1);
        const validBase64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
          payload,
        );
        if (!validBase64) {
          throw new AppError(
            400,
            "Please upload a valid PNG, JPEG, or WebP image.",
            "INVALID_IMAGE_FORMAT",
          );
        }
        const padding = payload.endsWith("==") ? 2 : payload.endsWith("=") ? 1 : 0;
        const decodedBytes = (payload.length / 4) * 3 - padding;
        if (decodedBytes > maxDataBytes) {
          throw new AppError(
            400,
            "Profile photo must be 5 KB or smaller after compression.",
            "IMAGE_TOO_LARGE",
          );
        }
      }
      if (trimmed.length > 440_000) {
        throw new AppError(400, "Image must be under 300 KB.", "IMAGE_TOO_LARGE");
      }
      return trimmed;
    }
    if (allowHttps && /^https:\/\/[^\s]+$/i.test(trimmed)) {
      return trimmed.slice(0, 600);
    }
    throw new AppError(
      400,
      "Please upload a valid PNG, JPEG, or WebP image.",
      "INVALID_IMAGE_FORMAT",
    );
  }

  private validateHttpsUrl(raw: string | null | undefined, fieldName = "URL"): string | null {
    if (raw === undefined || raw === null || raw.trim() === "") return null;
    const trimmed = raw.trim();
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "https:") {
        throw new AppError(400, `${fieldName} must start with https://`, "INVALID_URL");
      }
      return parsed.toString();
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError(400, `Please enter a valid https:// ${fieldName}.`, "INVALID_URL");
    }
  }

  verifyAge(input: {
    age?: number;
    dob?: string;
    name?: string;
    username?: string;
    gender?: GenderCategory | string;
    adultSelfDeclaration?: boolean;
    termsAccepted?: boolean;
    operationsOnly?: boolean;
    existingToken?: string | null;
    anonClientId?: string | null;
  }): {
    user: UserProfile;
    token: string;
    calculatedAge: number;
  } {
    const age = parseAgeValue(input.age, input.dob);
    const minAge = this.moderationSettings.minAge;

    if (age < minAge) {
      throw new AppError(
        403,
        `${BRAND_NAME} is only available to ages ${minAge} and older. You cannot create an account or enter at this time.`,
        "UNDER_MINIMUM_AGE",
        { minAge },
      );
    }

    const ageGroup: AgeGroup = age >= 18 ? "adult" : "teen";
    const gender: GenderCategory = input.operationsOnly
      ? "not_applicable"
      : input.gender === undefined
        ? "not_applicable"
        : parseGenderCategory(input.gender);
    if (age >= 18 && input.adultSelfDeclaration !== true) {
      throw new AppError(
        400,
        "Please confirm that you are 18 years of age or older before continuing as an adult guest.",
        "AGE_DECLARATION_REQUIRED",
      );
    }
    const nowIso = new Date().toISOString();
    const adultConsentAt = age >= 18 ? nowIso : null;
    const rawName = input.name ?? input.username;

    if (input.existingToken) {
      const existingSess = this.sessions.get(input.existingToken);
      const existingUser = existingSess ? this.users.get(existingSess.userId) : undefined;
      if (existingUser && !existingUser.isBanned) {
        if (
          !existingUser.ageVerified &&
          existingUser.ageLocked &&
          existingUser.ageYears !== null &&
          existingUser.ageYears !== age
        ) {
          throw new AppError(
            409,
            "The age already saved for this account is locked. Contact support if it needs correction.",
            "AGE_DECLARATION_LOCKED",
          );
        }
        existingUser.lastActiveAt = nowIso;
        existingUser.termsConsentAt = nowIso;
        existingUser.termsConsentVersion = TERMS_PRIVACY_CONSENT_VERSION;
        if (input.gender !== undefined) {
          existingUser.gender = parseGenderCategory(input.gender);
        }
        if (rawName !== undefined && rawName.trim() !== "") {
          const validName = this.validateDisplayName(rawName);
          existingUser.username = validName;
          this.usernameToUserId.set(validName.toLowerCase(), existingUser.id);
        }
        if (input.anonClientId) {
          this.presenceEntries.delete(`anon:${input.anonClientId}`);
        }
        if (existingUser.ageVerified) {
          if (!existingUser.ageYears) existingUser.ageYears = age;
          return {
            user: this.sanitizeUser(existingUser),
            token: input.existingToken,
            calculatedAge: age,
          };
        }
        existingUser.ageGroup = ageGroup;
        existingUser.ageYears = age;
        existingUser.ageVerified = false;
        existingUser.ageVerifiedAt = null;
        existingUser.ageDeclarationAt = nowIso;
        existingUser.ageDeclarationConsentAt = adultConsentAt;
        existingUser.ageDeclarationConsentVersion = adultConsentAt
          ? AGE_DECLARATION_CONSENT_VERSION
          : null;
        existingUser.ageLocked = true;
        return {
          user: this.sanitizeUser(existingUser),
          token: input.existingToken,
          calculatedAge: age,
        };
      }
    }

    const id = crypto.randomUUID();
    const displayName =
      rawName !== undefined && rawName.trim() !== ""
        ? this.validateDisplayName(rawName)
        : this.fallbackGuestName();
    const referralCode = this.generateReferralCode();

    const guestUser: StoredUser = {
      id,
      email: "",
      passwordHash: "",
      username: displayName,
      bio: "",
      avatarUrl: null,
      ageGroup,
      ageYears: age,
      gender,
      profileIdentity: null,
      profileIdentityCustom: "",
      showIdentityOnProfile: false,
      ageLocked: true,
      ageVerified: false,
      ageVerifiedAt: null,
      ageDeclarationAt: nowIso,
      ageDeclarationConsentAt: adultConsentAt,
      ageDeclarationConsentVersion: adultConsentAt ? AGE_DECLARATION_CONSENT_VERSION : null,
      termsConsentAt: nowIso,
      termsConsentVersion: TERMS_PRIVACY_CONSENT_VERSION,
      isGuest: true,
      interests: [],
      preferredLanguages: [this.contentPagesSettings.defaultLanguage || "English"],
      preferredMatchGender: "any",
      preferredMatchAgeRange: "any",
      referralCode,
      referredByUserId: null,
      walletBalanceInr: 0,
      lastActiveAt: nowIso,
      isPremium: false,
      premiumStatus: "free",
      premiumPlanName: null,
      premiumActivatedAt: null,
      premiumExpiresAt: null,
      premiumAutoRenew: false,
      chatTheme: "default",
      profileTheme: "default",
      role: "user",
      accountStatus: "active",
      suspendedUntil: null,
      moderationReason: "",
      moderationNotes: "",
      chatRestricted: false,
      groupRestricted: false,
      callRestricted: false,
      randomVideoRestricted: false,
      isBanned: false,
      chatSkipCount: 0,
      privacySettings: { ...DEFAULT_PRIVACY },
      notificationPreferences: {
        ...DEFAULT_NOTIFICATION_PREFERENCES,
        showMessagePreview: this.notificationConfigSettings.defaultShowMessagePreview,
      },
      createdAt: nowIso,
    };

    this.users.set(id, guestUser);
    this.usernameToUserId.set(displayName.toLowerCase(), id);
    this.referralCodeToUserId.set(referralCode, id);
    if (input.anonClientId) {
      this.presenceEntries.delete(`anon:${input.anonClientId}`);
    }
    const token = this.createSession(id);

    return {
      user: this.sanitizeUser(guestUser),
      token,
      calculatedAge: age,
    };
  }

  private attachReferralOnSignup(newUser: StoredUser, rawReferralCode?: string) {
    const cleanCode = rawReferralCode?.trim().toUpperCase();
    if (!cleanCode) return;
    if (this.referredUserIds.has(newUser.id)) return;
    const referrerId = this.referralCodeToUserId.get(cleanCode);
    if (!referrerId) return;
    const referrer = this.users.get(referrerId);
    if (!referrer || referrer.isGuest || referrer.isBanned) return;
    if (referrer.id === newUser.id) return;
    if (
      referrer.email &&
      newUser.email &&
      referrer.email.toLowerCase() === newUser.email.toLowerCase()
    ) {
      return;
    }

    if (!this.referralConfigSettings.enabled) return;
    newUser.referredByUserId = referrer.id;
    this.referredUserIds.add(newUser.id);
    const record: ReferralRecord = {
      id: crypto.randomUUID(),
      referrerUserId: referrer.id,
      referrerUsername: referrer.username,
      referredUserId: newUser.id,
      referredUsername: newUser.username,
      referralCode: cleanCode,
      status: "pending",
      rewardAmountInr: this.referralConfigSettings.rewardAmountInr,
      qualifyingPaymentRef: null,
      reversedReason: null,
      createdAt: new Date().toISOString(),
      rewardedAt: null,
      reversedAt: null,
    };
    this.referrals.set(record.id, record);
  }

  createInitialSuperAdmin(input: { email: string; password: string; username: string }): {
    user: UserProfile;
    token: string;
  } {
    const email = input.email.trim().toLowerCase();
    if (!this.isSuperAdminEmail(email)) {
      throw new AppError(
        403,
        "This email is not configured for initial administrator access.",
        "ADMIN_NOT_ALLOWLISTED",
      );
    }
    if (input.password.length < 12 || input.password.length > 128) {
      throw new AppError(
        400,
        "Administrator password must be between 12 and 128 characters.",
        "INVALID_PASSWORD",
      );
    }

    const result = this.signup({
      email,
      password: input.password,
      username: input.username,
      operationsOnly: true,
    });
    const user = this.users.get(result.user.id);
    if (!user) {
      this.logout(result.token);
      throw new AppError(
        500,
        "The initial administrator account could not be prepared.",
        "ADMIN_BOOTSTRAP_FAILED",
      );
    }

    // This is an operations-only account, not an age-verified social profile.
    // Keep it in the teen safety partition and unverified until provider-backed
    // age assurance is integrated and independently reviewed.
    user.role = "super_admin";
    user.ageGroup = "teen";
    user.ageYears = null;
    user.ageVerified = false;
    user.ageVerifiedAt = null;
    user.ageLocked = false;

    return { user: this.sanitizeUser(user), token: result.token };
  }

  discardInitialSuperAdmin(userId: string, token: string): void {
    const session = this.sessions.get(token);
    if (session?.userId === userId) this.logout(token);

    const user = this.users.get(userId);
    if (!user || user.role !== "super_admin" || !this.isSuperAdminEmail(user.email)) return;

    this.emailToUserId.delete(user.email);
    this.usernameToUserId.delete(user.username.toLowerCase());
    this.referralCodeToUserId.delete(user.referralCode);
    this.wallets.delete(user.id);
    this.users.delete(user.id);
  }

  signup(input: {
    email: string;
    password: string;
    name?: string;
    username?: string;
    gender?: GenderCategory | string;
    ageGroup?: AgeGroup;
    age?: number;
    dob?: string;
    adultSelfDeclaration?: boolean;
    termsAccepted?: boolean;
    interests?: string[];
    referralCode?: string;
    existingToken?: string | null;
    operationsOnly?: boolean;
  }): { user: UserProfile; token: string } {
    const email = input.email.trim().toLowerCase();
    if (input.operationsOnly && !this.isSuperAdminEmail(email)) {
      throw new AppError(
        403,
        "Operations-only accounts must use the configured Super Admin email.",
        "ADMIN_NOT_ALLOWLISTED",
      );
    }
    if (!email || !email.includes("@")) {
      throw new AppError(400, "Valid email is required.", "INVALID_EMAIL");
    }
    if (!input.password || input.password.length < 8) {
      throw new AppError(400, "Password must be at least 8 characters.", "INVALID_PASSWORD");
    }
    if (this.emailToUserId.has(email)) {
      throw new AppError(409, "An account with this email already exists.", "EMAIL_TAKEN");
    }

    let resolvedAgeGroup: AgeGroup | undefined = input.ageGroup;
    let resolvedAgeYears: number | null = null;
    let resolvedAgeVerified = false;
    let resolvedAgeVerifiedAt: string | null = null;
    let resolvedAgeDeclarationAt: string | null = null;
    let resolvedAgeConsentAt: string | null = null;
    let resolvedAgeConsentVersion: string | null = null;

    if (input.age !== undefined || input.dob !== undefined) {
      const age = parseAgeValue(input.age, input.dob);
      if (age < this.moderationSettings.minAge) {
        throw new AppError(
          403,
          `You must be at least ${this.moderationSettings.minAge} years old to create an account.`,
          "UNDER_MINIMUM_AGE",
        );
      }
      resolvedAgeYears = age;
      resolvedAgeGroup = age >= 18 ? "adult" : "teen";
      if (age >= 18 && input.adultSelfDeclaration !== true) {
        throw new AppError(
          400,
          "Please confirm that you are 18 years of age or older to record an adult self-declaration.",
          "AGE_DECLARATION_REQUIRED",
        );
      }
      resolvedAgeVerified = false;
      resolvedAgeVerifiedAt = null;
      resolvedAgeDeclarationAt = new Date().toISOString();
      if (age >= 18) {
        resolvedAgeConsentAt = resolvedAgeDeclarationAt;
        resolvedAgeConsentVersion = AGE_DECLARATION_CONSENT_VERSION;
      }
    } else if (resolvedAgeGroup) {
      if (resolvedAgeGroup === "adult" && input.adultSelfDeclaration !== true) {
        throw new AppError(
          400,
          "Please confirm that you are 18 years of age or older to record an adult self-declaration.",
          "AGE_DECLARATION_REQUIRED",
        );
      }
      resolvedAgeDeclarationAt = new Date().toISOString();
      if (resolvedAgeGroup === "adult") {
        resolvedAgeConsentAt = resolvedAgeDeclarationAt;
        resolvedAgeConsentVersion = AGE_DECLARATION_CONSENT_VERSION;
      }
    }

    const interests = Array.isArray(input.interests)
      ? Array.from(new Set(input.interests.map((x) => x.trim()).filter(Boolean)))
      : [];

    const rawName = input.name ?? input.username;
    const nowIso = new Date().toISOString();

    if (input.existingToken) {
      const sess = this.sessions.get(input.existingToken);
      const guest = sess ? this.users.get(sess.userId) : undefined;
      if (guest && guest.isGuest && !guest.isBanned) {
        if (input.gender !== undefined) {
          guest.gender = parseGenderCategory(input.gender);
        }
        if (rawName !== undefined && rawName.trim() !== "") {
          guest.username = this.validateDisplayName(rawName);
          this.usernameToUserId.set(guest.username.toLowerCase(), guest.id);
        }
        if (input.termsAccepted === true) {
          guest.termsConsentAt = nowIso;
          guest.termsConsentVersion = TERMS_PRIVACY_CONSENT_VERSION;
        }
        guest.email = email;
        guest.passwordHash = hashPassword(input.password);
        guest.isGuest = false;
        guest.lastActiveAt = nowIso;
        if (this.isSuperAdminEmail(email)) guest.role = "super_admin";
        else if (this.isAdminEmail(email)) guest.role = "admin";
        if (interests.length > 0) guest.interests = interests;
        if (!guest.ageVerified && resolvedAgeGroup) {
          guest.ageGroup = resolvedAgeGroup;
          guest.ageYears = resolvedAgeYears;
          guest.ageVerified = false;
          guest.ageVerifiedAt = null;
          guest.ageDeclarationAt = resolvedAgeDeclarationAt ?? new Date().toISOString();
          guest.ageDeclarationConsentAt = resolvedAgeConsentAt;
          guest.ageDeclarationConsentVersion = resolvedAgeConsentVersion;
          guest.ageLocked = true;
        }
        this.emailToUserId.set(email, guest.id);
        this.ensureWallet(guest.id);
        this.attachReferralOnSignup(guest, input.referralCode);
        return { user: this.sanitizeUser(guest), token: input.existingToken };
      }
    }

    const gender: GenderCategory = input.operationsOnly
      ? "not_applicable"
      : parseGenderCategory(input.gender);

    const id = crypto.randomUUID();
    const displayName =
      rawName !== undefined && rawName.trim() !== ""
        ? this.validateDisplayName(rawName)
        : email.split("@")[0] || "Member";
    const role: UserRole = this.isSuperAdminEmail(email)
      ? "super_admin"
      : this.isAdminEmail(email)
        ? "admin"
        : "user";
    const referralCode = this.generateReferralCode();

    const user: StoredUser = {
      id,
      email,
      passwordHash: hashPassword(input.password),
      username: displayName,
      bio: "",
      avatarUrl: null,
      ageGroup: resolvedAgeGroup === "teen" ? "teen" : "adult",
      ageYears: resolvedAgeYears,
      gender,
      profileIdentity: null,
      profileIdentityCustom: "",
      showIdentityOnProfile: false,
      ageLocked: Boolean(resolvedAgeGroup),
      ageVerified: resolvedAgeVerified,
      ageVerifiedAt: resolvedAgeVerifiedAt,
      ageDeclarationAt: resolvedAgeDeclarationAt,
      ageDeclarationConsentAt: resolvedAgeConsentAt,
      ageDeclarationConsentVersion: resolvedAgeConsentVersion,
      termsConsentAt: input.termsAccepted === true ? nowIso : null,
      termsConsentVersion: input.termsAccepted === true ? TERMS_PRIVACY_CONSENT_VERSION : null,
      isGuest: false,
      interests,
      preferredLanguages: [this.contentPagesSettings.defaultLanguage || "English"],
      preferredMatchGender: "any",
      preferredMatchAgeRange: "any",
      referralCode,
      referredByUserId: null,
      walletBalanceInr: 0,
      lastActiveAt: nowIso,
      isPremium: false,
      premiumStatus: "free",
      premiumPlanName: null,
      premiumActivatedAt: null,
      premiumExpiresAt: null,
      premiumAutoRenew: false,
      chatTheme: "default",
      profileTheme: "default",
      role,
      accountStatus: "active",
      suspendedUntil: null,
      moderationReason: "",
      moderationNotes: "",
      chatRestricted: false,
      groupRestricted: false,
      callRestricted: false,
      randomVideoRestricted: false,
      isBanned: false,
      chatSkipCount: 0,
      privacySettings: { ...DEFAULT_PRIVACY },
      notificationPreferences: {
        ...DEFAULT_NOTIFICATION_PREFERENCES,
        showMessagePreview: this.notificationConfigSettings.defaultShowMessagePreview,
      },
      createdAt: nowIso,
    };

    this.users.set(id, user);
    this.emailToUserId.set(email, id);
    this.usernameToUserId.set(displayName.toLowerCase(), id);
    this.referralCodeToUserId.set(referralCode, id);
    this.ensureWallet(id);
    this.attachReferralOnSignup(user, input.referralCode);

    const token = this.createSession(id);
    return { user: this.sanitizeUser(user), token };
  }

  private assertAccountActive(user: StoredUser) {
    this.syncAccountSuspension(user);
    if (user.isBanned || user.accountStatus === "banned") {
      throw new AppError(
        403,
        user.moderationReason || "This account has been banned.",
        "ACCOUNT_BANNED",
      );
    }
    if (user.accountStatus === "suspended") {
      throw new AppError(
        403,
        user.suspendedUntil
          ? `Account suspended until ${new Date(user.suspendedUntil).toLocaleString()}. ${user.moderationReason}`.trim()
          : user.moderationReason || "Your account is suspended.",
        "ACCOUNT_SUSPENDED",
      );
    }
    if (user.accountStatus === "temp_blocked") {
      throw new AppError(
        403,
        user.moderationReason || "Your account is temporarily blocked.",
        "ACCOUNT_TEMP_BLOCKED",
      );
    }
  }

  login(input: { email: string; password: string }): { user: UserProfile; token: string } {
    const email = input.email.trim().toLowerCase();
    const uid = this.emailToUserId.get(email);
    if (!uid) {
      throw new AppError(401, "Invalid email or password.", "INVALID_CREDENTIALS");
    }
    const user = this.users.get(uid);
    if (!user || user.isGuest || !verifyPassword(input.password, user.passwordHash)) {
      throw new AppError(401, "Invalid email or password.", "INVALID_CREDENTIALS");
    }
    this.assertAccountActive(user);
    user.lastActiveAt = new Date().toISOString();
    this.ensureWallet(user.id);
    const token = this.createSession(user.id);
    return { user: this.sanitizeUser(user), token };
  }

  getPersistentAccountSnapshot(userId: string): {
    profileData: Record<string, unknown>;
    passwordHash: string | null;
  } | null {
    const user = this.users.get(userId);
    if (!user) return null;
    const { passwordHash, ...profileData } = user;
    return {
      profileData: JSON.parse(JSON.stringify(profileData)) as Record<string, unknown>,
      passwordHash: user.isGuest ? null : passwordHash,
    };
  }

  hydratePersistentAccount(
    profileData: Record<string, unknown>,
    passwordHash: string | null,
  ): UserProfile {
    const id = typeof profileData["id"] === "string" ? profileData["id"] : "";
    const email = typeof profileData["email"] === "string" ? profileData["email"] : "";
    const username = typeof profileData["username"] === "string" ? profileData["username"] : "";
    const isGuest = Boolean(profileData["isGuest"]);
    if (!id || !username || (isGuest ? Boolean(email) : !email || !passwordHash)) {
      throw new AppError(503, "The saved account record is invalid.", "INVALID_PERSISTED_ACCOUNT");
    }

    const previous = this.users.get(id);
    if (previous?.email) this.emailToUserId.delete(previous.email.toLowerCase());
    if (previous?.username) this.usernameToUserId.delete(previous.username.toLowerCase());

    const user = {
      ...profileData,
      email,
      username,
      displayName:
        typeof profileData["displayName"] === "string"
          ? profileData["displayName"].trim().replace(/\s+/g, " ").slice(0, 40)
          : username,
      passwordHash: passwordHash ?? "",
      moderationNotes:
        typeof profileData["moderationNotes"] === "string" ? profileData["moderationNotes"] : "",
    } as StoredUser;

    this.users.set(id, user);
    if (email) this.emailToUserId.set(email.toLowerCase(), id);
    this.usernameToUserId.set(username.toLowerCase(), id);
    if (user.referralCode) this.referralCodeToUserId.set(user.referralCode, id);
    return this.sanitizeUser(user);
  }

  restorePersistentSession(token: string, userId: string, expiresAt: number) {
    if (!token || !userId || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
      throw new AppError(401, "Session expired. Please sign in again.", "SESSION_EXPIRED");
    }
    this.sessions.set(token, { token, userId, expiresAt });
  }

  getSessionExpiry(token: string): number | null {
    return this.sessions.get(token)?.expiresAt ?? null;
  }

  private createSession(userId: string): string {
    const token = crypto.randomBytes(32).toString("hex");
    this.sessions.set(token, {
      token,
      userId,
      expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000,
    });
    return token;
  }

  logout(token: string | null) {
    if (token) this.sessions.delete(token);
  }

  logoutAll(userId: string) {
    for (const [token, session] of this.sessions) {
      if (session.userId === userId) this.sessions.delete(token);
    }
  }

  requireUser(token: string | null): StoredUser {
    if (!token) throw new AppError(401, "Authentication required.", "UNAUTHORIZED");
    const sess = this.sessions.get(token);
    if (!sess || sess.expiresAt < Date.now()) {
      if (sess) this.sessions.delete(token);
      throw new AppError(401, "Session expired. Please continue again.", "SESSION_EXPIRED");
    }
    const user = this.users.get(sess.userId);
    if (!user) throw new AppError(401, "Account not found.", "UNAUTHORIZED");
    this.assertAccountActive(user);
    user.lastActiveAt = new Date().toISOString();
    return user;
  }

  requireRegisteredUser(user: StoredUser): StoredUser {
    if (user.isGuest || !user.email) {
      throw new AppError(
        401,
        `Please log in or sign up for a ${BRAND_NAME} account to unlock Premium, Wallet, Groups, and Referrals.`,
        "ACCOUNT_REQUIRED",
      );
    }
    return user;
  }

  getProfile(user: StoredUser): UserProfile {
    return this.sanitizeUser(user);
  }

  updateProfile(
    user: StoredUser,
    patch: {
      username?: string;
      displayName?: string;
      bio?: string;
      avatarUrl?: string | null;
      ageGroup?: AgeGroup;
      gender?: GenderCategory | string;
      profileIdentity?: ProfileIdentity | null;
      profileIdentityCustom?: string;
      showIdentityOnProfile?: boolean;
      interests?: string[];
      preferredLanguages?: string[];
      preferredMatchGender?: PreferredMatchGender;
      preferredMatchAgeRange?: PreferredAdultAgeRange;
      chatTheme?: ChatTheme;
      profileTheme?: ProfileTheme;
    },
  ): UserProfile {
    if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
      throw new AppError(400, "Profile update must be an object.", "INVALID_PROFILE");
    }

    const previousUsername = user.username.trim().toLowerCase();
    if (patch.username !== undefined && typeof patch.username === "string") {
      const requestedUsername = this.validateDisplayName(patch.username);
      const existingOwner = this.usernameToUserId.get(requestedUsername.toLowerCase());
      if (existingOwner && existingOwner !== user.id) {
        throw new AppError(409, "That username is already in use.", "USERNAME_TAKEN");
      }
    }

    // Apply and validate the entire patch on a detached copy. A rejected field
    // must never leave earlier profile fields partially changed in memory.
    const draft = { ...user };
    this.applyProfilePatch(draft, patch);
    const nextUsername = draft.username.trim().toLowerCase();

    Object.assign(user, draft);
    if (nextUsername !== previousUsername) {
      if (this.usernameToUserId.get(previousUsername) === user.id) {
        this.usernameToUserId.delete(previousUsername);
      }
      this.usernameToUserId.set(nextUsername, user.id);
    }

    return this.sanitizeUser(user);
  }

  private applyProfilePatch(
    user: StoredUser,
    patch: {
      username?: string;
      displayName?: string;
      bio?: string;
      avatarUrl?: string | null;
      ageGroup?: AgeGroup;
      gender?: GenderCategory | string;
      profileIdentity?: ProfileIdentity | null;
      profileIdentityCustom?: string;
      showIdentityOnProfile?: boolean;
      interests?: string[];
      preferredLanguages?: string[];
      preferredMatchGender?: PreferredMatchGender;
      preferredMatchAgeRange?: PreferredAdultAgeRange;
      chatTheme?: ChatTheme;
      profileTheme?: ProfileTheme;
    },
  ): void {
    if (patch.username !== undefined) {
      if (typeof patch.username !== "string") {
        throw new AppError(400, "Username must be text.", "INVALID_USERNAME");
      }
      const clean = this.validateDisplayName(patch.username);
      user.username = clean;
    }

    if (patch.displayName !== undefined) {
      if (typeof patch.displayName !== "string") {
        throw new AppError(400, "Display name must be text.", "INVALID_DISPLAY_NAME");
      }
      const clean = patch.displayName.trim().replace(/\s+/g, " ");
      const containsControlCharacter = Array.from(clean).some((character) => {
        const codePoint = character.charCodeAt(0);
        return codePoint <= 31 || codePoint === 127;
      });
      if (clean.length > 40 || containsControlCharacter) {
        throw new AppError(
          400,
          "Display name must be 40 characters or fewer and contain no control characters.",
          "INVALID_DISPLAY_NAME",
        );
      }
      user.displayName = clean;
    }

    if (patch.gender !== undefined) {
      if (typeof patch.gender !== "string") {
        throw new AppError(400, "Invalid profile category.", "INVALID_GENDER");
      }
      user.gender = parseGenderCategory(patch.gender);
    }

    if (patch.profileIdentity !== undefined) {
      if (patch.profileIdentity === null) {
        user.profileIdentity = null;
        user.profileIdentityCustom = "";
      } else if (VALID_PROFILE_IDENTITIES.has(patch.profileIdentity)) {
        user.profileIdentity = patch.profileIdentity;
        if (patch.profileIdentity !== "self_described") {
          user.profileIdentityCustom = "";
        }
      } else {
        throw new AppError(400, "Invalid profile identity option.", "INVALID_IDENTITY");
      }
    }

    if (patch.profileIdentityCustom !== undefined) {
      if (typeof patch.profileIdentityCustom !== "string") {
        throw new AppError(400, "Custom profile identity must be text.", "INVALID_IDENTITY");
      }
      user.profileIdentityCustom =
        user.profileIdentity === "self_described"
          ? patch.profileIdentityCustom.trim().slice(0, 40)
          : "";
    }

    if (patch.showIdentityOnProfile !== undefined) {
      if (typeof patch.showIdentityOnProfile !== "boolean") {
        throw new AppError(
          400,
          "Profile identity visibility must be a boolean.",
          "INVALID_IDENTITY",
        );
      }
      user.showIdentityOnProfile = patch.showIdentityOnProfile;
    }

    if (patch.bio !== undefined) {
      if (typeof patch.bio !== "string") {
        throw new AppError(400, "Profile bio must be text.", "INVALID_BIO");
      }
      user.bio = patch.bio.slice(0, 160);
    }

    if (patch.avatarUrl !== undefined) {
      if (patch.avatarUrl !== null && typeof patch.avatarUrl !== "string") {
        throw new AppError(400, "Profile image must be a URL or null.", "INVALID_AVATAR");
      }
      user.avatarUrl = this.validateUploadedImageUrl(patch.avatarUrl, true, 5 * 1024);
    }

    if (patch.ageGroup !== undefined && patch.ageGroup !== "teen" && patch.ageGroup !== "adult") {
      throw new AppError(400, "Invalid age category.", "INVALID_AGE_GROUP");
    }

    if (patch.ageGroup !== undefined && !user.ageLocked && !user.ageVerified) {
      if (patch.ageGroup === "adult") {
        throw new AppError(
          400,
          "An adult age category requires the explicit 18+ self-declaration flow.",
          "AGE_DECLARATION_REQUIRED",
        );
      }
      user.ageGroup = patch.ageGroup;
      user.ageLocked = true;
      user.ageVerified = false;
      user.ageVerifiedAt = null;
      user.ageDeclarationAt = new Date().toISOString();
    }

    if (patch.interests !== undefined) {
      user.interests = normalizeProfileTextList(
        patch.interests,
        "Interests",
        20,
        64,
        "INVALID_INTERESTS",
      );
    }

    if (patch.preferredLanguages !== undefined) {
      const langs = normalizeProfileTextList(
        patch.preferredLanguages,
        "Preferred languages",
        8,
        48,
        "INVALID_PREFERRED_LANGUAGES",
      );
      user.preferredLanguages = langs.length > 0 ? langs : ["English"];
    }

    if (patch.preferredMatchGender !== undefined) {
      const validated = this.resolveMatchFilters(user, {
        preferredGender: patch.preferredMatchGender,
      });
      user.preferredMatchGender = validated.preferredGender;
    }

    if (patch.preferredMatchAgeRange !== undefined) {
      const validated = this.resolveMatchFilters(user, {
        preferredAgeRange: patch.preferredMatchAgeRange,
      });
      user.preferredMatchAgeRange = validated.preferredAgeRange;
    }

    if (patch.chatTheme !== undefined) {
      const validChatThemes = new Set<ChatTheme>([
        "default",
        "royal-gold",
        "midnight-violet",
        "aurora-blue",
      ]);
      if (!validChatThemes.has(patch.chatTheme)) {
        throw new AppError(400, "Invalid chat theme.", "INVALID_THEME");
      }
      if (
        patch.chatTheme !== "default" &&
        (!this.isUserPremiumActive(user) ||
          !this.paymentBankSettings.premiumFeatures.exclusiveChatThemes)
      ) {
        throw new AppError(
          403,
          `Exclusive chat themes require an active ${BRAND_NAME} Premium membership.`,
          "PREMIUM_REQUIRED",
        );
      }
      user.chatTheme = patch.chatTheme;
    }

    if (patch.profileTheme !== undefined) {
      const validProfileThemes = new Set<ProfileTheme>([
        "default",
        "gold-aura",
        "velvet-purple",
        "sapphire-glow",
      ]);
      if (!validProfileThemes.has(patch.profileTheme)) {
        throw new AppError(400, "Invalid profile theme.", "INVALID_THEME");
      }
      if (
        patch.profileTheme !== "default" &&
        (!this.isUserPremiumActive(user) ||
          !this.paymentBankSettings.premiumFeatures.enhancedProfileCustomization)
      ) {
        throw new AppError(
          403,
          `Enhanced profile themes require an active ${BRAND_NAME} Premium membership.`,
          "PREMIUM_REQUIRED",
        );
      }
      user.profileTheme = patch.profileTheme;
    }

    return;
  }

  updatePrivacy(user: StoredUser, patch: Partial<PrivacySettings>): UserProfile {
    user.privacySettings = mergeBooleanPreferences(
      user.privacySettings,
      patch,
      "INVALID_PRIVACY_SETTINGS",
      "Privacy settings",
    );
    return this.sanitizeUser(user);
  }

  updateNotificationPreferences(
    user: StoredUser,
    patch: Partial<NotificationPreferences>,
  ): UserProfile {
    user.notificationPreferences = mergeBooleanPreferences(
      user.notificationPreferences,
      patch,
      "INVALID_NOTIFICATION_PREFERENCES",
      "Notification preferences",
    );
    return this.sanitizeUser(user);
  }

  submitAgeSupportRequest(
    user: StoredUser,
    input: {
      requestedAgeGroup: AgeGroup;
      reason: string;
      adultSelfDeclaration?: boolean;
    },
  ): AgeSupportRequest {
    const requestedAgeGroup = input.requestedAgeGroup === "teen" ? "teen" : "adult";
    if (requestedAgeGroup === "adult" && input.adultSelfDeclaration !== true) {
      throw new AppError(
        400,
        "Please confirm that you are 18 years of age or older before requesting an adult age-space correction.",
        "AGE_DECLARATION_REQUIRED",
      );
    }
    const reason = input.reason.trim();
    if (reason.length < 3 || reason.length > 500) {
      throw new AppError(
        400,
        "Please briefly explain your age correction request (3–500 characters).",
        "INVALID_REASON",
      );
    }
    const declarationAt = new Date().toISOString();
    user.ageDeclarationAt = declarationAt;
    if (requestedAgeGroup === "adult") {
      user.ageDeclarationConsentAt = declarationAt;
      user.ageDeclarationConsentVersion = AGE_DECLARATION_CONSENT_VERSION;
    }
    const req: AgeSupportRequest = {
      id: crypto.randomUUID(),
      userId: user.id,
      username: user.username,
      currentAgeGroup: user.ageGroup,
      requestedAgeGroup,
      reason,
      status: "open",
      adminNotes: "",
      createdAt: new Date().toISOString(),
      reviewedAt: null,
    };
    this.ageSupportRequests.set(req.id, req);
    return req;
  }

  areBlocked(u1: string, u2: string): boolean {
    return (
      this.blockedPairs.has(this.blockKey(u1, u2)) || this.blockedPairs.has(this.blockKey(u2, u1))
    );
  }

  private findFriendship(u1: string, u2: string): StoredFriendship | undefined {
    for (const f of this.friendships.values()) {
      if (
        (f.requesterId === u1 && f.addresseeId === u2) ||
        (f.requesterId === u2 && f.addresseeId === u1)
      ) {
        return f;
      }
    }
    return undefined;
  }

  hydratePersistentFriendRelationship(
    firstUserId: string,
    secondUserId: string,
    friendship: {
      id: string;
      requester_user_id: string;
      addressee_user_id: string;
      status: "pending" | "accepted" | "declined";
      created_at: string;
      updated_at: string;
    } | null,
    blockedByFirst: boolean,
    blockedBySecond: boolean,
  ): void {
    if (
      !firstUserId ||
      !secondUserId ||
      firstUserId === secondUserId ||
      typeof blockedByFirst !== "boolean" ||
      typeof blockedBySecond !== "boolean"
    ) {
      throw new AppError(400, "The saved friend relationship is invalid.", "INVALID_RELATIONSHIP");
    }

    if (
      friendship &&
      (!friendship.id ||
        !["pending", "accepted", "declined"].includes(friendship.status) ||
        !(
          (friendship.requester_user_id === firstUserId &&
            friendship.addressee_user_id === secondUserId) ||
          (friendship.requester_user_id === secondUserId &&
            friendship.addressee_user_id === firstUserId)
        ) ||
        !Number.isFinite(Date.parse(friendship.created_at)) ||
        !Number.isFinite(Date.parse(friendship.updated_at)))
    ) {
      throw new AppError(
        503,
        "The saved friend relationship could not be verified.",
        "INVALID_PERSISTED_RELATIONSHIP",
      );
    }

    for (const [id, existing] of this.friendships) {
      const samePair =
        (existing.requesterId === firstUserId && existing.addresseeId === secondUserId) ||
        (existing.requesterId === secondUserId && existing.addresseeId === firstUserId);
      if (samePair) this.friendships.delete(id);
    }

    if (friendship) {
      this.friendships.set(friendship.id, {
        id: friendship.id,
        requesterId: friendship.requester_user_id,
        addresseeId: friendship.addressee_user_id,
        status: friendship.status,
        createdAt: friendship.created_at,
        updatedAt: friendship.updated_at,
      });
    }

    // Replace both directions from the database snapshot so a stale in-memory
    // block cannot incorrectly deny or permit a call after a block change.
    this.blockedPairs.delete(this.blockKey(firstUserId, secondUserId));
    this.blockedPairs.delete(this.blockKey(secondUserId, firstUserId));
    if (blockedByFirst) {
      this.blockedPairs.add(this.blockKey(firstUserId, secondUserId));
    }
    if (blockedBySecond) {
      this.blockedPairs.add(this.blockKey(secondUserId, firstUserId));
    }
  }

  areAcceptedFriends(u1: string, u2: string): boolean {
    const f = this.findFriendship(u1, u2);
    return f?.status === "accepted";
  }

  getDiscovery(
    user: StoredUser,
    filters?: {
      interest?: string;
      language?: string;
      onlineOnly?: boolean;
    },
  ): {
    mode: "interest-matched" | "general-discovery";
    users: PublicUserSummary[];
    appliedFilters?: {
      interest?: string;
      language?: string;
      onlineOnly?: boolean;
    };
  } {
    const cleanInterest = filters?.interest?.trim() ?? "";
    const cleanLanguage = filters?.language?.trim() ?? "";
    const onlineOnly = Boolean(filters?.onlineOnly);
    const usesAdvancedFilters = Boolean(cleanInterest || cleanLanguage || onlineOnly);

    const viewerIsPremium = this.isUserPremiumActive(user);
    if (
      usesAdvancedFilters &&
      (!viewerIsPremium || !this.paymentBankSettings.premiumFeatures.advancedFilters)
    ) {
      throw new AppError(
        403,
        `Advanced discovery filters require an active ${BRAND_NAME} Premium membership.`,
        "PREMIUM_REQUIRED",
      );
    }

    const eligible: StoredUser[] = [];
    for (const other of this.users.values()) {
      if (other.id === user.id || other.role === "super_admin") continue;
      if (other.isBanned) continue;
      // Safety invariant: minors (13-17) are strictly separated from adults (18+) and never receive attraction/dating matching
      if (this.moderationSettings.strictAgeSeparation && other.ageGroup !== user.ageGroup) {
        continue;
      }
      if (this.areBlocked(user.id, other.id)) continue;

      if (cleanInterest && !other.interests.includes(cleanInterest)) continue;
      if (
        cleanLanguage &&
        !other.preferredLanguages.some((l) => l.toLowerCase() === cleanLanguage.toLowerCase())
      ) {
        continue;
      }
      if (onlineOnly && !this.isUserOnline(other.id)) continue;

      eligible.push(other);
    }

    const hasInterests =
      user.interests.length > 0 && this.paymentBankSettings.premiumFeatures.interestConnections;
    const summaries = eligible.map((other) => this.toSummary(user, other));

    summaries.sort((a, b) => {
      if (
        viewerIsPremium &&
        this.paymentBankSettings.premiumFeatures.advancedMatching &&
        hasInterests
      ) {
        const interestDiff = b.sharedInterests.length - a.sharedInterests.length;
        if (interestDiff !== 0) return interestDiff;
      }
      if (this.paymentBankSettings.premiumFeatures.priorityConnections) {
        const premDiff = Number(b.isPremium) - Number(a.isPremium);
        if (premDiff !== 0) return premDiff;
      }
      if (hasInterests) {
        const sharedDiff = b.sharedInterests.length - a.sharedInterests.length;
        if (sharedDiff !== 0) return sharedDiff;
      }
      return Number(b.online) - Number(a.online);
    });

    return {
      mode: hasInterests ? "interest-matched" : "general-discovery",
      users: summaries,
      ...(usesAdvancedFilters
        ? {
            appliedFilters: {
              ...(cleanInterest ? { interest: cleanInterest } : {}),
              ...(cleanLanguage ? { language: cleanLanguage } : {}),
              ...(onlineOnly ? { onlineOnly: true } : {}),
            },
          }
        : {}),
    };
  }

  // Strictly non-dating, age-separated Premium friendship discovery ("Find People Who Share Your Interests")
  discoverByInterests(
    user: StoredUser,
    input?: {
      interests?: string[];
      language?: string;
      onlineOnly?: boolean;
    },
  ): {
    users: PublicUserSummary[];
    activeInterests: string[];
    totalMatches: number;
  } {
    this.requireRegisteredUser(user);
    if (
      !this.isUserPremiumActive(user) ||
      !this.paymentBankSettings.premiumFeatures.interestConnections
    ) {
      throw new AppError(
        403,
        `Find People Who Share Your Interests requires an active Admin-approved ${BRAND_NAME} Premium membership.`,
        "PREMIUM_REQUIRED",
      );
    }

    const activeInterests =
      input?.interests && input.interests.length > 0
        ? Array.from(new Set(input.interests.map((x) => x.trim()).filter(Boolean)))
        : [...user.interests];
    const cleanLanguage = input?.language?.trim() ?? "";
    const onlineOnly = Boolean(input?.onlineOnly);

    const lowerTargets = new Set(activeInterests.map((x) => x.toLowerCase()));
    const matches: PublicUserSummary[] = [];

    for (const other of this.users.values()) {
      if (other.id === user.id || other.role === "super_admin") continue;
      this.syncAccountSuspension(other);
      if (other.isBanned || other.accountStatus !== "active") continue;
      // Strict minor safety: never mix 13-17 and 18+
      if (other.ageGroup !== user.ageGroup) continue;
      if (this.areBlocked(user.id, other.id)) continue;
      if (other.privacySettings.interests === false) continue;

      if (
        cleanLanguage &&
        !other.preferredLanguages.some((l) => l.toLowerCase() === cleanLanguage.toLowerCase())
      ) {
        continue;
      }
      if (onlineOnly && (other.privacySettings.online === false || !this.isUserOnline(other.id))) {
        continue;
      }

      const sharedWithQuery =
        lowerTargets.size > 0
          ? other.interests.filter((item) => lowerTargets.has(item.toLowerCase()))
          : other.interests.filter((item) => user.interests.includes(item));

      if (lowerTargets.size > 0 && sharedWithQuery.length === 0) {
        continue;
      }

      const summary = this.toSummary(user, other);
      summary.sharedInterests = sharedWithQuery;
      matches.push(summary);
    }

    matches.sort((a, b) => {
      const diff = b.sharedInterests.length - a.sharedInterests.length;
      if (diff !== 0) return diff;
      if (b.online !== a.online) return Number(b.online) - Number(a.online);
      return Number(b.isPremium) - Number(a.isPremium);
    });

    return {
      users: matches,
      activeInterests,
      totalMatches: matches.length,
    };
  }

  listFriendsAndRequests(user: StoredUser): {
    friends: PublicUserSummary[];
    requests: FriendRequestItem[];
    blocked: PublicUserSummary[];
  } {
    const friends: PublicUserSummary[] = [];
    const requests: FriendRequestItem[] = [];
    const blocked: PublicUserSummary[] = [];

    for (const f of this.friendships.values()) {
      if (f.requesterId !== user.id && f.addresseeId !== user.id) continue;
      const otherId = f.requesterId === user.id ? f.addresseeId : f.requesterId;
      const other = this.users.get(otherId);
      if (!other || other.isBanned) continue;
      if (this.areBlocked(user.id, otherId)) continue;

      if (f.status === "accepted") {
        friends.push(this.toSummary(user, other));
      } else if (f.status === "pending") {
        requests.push({
          id: f.id,
          direction: f.requesterId === user.id ? "outgoing" : "incoming",
          status: f.status,
          user: this.toSummary(user, other),
          createdAt: f.createdAt,
        });
      }
    }

    for (const key of this.blockedPairs) {
      const [blockerId, blockedId] = key.split(":");
      if (blockerId === user.id && blockedId) {
        const target = this.users.get(blockedId);
        if (target) blocked.push(this.toSummary(user, target));
      }
    }

    return { friends, requests, blocked };
  }

  sendFriendRequest(user: StoredUser, targetUsernameOrId: string): FriendRequestItem {
    const clean = targetUsernameOrId.trim();
    const target =
      this.users.get(clean) ??
      (() => {
        const mappedId = this.usernameToUserId.get(clean.toLowerCase());
        return mappedId ? this.users.get(mappedId) : undefined;
      })();

    if (!target || target.isBanned) {
      throw new AppError(404, "User not found.", "USER_NOT_FOUND");
    }
    if (target.id === user.id) {
      throw new AppError(400, "You cannot add yourself.", "SELF_REQUEST");
    }
    if (target.ageGroup !== user.ageGroup) {
      throw new AppError(
        403,
        "Teens and adults use separate spaces and cannot connect.",
        "AGE_GROUP_MISMATCH",
      );
    }
    if (this.areBlocked(user.id, target.id)) {
      throw new AppError(403, "Cannot send a request to this user.", "USER_BLOCKED");
    }

    const existing = this.findFriendship(user.id, target.id);
    if (existing) {
      if (existing.status === "accepted") {
        throw new AppError(409, "You are already friends.", "ALREADY_FRIENDS");
      }
      if (existing.status === "pending") {
        if (existing.requesterId === target.id) {
          existing.status = "accepted";
          existing.updatedAt = new Date().toISOString();
          this.pushNotification(target.id, {
            type: "friend_accepted",
            title: "Friend request accepted",
            body: `${user.username} accepted your friend request.`,
            metadata: { userId: user.id },
          });
          this.emit(user.id, { type: "friend:update" });
          this.emit(target.id, { type: "friend:update" });
          return {
            id: existing.id,
            direction: "incoming",
            status: "accepted",
            user: this.toSummary(user, target),
            createdAt: existing.createdAt,
          };
        }
        throw new AppError(409, "Friend request already pending.", "REQUEST_PENDING");
      }
      existing.requesterId = user.id;
      existing.addresseeId = target.id;
      existing.status = "pending";
      existing.updatedAt = new Date().toISOString();
      this.pushNotification(target.id, {
        type: "friend_request",
        title: "New friend request",
        body: `${user.username} sent you a friend request.`,
        metadata: { friendshipId: existing.id, userId: user.id },
      });
      this.emit(target.id, { type: "friend:update" });
      return {
        id: existing.id,
        direction: "outgoing",
        status: "pending",
        user: this.toSummary(user, target),
        createdAt: existing.createdAt,
      };
    }

    const now = new Date().toISOString();
    const record: StoredFriendship = {
      id: crypto.randomUUID(),
      requesterId: user.id,
      addresseeId: target.id,
      status: "pending",
      createdAt: now,
      updatedAt: now,
    };
    this.friendships.set(record.id, record);

    this.pushNotification(target.id, {
      type: "friend_request",
      title: "New friend request",
      body: `${user.username} sent you a friend request.`,
      metadata: { friendshipId: record.id, userId: user.id },
    });
    this.emit(target.id, { type: "friend:update" });

    return {
      id: record.id,
      direction: "outgoing",
      status: "pending",
      user: this.toSummary(user, target),
      createdAt: now,
    };
  }

  respondFriendRequest(user: StoredUser, friendshipId: string, action: "accept" | "decline"): void {
    const f = this.friendships.get(friendshipId);
    if (!f) throw new AppError(404, "Friend request not found.", "NOT_FOUND");
    if (f.addresseeId !== user.id) {
      throw new AppError(403, "Only the recipient can respond to this request.", "FORBIDDEN");
    }
    if (f.status !== "pending") {
      throw new AppError(400, "This request was already handled.", "ALREADY_HANDLED");
    }
    if (action !== "accept" && action !== "decline") {
      throw new AppError(400, "Choose accept or decline.", "INVALID_ACTION");
    }
    if (action === "accept") {
      const requester = this.users.get(f.requesterId);
      if (!requester || requester.isBanned) {
        throw new AppError(404, "Friend request sender not found.", "USER_NOT_FOUND");
      }
      if (requester.ageGroup !== user.ageGroup) {
        throw new AppError(
          403,
          "Teens and adults use separate spaces and cannot connect.",
          "AGE_GROUP_MISMATCH",
        );
      }
      if (this.areBlocked(user.id, requester.id)) {
        throw new AppError(403, "Cannot accept a request from a blocked user.", "USER_BLOCKED");
      }
    }

    f.status = action === "accept" ? "accepted" : "declined";
    f.updatedAt = new Date().toISOString();

    if (action === "accept") {
      this.pushNotification(f.requesterId, {
        type: "friend_accepted",
        title: "Friend request accepted",
        body: `${user.username} accepted your friend request. You can now message and call each other.`,
        metadata: { userId: user.id },
      });
    }

    this.emit(user.id, { type: "friend:update" });
    this.emit(f.requesterId, { type: "friend:update" });
  }

  cancelFriendRequest(user: StoredUser, friendshipId: string): void {
    const friendship = this.friendships.get(friendshipId);
    if (!friendship) {
      throw new AppError(404, "Friend request not found.", "REQUEST_NOT_FOUND");
    }
    if (friendship.requesterId !== user.id) {
      throw new AppError(403, "Only the sender can cancel this request.", "FORBIDDEN");
    }
    if (friendship.status !== "pending") {
      throw new AppError(409, "This friend request is no longer pending.", "ALREADY_HANDLED");
    }

    this.friendships.delete(friendshipId);
    this.notifyPersistentFriendshipChanged(user.id, friendship.addresseeId);
  }

  removeFriend(user: StoredUser, friendUserId: string): void {
    if (!friendUserId || friendUserId === user.id) {
      throw new AppError(400, "Choose another account to remove.", "INVALID_TARGET");
    }
    const friendship = this.findFriendship(user.id, friendUserId);
    if (!friendship || friendship.status !== "accepted") {
      throw new AppError(404, "An accepted friend connection was not found.", "NOT_FRIENDS");
    }

    this.friendships.delete(friendship.id);
    this.notifyPersistentFriendshipChanged(user.id, friendUserId);
  }

  blockUser(user: StoredUser, targetId: string) {
    if (targetId === user.id) {
      throw new AppError(400, "You cannot block yourself.", "INVALID_TARGET");
    }
    const target = this.users.get(targetId);
    if (!target) throw new AppError(404, "User not found.", "USER_NOT_FOUND");

    this.blockedPairs.add(this.blockKey(user.id, targetId));

    const active = this.findActiveCallBetween(user.id, targetId);
    if (active) {
      this.forceEndCall(active, "ended", "user_blocked");
    }

    const activeRv = this.findActiveRandomVideoBetween(user.id, targetId);
    if (activeRv) {
      this.forceEndRandomVideo(activeRv, "ended", "user_blocked");
    }

    const activeRandomChat = this.findActiveRandomChatBetween(user.id, targetId);
    if (activeRandomChat) {
      this.endRandomChatSession(user, activeRandomChat.id, "user_blocked");
    }

    this.emit(user.id, { type: "friend:update" });
    this.emit(targetId, { type: "friend:update" });
  }

  unblockUser(user: StoredUser, targetId: string) {
    this.blockedPairs.delete(this.blockKey(user.id, targetId));
    this.emit(user.id, { type: "friend:update" });
  }

  getDirectMessages(user: StoredUser, friendId: string): DirectMessage[] {
    if (!this.areAcceptedFriends(user.id, friendId)) {
      throw new AppError(403, "Only accepted friends can message each other.", "FRIENDS_ONLY");
    }
    if (this.areBlocked(user.id, friendId)) {
      throw new AppError(403, "Messaging is unavailable with this user.", "USER_BLOCKED");
    }
    return this.messages.filter(
      (m) =>
        (m.senderId === user.id && m.recipientId === friendId) ||
        (m.senderId === friendId && m.recipientId === user.id),
    );
  }

  sendDirectMessage(user: StoredUser, friendId: string, body: string): DirectMessage {
    if (user.chatRestricted) {
      throw new AppError(403, "Your chat access is restricted by moderation.", "CHAT_RESTRICTED");
    }
    const target = this.users.get(friendId);
    if (!target || target.isBanned) {
      throw new AppError(404, "Friend not found.", "USER_NOT_FOUND");
    }
    if (target.ageGroup !== user.ageGroup) {
      throw new AppError(403, "Age-group separation prevents this message.", "AGE_GROUP_MISMATCH");
    }
    if (!this.areAcceptedFriends(user.id, friendId)) {
      throw new AppError(403, "Only accepted friends can message each other.", "FRIENDS_ONLY");
    }
    if (this.areBlocked(user.id, friendId)) {
      throw new AppError(403, "You cannot message a blocked user.", "USER_BLOCKED");
    }
    const clean = body.trim();
    if (!clean || clean.length > 2000) {
      throw new AppError(400, "Message must be 1–2000 characters.", "INVALID_MESSAGE");
    }

    const msg: DirectMessage = {
      id: crypto.randomUUID(),
      senderId: user.id,
      recipientId: friendId,
      body: clean,
      createdAt: new Date().toISOString(),
    };
    this.messages.push(msg);

    this.emit(user.id, { type: "dm:new", message: msg });
    this.emit(friendId, { type: "dm:new", message: msg });

    const previewAllowed = Boolean(target.notificationPreferences?.showMessagePreview);
    this.pushNotification(friendId, {
      type: "direct_message",
      title: `New message from ${user.username}`,
      body: previewAllowed
        ? clean.slice(0, 110) + (clean.length > 110 ? "…" : "")
        : "Open Messages to read your new direct message.",
      targetUrl: `/messages?friend=${encodeURIComponent(user.id)}`,
      metadata: { senderId: user.id, messageId: msg.id },
    });

    return msg;
  }

  private isNotificationCategoryEnabled(user: StoredUser, type: AppNotificationType): boolean {
    if (!this.notificationConfigSettings.notificationsEnabled) return false;
    const prefs = user.notificationPreferences ?? DEFAULT_NOTIFICATION_PREFERENCES;
    if (type === "direct_message") return prefs.directMessages;
    if (type === "friend_request" || type === "friend_accepted") return prefs.friendRequests;
    if (type === "friend_online") {
      return prefs.friendOnline && this.notificationConfigSettings.friendOnlineNotificationsEnabled;
    }
    if (type === "group_join" || type === "group_invite") return prefs.groups;
    if (type === "premium_approved" || type === "premium_expiring") return prefs.premium;
    if (type === "wallet_credit" || type === "wallet_debit") return prefs.wallet;
    if (type === "referral_reward") return prefs.referrals;
    if (type === "report_reviewed" || type === "moderation") return prefs.reports;
    if (type === "announcement") {
      return prefs.announcements && this.notificationConfigSettings.announcementsEnabled;
    }
    return true;
  }

  private pushNotification(
    userId: string,
    input: {
      type: AppNotificationType;
      title: string;
      body: string;
      targetUrl?: string | null;
      metadata?: Record<string, unknown>;
    },
  ): AppNotification | null {
    const recipient = this.users.get(userId);
    if (recipient && !this.isNotificationCategoryEnabled(recipient, input.type)) {
      return null;
    }
    const item: AppNotification = {
      id: crypto.randomUUID(),
      userId,
      type: input.type,
      title: input.title,
      body: input.body,
      targetUrl: input.targetUrl ?? null,
      metadata: input.metadata ?? {},
      readAt: null,
      createdAt: new Date().toISOString(),
    };
    const existing = this.notifications.get(userId) ?? [];
    existing.unshift(item);
    this.notifications.set(userId, existing.slice(0, 150));
    this.emit(userId, { type: "notification:new", notification: item });
    return item;
  }

  listNotifications(user: StoredUser): AppNotification[] {
    return [...(this.notifications.get(user.id) ?? [])];
  }

  markNotificationsRead(user: StoredUser, ids?: string[]) {
    const list = this.notifications.get(user.id) ?? [];
    const now = new Date().toISOString();
    for (const item of list) {
      if (!ids || ids.includes(item.id)) {
        item.readAt = item.readAt ?? now;
      }
    }
  }

  // ==================== FRIEND AUDIO / VIDEO CALLS ====================

  findActiveCallForUser(userId: string): StoredCall | undefined {
    for (const call of this.calls.values()) {
      if (
        ACTIVE_CALL_STATUSES.has(call.status) &&
        (call.callerId === userId || call.calleeId === userId)
      ) {
        return call;
      }
    }
    return undefined;
  }

  private findActiveCallBetween(u1: string, u2: string): StoredCall | undefined {
    for (const call of this.calls.values()) {
      if (
        ACTIVE_CALL_STATUSES.has(call.status) &&
        ((call.callerId === u1 && call.calleeId === u2) ||
          (call.callerId === u2 && call.calleeId === u1))
      ) {
        return call;
      }
    }
    return undefined;
  }

  private toPublicCall(viewer: StoredUser | null, call: StoredCall): CallSession {
    const peerId = viewer && call.callerId === viewer.id ? call.calleeId : call.callerId;
    const peerUser = this.users.get(peerId);
    const { callerLastSeenAt: _a, calleeLastSeenAt: _b, ...base } = call;
    return {
      ...base,
      ...(peerUser ? { peer: this.toSummary(viewer, peerUser) } : {}),
    };
  }

  getActiveCall(user: StoredUser): CallSession | null {
    this.cleanupStaleCalls();
    const active = this.findActiveCallForUser(user.id);
    return active ? this.toPublicCall(user, active) : null;
  }

  getCallHistory(user: StoredUser, friendId?: string): CallSession[] {
    const list: CallSession[] = [];
    for (const call of this.calls.values()) {
      if (call.callerId !== user.id && call.calleeId !== user.id) continue;
      if (friendId && call.callerId !== friendId && call.calleeId !== friendId) continue;
      list.push(this.toPublicCall(user, call));
    }
    list.sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime());
    return list;
  }

  startCall(caller: StoredUser, calleeId: string, callType: CallType): CallSession {
    this.cleanupStaleCalls();
    this.assertAccountActive(caller);

    if (callType !== "audio" && callType !== "video") {
      throw new AppError(400, "Call type must be audio or video.", "INVALID_CALL_TYPE");
    }
    if (caller.callRestricted) {
      throw new AppError(
        403,
        "Your calling access is restricted by moderation.",
        "CALL_RESTRICTED",
      );
    }
    if (callType === "audio" && !this.callingSettings.audioCallingEnabled) {
      throw new AppError(403, "Audio calling is currently disabled by an admin.", "AUDIO_DISABLED");
    }
    if (callType === "video" && !this.callingSettings.videoCallingEnabled) {
      throw new AppError(403, "Video calling is currently disabled by an admin.", "VIDEO_DISABLED");
    }

    const callee = this.users.get(calleeId);
    if (!callee || callee.isBanned) {
      throw new AppError(404, "Friend not found.", "USER_NOT_FOUND");
    }
    this.assertAccountActive(callee);
    if (callee.id === caller.id) {
      throw new AppError(400, "You cannot call yourself.", "SELF_CALL");
    }
    if (callee.ageGroup !== caller.ageGroup) {
      throw new AppError(
        403,
        "Calls between minors and adults are strictly prohibited.",
        "AGE_GROUP_MISMATCH",
      );
    }
    if (!this.areAcceptedFriends(caller.id, callee.id)) {
      throw new AppError(
        403,
        "Audio and video calls are only allowed between accepted friends.",
        "FRIENDS_ONLY",
      );
    }
    if (this.areBlocked(caller.id, callee.id)) {
      throw new AppError(403, "Calls are blocked between these accounts.", "USER_BLOCKED");
    }
    if (callee.callRestricted) {
      throw new AppError(403, "This user cannot receive calls right now.", "CALLEE_RESTRICTED");
    }

    const callerBusy = this.findActiveCallForUser(caller.id);
    if (callerBusy) {
      throw new AppError(409, "You already have an active call.", "CALLER_BUSY");
    }

    const calleeBusy = this.findActiveCallForUser(callee.id);
    if (calleeBusy) {
      const busyId = crypto.randomUUID();
      const now = new Date().toISOString();
      const busyRecord: StoredCall = {
        id: busyId,
        callerId: caller.id,
        calleeId: callee.id,
        callType,
        status: "busy",
        startedAt: now,
        answeredAt: null,
        endedAt: now,
        durationSeconds: 0,
        endReason: "callee_busy",
        callerLastSeenAt: Date.now(),
        calleeLastSeenAt: null,
      };
      this.calls.set(busyId, busyRecord);
      this.pushNotification(callee.id, {
        type: callType === "video" ? "missed_video_call" : "missed_audio_call",
        title: `Missed ${callType} call while busy`,
        body: `${caller.username} tried to ${callType === "video" ? "video " : ""}call you while you were on another call.`,
        metadata: { callId: busyId, callerId: caller.id, callType },
      });
      throw new AppError(409, `${callee.username} is busy on another call.`, "USER_BUSY");
    }

    const now = new Date().toISOString();
    const call: StoredCall = {
      id: crypto.randomUUID(),
      callerId: caller.id,
      calleeId: callee.id,
      callType,
      status: "calling",
      startedAt: now,
      answeredAt: null,
      endedAt: null,
      durationSeconds: 0,
      endReason: null,
      callerLastSeenAt: Date.now(),
      calleeLastSeenAt: null,
    };
    this.calls.set(call.id, call);

    const calleeView = this.toPublicCall(callee, call);
    const callerView = this.toPublicCall(caller, call);

    this.emit(callee.id, {
      type: "call:incoming",
      call: calleeView,
      caller: this.toSummary(callee, caller),
    });

    return callerView;
  }

  markRinging(user: StoredUser, callId: string): CallSession {
    const call = this.requireCallParticipant(user, callId);
    if (call.calleeId !== user.id) {
      throw new AppError(403, "Only callee can acknowledge ringing.", "FORBIDDEN");
    }
    if (call.status === "calling") {
      call.status = "ringing";
      call.calleeLastSeenAt = Date.now();
      this.broadcastCallState(call);
    }
    return this.toPublicCall(user, call);
  }

  acceptCall(user: StoredUser, callId: string): CallSession {
    const call = this.requireCallParticipant(user, callId);
    if (call.calleeId !== user.id) {
      throw new AppError(403, "Only the recipient can accept this call.", "FORBIDDEN");
    }
    if (call.status !== "calling" && call.status !== "ringing") {
      throw new AppError(
        409,
        `Call can no longer be accepted (status: ${call.status}).`,
        "INVALID_STATE",
      );
    }
    if (user.callRestricted || this.areBlocked(call.callerId, call.calleeId)) {
      this.forceEndCall(call, "failed", "authorization_revoked");
      throw new AppError(403, "Call cannot be accepted due to account restrictions.", "FORBIDDEN");
    }

    call.status = "connecting";
    call.calleeLastSeenAt = Date.now();
    this.broadcastCallState(call);
    return this.toPublicCall(user, call);
  }

  markConnected(user: StoredUser, callId: string): CallSession {
    const call = this.requireCallParticipant(user, callId);
    if (
      call.status === "connecting" ||
      call.status === "reconnecting" ||
      call.status === "connected"
    ) {
      if (!call.answeredAt) {
        call.answeredAt = new Date().toISOString();
      }
      call.status = "connected";
      this.touchHeartbeat(user.id, call);
      this.broadcastCallState(call);
    }
    return this.toPublicCall(user, call);
  }

  markReconnecting(user: StoredUser, callId: string): CallSession {
    const call = this.requireCallParticipant(user, callId);
    if (call.status === "connected" || call.status === "connecting") {
      call.status = "reconnecting";
      this.touchHeartbeat(user.id, call);
      this.broadcastCallState(call);
    }
    return this.toPublicCall(user, call);
  }

  declineCall(user: StoredUser, callId: string): CallSession {
    const call = this.requireCallParticipant(user, callId);
    if (call.calleeId !== user.id) {
      throw new AppError(403, "Only the recipient can decline this call.", "FORBIDDEN");
    }
    if (!ACTIVE_CALL_STATUSES.has(call.status)) {
      return this.toPublicCall(user, call);
    }
    this.forceEndCall(call, "declined", "declined_by_callee");
    return this.toPublicCall(user, call);
  }

  endCall(user: StoredUser, callId: string, reason = "hangup"): CallSession {
    const call = this.requireCallParticipant(user, callId);
    if (!ACTIVE_CALL_STATUSES.has(call.status)) {
      return this.toPublicCall(user, call);
    }

    if (user.id === call.callerId && (call.status === "calling" || call.status === "ringing")) {
      this.forceEndCall(call, "missed", "caller_cancelled");
      this.notifyMissedCall(call);
    } else {
      this.forceEndCall(call, "ended", reason);
    }
    return this.toPublicCall(user, call);
  }

  heartbeatCall(user: StoredUser, callId: string): CallSession {
    const call = this.requireCallParticipant(user, callId);
    this.touchHeartbeat(user.id, call);
    return this.toPublicCall(user, call);
  }

  validateFriendCallSignal(signalType: CallSignalType, payload: Record<string, unknown>): void {
    const allowedTypes = new Set<CallSignalType>([
      "offer",
      "answer",
      "ice-candidate",
      "ringing",
      "renegotiate",
      "media-state",
      "hangup",
    ]);
    if (!allowedTypes.has(signalType)) {
      throw new AppError(400, "Unsupported call signal type.", "INVALID_SIGNAL_TYPE");
    }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new AppError(400, "Call signal payload must be an object.", "INVALID_SIGNAL_PAYLOAD");
    }

    let serialized: string;
    try {
      const encoded = JSON.stringify(payload);
      if (typeof encoded !== "string") {
        throw new Error("Call signal payload did not serialize.");
      }
      serialized = encoded;
    } catch {
      throw new AppError(400, "Call signal payload is invalid.", "INVALID_SIGNAL_PAYLOAD");
    }
    if (new TextEncoder().encode(serialized).byteLength > 64 * 1024) {
      throw new AppError(413, "Call signal payload exceeds 64 KB.", "SIGNAL_TOO_LARGE");
    }

    if (signalType === "offer" || signalType === "answer" || signalType === "renegotiate") {
      const sdp = payload["sdp"];
      if (
        !sdp ||
        typeof sdp !== "object" ||
        Array.isArray(sdp) ||
        !["offer", "answer", "pranswer", "rollback"].includes(
          String((sdp as Record<string, unknown>)["type"]),
        ) ||
        typeof (sdp as Record<string, unknown>)["sdp"] !== "string" ||
        ((sdp as Record<string, unknown>)["sdp"] as string).length > 48 * 1024
      ) {
        throw new AppError(400, "Call SDP payload is malformed.", "INVALID_SIGNAL_PAYLOAD");
      }
    }

    if (signalType === "ice-candidate") {
      const candidate = payload["candidate"];
      if (
        !candidate ||
        typeof candidate !== "object" ||
        Array.isArray(candidate) ||
        typeof (candidate as Record<string, unknown>)["candidate"] !== "string" ||
        ((candidate as Record<string, unknown>)["candidate"] as string).length > 8 * 1024
      ) {
        throw new AppError(400, "ICE candidate payload is malformed.", "INVALID_SIGNAL_PAYLOAD");
      }
    }
  }

  relaySignal(
    user: StoredUser,
    callId: string,
    signalType: CallSignalType,
    payload: Record<string, unknown>,
  ): void {
    this.validateFriendCallSignal(signalType, payload);
    const call = this.requireCallParticipant(user, callId);
    if (!ACTIVE_CALL_STATUSES.has(call.status) && signalType !== "hangup") {
      throw new AppError(409, "Call is no longer active.", "CALL_INACTIVE");
    }
    const recipientId = call.callerId === user.id ? call.calleeId : call.callerId;
    this.touchHeartbeat(user.id, call);

    const signal: CallSignalPayload = {
      callId,
      senderId: user.id,
      recipientId,
      signalType,
      payload,
      createdAt: new Date().toISOString(),
    };
    this.emit(recipientId, { type: "call:signal", signal });
  }

  private touchHeartbeat(userId: string, call: StoredCall) {
    const now = Date.now();
    if (call.callerId === userId) call.callerLastSeenAt = now;
    if (call.calleeId === userId) call.calleeLastSeenAt = now;
  }

  private requireCallParticipant(user: StoredUser, callId: string): StoredCall {
    const call = this.calls.get(callId);
    if (!call) throw new AppError(404, "Call session not found.", "CALL_NOT_FOUND");
    if (call.callerId !== user.id && call.calleeId !== user.id) {
      throw new AppError(403, "You are not a participant in this call.", "FORBIDDEN");
    }
    return call;
  }

  private forceEndCall(call: StoredCall, finalStatus: CallStatus, reason: string) {
    const nowMs = Date.now();
    call.status = finalStatus;
    call.endedAt = new Date(nowMs).toISOString();
    call.endReason = reason;
    if (call.answeredAt) {
      call.durationSeconds = Math.max(
        1,
        Math.round((nowMs - new Date(call.answeredAt).getTime()) / 1000),
      );
    } else {
      call.durationSeconds = 0;
    }
    this.broadcastCallState(call);
  }

  private notifyMissedCall(call: StoredCall) {
    const caller = this.users.get(call.callerId);
    const callerName = caller?.username ?? "A friend";
    this.pushNotification(call.calleeId, {
      type: call.callType === "video" ? "missed_video_call" : "missed_audio_call",
      title: `Missed ${call.callType} call`,
      body: `You missed a ${call.callType} call from ${callerName}.`,
      metadata: { callId: call.id, callerId: call.callerId, callType: call.callType },
    });
  }

  private broadcastCallState(call: StoredCall) {
    const caller = this.users.get(call.callerId);
    const callee = this.users.get(call.calleeId);
    if (caller) {
      this.emit(caller.id, { type: "call:state", call: this.toPublicCall(caller, call) });
    }
    if (callee) {
      this.emit(callee.id, { type: "call:state", call: this.toPublicCall(callee, call) });
    }
  }

  cleanupStaleCalls() {
    const now = Date.now();
    const maxRingMs = this.callingSettings.maxRingSeconds * 1000;
    const heartbeatTimeoutMs = 45 * 1000;

    for (const call of this.calls.values()) {
      if (!ACTIVE_CALL_STATUSES.has(call.status)) continue;
      const startedMs = new Date(call.startedAt).getTime();

      if (call.status === "calling" || call.status === "ringing") {
        if (now - startedMs > maxRingMs) {
          this.forceEndCall(call, "missed", "ring_timeout");
          this.notifyMissedCall(call);
        }
        continue;
      }

      const callerSilent = now - call.callerLastSeenAt > heartbeatTimeoutMs;
      const calleeSilent =
        call.calleeLastSeenAt !== null && now - call.calleeLastSeenAt > heartbeatTimeoutMs;
      if (callerSilent || calleeSilent) {
        this.forceEndCall(call, "ended", "abandoned_session_cleanup");
      }
    }
  }

  private assertStrangerInteractionsDisabled(): never {
    throw new AppError(
      410,
      "Random stranger chat and video are unavailable while the safety launch gate is active.",
      "SAFE_MODE_DISABLED",
    );
  }

  // ==================== RANDOM VIDEO CHAT (ADULT-ONLY WEBRTC) ====================

  getRandomVideoAvailability(user: StoredUser | null): RandomVideoAvailability {
    return {
      enabled: false,
      eligible: false,
      reasonIfBlocked:
        "Random stranger video is disabled pending independent age-assurance and safety approval.",
      waitingCount: 0,
      activeSessionsCount: 0,
    };
  }

  private assertRandomVideoEligible(user: StoredUser) {
    return this.assertStrangerInteractionsDisabled();
  }

  private findActiveRandomVideoForUser(userId: string): StoredRandomVideoSession | undefined {
    for (const s of this.randomVideoSessions.values()) {
      if (
        ACTIVE_RANDOM_VIDEO_STATUSES.has(s.status) &&
        (s.callerId === userId || s.calleeId === userId)
      ) {
        return s;
      }
    }
    return undefined;
  }

  private findActiveRandomVideoBetween(
    u1: string,
    u2: string,
  ): StoredRandomVideoSession | undefined {
    for (const s of this.randomVideoSessions.values()) {
      if (
        ACTIVE_RANDOM_VIDEO_STATUSES.has(s.status) &&
        ((s.callerId === u1 && s.calleeId === u2) || (s.callerId === u2 && s.calleeId === u1))
      ) {
        return s;
      }
    }
    return undefined;
  }

  private toPublicRandomVideo(
    viewer: StoredUser | null,
    s: StoredRandomVideoSession,
  ): RandomVideoSession {
    const peerId = viewer && s.callerId === viewer.id ? s.calleeId : s.callerId;
    const peerUser = this.users.get(peerId);
    const { callerLastSeenAt: _a, calleeLastSeenAt: _b, ...base } = s;
    if (!peerUser) return base;
    const summary = this.toSummary(viewer, peerUser);
    // Do not expose private email or personal metadata in random video chat
    return {
      ...base,
      peer: {
        ...summary,
        bio: "",
      },
    };
  }

  private resolveMatchFilters(
    user: StoredUser,
    input?: {
      preferredGender?: PreferredMatchGender | string;
      preferredAgeRange?: PreferredAdultAgeRange | string;
    },
  ): { preferredGender: PreferredMatchGender; preferredAgeRange: PreferredAdultAgeRange } {
    const genderValue = input?.preferredGender ?? "any";
    const ageRangeValue = input?.preferredAgeRange ?? "any";
    if (typeof genderValue !== "string" || typeof ageRangeValue !== "string") {
      throw new AppError(400, "Invalid preference filter.", "INVALID_FILTER");
    }
    const rawGender = genderValue.trim().toLowerCase();
    const rawAgeRange = ageRangeValue.trim();
    const validGenderSet = new Set<string>(["any", "male", "female", "gay", "lesbian", "both"]);
    const validAgeSet = new Set<string>(["any", "18-22", "23-27", "28-35", "36+"]);

    if (!validGenderSet.has(rawGender)) {
      throw new AppError(400, "Invalid preferred category filter.", "INVALID_FILTER");
    }
    if (!validAgeSet.has(rawAgeRange)) {
      throw new AppError(400, "Invalid preferred adult age range.", "INVALID_FILTER");
    }

    const wantsCustom = rawGender !== "any" || rawAgeRange !== "any";
    if (wantsCustom) {
      this.requireRegisteredUser(user);
      if (user.ageGroup !== "adult") {
        throw new AppError(
          403,
          "Category and age preferences are strictly restricted to 18+ adult accounts.",
          "ADULT_ONLY_FEATURE",
        );
      }
      if (
        !this.isUserPremiumActive(user) ||
        !this.paymentBankSettings.premiumFeatures.advancedMatching
      ) {
        throw new AppError(
          403,
          `Choosing a preferred category or 18+ age range requires an active ${BRAND_NAME} Premium membership.`,
          "PREMIUM_REQUIRED",
        );
      }
    }

    return {
      preferredGender: rawGender as PreferredMatchGender,
      preferredAgeRange: rawAgeRange as PreferredAdultAgeRange,
    };
  }

  private matchesAgeRange(
    ageYears: number | null | undefined,
    range: PreferredAdultAgeRange,
  ): boolean {
    if (range === "any") return true;
    const age = typeof ageYears === "number" ? ageYears : 22;
    if (age < 18) return false;
    if (range === "18-22") return age >= 18 && age <= 22;
    if (range === "23-27") return age >= 23 && age <= 27;
    if (range === "28-35") return age >= 28 && age <= 35;
    return age >= 36;
  }

  private matchesDirectionalPreference(
    seeker: StoredUser,
    seekerGenderPref: PreferredMatchGender,
    seekerAgePref: PreferredAdultAgeRange,
    candidate: StoredUser,
  ): boolean {
    if (seekerGenderPref !== "any") {
      if (seeker.ageGroup !== "adult" || candidate.ageGroup !== "adult") return false;
      if (candidate.gender !== seekerGenderPref) return false;
    }
    if (seekerAgePref !== "any") {
      if (seeker.ageGroup !== "adult" || candidate.ageGroup !== "adult") return false;
      if (!this.matchesAgeRange(candidate.ageYears, seekerAgePref)) return false;
    }
    return true;
  }

  joinRandomVideoQueue(
    user: StoredUser,
    excludePeerId?: string,
    prefs?: {
      preferredGender?: PreferredMatchGender | string;
      preferredAgeRange?: PreferredAdultAgeRange | string;
    },
  ): { status: "searching" | "matched"; session: RandomVideoSession | null } {
    return this.assertStrangerInteractionsDisabled();
  }

  leaveRandomVideoQueue(user: StoredUser): void {
    return this.assertStrangerInteractionsDisabled();
  }

  heartbeatRandomVideoQueue(user: StoredUser): { waiting: boolean; queueCount: number } {
    return this.assertStrangerInteractionsDisabled();
  }

  nextRandomVideo(
    user: StoredUser,
    sessionId?: string,
    prefs?: {
      preferredGender?: PreferredMatchGender | string;
      preferredAgeRange?: PreferredAdultAgeRange | string;
    },
  ): { status: "searching" | "matched"; session: RandomVideoSession | null } {
    return this.assertStrangerInteractionsDisabled();
  }

  endRandomVideoSession(
    user: StoredUser,
    sessionId: string,
    reason = "hangup",
  ): RandomVideoSession {
    return this.assertStrangerInteractionsDisabled();
  }

  markRandomVideoConnected(user: StoredUser, sessionId: string): RandomVideoSession {
    return this.assertStrangerInteractionsDisabled();
  }

  markRandomVideoReconnecting(user: StoredUser, sessionId: string): RandomVideoSession {
    return this.assertStrangerInteractionsDisabled();
  }

  heartbeatRandomVideoSession(user: StoredUser, sessionId: string): RandomVideoSession {
    return this.assertStrangerInteractionsDisabled();
  }

  relayRandomVideoSignal(
    user: StoredUser,
    sessionId: string,
    signalType: Exclude<CallSignalType, "ringing">,
    payload: Record<string, unknown>,
  ): void {
    return this.assertStrangerInteractionsDisabled();
  }

  private requireRandomVideoParticipant(
    user: StoredUser,
    sessionId: string,
  ): StoredRandomVideoSession {
    const s = this.randomVideoSessions.get(sessionId);
    if (!s) throw new AppError(404, "Random video session not found.", "SESSION_NOT_FOUND");
    if (s.callerId !== user.id && s.calleeId !== user.id) {
      throw new AppError(403, "You are not a participant in this session.", "FORBIDDEN");
    }
    return s;
  }

  private touchRandomVideoHeartbeat(userId: string, s: StoredRandomVideoSession) {
    const now = Date.now();
    if (s.callerId === userId) s.callerLastSeenAt = now;
    if (s.calleeId === userId) s.calleeLastSeenAt = now;
  }

  private forceEndRandomVideo(
    s: StoredRandomVideoSession,
    finalStatus: "ended" | "failed",
    reason: string,
  ) {
    const nowMs = Date.now();
    s.status = finalStatus;
    s.endedAt = new Date(nowMs).toISOString();
    s.endReason = reason;
    if (s.connectedAt) {
      s.durationSeconds = Math.max(
        1,
        Math.round((nowMs - new Date(s.connectedAt).getTime()) / 1000),
      );
    } else {
      s.durationSeconds = 0;
    }
    this.broadcastRandomVideoState(s);
  }

  private broadcastRandomVideoState(s: StoredRandomVideoSession) {
    const caller = this.users.get(s.callerId);
    const callee = this.users.get(s.calleeId);
    if (caller) {
      this.emit(caller.id, {
        type: "random-video:state",
        session: this.toPublicRandomVideo(caller, s),
      });
    }
    if (callee) {
      this.emit(callee.id, {
        type: "random-video:state",
        session: this.toPublicRandomVideo(callee, s),
      });
    }
  }

  cleanupStaleRandomVideo() {
    const now = Date.now();
    this.randomVideoQueue = this.randomVideoQueue.filter((q) => now - q.lastSeenAt < 30_000);

    for (const s of this.randomVideoSessions.values()) {
      if (!ACTIVE_RANDOM_VIDEO_STATUSES.has(s.status)) continue;
      if (now - s.callerLastSeenAt > 45_000 || now - s.calleeLastSeenAt > 45_000) {
        this.forceEndRandomVideo(s, "ended", "abandoned_session_cleanup");
      }
    }
  }

  // ==================== ABUSE REPORTS & ADMIN CONTROLS ====================

  submitCallReport(
    reporter: StoredUser,
    input: {
      source?: CallReport["source"];
      reportedUserId: string;
      callId?: string | null;
      callType?: CallReport["callType"];
      reason: string;
      details?: string;
    },
  ): CallReport {
    if (
      input.source !== undefined &&
      !["friend_call", "random_video", "profile"].includes(input.source)
    ) {
      throw new AppError(400, "Invalid report source.", "INVALID_SOURCE");
    }
    if (typeof input.reportedUserId !== "string" || !input.reportedUserId.trim()) {
      throw new AppError(400, "Choose a user to report.", "INVALID_TARGET");
    }
    if (typeof input.reason !== "string") {
      throw new AppError(400, "Please provide a short report reason.", "INVALID_REASON");
    }
    if (input.details !== undefined && typeof input.details !== "string") {
      throw new AppError(400, "Report details must be text.", "INVALID_DETAILS");
    }
    if (
      input.callId !== undefined &&
      input.callId !== null &&
      (typeof input.callId !== "string" || input.callId.length > 120)
    ) {
      throw new AppError(400, "Invalid call reference.", "INVALID_CALL_REFERENCE");
    }
    if (
      input.callType !== undefined &&
      input.callType !== null &&
      !["audio", "video", "random_video"].includes(input.callType)
    ) {
      throw new AppError(400, "Invalid call type.", "INVALID_CALL_TYPE");
    }
    const target = this.users.get(input.reportedUserId.trim());
    if (!target) throw new AppError(404, "Reported user not found.", "USER_NOT_FOUND");
    if (target.id === reporter.id) {
      throw new AppError(400, "You cannot report yourself.", "INVALID_TARGET");
    }
    const reason = input.reason.trim();
    if (!reason || reason.length > 120) {
      throw new AppError(400, "Please provide a short report reason.", "INVALID_REASON");
    }
    const details = input.details ?? "";
    if (details.trim().length > 1000) {
      throw new AppError(
        400,
        "Report details must be 1000 characters or fewer.",
        "INVALID_DETAILS",
      );
    }

    const report: CallReport = {
      id: crypto.randomUUID(),
      source: input.source ?? "friend_call",
      reporterId: reporter.id,
      reporterUsername: reporter.username,
      reportedUserId: target.id,
      reportedUsername: target.username,
      callId: input.callId ?? null,
      callType: input.callType ?? null,
      reason,
      details: details.trim(),
      status: "open",
      adminNotes: "",
      createdAt: new Date().toISOString(),
      reviewedAt: null,
    };
    this.reports.set(report.id, report);

    // Auto-moderation: restrict random video if user exceeds report threshold
    let openReportsAgainstTarget = 0;
    for (const r of this.reports.values()) {
      if (r.reportedUserId === target.id && r.status !== "dismissed") {
        openReportsAgainstTarget++;
      }
    }
    if (openReportsAgainstTarget >= this.moderationSettings.autoRestrictThreshold) {
      target.randomVideoRestricted = true;
      const activeRv = this.findActiveRandomVideoForUser(target.id);
      if (activeRv) this.forceEndRandomVideo(activeRv, "ended", "auto_moderation");
    }

    return report;
  }

  requireSuperAdmin(user: StoredUser): StoredUser {
    if (user.role !== "super_admin") {
      throw new AppError(403, "Super Admin privileges required.", "SUPER_ADMIN_ONLY");
    }
    return user;
  }

  requireAdmin(user: StoredUser): StoredUser {
    if (user.role !== "super_admin" && user.role !== "admin") {
      throw new AppError(403, "Admin privileges required.", "ADMIN_ONLY");
    }
    return user;
  }

  requireModerator(user: StoredUser): StoredUser {
    if (user.role !== "super_admin" && user.role !== "admin" && user.role !== "moderator") {
      throw new AppError(403, "Moderator or Admin privileges required.", "MODERATOR_ONLY");
    }
    return user;
  }

  requireSupport(user: StoredUser): StoredUser {
    if (
      user.role !== "super_admin" &&
      user.role !== "admin" &&
      user.role !== "moderator" &&
      user.role !== "support_agent"
    ) {
      throw new AppError(403, "Staff privileges required.", "STAFF_ONLY");
    }
    return user;
  }

  private verifySensitiveAuth(caller: StoredUser, confirmSecret?: string) {
    const secret = (confirmSecret ?? "").trim();
    if (!secret) {
      throw new AppError(
        403,
        "Please re-enter your account password or Admin Passcode to confirm this sensitive change.",
        "REAUTH_REQUIRED",
      );
    }
    const envPasscode = process.env["ADMIN_PASSCODE"]?.trim();
    const matchesPasscode = Boolean(envPasscode && constantTimeMatch(secret, envPasscode));
    const matchesPassword = Boolean(
      caller.passwordHash && verifyPassword(secret, caller.passwordHash),
    );
    if (!matchesPasscode && !matchesPassword) {
      throw new AppError(
        403,
        "Re-authentication failed. Invalid password or passcode.",
        "REAUTH_FAILED",
      );
    }
  }

  claimAdmin(user: StoredUser, passcode?: string, asSuperAdmin = false): UserProfile {
    const envPasscode = process.env["ADMIN_PASSCODE"]?.trim();
    if (envPasscode) {
      if (!passcode || !constantTimeMatch(passcode, envPasscode)) {
        throw new AppError(403, "Invalid admin passcode.", "INVALID_PASSCODE");
      }
      user.role =
        asSuperAdmin || (!this.hasAnySuperAdmin() && asSuperAdmin) ? "super_admin" : "admin";
      if (asSuperAdmin && !this.hasAnySuperAdmin()) {
        user.role = "super_admin";
      }
      user.isGuest = false;
      return this.sanitizeUser(user);
    }

    const eligibleSuperEmail = this.isSuperAdminEmail(user.email);
    const eligibleAdminEmail = this.isAdminEmail(user.email);
    const alreadyPrivileged = user.role === "admin" || user.role === "super_admin";

    // Never allow an arbitrary first account to claim the empty admin slot.
    // Bootstrap must be explicitly configured with an allowlisted email or a passcode.
    if (!alreadyPrivileged && !eligibleAdminEmail && !eligibleSuperEmail) {
      throw new AppError(
        403,
        "This account is not configured for administrator access.",
        "ADMIN_NOT_ALLOWLISTED",
      );
    }

    if (eligibleSuperEmail || (asSuperAdmin && !this.hasAnySuperAdmin())) {
      user.role = "super_admin";
    } else if (user.role !== "super_admin") {
      user.role = "admin";
    }
    user.isGuest = false;
    return this.sanitizeUser(user);
  }

  claimSuperAdmin(user: StoredUser, confirmSecret?: string): UserProfile {
    if (user.role === "super_admin") return this.sanitizeUser(user);
    if (this.hasAnySuperAdmin()) {
      throw new AppError(
        403,
        "A Super Admin already exists. Only an existing Super Admin can promote another account.",
        "SUPER_ADMIN_EXISTS",
      );
    }
    this.requireAdmin(user);
    if (user.passwordHash || process.env["ADMIN_PASSCODE"]?.trim()) {
      this.verifySensitiveAuth(user, confirmSecret);
    }
    user.role = "super_admin";
    this.recordAuditLog(user, "claim_super_admin", "user", user.id, {});
    return this.sanitizeUser(user);
  }

  adminAssignRole(
    caller: StoredUser,
    targetUserId: string,
    nextRole: UserRole,
    confirmSecret?: string,
  ): UserProfile {
    this.requireSuperAdmin(caller);
    this.verifySensitiveAuth(caller, confirmSecret);
    if (!VALID_ROLES.has(nextRole)) {
      throw new AppError(400, "Invalid role specified.", "INVALID_ROLE");
    }
    const target = this.users.get(targetUserId);
    if (!target || target.isGuest) {
      throw new AppError(404, "Registered user not found.", "USER_NOT_FOUND");
    }
    if (target.role === "super_admin" && nextRole !== "super_admin") {
      const superAdmins = Array.from(this.users.values()).filter(
        (u) => u.role === "super_admin" && !u.isBanned,
      );
      if (superAdmins.length <= 1) {
        throw new AppError(
          400,
          "Cannot remove or demote the last active Super Admin.",
          "LAST_SUPER_ADMIN",
        );
      }
    }

    const previousRole = target.role;
    target.role = nextRole;
    this.recordAuditLog(caller, "assign_role", "user", target.id, {
      previousRole,
      nextRole,
    });
    this.pushNotification(target.id, {
      type: "system",
      title: "Account role updated",
      body: `Your platform role was updated to ${nextRole.replace("_", " ")}.`,
    });
    return this.sanitizeUser(target, true);
  }

  getCallingSettings(): CallingSettings {
    return {
      ...this.callingSettings,
      stunUrls: [...this.callingSettings.stunUrls],
      turnUrls: [...this.callingSettings.turnUrls],
    };
  }

  getModerationSettings(): ModerationSettings {
    return { ...this.moderationSettings };
  }

  updateCallingSettings(
    admin: StoredUser,
    patch: {
      audioCallingEnabled?: boolean;
      videoCallingEnabled?: boolean;
      randomVideoEnabled?: boolean;
      providerMode?: CallingProviderMode;
      stunUrls?: string[];
      turnUrls?: string[];
      maxRingSeconds?: number;
    },
  ): CallingSettings {
    this.requireAdmin(admin);

    if (patch.audioCallingEnabled !== undefined) {
      this.callingSettings.audioCallingEnabled = Boolean(patch.audioCallingEnabled);
    }
    if (patch.videoCallingEnabled !== undefined) {
      this.callingSettings.videoCallingEnabled = Boolean(patch.videoCallingEnabled);
    }
    if (patch.randomVideoEnabled !== undefined) {
      this.callingSettings.randomVideoEnabled = Boolean(patch.randomVideoEnabled);
      if (!this.callingSettings.randomVideoEnabled) {
        this.randomVideoQueue = [];
        for (const s of this.randomVideoSessions.values()) {
          if (ACTIVE_RANDOM_VIDEO_STATUSES.has(s.status)) {
            this.forceEndRandomVideo(s, "ended", "admin_disabled_random_video");
          }
        }
      }
    }
    if (patch.providerMode !== undefined) {
      this.callingSettings.providerMode = patch.providerMode;
    }
    if (patch.stunUrls !== undefined) {
      this.callingSettings.stunUrls = patch.stunUrls
        .map((u) => u.trim())
        .filter((u) => /^stuns?:/i.test(u));
    }
    if (patch.turnUrls !== undefined) {
      this.callingSettings.turnUrls = patch.turnUrls
        .map((u) => u.trim())
        .filter((u) => /^turns?:/i.test(u));
    }
    if (patch.maxRingSeconds !== undefined) {
      this.callingSettings.maxRingSeconds = Math.min(
        90,
        Math.max(15, Math.round(patch.maxRingSeconds)),
      );
    }
    this.callingSettings.updatedAt = new Date().toISOString();

    for (const u of this.users.values()) {
      this.emit(u.id, {
        type: "settings:update",
        settings: this.getCallingSettings(),
        moderation: this.getModerationSettings(),
      });
    }
    return this.getCallingSettings();
  }

  updateModerationSettings(
    admin: StoredUser,
    patch: Partial<ModerationSettings>,
  ): ModerationSettings {
    this.requireAdmin(admin);
    if (patch.minAge !== undefined) {
      this.moderationSettings.minAge = Math.min(18, Math.max(13, Math.round(patch.minAge)));
    }
    if (patch.strictAgeSeparation !== undefined) {
      this.moderationSettings.strictAgeSeparation = Boolean(patch.strictAgeSeparation);
    }
    if (patch.randomVideoAdultOnly !== undefined) {
      // Safety invariant: keep adult-only true unless explicitly configured (actually always keep safe)
      this.moderationSettings.randomVideoAdultOnly = true;
    }
    if (patch.filterOffensiveLanguage !== undefined) {
      this.moderationSettings.filterOffensiveLanguage = Boolean(patch.filterOffensiveLanguage);
    }
    if (patch.blockStrangersLinks !== undefined) {
      this.moderationSettings.blockStrangersLinks = Boolean(patch.blockStrangersLinks);
    }
    if (patch.autoRestrictThreshold !== undefined) {
      this.moderationSettings.autoRestrictThreshold = Math.min(
        10,
        Math.max(1, Math.round(patch.autoRestrictThreshold)),
      );
    }
    this.moderationSettings.updatedAt = new Date().toISOString();

    for (const u of this.users.values()) {
      this.emit(u.id, {
        type: "settings:update",
        settings: this.getCallingSettings(),
        moderation: this.getModerationSettings(),
      });
    }
    return this.getModerationSettings();
  }

  getAdminOverview(staff: StoredUser): {
    viewerRole: UserRole;
    users: UserProfile[];
    reports: CallReport[];
    ageSupportRequests: AgeSupportRequest[];
    activeCalls: CallSession[];
    activeRandomVideoSessions: RandomVideoSession[];
    stats: CallStats;
    analytics: RealActiveUserAnalytics;
    callingSettings: CallingSettings;
    moderationSettings: ModerationSettings;
    premiumSettings: PremiumSettings;
    premiumRequests: PremiumPaymentRequest[];
    premiumSupportTickets: PremiumSupportTicket[];
    premiumStats: PremiumStats;
    walletTransactions: WalletTransaction[];
    paymentOrders: PaymentOrder[];
    wallets: Array<{ userId: string; username: string; email: string; balanceInr: number }>;
    groups: CommunityGroup[];
    groupReports: GroupReport[];
    referrals: ReferralRecord[];
    adConfig: AdConfig;
    appDownloadSettings: AppDownloadSettings;
    websiteConfig: AdminWebsiteConfig;
    auditLogs: AdminAuditLog[];
  } {
    this.requireSupport(staff);
    const canSeeFinance = staff.role === "super_admin" || staff.role === "admin";
    const canModerate = canSeeFinance || staff.role === "moderator";

    this.cleanupStaleCalls();
    this.cleanupStaleRandomVideo();
    this.cleanupStaleRandomChat();

    let activeCallsCount = 0;
    let audioCalls = 0;
    let videoCalls = 0;
    let completedCalls = 0;
    let missedCalls = 0;
    let declinedCalls = 0;
    let durationSum = 0;
    let durationCount = 0;

    const activeCalls: CallSession[] = [];
    for (const c of this.calls.values()) {
      if (c.callType === "audio") audioCalls++;
      else videoCalls++;
      if (ACTIVE_CALL_STATUSES.has(c.status)) {
        activeCallsCount++;
        if (canModerate) activeCalls.push(this.toPublicCall(null, c));
      }
      if (c.status === "ended") completedCalls++;
      if (c.status === "missed") missedCalls++;
      if (c.status === "declined") declinedCalls++;
      if (c.durationSeconds > 0) {
        durationSum += c.durationSeconds;
        durationCount++;
      }
    }

    const activeRandomVideoSessions: RandomVideoSession[] = [];
    for (const s of this.randomVideoSessions.values()) {
      if (ACTIVE_RANDOM_VIDEO_STATUSES.has(s.status) && canModerate) {
        activeRandomVideoSessions.push(this.toPublicRandomVideo(null, s));
      }
    }

    const users = Array.from(this.users.values()).map((u) => this.sanitizeUser(u, canModerate));
    const reports = canModerate
      ? Array.from(this.reports.values()).sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        )
      : [];
    const ageSupportRequests = Array.from(this.ageSupportRequests.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
    const premiumRequests = canSeeFinance
      ? Array.from(this.premiumRequests.values()).sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        )
      : [];
    const premiumSupportTickets = Array.from(this.premiumSupportTickets.values()).sort((a, b) => {
      if (a.isPriority !== b.isPriority) return Number(b.isPriority) - Number(a.isPriority);
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    const walletTransactions = canSeeFinance
      ? [...this.walletTransactions]
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
          .map((tx) => ({
            ...tx,
            username: this.users.get(tx.userId)?.username ?? tx.username ?? "Member",
          }))
      : [];

    const paymentOrders = canSeeFinance
      ? Array.from(this.paymentOrders.values()).sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        )
      : [];

    const wallets = canSeeFinance
      ? Array.from(this.wallets.values()).map((w) => {
          const owner = this.users.get(w.userId);
          return {
            userId: w.userId,
            username: owner?.username ?? "Member",
            email: owner?.email ?? "",
            balanceInr: w.balanceInr,
          };
        })
      : [];

    const groups = Array.from(this.groups.values())
      .filter((g) => g.status !== "deleted")
      .map((g) => this.toPublicGroup(staff, g))
      .sort((a, b) => Number(b.isOfficial) - Number(a.isOfficial));

    const groupReports = canModerate
      ? Array.from(this.groupReports.values()).sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        )
      : [];

    const referrals = canSeeFinance
      ? Array.from(this.referrals.values()).sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        )
      : [];

    return {
      viewerRole: staff.role,
      users,
      reports,
      ageSupportRequests,
      activeCalls,
      activeRandomVideoSessions,
      callingSettings: this.getCallingSettings(),
      moderationSettings: this.getModerationSettings(),
      premiumSettings: this.getPremiumSettings(),
      premiumRequests,
      premiumSupportTickets,
      premiumStats: this.getPremiumStats(users, premiumRequests, premiumSupportTickets),
      analytics: this.getRealActiveAnalytics(),
      walletTransactions,
      paymentOrders,
      wallets,
      groups,
      groupReports,
      referrals,
      adConfig: this.getAdminAdConfig(),
      appDownloadSettings: canSeeFinance
        ? this.getAppDownloadSettings()
        : this.getPublicAppDownloadSettings(),
      websiteConfig: canSeeFinance
        ? this.getAdminWebsiteConfig(staff)
        : {
            ...this.getPublicWebsiteConfig(),
            paymentBank: {
              ...this.paymentBankSettings,
              bankAccountNumber: "",
            },
            history: [],
          },
      auditLogs: canModerate ? [...this.auditLogs].slice(0, 200) : [],
      stats: {
        totalCalls: this.calls.size,
        activeCalls: activeCallsCount,
        audioCalls,
        videoCalls,
        completedCalls,
        missedCalls,
        declinedCalls,
        averageDurationSeconds: durationCount > 0 ? Math.round(durationSum / durationCount) : 0,
        totalUsers: users.length,
        registeredUsers: users.filter((u) => !u.isGuest).length,
        guestUsers: users.filter((u) => u.isGuest).length,
        teenUsers: users.filter((u) => u.ageGroup === "teen").length,
        adultUsers: users.filter((u) => u.ageGroup === "adult").length,
        activeRandomVideoSessions: activeRandomVideoSessions.length,
        totalRandomVideoSessions: this.randomVideoSessions.size,
        randomVideoQueueCount: this.randomVideoQueue.length,
      },
    };
  }

  adminTerminateSession(admin: StoredUser, kind: "call" | "random_video", sessionId: string): void {
    this.requireModerator(admin);
    if (kind === "call") {
      const c = this.calls.get(sessionId);
      if (c && ACTIVE_CALL_STATUSES.has(c.status)) {
        this.forceEndCall(c, "ended", "admin_terminated");
        this.recordAuditLog(admin, "terminate_call", "call", c.id, {});
      }
      return;
    }
    const rv = this.randomVideoSessions.get(sessionId);
    if (rv && ACTIVE_RANDOM_VIDEO_STATUSES.has(rv.status)) {
      this.forceEndRandomVideo(rv, "ended", "admin_terminated");
      this.recordAuditLog(admin, "terminate_random_video", "random_video", rv.id, {});
    }
  }

  updateUserRestriction(
    admin: StoredUser,
    targetUserId: string,
    patch: {
      callRestricted?: boolean;
      randomVideoRestricted?: boolean;
      chatRestricted?: boolean;
      groupRestricted?: boolean;
      isBanned?: boolean;
      accountStatus?: AccountStatus;
      suspendedHours?: number;
      moderationReason?: string;
      moderationNotes?: string;
      ageGroup?: AgeGroup;
      role?: UserRole;
    },
  ): UserProfile {
    this.requireModerator(admin);
    const target = this.users.get(targetUserId);
    if (!target) throw new AppError(404, "User not found.", "USER_NOT_FOUND");
    if (target.id === admin.id && (patch.isBanned || patch.accountStatus === "banned")) {
      throw new AppError(400, "Moderators cannot ban themselves.", "SELF_ACTION");
    }
    if (target.role === "super_admin" && admin.role !== "super_admin") {
      throw new AppError(
        403,
        "Only a Super Admin can modify another Super Admin.",
        "SUPER_ADMIN_ONLY",
      );
    }
    if (patch.role !== undefined && patch.role !== target.role) {
      this.requireSuperAdmin(admin);
      if (target.role === "super_admin") {
        const superCount = Array.from(this.users.values()).filter(
          (u) => u.role === "super_admin" && !u.isBanned,
        ).length;
        if (superCount <= 1) {
          throw new AppError(400, "Cannot remove the last active Super Admin.", "LAST_SUPER_ADMIN");
        }
      }
      target.role = patch.role;
    }

    if (patch.callRestricted !== undefined) target.callRestricted = Boolean(patch.callRestricted);
    if (patch.randomVideoRestricted !== undefined) {
      target.randomVideoRestricted = Boolean(patch.randomVideoRestricted);
    }
    if (patch.chatRestricted !== undefined) target.chatRestricted = Boolean(patch.chatRestricted);
    if (patch.groupRestricted !== undefined)
      target.groupRestricted = Boolean(patch.groupRestricted);

    if (patch.moderationNotes !== undefined) {
      target.moderationNotes = patch.moderationNotes.trim().slice(0, 1000);
    }
    if (patch.moderationReason !== undefined) {
      target.moderationReason = patch.moderationReason.trim().slice(0, 300);
    }

    if (patch.accountStatus !== undefined) {
      if (
        patch.accountStatus === "banned" &&
        !(patch.moderationReason?.trim() || target.moderationReason)
      ) {
        throw new AppError(
          400,
          "A moderation reason is required to ban an account.",
          "REASON_REQUIRED",
        );
      }
      target.accountStatus = patch.accountStatus;
      target.isBanned = patch.accountStatus === "banned";
      if (patch.accountStatus === "suspended" || patch.accountStatus === "temp_blocked") {
        const hours = Math.max(1, Math.min(24 * 365, Math.round(patch.suspendedHours ?? 24)));
        target.suspendedUntil = new Date(Date.now() + hours * 3600 * 1000).toISOString();
      } else if (patch.accountStatus === "active") {
        target.suspendedUntil = null;
        target.isBanned = false;
      }
    } else if (patch.isBanned !== undefined) {
      target.isBanned = Boolean(patch.isBanned);
      target.accountStatus = target.isBanned ? "banned" : "active";
      if (!target.isBanned) target.suspendedUntil = null;
    }

    if (patch.ageGroup !== undefined) {
      this.requireAdmin(admin);
      if (patch.ageGroup === "adult" && !target.ageDeclarationConsentAt && !target.ageVerified) {
        throw new AppError(
          403,
          "An administrator cannot assign an adult age category without the account owner's explicit 18+ consent or an independent provider result.",
          "AGE_DECLARATION_REQUIRED",
        );
      }
      target.ageGroup = patch.ageGroup === "teen" ? "teen" : "adult";
      target.ageLocked = true;
      target.ageVerified = false;
      target.ageVerifiedAt = null;
    }

    if (target.callRestricted || target.isBanned || target.accountStatus !== "active") {
      const active = this.findActiveCallForUser(target.id);
      if (active) this.forceEndCall(active, "ended", "admin_restricted");
    }
    if (
      target.randomVideoRestricted ||
      target.callRestricted ||
      target.isBanned ||
      target.accountStatus !== "active" ||
      target.ageGroup !== "adult"
    ) {
      this.randomVideoQueue = this.randomVideoQueue.filter((q) => q.userId !== target.id);
      const activeRv = this.findActiveRandomVideoForUser(target.id);
      if (activeRv) this.forceEndRandomVideo(activeRv, "ended", "admin_restricted");
    }
    if (target.chatRestricted || target.isBanned || target.accountStatus !== "active") {
      this.randomChatQueue = this.randomChatQueue.filter((q) => q.userId !== target.id);
      const activeRc = this.findActiveRandomChatForUser(target.id);
      if (activeRc) this.endRandomChatSession(target, activeRc.id, "moderation_restricted");
    }

    this.recordAuditLog(admin, "update_user_moderation", "user", target.id, {
      accountStatus: target.accountStatus,
      isBanned: target.isBanned,
      chatRestricted: target.chatRestricted,
      groupRestricted: target.groupRestricted,
      callRestricted: target.callRestricted,
      randomVideoRestricted: target.randomVideoRestricted,
      reason: target.moderationReason,
    });

    return this.sanitizeUser(target, true);
  }

  reviewCallReport(
    admin: StoredUser,
    reportId: string,
    input: {
      status: CallReportStatus;
      adminNotes?: string;
      restrictCalls?: boolean;
      restrictRandomVideo?: boolean;
      banUser?: boolean;
    },
  ): CallReport {
    this.requireModerator(admin);
    if (!["open", "reviewed", "dismissed", "action_taken"].includes(input.status)) {
      throw new AppError(400, "Invalid report status.", "INVALID_STATUS");
    }
    if (input.adminNotes !== undefined && typeof input.adminNotes !== "string") {
      throw new AppError(400, "Moderator notes must be text.", "INVALID_ADMIN_NOTES");
    }
    for (const flag of [input.restrictCalls, input.restrictRandomVideo, input.banUser]) {
      if (flag !== undefined && typeof flag !== "boolean") {
        throw new AppError(400, "Moderation actions must be true or false.", "INVALID_ACTION");
      }
    }
    const report = this.reports.get(reportId);
    if (!report) throw new AppError(404, "Report not found.", "REPORT_NOT_FOUND");

    report.status = input.status;
    report.adminNotes = (input.adminNotes ?? report.adminNotes).slice(0, 500);
    report.reviewedAt = new Date().toISOString();

    const target = this.users.get(report.reportedUserId);
    if (target) {
      if (input.restrictCalls) {
        target.callRestricted = true;
        target.randomVideoRestricted = true;
        this.pushNotification(target.id, {
          type: "moderation",
          title: "Calling & video access restricted",
          body: "Your calling and video privileges were restricted following a safety review.",
        });
      }
      if (input.restrictRandomVideo) {
        target.randomVideoRestricted = true;
        this.pushNotification(target.id, {
          type: "moderation",
          title: "Random video access restricted",
          body: "Your Random Video Chat access was restricted following a safety review.",
        });
      }
      if (input.banUser && target.id !== admin.id) {
        target.isBanned = true;
        target.accountStatus = "banned";
      }
      if (input.restrictCalls || input.banUser) {
        const active = this.findActiveCallForUser(target.id);
        if (active) this.forceEndCall(active, "ended", "moderation_action");
      }
      if (input.restrictCalls || input.restrictRandomVideo || input.banUser) {
        this.randomVideoQueue = this.randomVideoQueue.filter((q) => q.userId !== target.id);
        const activeRv = this.findActiveRandomVideoForUser(target.id);
        if (activeRv) this.forceEndRandomVideo(activeRv, "ended", "moderation_action");
      }
    }

    this.pushNotification(report.reporterId, {
      type: "report_reviewed",
      title: "Your safety report was reviewed",
      body: `Status updated to ${report.status.replace("_", " ")} for report against ${report.reportedUsername}.`,
      targetUrl: "/notifications",
      metadata: { reportId: report.id },
    });

    this.recordAuditLog(admin, "review_call_report", "report", report.id, {
      status: report.status,
      restrictCalls: Boolean(input.restrictCalls),
      restrictRandomVideo: Boolean(input.restrictRandomVideo),
      banUser: Boolean(input.banUser),
    });

    return report;
  }

  reviewAgeSupportRequest(
    admin: StoredUser,
    requestId: string,
    input: { status: "approved" | "rejected"; adminNotes?: string },
  ): AgeSupportRequest {
    this.requireSupport(admin);
    const req = this.ageSupportRequests.get(requestId);
    if (!req) throw new AppError(404, "Age support request not found.", "NOT_FOUND");

    const target = this.users.get(req.userId);
    if (
      input.status === "approved" &&
      req.requestedAgeGroup === "adult" &&
      target &&
      !target.ageDeclarationConsentAt &&
      !target.ageVerified
    ) {
      throw new AppError(
        403,
        "The account owner must provide an explicit 18+ self-declaration before an adult age-space correction can be approved.",
        "AGE_DECLARATION_REQUIRED",
      );
    }

    req.status = input.status;
    req.adminNotes = (input.adminNotes ?? "").slice(0, 500);
    req.reviewedAt = new Date().toISOString();

    if (target && input.status === "approved") {
      target.ageGroup = req.requestedAgeGroup;
      target.ageVerified = false;
      target.ageVerifiedAt = null;
      target.ageLocked = true;
      if (target.ageGroup !== "adult") {
        this.randomVideoQueue = this.randomVideoQueue.filter((q) => q.userId !== target.id);
        const activeRv = this.findActiveRandomVideoForUser(target.id);
        if (activeRv) this.forceEndRandomVideo(activeRv, "ended", "age_group_updated");
      }
      this.pushNotification(target.id, {
        type: "system",
        title: "Age category updated",
        body: `Support updated your declared age space to ${target.ageGroup === "teen" ? "13–17" : "18+"}. This is not independent age verification.`,
        targetUrl: "/profile",
      });
    } else if (target) {
      this.pushNotification(target.id, {
        type: "system",
        title: "Age support request reviewed",
        body: req.adminNotes || "Your age correction request could not be approved.",
        targetUrl: "/notifications",
      });
    }

    this.recordAuditLog(admin, `age_request_${input.status}`, "age_request", req.id, {
      userId: req.userId,
    });
    return req;
  }

  // ==================== ₹99/MONTH PREMIUM SUBSCRIPTION & ADMIN CONTROLS ====================

  getPremiumSettings(): PremiumSettings {
    const payment = this.paymentBankSettings;
    const validUpiId = /^[A-Za-z0-9][A-Za-z0-9._-]{1,63}@[A-Za-z0-9][A-Za-z0-9.-]{1,31}$/.test(
      payment.upiId,
    );
    const manualUpiReady = Boolean(payment.upiEnabled && validUpiId && payment.payeeName.trim());
    return {
      ...this.premiumSettings,
      priceInr: payment.premiumPriceInr,
      durationDays: payment.premiumDurationDays,
      premiumEnabled: Boolean(payment.premiumEnabled && manualUpiReady),
      upiId: manualUpiReady ? payment.upiId : "",
      payeeName: manualUpiReady ? payment.payeeName : "",
      qrImageUrl: manualUpiReady ? payment.qrImageUrl : null,
      features: { ...payment.premiumFeatures },
    };
  }

  private getPremiumStats(
    users: UserProfile[],
    requests: PremiumPaymentRequest[],
    tickets: PremiumSupportTicket[],
  ): PremiumStats {
    const approved = requests.filter((r) => r.status === "approved");
    return {
      activePremiumUsers: users.filter((u) => u.isPremium).length,
      pendingPaymentRequests: requests.filter((r) => r.status === "pending").length,
      approvedPaymentRequests: approved.length,
      totalRevenueInr: approved.reduce((sum, r) => sum + r.amountInr, 0),
      expiredOrRevokedUsers: users.filter(
        (u) => u.premiumStatus === "expired" || u.premiumStatus === "revoked",
      ).length,
      openSupportTickets: tickets.filter((t) => t.status !== "resolved").length,
    };
  }

  getPremiumOverviewForUser(user: StoredUser): {
    user: UserProfile;
    settings: PremiumSettings;
    requests: PremiumPaymentRequest[];
    supportTickets: PremiumSupportTicket[];
  } {
    const requests = Array.from(this.premiumRequests.values())
      .filter((r) => r.userId === user.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const supportTickets = Array.from(this.premiumSupportTickets.values())
      .filter((t) => t.userId === user.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    return {
      user: this.sanitizeUser(user),
      settings: this.getPremiumSettings(),
      requests,
      supportTickets,
    };
  }

  submitPremiumPaymentRequest(
    user: StoredUser,
    input: {
      utrNumber: string;
      kind?: "subscription" | "renewal";
      paymentApp?: string;
    },
  ): { request: PremiumPaymentRequest; user: UserProfile } {
    this.requireRegisteredUser(user);
    const settings = this.getPremiumSettings();
    if (!settings.premiumEnabled) {
      throw new AppError(
        403,
        "Premium subscriptions are temporarily paused by an administrator.",
        "PREMIUM_PAUSED",
      );
    }

    const cleanUtr = input.utrNumber.trim().toUpperCase().replace(/\s+/g, "");
    if (!/^[A-Z0-9]{10,24}$/.test(cleanUtr)) {
      throw new AppError(
        400,
        "Please enter a valid 12-digit UTR or 10–24 character UPI transaction reference.",
        "INVALID_UTR",
      );
    }

    if (
      Array.from(this.premiumRequests.values()).some(
        (existing) => existing.userId === user.id && existing.status === "pending",
      )
    ) {
      throw new AppError(
        409,
        "You already have a Premium payment request waiting for review.",
        "PAYMENT_REQUEST_PENDING",
      );
    }
    for (const existing of this.premiumRequests.values()) {
      if (existing.utrNumber === cleanUtr && existing.status !== "rejected") {
        throw new AppError(
          409,
          "This UTR / transaction reference has already been submitted.",
          "DUPLICATE_UTR",
        );
      }
    }
    for (const tx of this.walletTransactions) {
      if (tx.utrNumber === cleanUtr && tx.status !== "failed") {
        throw new AppError(
          409,
          "This UTR / transaction reference has already been submitted.",
          "DUPLICATE_UTR",
        );
      }
    }

    const isCurrentlyActive = this.isUserPremiumActive(user);
    const kind: "subscription" | "renewal" =
      input.kind === "renewal" || isCurrentlyActive || user.premiumStatus === "expired"
        ? "renewal"
        : "subscription";

    const record: PremiumPaymentRequest = {
      id: crypto.randomUUID(),
      userId: user.id,
      username: user.username,
      email: user.email,
      utrNumber: cleanUtr,
      amountInr: settings.priceInr,
      kind,
      paymentApp: (input.paymentApp ?? "UPI").trim().slice(0, 40) || "UPI",
      status: "pending",
      adminNotes: "",
      createdAt: new Date().toISOString(),
      reviewedAt: null,
    };
    this.premiumRequests.set(record.id, record);

    if (!isCurrentlyActive) {
      user.premiumStatus = "pending";
    }

    this.pushNotification(user.id, {
      type: "system",
      title: "Premium payment submitted",
      body: `UTR ${cleanUtr} for ₹${record.amountInr} is pending admin verification.`,
      metadata: { requestId: record.id },
    });

    return { request: record, user: this.sanitizeUser(user) };
  }

  updatePremiumAutoRenew(user: StoredUser, autoRenew: boolean): UserProfile {
    this.requireRegisteredUser(user);
    user.premiumAutoRenew = Boolean(autoRenew);
    return this.sanitizeUser(user);
  }

  submitPremiumSupportTicket(
    user: StoredUser,
    input: { subject: string; message: string },
  ): PremiumSupportTicket {
    this.requireRegisteredUser(user);
    const subject = input.subject.trim();
    const message = input.message.trim();
    if (subject.length < 3 || subject.length > 120) {
      throw new AppError(400, "Subject must be 3–120 characters.", "INVALID_SUBJECT");
    }
    if (message.length < 5 || message.length > 1000) {
      throw new AppError(400, "Message must be 5–1000 characters.", "INVALID_MESSAGE");
    }

    const now = new Date().toISOString();
    const isPriority =
      this.isUserPremiumActive(user) && this.paymentBankSettings.premiumFeatures.prioritySupport;

    const ticket: PremiumSupportTicket = {
      id: crypto.randomUUID(),
      userId: user.id,
      username: user.username,
      isPriority,
      subject,
      message,
      status: "open",
      adminReply: "",
      createdAt: now,
      updatedAt: now,
    };
    this.premiumSupportTickets.set(ticket.id, ticket);
    return ticket;
  }

  updatePremiumSettings(
    admin: StoredUser,
    patch: {
      priceInr?: number;
      durationDays?: number;
      upiId?: string;
      payeeName?: string;
      qrImageUrl?: string | null;
      premiumEnabled?: boolean;
      features?: Partial<PremiumFeatureFlags>;
    },
  ): PremiumSettings {
    this.requireAdmin(admin);
    if (patch.priceInr !== undefined) {
      const price = Math.round(Number(patch.priceInr));
      if (
        typeof patch.priceInr !== "number" ||
        !Number.isInteger(price) ||
        price < 1 ||
        price > 99999
      ) {
        throw new AppError(400, "Premium price must be between ₹1 and ₹99,999.", "INVALID_PRICE");
      }
      this.premiumSettings.priceInr = price;
      this.paymentBankSettings.premiumPriceInr = price;
    }
    if (patch.durationDays !== undefined) {
      const days = Math.round(Number(patch.durationDays));
      if (
        typeof patch.durationDays !== "number" ||
        !Number.isInteger(days) ||
        days < 1 ||
        days > 365
      ) {
        throw new AppError(400, "Duration must be between 1 and 365 days.", "INVALID_DURATION");
      }
      this.premiumSettings.durationDays = days;
      this.paymentBankSettings.premiumDurationDays = days;
    }
    if (patch.upiId !== undefined) {
      const nextUpi = patch.upiId.trim().slice(0, 80);
      if (
        nextUpi &&
        !/^[A-Za-z0-9][A-Za-z0-9._-]{1,63}@[A-Za-z0-9][A-Za-z0-9.-]{1,31}$/.test(nextUpi)
      ) {
        throw new AppError(400, "Enter a valid receiving UPI ID.", "INVALID_UPI_ID");
      }
      this.premiumSettings.upiId = nextUpi;
      this.paymentBankSettings.upiId = nextUpi;
    }
    if (patch.payeeName !== undefined) {
      const nextPayee = patch.payeeName.trim().slice(0, 80);
      this.premiumSettings.payeeName = nextPayee;
      this.paymentBankSettings.payeeName = nextPayee;
    }
    if (patch.qrImageUrl !== undefined) {
      const nextQr = this.validateUploadedImageUrl(patch.qrImageUrl, true);
      this.premiumSettings.qrImageUrl = nextQr;
      this.paymentBankSettings.qrImageUrl = nextQr;
    }
    if (patch.premiumEnabled !== undefined) {
      if (typeof patch.premiumEnabled !== "boolean") {
        throw new AppError(400, "Premium enablement must be a boolean.", "INVALID_PREMIUM_ENABLED");
      }
      if (
        patch.premiumEnabled &&
        (!this.paymentBankSettings.upiEnabled ||
          !this.paymentBankSettings.upiId ||
          !this.paymentBankSettings.payeeName)
      ) {
        throw new AppError(
          400,
          "Configure and enable manual UPI before enabling Premium.",
          "PREMIUM_UPI_REQUIRED",
        );
      }
      this.premiumSettings.premiumEnabled = patch.premiumEnabled;
      this.paymentBankSettings.premiumEnabled = patch.premiumEnabled;
    }
    if (patch.features) {
      this.premiumSettings.features = {
        ...this.premiumSettings.features,
        ...patch.features,
      };
      this.paymentBankSettings.premiumFeatures = {
        ...this.paymentBankSettings.premiumFeatures,
        ...patch.features,
      };
    }
    this.premiumSettings.updatedAt = new Date().toISOString();
    this.recordAuditLog(admin, "update_premium_settings", "premium_settings", "1", {
      priceInr: this.premiumSettings.priceInr,
      upiId: this.premiumSettings.upiId,
      hasQrImage: Boolean(this.premiumSettings.qrImageUrl),
      premiumEnabled: this.premiumSettings.premiumEnabled,
    });

    for (const u of this.users.values()) {
      this.emit(u.id, {
        type: "settings:update",
        settings: this.getCallingSettings(),
        moderation: this.getModerationSettings(),
        premiumSettings: this.getPremiumSettings(),
      });
    }
    this.broadcastWebsiteConfig();
    return this.getPremiumSettings();
  }

  private applyPremiumExtension(target: StoredUser, days: number) {
    const nowMs = Date.now();
    const baseMs =
      target.premiumStatus === "active" &&
      target.premiumExpiresAt &&
      new Date(target.premiumExpiresAt).getTime() > nowMs
        ? new Date(target.premiumExpiresAt).getTime()
        : nowMs;

    const expiresAt = new Date(baseMs + days * 24 * 60 * 60 * 1000).toISOString();
    if (!target.premiumActivatedAt || target.premiumStatus !== "active") {
      target.premiumActivatedAt = new Date(nowMs).toISOString();
    }
    target.premiumStatus = "active";
    target.premiumPlanName = `${BRAND_NAME} Premium (₹${this.getPremiumSettings().priceInr}/mo)`;
    target.premiumExpiresAt = expiresAt;
    target.isPremium = !target.isBanned && target.accountStatus === "active";
  }

  reviewPremiumPaymentRequest(
    admin: StoredUser,
    requestId: string,
    input: { status: "approved" | "rejected"; adminNotes?: string; extendDays?: number },
  ): { request: PremiumPaymentRequest; targetUser: UserProfile | null } {
    this.requireAdmin(admin);
    const req = this.premiumRequests.get(requestId);
    if (!req) throw new AppError(404, "Payment request not found.", "NOT_FOUND");
    if (req.status !== "pending") {
      throw new AppError(400, "This payment request was already reviewed.", "ALREADY_REVIEWED");
    }

    req.status = input.status;
    req.adminNotes = (input.adminNotes ?? "").slice(0, 500);
    req.reviewedAt = new Date().toISOString();

    const target = this.users.get(req.userId);
    if (target) {
      if (input.status === "approved") {
        const days = Math.max(
          1,
          Math.round(input.extendDays ?? this.getPremiumSettings().durationDays),
        );
        this.applyPremiumExtension(target, days);
        this.maybeCreditReferralReward(target, req.utrNumber);
        this.pushNotification(target.id, {
          type: "premium_approved",
          title: `${BRAND_NAME} Premium activated`,
          body: `Your ₹${req.amountInr} payment (UTR ${req.utrNumber}) was verified. Premium is active for ${days} days.`,
          targetUrl: "/premium",
          metadata: { requestId: req.id, expiresAt: target.premiumExpiresAt },
        });
      } else {
        if (!this.isUserPremiumActive(target)) {
          target.premiumStatus = "free";
        }
        this.pushNotification(target.id, {
          type: "system",
          title: "Payment verification unsuccessful",
          body:
            req.adminNotes ||
            `We could not verify UTR ${req.utrNumber}. Please double-check your payment reference or contact support.`,
          targetUrl: "/premium",
          metadata: { requestId: req.id },
        });
      }
      this.recordAuditLog(admin, `premium_payment_${input.status}`, "premium_payment", req.id, {
        userId: req.userId,
        amountInr: req.amountInr,
        utrNumber: req.utrNumber,
      });
      return { request: req, targetUser: this.sanitizeUser(target) };
    }

    return { request: req, targetUser: null };
  }

  /**
   * Staging-only, no-payment Premium entitlement for allowlisted QA accounts.
   * This never debits a wallet or creates a payment/revenue record.
   */
  adminManageStagingTestPremium(
    admin: StoredUser,
    targetUserId: string,
    input: { action: "activate" | "extend" | "revoke"; days?: number },
  ): UserProfile {
    this.requireAdmin(admin);
    const target = this.users.get(targetUserId);
    if (!target) throw new AppError(404, "User not found.", "USER_NOT_FOUND");
    if (target.isGuest) {
      throw new AppError(
        400,
        "Guest sessions must create an account before receiving Premium.",
        "ACCOUNT_REQUIRED",
      );
    }

    if (target.isBanned || target.accountStatus !== "active") {
      throw new AppError(
        403,
        "Premium test access is unavailable for restricted accounts.",
        "ACCOUNT_RESTRICTED",
      );
    }
    const days = input.days === undefined ? 30 : Number(input.days);
    if (!Number.isSafeInteger(days) || days < 1 || days > 90) {
      throw new AppError(
        400,
        "Staging Premium test access must be between 1 and 90 days.",
        "INVALID_DURATION",
      );
    }
    if (input.action === "revoke") {
      target.premiumStatus = "revoked";
      target.premiumExpiresAt = new Date().toISOString();
      target.isPremium = false;
      target.premiumAutoRenew = false;
      target.chatTheme = "default";
      target.profileTheme = "default";
      this.pushNotification(target.id, {
        type: "premium_expiring",
        title: "Premium test access updated",
        body: "Your staging Premium test access was revoked by an administrator.",
        targetUrl: "/profile",
      });
    } else {
      const nowMs = Date.now();
      const existingExpiry =
        target.premiumStatus === "active" && target.premiumExpiresAt
          ? Date.parse(target.premiumExpiresAt)
          : 0;
      const baseMs =
        Number.isFinite(existingExpiry) && existingExpiry > nowMs ? existingExpiry : nowMs;
      target.premiumActivatedAt =
        target.premiumStatus === "active" && target.premiumActivatedAt
          ? target.premiumActivatedAt
          : new Date(nowMs).toISOString();
      target.premiumStatus = "active";
      target.premiumPlanName = `${BRAND_NAME} Premium (Staging Test)`;
      target.premiumExpiresAt = new Date(baseMs + days * 24 * 60 * 60 * 1000).toISOString();
      target.premiumAutoRenew = false;
      target.isPremium = !target.isBanned && target.accountStatus === "active";
      this.pushNotification(target.id, {
        type: "premium_approved",
        title: "Premium test access activated",
        body: `Staging Premium test access is active through ${new Date(target.premiumExpiresAt).toLocaleDateString()}.`,
        targetUrl: "/profile",
      });
    }

    this.recordAuditLog(admin, `staging_test_premium_${input.action}`, "user", target.id, {
      days,
      noPayment: true,
      stagingOnly: true,
    });
    return this.sanitizeUser(target, true);
  }

  adminManageUserPremium(
    admin: StoredUser,
    targetUserId: string,
    input: { action: "activate" | "extend" | "revoke"; days?: number },
  ): UserProfile {
    this.requireAdmin(admin);
    const target = this.users.get(targetUserId);
    if (!target) throw new AppError(404, "User not found.", "USER_NOT_FOUND");
    if (target.isGuest) {
      throw new AppError(
        400,
        "Guest sessions must create an account before receiving Premium.",
        "ACCOUNT_REQUIRED",
      );
    }

    const days = Math.max(
      1,
      Math.min(365, Math.round(input.days ?? this.getPremiumSettings().durationDays)),
    );

    if (input.action === "revoke") {
      target.premiumStatus = "revoked";
      target.premiumExpiresAt = new Date().toISOString();
      target.isPremium = false;
      target.chatTheme = "default";
      target.profileTheme = "default";
      this.pushNotification(target.id, {
        type: "premium_expiring",
        title: "Premium membership updated",
        body: `Your ${BRAND_NAME} Premium membership was revoked by an administrator.`,
        targetUrl: "/premium",
      });
    } else {
      this.applyPremiumExtension(target, days);
      this.pushNotification(target.id, {
        type: "premium_approved",
        title:
          input.action === "extend"
            ? "Premium membership extended"
            : `${BRAND_NAME} Premium activated`,
        body: `Your Premium membership is active through ${new Date(target.premiumExpiresAt!).toLocaleDateString()}.`,
        targetUrl: "/premium",
      });
    }

    this.recordAuditLog(admin, `admin_premium_${input.action}`, "user", target.id, { days });
    return this.sanitizeUser(target, true);
  }

  replyPremiumSupportTicket(
    admin: StoredUser,
    ticketId: string,
    input: { status: "open" | "in_progress" | "resolved"; adminReply?: string },
  ): PremiumSupportTicket {
    this.requireSupport(admin);
    const ticket = this.premiumSupportTickets.get(ticketId);
    if (!ticket) throw new AppError(404, "Support ticket not found.", "NOT_FOUND");

    ticket.status = input.status;
    if (input.adminReply !== undefined) {
      ticket.adminReply = input.adminReply.slice(0, 1000);
    }
    ticket.updatedAt = new Date().toISOString();

    if (ticket.adminReply) {
      this.pushNotification(ticket.userId, {
        type: "system",
        title: "Support ticket updated",
        body: `Reply to "${ticket.subject}": ${ticket.adminReply}`,
        targetUrl: "/premium",
        metadata: { ticketId: ticket.id },
      });
    }

    this.recordAuditLog(admin, "reply_support_ticket", "support_ticket", ticket.id, {
      status: ticket.status,
    });
    return ticket;
  }

  // ==================== RANDOM TEXT CHAT QUEUE (AGE-SAFE + PREMIUM 18+ PREFS) ====================

  /**
   * The text-chat engine is implemented for isolated development/test use only.
   * Public API routes remain hard-disabled until the independent age provider
   * and external safety/privacy approvals are integrated. Production is
   * deliberately fail-closed even if a caller bypasses the API router.
   */
  private consumeRandomChatRateLimit(
    userId: string,
    action: string,
    limit: number,
    windowMs: number,
  ): void {
    const now = Date.now();
    const userLimits = this.randomChatRateLimits.get(userId) ?? new Map<string, number[]>();
    const timestamps = (userLimits.get(action) ?? []).filter(
      (timestamp) => now - timestamp < windowMs,
    );
    if (timestamps.length >= limit) {
      throw new AppError(
        429,
        "Too many Random Chat actions. Please slow down and try again.",
        "RATE_LIMITED",
      );
    }
    timestamps.push(now);
    userLimits.set(action, timestamps);
    this.randomChatRateLimits.set(userId, userLimits);
  }

  private assertRandomChatEligible(user: StoredUser): void {
    if (process.env["NODE_ENV"] === "production") {
      throw new AppError(
        410,
        "Random stranger chat is unavailable while the safety launch gate is active.",
        "SAFE_MODE_DISABLED",
      );
    }

    this.syncAccountSuspension(user);
    this.assertAccountActive(user);
    const verifiedAt = user.ageVerifiedAt ? Date.parse(user.ageVerifiedAt) : Number.NaN;
    if (
      user.ageGroup !== "adult" ||
      !user.ageVerified ||
      user.ageVerificationSource !== "independent_provider" ||
      !Number.isFinite(verifiedAt) ||
      verifiedAt > Date.now()
    ) {
      throw new AppError(
        403,
        "Random Chat requires current independent age assurance for an adult account.",
        "AGE_VERIFICATION_REQUIRED",
      );
    }
    if (user.chatRestricted) {
      throw new AppError(403, "Your chat access is restricted by moderation.", "CHAT_RESTRICTED");
    }
  }

  private findActiveRandomChatForUser(userId: string): StoredRandomChatSession | undefined {
    for (const session of this.randomChatSessions.values()) {
      if (
        session.status === "connected" &&
        (session.userAId === userId || session.userBId === userId)
      ) {
        return session;
      }
    }
    return undefined;
  }

  private findActiveRandomChatBetween(
    firstUserId: string,
    secondUserId: string,
  ): StoredRandomChatSession | undefined {
    const session = this.findActiveRandomChatForUser(firstUserId);
    if (
      session &&
      ((session.userAId === firstUserId && session.userBId === secondUserId) ||
        (session.userAId === secondUserId && session.userBId === firstUserId))
    ) {
      return session;
    }
    return undefined;
  }

  private getRecentRandomChatSkips(userId: string): Map<string, number> {
    const now = Date.now();
    const exclusions = this.randomChatSkipExclusions.get(userId) ?? new Map<string, number>();
    for (const [peerId, expiresAt] of exclusions) {
      if (expiresAt <= now) exclusions.delete(peerId);
    }
    if (exclusions.size === 0) {
      this.randomChatSkipExclusions.delete(userId);
    } else {
      this.randomChatSkipExclusions.set(userId, exclusions);
    }
    return new Map(exclusions);
  }

  private excludeRecentRandomChatPair(firstUserId: string, secondUserId: string): void {
    const expiresAt = Date.now() + 10 * 60 * 1000;
    const pairs: Array<[string, string]> = [
      [firstUserId, secondUserId],
      [secondUserId, firstUserId],
    ];
    for (const [userId, peerId] of pairs) {
      const exclusions = this.randomChatSkipExclusions.get(userId) ?? new Map<string, number>();
      exclusions.set(peerId, expiresAt);
      this.randomChatSkipExclusions.set(userId, exclusions);
    }
  }

  private toPublicRandomChat(
    viewer: StoredUser,
    session: StoredRandomChatSession,
  ): RandomChatSession {
    const peerId = session.userAId === viewer.id ? session.userBId : session.userAId;
    const peerUser = this.users.get(peerId);
    const { userALastSeenAt: _a, userBLastSeenAt: _b, ...base } = session;
    return {
      ...base,
      messages: [...base.messages],
      ...(peerUser
        ? {
            peer: {
              ...this.toSummary(viewer, peerUser),
              bio: "",
            },
          }
        : {}),
    };
  }

  private touchRandomChatSession(session: StoredRandomChatSession, userId: string): void {
    const now = Date.now();
    if (session.userAId === userId) session.userALastSeenAt = now;
    if (session.userBId === userId) session.userBLastSeenAt = now;
  }

  private canMatchRandomChatEntries(first: QueueEntry, second: QueueEntry): boolean {
    if (first.userId === second.userId) return false;
    const now = Date.now();
    if (
      (first.recentSkippedIds.get(second.userId) ?? 0) > now ||
      (second.recentSkippedIds.get(first.userId) ?? 0) > now
    ) {
      return false;
    }

    const firstUser = this.users.get(first.userId);
    const secondUser = this.users.get(second.userId);
    if (!firstUser || !secondUser) return false;
    if (
      this.findActiveRandomChatForUser(first.userId) ||
      this.findActiveRandomChatForUser(second.userId) ||
      this.areBlocked(first.userId, second.userId)
    ) {
      return false;
    }

    try {
      this.assertRandomChatEligible(firstUser);
      this.assertRandomChatEligible(secondUser);
    } catch {
      return false;
    }

    const firstPremium = this.isUserPremiumActive(firstUser);
    const secondPremium = this.isUserPremiumActive(secondUser);
    return (
      this.matchesDirectionalPreference(
        firstUser,
        !firstPremium || (first.searchAttempts ?? 0) >= 2 ? "any" : first.preferredGender,
        firstPremium ? first.preferredAgeRange : "any",
        secondUser,
      ) &&
      this.matchesDirectionalPreference(
        secondUser,
        !secondPremium || (second.searchAttempts ?? 0) >= 2 ? "any" : second.preferredGender,
        secondPremium ? second.preferredAgeRange : "any",
        firstUser,
      )
    );
  }

  private randomChatCandidatePreferenceRank(searcher: QueueEntry, candidate: QueueEntry): number {
    const searcherUser = this.users.get(searcher.userId);
    const candidateUser = this.users.get(candidate.userId);
    if (!searcherUser || !candidateUser) return 3;

    const searcherPremium = this.isUserPremiumActive(searcherUser);
    const candidatePremium = this.isUserPremiumActive(candidateUser);
    const searcherPreferenceRank =
      searcherPremium &&
      (searcher.searchAttempts ?? 0) >= 2 &&
      searcher.preferredGender !== "any" &&
      candidateUser.gender === searcher.preferredGender
        ? 0
        : 1;
    const candidatePreferenceRank =
      candidatePremium &&
      candidate.preferredGender !== "any" &&
      searcherUser.gender === candidate.preferredGender
        ? 0
        : 1;

    return searcherPreferenceRank * 2 + candidatePreferenceRank;
  }

  private createRandomChatMatch(
    first: QueueEntry,
    second: QueueEntry,
  ): StoredRandomChatSession | null {
    const firstUser = this.users.get(first.userId);
    const secondUser = this.users.get(second.userId);
    if (!firstUser || !secondUser || !this.canMatchRandomChatEntries(first, second)) {
      return null;
    }

    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const session: StoredRandomChatSession = {
      id: crypto.randomUUID(),
      userAId: first.userId,
      userBId: second.userId,
      status: "connected",
      startedAt: nowIso,
      endedAt: null,
      endReason: null,
      messages: [],
      userALastSeenAt: now,
      userBLastSeenAt: now,
    };

    this.randomChatQueue = this.randomChatQueue.filter(
      (entry) => entry.userId !== first.userId && entry.userId !== second.userId,
    );
    this.randomChatSessions.set(session.id, session);
    this.emit(first.userId, {
      type: "random-chat:matched",
      session: this.toPublicRandomChat(firstUser, session),
    });
    this.emit(second.userId, {
      type: "random-chat:matched",
      session: this.toPublicRandomChat(secondUser, session),
    });
    return session;
  }

  getActiveRandomChat(user: StoredUser): RandomChatSession | null {
    this.assertRandomChatEligible(user);
    const session = this.findActiveRandomChatForUser(user.id);
    if (!session) return null;

    const peerId = session.userAId === user.id ? session.userBId : session.userAId;
    if (this.areBlocked(user.id, peerId)) {
      this.endRandomChatSession(user, session.id, "user_blocked");
      return null;
    }
    this.touchRandomChatSession(session, user.id);
    return this.toPublicRandomChat(user, session);
  }

  joinRandomChatQueue(
    user: StoredUser,
    excludePeerId?: string,
    prefs?: {
      preferredGender?: PreferredMatchGender | string;
      preferredAgeRange?: PreferredAdultAgeRange | string;
    },
  ): { status: "searching" | "matched"; session: RandomChatSession | null } {
    this.assertRandomChatEligible(user);
    // A Skip/Next action re-enters the queue internally; allow the full free
    // skip allowance plus ordinary queue retries while retaining anti-abuse limits.
    this.consumeRandomChatRateLimit(user.id, "join", 15, 60_000);
    this.cleanupStaleRandomChat();

    const active = this.findActiveRandomChatForUser(user.id);
    if (active) {
      this.touchRandomChatSession(active, user.id);
      return { status: "matched", session: this.toPublicRandomChat(user, active) };
    }

    const advancedMatchingEnabled =
      this.isUserPremiumActive(user) && this.paymentBankSettings.premiumFeatures.advancedMatching;
    const filters = this.resolveMatchFilters(user, {
      preferredGender: advancedMatchingEnabled
        ? (prefs?.preferredGender ?? user.preferredMatchGender)
        : "any",
      preferredAgeRange: advancedMatchingEnabled
        ? (prefs?.preferredAgeRange ?? user.preferredMatchAgeRange)
        : "any",
    });
    const now = Date.now();
    const existing = this.randomChatQueue.find((entry) => entry.userId === user.id);
    const recentSkippedIds = existing?.recentSkippedIds ?? this.getRecentRandomChatSkips(user.id);
    for (const [peerId, expiresAt] of recentSkippedIds) {
      if (expiresAt <= now) recentSkippedIds.delete(peerId);
    }
    if (excludePeerId && excludePeerId !== user.id) {
      recentSkippedIds.set(excludePeerId, now + 10 * 60 * 1000);
      this.excludeRecentRandomChatPair(user.id, excludePeerId);
    }

    const queueEntry: QueueEntry = existing
      ? Object.assign(existing, {
          lastSeenAt: now,
          preferredGender: filters.preferredGender,
          preferredAgeRange: filters.preferredAgeRange,
          recentSkippedIds,
        })
      : {
          userId: user.id,
          joinedAt: now,
          lastSeenAt: now,
          preferredGender: filters.preferredGender,
          preferredAgeRange: filters.preferredAgeRange,
          recentSkippedIds,
          searchAttempts: 0,
        };

    if (!existing) this.randomChatQueue.push(queueEntry);
    this.randomChatQueue.sort((a, b) => a.joinedAt - b.joinedAt);

    const candidateEntries = this.randomChatQueue
      .filter((entry) => entry.userId !== user.id)
      .sort(
        (a, b) =>
          this.randomChatCandidatePreferenceRank(queueEntry, a) -
            this.randomChatCandidatePreferenceRank(queueEntry, b) || a.joinedAt - b.joinedAt,
      );
    for (const candidateEntry of candidateEntries) {
      if (!this.canMatchRandomChatEntries(queueEntry, candidateEntry)) continue;
      const session = this.createRandomChatMatch(candidateEntry, queueEntry);
      if (session) {
        return { status: "matched", session: this.toPublicRandomChat(user, session) };
      }
    }
    return { status: "searching", session: null };
  }

  leaveRandomChatQueue(user: StoredUser): void {
    this.randomChatQueue = this.randomChatQueue.filter((entry) => entry.userId !== user.id);
  }

  heartbeatRandomChatQueue(user: StoredUser): {
    waiting: boolean;
    queueCount: number;
    session: RandomChatSession | null;
  } {
    this.assertRandomChatEligible(user);
    this.consumeRandomChatRateLimit(user.id, "heartbeat", 60, 60_000);
    this.cleanupStaleRandomChat();
    const now = Date.now();
    const active = this.findActiveRandomChatForUser(user.id);
    if (active) {
      const peerId = active.userAId === user.id ? active.userBId : active.userAId;
      if (this.areBlocked(user.id, peerId)) {
        this.endRandomChatSession(user, active.id, "user_blocked");
        return { waiting: false, queueCount: this.randomChatQueue.length, session: null };
      }
      this.touchRandomChatSession(active, user.id);
      return {
        waiting: false,
        queueCount: this.randomChatQueue.length,
        session: this.toPublicRandomChat(user, active),
      };
    }

    const entry = this.randomChatQueue.find((queued) => queued.userId === user.id);
    if (entry) {
      entry.lastSeenAt = now;
      entry.searchAttempts = Math.min(10_000, (entry.searchAttempts ?? 0) + 1);
      const candidates = this.randomChatQueue
        .filter((queued) => queued.userId !== user.id)
        .sort(
          (a, b) =>
            this.randomChatCandidatePreferenceRank(entry, a) -
              this.randomChatCandidatePreferenceRank(entry, b) || a.joinedAt - b.joinedAt,
        );
      for (const candidate of candidates) {
        if (!this.canMatchRandomChatEntries(candidate, entry)) continue;
        const matched = this.createRandomChatMatch(candidate, entry);
        if (matched) {
          return {
            waiting: false,
            queueCount: this.randomChatQueue.length,
            session: this.toPublicRandomChat(user, matched),
          };
        }
      }
    }
    return {
      waiting: Boolean(entry),
      queueCount: this.randomChatQueue.length,
      session: null,
    };
  }

  sendRandomChatMessage(user: StoredUser, sessionId: string, body: string): RandomChatMessage {
    this.assertRandomChatEligible(user);
    const session = this.randomChatSessions.get(sessionId);
    if (!session || session.status !== "connected") {
      throw new AppError(404, "Random Chat session was not found.", "SESSION_NOT_FOUND");
    }
    if (session.userAId !== user.id && session.userBId !== user.id) {
      throw new AppError(403, "You are not a participant in this chat.", "SESSION_FORBIDDEN");
    }

    const peerId = session.userAId === user.id ? session.userBId : session.userAId;
    const peer = this.users.get(peerId);
    if (!peer) {
      this.endRandomChatSession(user, sessionId, "peer_unavailable");
      throw new AppError(404, "The other participant is no longer available.", "PEER_UNAVAILABLE");
    }
    try {
      this.assertRandomChatEligible(peer);
    } catch {
      this.endRandomChatSession(user, sessionId, "access_revoked");
      throw new AppError(403, "This chat is no longer available.", "PEER_UNAVAILABLE");
    }
    if (this.areBlocked(user.id, peerId)) {
      this.endRandomChatSession(user, sessionId, "user_blocked");
      throw new AppError(403, "Messaging is unavailable with this user.", "USER_BLOCKED");
    }

    if (typeof body !== "string") {
      throw new AppError(400, "Message must be text.", "INVALID_MESSAGE");
    }
    const clean = body.trim();
    if (!clean || clean.length > 2000) {
      throw new AppError(400, "Message must be 1–2000 characters.", "INVALID_MESSAGE");
    }

    this.consumeRandomChatRateLimit(user.id, "message", 20, 10_000);
    const message: RandomChatMessage = {
      id: crypto.randomUUID(),
      sessionId,
      senderId: user.id,
      body: clean,
      createdAt: new Date().toISOString(),
    };
    session.messages.push(message);
    if (session.messages.length > 200) session.messages.splice(0, session.messages.length - 200);
    this.touchRandomChatSession(session, user.id);
    this.emit(user.id, { type: "random-chat:message", message });
    this.emit(peerId, { type: "random-chat:message", message });
    return message;
  }

  endRandomChatSession(user: StoredUser, sessionId: string, reason = "ended"): void {
    const session = this.randomChatSessions.get(sessionId);
    if (!session) {
      throw new AppError(404, "Random Chat session was not found.", "SESSION_NOT_FOUND");
    }
    if (session.userAId !== user.id && session.userBId !== user.id) {
      throw new AppError(403, "You are not a participant in this chat.", "SESSION_FORBIDDEN");
    }
    if (session.status === "ended") return;

    const allowedReasons = new Set([
      "ended",
      "disconnected",
      "skipped",
      "user_blocked",
      "moderation_restricted",
      "abandoned",
      "access_revoked",
      "peer_unavailable",
    ]);
    session.status = "ended";
    session.endedAt = new Date().toISOString();
    session.endReason = allowedReasons.has(reason) ? reason : "ended";
    this.randomChatQueue = this.randomChatQueue.filter(
      (entry) => entry.userId !== session.userAId && entry.userId !== session.userBId,
    );
    this.emit(session.userAId, {
      type: "random-chat:ended",
      sessionId,
      reason: session.endReason,
    });
    this.emit(session.userBId, {
      type: "random-chat:ended",
      sessionId,
      reason: session.endReason,
    });
  }

  private pickSkipTransitionMessage(): { skipMessage: string | null; skipDurationMs: number } {
    const cfg = this.chatExperienceSettings;
    if (!cfg.skipMessagesEnabled || cfg.skipMessages.length === 0) {
      return { skipMessage: null, skipDurationMs: cfg.skipDurationMs };
    }
    if (cfg.skipMessagesRotation === "fixed") {
      return { skipMessage: cfg.skipMessages[0] ?? null, skipDurationMs: cfg.skipDurationMs };
    }
    const idx = Math.floor(Math.random() * cfg.skipMessages.length);
    return {
      skipMessage: cfg.skipMessages[idx] ?? cfg.skipMessages[0] ?? null,
      skipDurationMs: cfg.skipDurationMs,
    };
  }

  nextRandomChat(
    user: StoredUser,
    sessionId?: string,
    prefs?: {
      preferredGender?: PreferredMatchGender | string;
      preferredAgeRange?: PreferredAdultAgeRange | string;
      countSkip?: boolean;
    },
  ): RandomChatSkipResult {
    this.assertRandomChatEligible(user);
    this.consumeRandomChatRateLimit(user.id, "skip", 10, 60_000);
    this.cleanupStaleRandomChat();

    const premium = this.isUserPremiumActive(user);
    const now = Date.now();
    const recentSkips = (this.randomChatSkipHistory.get(user.id) ?? []).filter(
      (timestamp) => now - timestamp < 24 * 60 * 60 * 1000,
    );
    if (!premium && recentSkips.length >= 10) {
      this.randomChatSkipHistory.set(user.id, recentSkips);
      throw new AppError(
        429,
        "Your free skip allowance has been reached for the last 24 hours. Premium includes unlimited skips.",
        "FREE_SKIP_LIMIT_REACHED",
      );
    }

    let excludedPeerId: string | undefined;
    const session = sessionId
      ? this.randomChatSessions.get(sessionId)
      : this.findActiveRandomChatForUser(user.id);
    if (sessionId && !session) {
      throw new AppError(404, "Random Chat session was not found.", "SESSION_NOT_FOUND");
    }
    if (session) {
      if (session.userAId !== user.id && session.userBId !== user.id) {
        throw new AppError(403, "You are not a participant in this chat.", "SESSION_FORBIDDEN");
      }
      if (session.status === "connected") {
        excludedPeerId = session.userAId === user.id ? session.userBId : session.userAId;
        this.excludeRecentRandomChatPair(user.id, excludedPeerId);
        this.endRandomChatSession(user, session.id, "skipped");
        if (prefs?.countSkip !== false) {
          user.chatSkipCount = Math.min(100_000, user.chatSkipCount + 1);
          recentSkips.push(now);
          this.randomChatSkipHistory.set(user.id, recentSkips);
        }
      }
    }

    this.leaveRandomChatQueue(user);
    const result = this.joinRandomChatQueue(user, excludedPeerId, prefs);
    const transition = this.pickSkipTransitionMessage();
    return {
      ...result,
      chatSkipCount: user.chatSkipCount,
      showPremiumPromo: !premium && user.chatSkipCount > 0 && user.chatSkipCount % 10 === 0,
      ...transition,
    };
  }

  cleanupStaleRandomChat() {
    const now = Date.now();
    this.randomChatQueue = this.randomChatQueue.filter((entry) => {
      if (now - entry.lastSeenAt >= 35_000) return false;
      const user = this.users.get(entry.userId);
      if (!user) return false;
      try {
        this.assertRandomChatEligible(user);
        return true;
      } catch {
        return false;
      }
    });

    for (const session of this.randomChatSessions.values()) {
      if (session.status === "connected") {
        if (now - session.userALastSeenAt > 90_000 || now - session.userBLastSeenAt > 90_000) {
          session.status = "ended";
          session.endedAt = new Date(now).toISOString();
          session.endReason = "abandoned";
          this.emit(session.userAId, {
            type: "random-chat:ended",
            sessionId: session.id,
            reason: "abandoned",
          });
          this.emit(session.userBId, {
            type: "random-chat:ended",
            sessionId: session.id,
            reason: "abandoned",
          });
        }
      } else if (session.endedAt && now - Date.parse(session.endedAt) > 60 * 60 * 1000) {
        this.randomChatSessions.delete(session.id);
      }
    }

    for (const [userId, exclusions] of this.randomChatSkipExclusions) {
      for (const [peerId, expiresAt] of exclusions) {
        if (expiresAt <= now) exclusions.delete(peerId);
      }
      if (exclusions.size === 0) this.randomChatSkipExclusions.delete(userId);
    }
  }

  // ==================== SERVER-SIDE ATOMIC WALLET & PAYMENT ORDERS ====================

  private ensureWallet(userId: string): StoredWallet {
    let w = this.wallets.get(userId);
    if (!w) {
      w = {
        userId,
        balanceInr: 0,
        totalCreditedInr: 0,
        totalDebitedInr: 0,
        updatedAt: new Date().toISOString(),
      };
      this.wallets.set(userId, w);
    }
    return w;
  }

  private roundInr(value: number): number {
    return Math.round(value * 100) / 100;
  }

  private applyWalletLedger(input: {
    userId: string;
    kind: WalletTransactionKind;
    purpose: WalletTransactionPurpose;
    amountInr: number;
    description: string;
    referenceId?: string;
    idempotencyKey?: string;
    utrNumber?: string | null;
    reviewedBy?: string | null;
  }): { tx: WalletTransaction; balanceInr: number; deduplicated: boolean } {
    const amount = this.roundInr(input.amountInr);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new AppError(400, "Transaction amount must be positive.", "INVALID_AMOUNT");
    }

    if (input.idempotencyKey) {
      if (this.usedIdempotencyKeys.has(input.idempotencyKey)) {
        const existing = this.walletTransactions.find(
          (t) => t.userId === input.userId && t.referenceId === `IDEM-${input.idempotencyKey}`,
        );
        const w = this.ensureWallet(input.userId);
        if (existing) {
          return { tx: existing, balanceInr: w.balanceInr, deduplicated: true };
        }
      }
    }

    const wallet = this.ensureWallet(input.userId);
    if (input.kind === "debit") {
      if (wallet.balanceInr < amount) {
        throw new AppError(
          400,
          `Insufficient wallet balance. Available: ₹${wallet.balanceInr.toFixed(2)}, required: ₹${amount.toFixed(2)}.`,
          "INSUFFICIENT_BALANCE",
        );
      }
      wallet.balanceInr = this.roundInr(wallet.balanceInr - amount);
      wallet.totalDebitedInr = this.roundInr(wallet.totalDebitedInr + amount);
    } else {
      wallet.balanceInr = this.roundInr(wallet.balanceInr + amount);
      wallet.totalCreditedInr = this.roundInr(wallet.totalCreditedInr + amount);
    }
    wallet.updatedAt = new Date().toISOString();

    const user = this.users.get(input.userId);
    if (user) {
      user.walletBalanceInr = wallet.balanceInr;
    }

    const nowIso = new Date().toISOString();
    const referenceId =
      input.referenceId ??
      (input.idempotencyKey
        ? `IDEM-${input.idempotencyKey}`
        : `GLW-${crypto.randomBytes(5).toString("hex").toUpperCase()}`);

    const tx: WalletTransaction = {
      id: crypto.randomUUID(),
      userId: input.userId,
      username: user?.username ?? "Member",
      kind: input.kind,
      purpose: input.purpose,
      amountInr: amount,
      status: "succeeded",
      referenceId,
      utrNumber: input.utrNumber ?? null,
      description: input.description,
      createdAt: nowIso,
      reviewedAt: input.reviewedBy ? nowIso : null,
    };

    if (input.idempotencyKey) {
      this.usedIdempotencyKeys.add(input.idempotencyKey);
    }
    this.walletTransactions.unshift(tx);
    this.emit(input.userId, {
      type: "wallet:update",
      userId: input.userId,
      balanceInr: wallet.balanceInr,
    });

    if (input.purpose !== "referral_reward") {
      this.pushNotification(input.userId, {
        type: input.kind === "debit" ? "wallet_debit" : "wallet_credit",
        title:
          input.kind === "debit"
            ? `Wallet debited ₹${amount}`
            : input.kind === "refund"
              ? `Wallet refunded ₹${amount}`
              : `Wallet credited ₹${amount}`,
        body: input.description,
        targetUrl: "/wallet",
        metadata: { transactionId: tx.id, referenceId: tx.referenceId, amountInr: amount },
      });
    }

    return { tx, balanceInr: wallet.balanceInr, deduplicated: false };
  }

  getWalletOverview(user: StoredUser): WalletOverview {
    this.requireRegisteredUser(user);
    const wallet = this.ensureWallet(user.id);
    const transactions = this.walletTransactions
      .filter((t) => t.userId === user.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const pendingOrders = Array.from(this.paymentOrders.values())
      .filter((o) => o.userId === user.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    let totalAddedInr = 0;
    let totalSpentInr = 0;
    let totalReferralRewardsInr = 0;
    for (const tx of transactions) {
      if (tx.status === "succeeded") {
        if (
          tx.purpose === "topup_gateway" ||
          tx.purpose === "topup_upi" ||
          (tx.purpose === "admin_adjustment" && tx.kind === "credit")
        ) {
          totalAddedInr += tx.amountInr;
        } else if (tx.kind === "debit") {
          totalSpentInr += tx.amountInr;
        } else if (tx.purpose === "referral_reward") {
          totalReferralRewardsInr += tx.amountInr;
        }
      }
    }

    const paymentMode: "test" | "live" =
      process.env["PAYMENT_GATEWAY_MODE"]?.trim().toLowerCase() === "live" &&
      Boolean(process.env["PAYMENT_GATEWAY_KEY_SECRET"]?.trim())
        ? "live"
        : "test";

    return {
      userId: user.id,
      balanceInr: wallet.balanceInr,
      totalCreditedInr: wallet.totalCreditedInr,
      totalDebitedInr: wallet.totalDebitedInr,
      totalAddedInr: this.roundInr(totalAddedInr),
      totalSpentInr: this.roundInr(totalSpentInr),
      totalReferralRewardsInr: this.roundInr(totalReferralRewardsInr),
      minTopupInr: this.paymentBankSettings.minTopupInr,
      quickTopupAmounts: [...this.paymentBankSettings.quickTopupAmounts],
      paymentMode,
      upiId: this.paymentBankSettings.upiId || this.premiumSettings.upiId,
      upiLink: this.paymentBankSettings.upiLink,
      payeeName: this.paymentBankSettings.payeeName || this.premiumSettings.payeeName,
      qrImageUrl: this.paymentBankSettings.qrImageUrl ?? this.premiumSettings.qrImageUrl,
      upiInstructions: this.paymentBankSettings.upiInstructions,
      upiEnabled: this.paymentBankSettings.upiEnabled,
      gatewayEnabled: this.paymentBankSettings.gatewayEnabled,
      bankTransferEnabled: this.paymentBankSettings.bankTransferEnabled,
      bankDetails: this.paymentBankSettings.bankTransferEnabled
        ? {
            accountHolderName: this.paymentBankSettings.bankAccountHolderName,
            bankName: this.paymentBankSettings.bankName,
            maskedAccountNumber: this.paymentBankSettings.maskedBankAccountNumber,
            ifscCode: this.paymentBankSettings.bankIfscCode,
            accountType: this.paymentBankSettings.bankAccountType,
            branchName: this.paymentBankSettings.bankBranchName,
            instructions: this.paymentBankSettings.bankInstructions,
          }
        : null,
      refundPolicyText: this.paymentBankSettings.refundPolicyText,
      transactions,
      pendingOrders,
    };
  }

  private validateTopupAmount(rawAmount: unknown): number {
    const num = Number(rawAmount);
    const min = Math.max(100, this.paymentBankSettings.minTopupInr || 100);
    if (!Number.isFinite(num) || num < min || num > 50000) {
      throw new AppError(
        400,
        `Minimum wallet top-up is ₹${min} (maximum ₹50,000 per transaction).`,
        "INVALID_TOPUP_AMOUNT",
      );
    }
    return this.roundInr(num);
  }

  createWalletTopupOrder(
    user: StoredUser,
    input: { amountInr: number },
  ): { order: PaymentOrder; mode: "test" | "live" } {
    this.requireRegisteredUser(user);
    const amountInr = this.validateTopupAmount(input.amountInr);
    const nowIso = new Date().toISOString();
    const order: PaymentOrder = {
      id: crypto.randomUUID(),
      userId: user.id,
      provider: "test_gateway",
      purpose: "wallet_topup",
      amountInr,
      currency: "INR",
      status: "created",
      providerOrderId: `order_${crypto.randomBytes(6).toString("hex")}`,
      providerPaymentId: null,
      utrNumber: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.paymentOrders.set(order.id, order);
    const mode: "test" | "live" =
      process.env["PAYMENT_GATEWAY_MODE"]?.trim().toLowerCase() === "live" &&
      Boolean(process.env["PAYMENT_GATEWAY_KEY_SECRET"]?.trim())
        ? "live"
        : "test";
    return { order, mode };
  }

  confirmTestGatewayOrder(
    user: StoredUser,
    orderId: string,
  ): { order: PaymentOrder; balanceInr: number } {
    this.requireRegisteredUser(user);
    const mode = process.env["PAYMENT_GATEWAY_MODE"]?.trim().toLowerCase();
    if (mode === "live") {
      throw new AppError(
        403,
        "Direct test confirmation is disabled in live gateway mode. Payment must settle via verified webhook.",
        "TEST_MODE_DISABLED",
      );
    }
    const order = this.paymentOrders.get(orderId);
    if (!order || order.userId !== user.id) {
      throw new AppError(404, "Payment order not found.", "ORDER_NOT_FOUND");
    }
    if (order.status === "paid") {
      return { order, balanceInr: this.ensureWallet(user.id).balanceInr };
    }

    const eventId = `test_evt_${order.providerOrderId}`;
    const paymentId = `pay_test_${crypto.randomBytes(5).toString("hex")}`;
    const res = this.processVerifiedGatewayPayment({
      eventId,
      providerOrderId: order.providerOrderId,
      providerPaymentId: paymentId,
      amountInr: order.amountInr,
      status: "paid",
    });
    return { order: res.order, balanceInr: res.balanceInr };
  }

  verifyAndProcessWebhook(
    rawBody: string,
    signatureHeader: string | null,
  ): { ok: true; alreadyProcessed: boolean; orderId?: string } {
    const secret = process.env["PAYMENT_WEBHOOK_SECRET"]?.trim();
    if (!secret) {
      throw new AppError(
        503,
        "PAYMENT_WEBHOOK_SECRET is not configured on the server.",
        "WEBHOOK_UNCONFIGURED",
      );
    }
    if (!signatureHeader) {
      throw new AppError(401, "Missing webhook signature.", "INVALID_SIGNATURE");
    }
    const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
    const provided = signatureHeader.replace(/^sha256=/i, "").trim();
    if (!constantTimeMatch(expected, provided)) {
      throw new AppError(401, "Webhook signature verification failed.", "INVALID_SIGNATURE");
    }

    let payload: {
      eventId?: string;
      eventType?: string;
      providerOrderId?: string;
      providerPaymentId?: string;
      amountInr?: number;
    };
    try {
      payload = JSON.parse(rawBody);
    } catch {
      throw new AppError(400, "Invalid webhook JSON.", "INVALID_JSON");
    }

    const eventId = payload.eventId?.trim();
    const providerOrderId = payload.providerOrderId?.trim();
    if (!eventId || !providerOrderId) {
      throw new AppError(400, "eventId and providerOrderId are required.", "INVALID_WEBHOOK");
    }

    if (this.processedWebhookEvents.has(eventId)) {
      return { ok: true, alreadyProcessed: true };
    }

    const status = payload.eventType === "payment.failed" ? "failed" : "paid";
    const res = this.processVerifiedGatewayPayment({
      eventId,
      providerOrderId,
      providerPaymentId:
        payload.providerPaymentId?.trim() || `pay_${crypto.randomBytes(4).toString("hex")}`,
      amountInr: Number(payload.amountInr ?? 0),
      status,
    });
    return { ok: true, alreadyProcessed: false, orderId: res.order.id };
  }

  private processVerifiedGatewayPayment(input: {
    eventId: string;
    providerOrderId: string;
    providerPaymentId: string;
    amountInr: number;
    status: "paid" | "failed";
  }): { order: PaymentOrder; balanceInr: number } {
    if (this.processedWebhookEvents.has(input.eventId)) {
      const existingOrder = Array.from(this.paymentOrders.values()).find(
        (o) => o.providerOrderId === input.providerOrderId,
      );
      if (!existingOrder) throw new AppError(404, "Order not found.", "ORDER_NOT_FOUND");
      return {
        order: existingOrder,
        balanceInr: this.ensureWallet(existingOrder.userId).balanceInr,
      };
    }

    const order = Array.from(this.paymentOrders.values()).find(
      (o) => o.providerOrderId === input.providerOrderId,
    );
    if (!order) {
      throw new AppError(404, "Payment order not found.", "ORDER_NOT_FOUND");
    }

    this.processedWebhookEvents.add(input.eventId);

    if (input.status === "failed") {
      order.status = "failed";
      order.updatedAt = new Date().toISOString();
      return { order, balanceInr: this.ensureWallet(order.userId).balanceInr };
    }

    if (input.amountInr > 0 && Math.abs(input.amountInr - order.amountInr) > 0.01) {
      throw new AppError(
        400,
        "Webhook payment amount does not match order amount.",
        "AMOUNT_MISMATCH",
      );
    }

    if (order.status === "paid") {
      return { order, balanceInr: this.ensureWallet(order.userId).balanceInr };
    }

    order.status = "paid";
    order.providerPaymentId = input.providerPaymentId;
    order.updatedAt = new Date().toISOString();

    const ledgerRes = this.applyWalletLedger({
      userId: order.userId,
      kind: "credit",
      purpose: "topup_gateway",
      amountInr: order.amountInr,
      referenceId: input.providerPaymentId,
      idempotencyKey: `order_credit_${order.id}`,
      description: `Wallet top-up via Payment Gateway (${order.providerOrderId})`,
    });

    this.pushNotification(order.userId, {
      type: "system",
      title: "Wallet topped up",
      body: `₹${order.amountInr} was credited to your ${BRAND_NAME} Wallet (Ref: ${ledgerRes.tx.referenceId}).`,
    });

    return { order, balanceInr: ledgerRes.balanceInr };
  }

  submitWalletUpiTopup(
    user: StoredUser,
    input: { amountInr: number; utrNumber: string; paymentApp?: string },
  ): { transaction: WalletTransaction } {
    this.requireRegisteredUser(user);
    const amount = this.validateTopupAmount(input.amountInr);
    const cleanUtr = input.utrNumber.trim().toUpperCase().replace(/\s+/g, "");
    if (!/^[A-Z0-9]{10,24}$/.test(cleanUtr)) {
      throw new AppError(
        400,
        "Please enter a valid 12-digit UTR or 10–24 character UPI transaction reference.",
        "INVALID_UTR",
      );
    }

    for (const existing of this.walletTransactions) {
      if (existing.utrNumber === cleanUtr && existing.status !== "failed") {
        throw new AppError(409, "This UTR reference has already been submitted.", "DUPLICATE_UTR");
      }
    }
    for (const existing of this.premiumRequests.values()) {
      if (existing.utrNumber === cleanUtr && existing.status !== "rejected") {
        throw new AppError(409, "This UTR reference has already been submitted.", "DUPLICATE_UTR");
      }
    }

    const tx: WalletTransaction = {
      id: crypto.randomUUID(),
      userId: user.id,
      username: user.username,
      kind: "credit",
      purpose: "topup_upi",
      amountInr: amount,
      status: "pending",
      referenceId: `UPI-${cleanUtr}`,
      utrNumber: cleanUtr,
      description: `UPI top-up via ${input.paymentApp?.trim() || "UPI"} (pending admin verification)`,
      createdAt: new Date().toISOString(),
      reviewedAt: null,
    };
    this.walletTransactions.unshift(tx);

    this.pushNotification(user.id, {
      type: "system",
      title: "Wallet top-up submitted",
      body: `₹${amount} top-up (UTR ${cleanUtr}) is pending admin verification.`,
    });
    return { transaction: tx };
  }

  adminReviewWalletTopup(
    admin: StoredUser,
    txId: string,
    input: { status: "approved" | "rejected"; adminNotes?: string },
  ): { transaction: WalletTransaction; balanceInr: number } {
    this.requireAdmin(admin);
    const tx = this.walletTransactions.find((t) => t.id === txId);
    if (!tx) throw new AppError(404, "Wallet transaction not found.", "NOT_FOUND");
    if (tx.status !== "pending") {
      throw new AppError(400, "This transaction was already reviewed.", "ALREADY_REVIEWED");
    }

    const nowIso = new Date().toISOString();
    tx.reviewedAt = nowIso;

    if (input.status === "approved") {
      const wallet = this.ensureWallet(tx.userId);
      wallet.balanceInr = this.roundInr(wallet.balanceInr + tx.amountInr);
      wallet.totalCreditedInr = this.roundInr(wallet.totalCreditedInr + tx.amountInr);
      wallet.updatedAt = nowIso;
      const targetUser = this.users.get(tx.userId);
      if (targetUser) targetUser.walletBalanceInr = wallet.balanceInr;
      tx.status = "succeeded";
      tx.description = `${tx.description.replace(" (pending admin verification)", "")} — Approved`;

      this.emit(tx.userId, {
        type: "wallet:update",
        userId: tx.userId,
        balanceInr: wallet.balanceInr,
      });
      this.pushNotification(tx.userId, {
        type: "system",
        title: "Wallet top-up approved",
        body: `₹${tx.amountInr} (UTR ${tx.utrNumber ?? tx.referenceId}) was credited to your wallet.`,
      });
      this.recordAuditLog(admin, "wallet_topup_approved", "wallet_transaction", tx.id, {
        userId: tx.userId,
        amountInr: tx.amountInr,
        utrNumber: tx.utrNumber,
      });
      return { transaction: tx, balanceInr: wallet.balanceInr };
    }

    tx.status = "failed";
    tx.description = input.adminNotes?.trim()
      ? `${tx.description} — Rejected: ${input.adminNotes.trim().slice(0, 120)}`
      : `${tx.description} — Rejected`;

    this.pushNotification(tx.userId, {
      type: "system",
      title: "Wallet top-up rejected",
      body:
        input.adminNotes?.trim() || `UTR ${tx.utrNumber ?? tx.referenceId} could not be verified.`,
    });
    this.recordAuditLog(admin, "wallet_topup_rejected", "wallet_transaction", tx.id, {
      userId: tx.userId,
      amountInr: tx.amountInr,
    });
    return { transaction: tx, balanceInr: this.ensureWallet(tx.userId).balanceInr };
  }

  adminRefundWalletTransaction(
    admin: StoredUser,
    txId: string,
    reason = "Admin refund",
  ): { refundTransaction: WalletTransaction; balanceInr: number } {
    this.requireAdmin(admin);
    const original = this.walletTransactions.find((t) => t.id === txId);
    if (!original) throw new AppError(404, "Transaction not found.", "NOT_FOUND");
    if (original.kind !== "debit" || original.status !== "succeeded") {
      throw new AppError(
        400,
        "Only completed debit transactions can be refunded.",
        "INVALID_REFUND",
      );
    }

    original.status = "refunded";
    const res = this.applyWalletLedger({
      userId: original.userId,
      kind: "refund",
      purpose: "refund",
      amountInr: original.amountInr,
      referenceId: `REF-${original.referenceId}`,
      idempotencyKey: `refund_${original.id}`,
      description: `Refund for ${original.referenceId}: ${reason.trim().slice(0, 120)}`,
      reviewedBy: admin.id,
    });

    this.pushNotification(original.userId, {
      type: "system",
      title: "Wallet refund processed",
      body: `₹${original.amountInr} was refunded to your wallet (Ref: ${res.tx.referenceId}).`,
    });
    this.recordAuditLog(admin, "wallet_refund", "wallet_transaction", original.id, {
      userId: original.userId,
      amountInr: original.amountInr,
      reason,
    });

    return { refundTransaction: res.tx, balanceInr: res.balanceInr };
  }

  adminAdjustWallet(
    admin: StoredUser,
    targetUserId: string,
    input: { kind: "credit" | "debit"; amountInr: number; reason: string },
  ): { transaction: WalletTransaction; balanceInr: number } {
    this.requireAdmin(admin);
    const target = this.users.get(targetUserId);
    if (!target || target.isGuest) {
      throw new AppError(404, "Registered user not found.", "USER_NOT_FOUND");
    }
    const cleanReason = input.reason.trim().slice(0, 160) || "Admin balance adjustment";
    const res = this.applyWalletLedger({
      userId: targetUserId,
      kind: input.kind,
      purpose: "admin_adjustment",
      amountInr: input.amountInr,
      description: `Admin adjustment: ${cleanReason}`,
      reviewedBy: admin.id,
    });
    this.recordAuditLog(admin, `wallet_admin_${input.kind}`, "user", targetUserId, {
      amountInr: input.amountInr,
      reason: cleanReason,
    });
    return { transaction: res.tx, balanceInr: res.balanceInr };
  }

  payPremiumFromWallet(
    user: StoredUser,
    idempotencyKey?: string,
  ): { user: UserProfile; transaction: WalletTransaction } {
    this.requireRegisteredUser(user);
    const settings = this.getPremiumSettings();
    if (!settings.premiumEnabled) {
      throw new AppError(403, "Premium subscriptions are currently paused.", "PREMIUM_PAUSED");
    }
    const price = settings.priceInr;
    const ledgerRes = this.applyWalletLedger({
      userId: user.id,
      kind: "debit",
      purpose: "premium_purchase",
      amountInr: price,
      ...(idempotencyKey ? { idempotencyKey: `prem_${user.id}_${idempotencyKey}` } : {}),
      description: `${BRAND_NAME} Premium (${settings.durationDays} days)`,
    });

    if (!ledgerRes.deduplicated) {
      this.applyPremiumExtension(user, settings.durationDays);
      this.maybeCreditReferralReward(user, ledgerRes.tx.referenceId);
      this.pushNotification(user.id, {
        type: "premium_approved",
        title: `${BRAND_NAME} Premium activated`,
        body: `₹${price} paid from Wallet. Premium is active for ${settings.durationDays} days.`,
        targetUrl: "/premium",
      });
    }

    return { user: this.sanitizeUser(user), transaction: ledgerRes.tx };
  }

  // ==================== PREMIUM & USER-CREATED GROUPS ====================

  private seedOfficialGroups() {
    const nowIso = new Date().toISOString();
    for (const seed of OFFICIAL_PREMIUM_GROUP_SEEDS) {
      if (this.groups.has(seed.id)) continue;
      this.groups.set(seed.id, {
        id: seed.id,
        slug: seed.slug,
        name: seed.name,
        description: seed.description,
        category: seed.category,
        coverImageUrl: null,
        rules: [...seed.rules],
        isOfficial: true,
        visibility: "public",
        entryFeeInr: 15,
        creationFeeInr: 0,
        ownerUserId: null,
        status: "active",
        isEnabled: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }
  }

  private membershipKey(groupId: string, userId: string): string {
    return `${groupId}:${userId}`;
  }

  private toPublicGroup(viewer: StoredUser | null, g: StoredGroup): CommunityGroup {
    let memberCount = 0;
    let myMembershipStatus: CommunityGroup["myMembershipStatus"] = null;
    let myRole: CommunityGroup["myRole"] = null;

    for (const m of this.groupMemberships.values()) {
      if (m.groupId !== g.id) continue;
      if (m.status === "active") memberCount++;
      if (viewer && m.userId === viewer.id) {
        myMembershipStatus = m.status;
        myRole = m.role;
      }
    }

    const owner = g.ownerUserId ? this.users.get(g.ownerUserId) : undefined;
    return {
      id: g.id,
      slug: g.slug,
      name: g.name,
      description: g.description,
      category: g.category,
      coverImageUrl: g.coverImageUrl,
      rules: [...g.rules],
      isOfficial: g.isOfficial,
      visibility: g.visibility,
      entryFeeInr: g.entryFeeInr,
      creationFeeInr: g.creationFeeInr,
      ownerUserId: g.ownerUserId,
      ownerUsername: owner?.username ?? (g.isOfficial ? `${BRAND_NAME} Official` : "Member"),
      status: g.status,
      isEnabled: g.isEnabled,
      memberCount,
      myMembershipStatus,
      myRole,
      createdAt: g.createdAt,
      updatedAt: g.updatedAt,
    };
  }

  listGroups(viewer: StoredUser | null): CommunityGroup[] {
    const out: CommunityGroup[] = [];
    for (const g of this.groups.values()) {
      if (g.status === "deleted") continue;
      const isAdmin = viewer?.role === "admin";
      if (!isAdmin && (!g.isEnabled || g.status !== "active")) {
        // Keep visible if user is owner/member so they see status
        const isOwner = Boolean(viewer && g.ownerUserId === viewer.id);
        if (!isOwner) continue;
      }
      out.push(this.toPublicGroup(viewer, g));
    }
    out.sort((a, b) => {
      if (a.isOfficial !== b.isOfficial) return Number(b.isOfficial) - Number(a.isOfficial);
      return b.memberCount - a.memberCount;
    });
    return out;
  }

  getUserJoinedGroups(viewer: StoredUser): CommunityGroup[] {
    const out: CommunityGroup[] = [];
    for (const m of this.groupMemberships.values()) {
      if (m.userId !== viewer.id || m.status !== "active") continue;
      const g = this.groups.get(m.groupId);
      if (!g || g.status === "deleted") continue;
      out.push(this.toPublicGroup(viewer, g));
    }
    return out;
  }

  joinGroup(
    user: StoredUser,
    groupId: string,
    idempotencyKey?: string,
  ): { group: CommunityGroup; status: "active" | "pending"; walletBalanceInr: number } {
    this.requireRegisteredUser(user);
    const g = this.groups.get(groupId);
    if (!g || g.status !== "active" || !g.isEnabled) {
      throw new AppError(404, "Group not found or unavailable.", "GROUP_NOT_FOUND");
    }

    const key = this.membershipKey(g.id, user.id);
    const existing = this.groupMemberships.get(key);
    if (existing && existing.status === "active") {
      return {
        group: this.toPublicGroup(user, g),
        status: "active",
        walletBalanceInr: this.ensureWallet(user.id).balanceInr,
      };
    }
    if (existing && existing.status === "pending") {
      return {
        group: this.toPublicGroup(user, g),
        status: "pending",
        walletBalanceInr: this.ensureWallet(user.id).balanceInr,
      };
    }

    let walletTxId: string | null = null;
    if (g.entryFeeInr > 0) {
      const ledgerRes = this.applyWalletLedger({
        userId: user.id,
        kind: "debit",
        purpose: "group_entry",
        amountInr: g.entryFeeInr,
        ...(idempotencyKey
          ? { idempotencyKey: `grp_join_${g.id}_${user.id}_${idempotencyKey}` }
          : {}),
        description: `Entry fee for ${g.name}`,
      });
      walletTxId = ledgerRes.tx.id;
    }

    const nextStatus: "active" | "pending" =
      g.visibility === "private" && g.ownerUserId !== user.id ? "pending" : "active";
    const nowIso = new Date().toISOString();
    this.groupMemberships.set(key, {
      id: existing?.id ?? crypto.randomUUID(),
      groupId: g.id,
      userId: user.id,
      ageSpace: user.ageGroup,
      role: g.ownerUserId === user.id ? "owner" : "member",
      status: nextStatus,
      paidFeeInr: g.entryFeeInr,
      walletTxId,
      joinedAt: nowIso,
      updatedAt: nowIso,
    });

    this.pushNotification(user.id, {
      type: "group_join",
      title: nextStatus === "active" ? `Joined ${g.name}` : `Join request sent to ${g.name}`,
      body:
        nextStatus === "active"
          ? `Welcome to ${g.name}! Conversations stay isolated within your verified age space.`
          : `Your request to join ${g.name} is waiting for the group owner's approval.`,
      targetUrl: `/groups`,
      metadata: { groupId: g.id },
    });

    return {
      group: this.toPublicGroup(user, g),
      status: nextStatus,
      walletBalanceInr: this.ensureWallet(user.id).balanceInr,
    };
  }

  createUserGroup(
    user: StoredUser,
    input: {
      name: string;
      description: string;
      category: string;
      visibility?: GroupVisibility;
      coverImageUrl?: string | null;
      rules?: string[];
      entryFeeInr?: number;
      idempotencyKey?: string;
    },
  ): { group: CommunityGroup; walletBalanceInr: number } {
    this.requireRegisteredUser(user);
    if (user.groupRestricted) {
      throw new AppError(403, "Your group access is restricted by moderation.", "GROUP_RESTRICTED");
    }
    if (!this.groupConfigSettings.allowUserGroupCreation) {
      throw new AppError(
        403,
        "Creating new user groups is currently disabled by an administrator.",
        "GROUP_CREATION_DISABLED",
      );
    }
    const name = input.name.trim().replace(/\s+/g, " ");
    const description = input.description.trim();
    const category = input.category.trim() || "Community";
    if (name.length < 3 || name.length > 48) {
      throw new AppError(400, "Group name must be 3–48 characters.", "INVALID_GROUP_NAME");
    }
    if (description.length < 10 || description.length > 280) {
      throw new AppError(400, "Description must be 10–280 characters.", "INVALID_DESCRIPTION");
    }

    const coverImageUrl = this.validateUploadedImageUrl(input.coverImageUrl, true);
    const visibility: GroupVisibility = input.visibility === "private" ? "private" : "public";
    // Server-enforced maximum ₹10 creation fee (never trusted from frontend)
    const creationFee = Math.min(10, Math.max(0, this.groupConfigSettings.userCreationFeeInr));
    const maxEntry = Math.min(10, Math.max(0, this.groupConfigSettings.maxUserEntryFeeInr));
    const requestedEntry = Math.round(Number(input.entryFeeInr ?? 0));
    if (!Number.isFinite(requestedEntry) || requestedEntry < 0 || requestedEntry > maxEntry) {
      throw new AppError(
        400,
        `User-created group entry fee must be between ₹0 and ₹${maxEntry}.`,
        "INVALID_ENTRY_FEE",
      );
    }
    const entryFee = requestedEntry;
    const rules = (input.rules ?? [])
      .map((r) => r.trim())
      .filter(Boolean)
      .slice(0, 6);
    if (rules.length === 0) {
      rules.push("Be respectful and keep discussions safe and friendly.");
    }

    let balance = this.ensureWallet(user.id).balanceInr;
    if (creationFee > 0) {
      const ledgerRes = this.applyWalletLedger({
        userId: user.id,
        kind: "debit",
        purpose: "group_creation",
        amountInr: creationFee,
        ...(input.idempotencyKey
          ? { idempotencyKey: `grp_create_${user.id}_${input.idempotencyKey}` }
          : {}),
        description: `Created group: ${name}`,
      });
      balance = ledgerRes.balanceInr;
    }

    const nowIso = new Date().toISOString();
    const id = crypto.randomUUID();
    const group: StoredGroup = {
      id,
      slug: null,
      name,
      description,
      category,
      coverImageUrl,
      rules,
      isOfficial: false,
      visibility,
      entryFeeInr: entryFee,
      creationFeeInr: creationFee,
      ownerUserId: user.id,
      status: "active",
      isEnabled: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.groups.set(id, group);
    this.groupMemberships.set(this.membershipKey(id, user.id), {
      id: crypto.randomUUID(),
      groupId: id,
      userId: user.id,
      ageSpace: user.ageGroup,
      role: "owner",
      status: "active",
      paidFeeInr: 0,
      walletTxId: null,
      joinedAt: nowIso,
      updatedAt: nowIso,
    });

    return { group: this.toPublicGroup(user, group), walletBalanceInr: balance };
  }

  getGroupDetail(
    user: StoredUser,
    groupId: string,
  ): {
    group: CommunityGroup;
    messages: GroupMessage[];
    members: GroupMemberSummary[];
    pendingRequests: GroupMemberSummary[];
  } {
    this.requireRegisteredUser(user);
    const g = this.groups.get(groupId);
    if (!g || g.status === "deleted") {
      throw new AppError(404, "Group not found.", "GROUP_NOT_FOUND");
    }

    const myMembership = this.groupMemberships.get(this.membershipKey(g.id, user.id));
    const isMember = myMembership?.status === "active";
    const isOwner = g.ownerUserId === user.id;
    const isAdmin = user.role === "admin";
    if (!isMember && !isOwner && !isAdmin) {
      throw new AppError(403, "Join this group to view messages and members.", "MEMBERS_ONLY");
    }

    // Strict age-space isolation inside groups so teens (13-17) & adults (18+) never mix
    const spaceFilter: AgeGroup = user.ageGroup;
    const messages: GroupMessage[] = this.groupMessages
      .filter((m) => m.groupId === g.id && !m.deletedAt && (isAdmin || m.ageSpace === spaceFilter))
      .slice(-80)
      .map((m) => {
        const sender = this.users.get(m.senderId);
        return {
          id: m.id,
          groupId: m.groupId,
          senderId: m.senderId,
          senderUsername: sender?.username ?? "Member",
          senderIsPremium: sender ? this.isUserPremiumActive(sender) : false,
          ageSpace: m.ageSpace,
          body: m.body,
          createdAt: m.createdAt,
        };
      });

    const members: GroupMemberSummary[] = [];
    const pendingRequests: GroupMemberSummary[] = [];
    for (const m of this.groupMemberships.values()) {
      if (m.groupId !== g.id) continue;
      if (!isAdmin && m.ageSpace !== spaceFilter) continue;
      const memberUser = this.users.get(m.userId);
      if (!memberUser) continue;
      const summary: GroupMemberSummary = {
        userId: memberUser.id,
        username: memberUser.username,
        avatarUrl: memberUser.avatarUrl,
        isPremium: this.isUserPremiumActive(memberUser),
        role: m.role,
        status: m.status === "pending" ? "pending" : "active",
        joinedAt: m.joinedAt,
      };
      if (m.status === "active") members.push(summary);
      else if (m.status === "pending" && (isOwner || isAdmin)) pendingRequests.push(summary);
    }

    return {
      group: this.toPublicGroup(user, g),
      messages,
      members,
      pendingRequests,
    };
  }

  sendGroupMessage(user: StoredUser, groupId: string, body: string): GroupMessage {
    this.requireRegisteredUser(user);
    const g = this.groups.get(groupId);
    if (!g || g.status !== "active" || !g.isEnabled) {
      throw new AppError(404, "Group not found or currently paused.", "GROUP_UNAVAILABLE");
    }
    const m = this.groupMemberships.get(this.membershipKey(g.id, user.id));
    if (!m || m.status !== "active") {
      throw new AppError(403, "Only active group members can post.", "MEMBERS_ONLY");
    }
    const clean = body.trim();
    if (!clean || clean.length > 1200) {
      throw new AppError(400, "Message must be 1–1200 characters.", "INVALID_MESSAGE");
    }

    const stored: StoredGroupMessage = {
      id: crypto.randomUUID(),
      groupId: g.id,
      senderId: user.id,
      ageSpace: user.ageGroup,
      body: clean,
      deletedAt: null,
      createdAt: new Date().toISOString(),
    };
    this.groupMessages.push(stored);

    const payload: GroupMessage = {
      id: stored.id,
      groupId: g.id,
      senderId: user.id,
      senderUsername: user.username,
      senderIsPremium: this.isUserPremiumActive(user),
      ageSpace: user.ageGroup,
      body: stored.body,
      createdAt: stored.createdAt,
    };

    for (const member of this.groupMemberships.values()) {
      if (
        member.groupId === g.id &&
        member.status === "active" &&
        member.ageSpace === user.ageGroup
      ) {
        this.emit(member.userId, { type: "group:message", message: payload });
      }
    }
    return payload;
  }

  leaveGroup(user: StoredUser, groupId: string) {
    this.requireRegisteredUser(user);
    const g = this.groups.get(groupId);
    if (!g) throw new AppError(404, "Group not found.", "GROUP_NOT_FOUND");
    if (g.ownerUserId === user.id) {
      throw new AppError(
        400,
        "Group owners cannot leave their own group. Contact an admin if you want it closed.",
        "OWNER_CANNOT_LEAVE",
      );
    }
    const m = this.groupMemberships.get(this.membershipKey(groupId, user.id));
    if (m) {
      m.status = "left";
      m.updatedAt = new Date().toISOString();
    }
  }

  reportGroup(
    user: StoredUser,
    groupId: string,
    input: { messageId?: string | null; reason: string; details?: string },
  ): GroupReport {
    this.requireRegisteredUser(user);
    const g = this.groups.get(groupId);
    if (!g) throw new AppError(404, "Group not found.", "GROUP_NOT_FOUND");
    const reason = input.reason.trim();
    if (reason.length < 3 || reason.length > 140) {
      throw new AppError(400, "Please enter a brief report reason.", "INVALID_REASON");
    }
    const report: GroupReport = {
      id: crypto.randomUUID(),
      groupId: g.id,
      groupName: g.name,
      messageId: input.messageId ?? null,
      reporterId: user.id,
      reporterUsername: user.username,
      reason,
      details: (input.details ?? "").trim().slice(0, 800),
      status: "open",
      adminNotes: "",
      createdAt: new Date().toISOString(),
      reviewedAt: null,
    };
    this.groupReports.set(report.id, report);
    return report;
  }

  ownerModerateGroup(
    owner: StoredUser,
    groupId: string,
    input: {
      action: "approve_member" | "decline_member" | "remove_member" | "delete_message";
      targetUserId?: string;
      messageId?: string;
    },
  ) {
    this.requireRegisteredUser(owner);
    const g = this.groups.get(groupId);
    if (!g || g.status === "deleted") {
      throw new AppError(404, "Group not found.", "GROUP_NOT_FOUND");
    }
    if (g.ownerUserId !== owner.id && owner.role !== "admin") {
      throw new AppError(403, "Only the group owner can perform this action.", "OWNER_ONLY");
    }

    if (input.action === "delete_message" && input.messageId) {
      const msg = this.groupMessages.find((m) => m.id === input.messageId && m.groupId === g.id);
      if (msg) msg.deletedAt = new Date().toISOString();
      return;
    }

    if (!input.targetUserId) {
      throw new AppError(400, "targetUserId is required.", "MISSING_TARGET");
    }
    if (input.targetUserId === g.ownerUserId) {
      throw new AppError(400, "Cannot remove the group owner.", "INVALID_TARGET");
    }
    const m = this.groupMemberships.get(this.membershipKey(g.id, input.targetUserId));
    if (!m) throw new AppError(404, "Member not found.", "MEMBER_NOT_FOUND");

    if (input.action === "approve_member") {
      m.status = "active";
      m.updatedAt = new Date().toISOString();
      this.pushNotification(input.targetUserId, {
        type: "system",
        title: `Approved for ${g.name}`,
        body: `Your join request for ${g.name} was approved!`,
      });
    } else if (input.action === "decline_member") {
      m.status = "declined";
      m.updatedAt = new Date().toISOString();
      if (m.paidFeeInr > 0 && m.walletTxId) {
        this.applyWalletLedger({
          userId: input.targetUserId,
          kind: "refund",
          purpose: "refund",
          amountInr: m.paidFeeInr,
          idempotencyKey: `grp_decline_refund_${m.id}`,
          description: `Refund: join request declined for ${g.name}`,
        });
      }
    } else if (input.action === "remove_member") {
      m.status = "removed";
      m.updatedAt = new Date().toISOString();
    }
  }

  adminUpdateGroup(
    admin: StoredUser,
    groupId: string,
    patch: {
      entryFeeInr?: number;
      isEnabled?: boolean;
      status?: GroupStatus;
    },
  ): CommunityGroup {
    this.requireAdmin(admin);
    const g = this.groups.get(groupId);
    if (!g) throw new AppError(404, "Group not found.", "GROUP_NOT_FOUND");
    if (patch.entryFeeInr !== undefined) {
      const fee = Math.round(Number(patch.entryFeeInr));
      if (!Number.isFinite(fee) || fee < 0 || fee > 999) {
        throw new AppError(400, "Entry fee must be between ₹0 and ₹999.", "INVALID_FEE");
      }
      g.entryFeeInr = fee;
    }
    if (patch.isEnabled !== undefined) g.isEnabled = Boolean(patch.isEnabled);
    if (patch.status !== undefined) g.status = patch.status;
    g.updatedAt = new Date().toISOString();

    this.recordAuditLog(admin, "admin_update_group", "group", g.id, {
      name: g.name,
      entryFeeInr: g.entryFeeInr,
      isEnabled: g.isEnabled,
      status: g.status,
    });
    return this.toPublicGroup(admin, g);
  }

  adminReviewGroupReport(
    admin: StoredUser,
    reportId: string,
    input: { status: CallReportStatus; adminNotes?: string; suspendGroup?: boolean },
  ): GroupReport {
    this.requireAdmin(admin);
    const report = this.groupReports.get(reportId);
    if (!report) throw new AppError(404, "Group report not found.", "NOT_FOUND");
    report.status = input.status;
    report.adminNotes = (input.adminNotes ?? "").slice(0, 400);
    report.reviewedAt = new Date().toISOString();

    if (input.suspendGroup) {
      const g = this.groups.get(report.groupId);
      if (g) {
        g.status = "suspended";
        g.isEnabled = false;
        g.updatedAt = new Date().toISOString();
      }
    }
    this.recordAuditLog(admin, "admin_review_group_report", "group_report", report.id, {
      status: report.status,
      suspendGroup: Boolean(input.suspendGroup),
    });
    return report;
  }

  // ==================== REFERRAL & ₹20 REWARD SYSTEM ====================

  private maybeCreditReferralReward(referredUser: StoredUser, paymentReference: string) {
    if (referredUser.isGuest) return;
    let matchedReferral: ReferralRecord | undefined;
    for (const r of this.referrals.values()) {
      if (r.referredUserId === referredUser.id) {
        matchedReferral = r;
        break;
      }
    }
    if (!matchedReferral || matchedReferral.status !== "pending") return;

    const referrer = this.users.get(matchedReferral.referrerUserId);
    if (!referrer || referrer.isBanned || referrer.isGuest || referrer.id === referredUser.id) {
      matchedReferral.status = "rejected";
      return;
    }

    const reward = matchedReferral.rewardAmountInr; // Default ₹20 (or admin-configured)
    const res = this.applyWalletLedger({
      userId: referrer.id,
      kind: "credit",
      purpose: "referral_reward",
      amountInr: reward,
      idempotencyKey: `ref_reward_${matchedReferral.id}`,
      description: `Referral reward for ${referredUser.username}'s verified Premium purchase`,
    });

    matchedReferral.status = "rewarded";
    matchedReferral.qualifyingPaymentRef = paymentReference;
    matchedReferral.rewardedAt = new Date().toISOString();

    this.pushNotification(referrer.id, {
      type: "referral_reward",
      title: `Earned ₹${reward} referral reward!`,
      body: `${referredUser.username} purchased ${BRAND_NAME} Premium. ₹${reward} was credited to your Wallet (Ref: ${res.tx.referenceId}).`,
      targetUrl: "/referrals",
      metadata: { referralId: matchedReferral.id, rewardAmountInr: reward },
    });
  }

  getReferralOverview(user: StoredUser): ReferralOverview {
    this.requireRegisteredUser(user);
    const list = Array.from(this.referrals.values())
      .filter((r) => r.referrerUserId === user.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const rewarded = list.filter((r) => r.status === "rewarded");
    const pending = list.filter((r) => r.status === "pending");

    return {
      referralCode: user.referralCode,
      rewardPerConversionInr: this.referralConfigSettings.rewardAmountInr,
      referralsEnabled: this.referralConfigSettings.enabled,
      totalReferrals: list.length,
      pendingReferrals: pending.length,
      rewardedReferrals: rewarded.length,
      totalEarnedInr: rewarded.reduce((sum, r) => sum + r.rewardAmountInr, 0),
      referrals: list,
      rules: [...this.referralConfigSettings.rules],
    };
  }

  adminReverseReferralReward(
    admin: StoredUser,
    referralId: string,
    reason: string,
  ): ReferralRecord {
    this.requireAdmin(admin);
    const rec = this.referrals.get(referralId);
    if (!rec) throw new AppError(404, "Referral record not found.", "NOT_FOUND");
    if (rec.status !== "rewarded") {
      rec.status = "rejected";
      rec.reversedReason = reason.trim().slice(0, 200) || "Rejected by admin";
      rec.reversedAt = new Date().toISOString();
      return rec;
    }

    const wallet = this.ensureWallet(rec.referrerUserId);
    const clawback = Math.min(wallet.balanceInr, rec.rewardAmountInr);
    if (clawback > 0) {
      this.applyWalletLedger({
        userId: rec.referrerUserId,
        kind: "debit",
        purpose: "admin_adjustment",
        amountInr: clawback,
        idempotencyKey: `ref_reverse_${rec.id}`,
        description: `Referral reward reversed: ${reason.trim().slice(0, 120)}`,
        reviewedBy: admin.id,
      });
    }

    rec.status = "reversed";
    rec.reversedReason = reason.trim().slice(0, 200) || "Reversed after review";
    rec.reversedAt = new Date().toISOString();

    this.recordAuditLog(admin, "referral_reward_reversed", "referral", rec.id, {
      referrerUserId: rec.referrerUserId,
      amountClawedBackInr: clawback,
      reason: rec.reversedReason,
    });
    return rec;
  }

  // ==================== REAL ACTIVE USER ANALYTICS ====================

  getRealActiveAnalytics(): RealActiveUserAnalytics {
    this.cleanupStalePresence(false);
    this.cleanupStaleCalls();
    this.cleanupStaleRandomVideo();
    this.cleanupStaleRandomChat();

    const now = Date.now();
    const startOfUtcDay = new Date();
    startOfUtcDay.setUTCHours(0, 0, 0, 0);
    const todayCutoff = startOfUtcDay.getTime();

    const registeredUsers = Array.from(this.users.values()).filter(
      (u) => !u.isGuest && !u.isBanned,
    );
    const newRegistrationsToday = registeredUsers.filter(
      (u) => new Date(u.createdAt).getTime() >= todayCutoff,
    ).length;

    let activeRandomTextSessions = 0;
    for (const s of this.randomChatSessions.values()) {
      if (s.status === "connected") activeRandomTextSessions++;
    }
    let activeRandomVideoSessions = 0;
    for (const s of this.randomVideoSessions.values()) {
      if (ACTIVE_RANDOM_VIDEO_STATUSES.has(s.status)) activeRandomVideoSessions++;
    }
    let activeFriendCalls = 0;
    for (const c of this.calls.values()) {
      if (ACTIVE_CALL_STATUSES.has(c.status)) activeFriendCalls++;
    }

    const activeGroupUsers = new Set<string>();
    for (const m of this.groupMemberships.values()) {
      if (m.status === "active") activeGroupUsers.add(m.userId);
    }

    return {
      onlineNow: this.presenceEntries.size,
      activeLast5Min: this.countActiveWithin(5 * 60 * 1000),
      activeLast24Hours: this.countActiveWithin(24 * 60 * 60 * 1000),
      totalRegisteredUsers: registeredUsers.length,
      newRegistrationsToday,
      activeRandomTextSessions,
      activeRandomVideoSessions,
      activeFriendCalls,
      activeChatSessionsTotal:
        activeRandomTextSessions + activeRandomVideoSessions + activeFriendCalls,
      activeGroupMembersCount: activeGroupUsers.size,
      updatedAt: new Date(now).toISOString(),
    };
  }

  // ==================== ADVERTISEMENT MANAGEMENT & SAFE RENDERING ====================

  getPublicAdConfig(viewer: StoredUser | null): AdConfig {
    if (!this.adSettings.adsEnabled || (viewer !== null && this.isUserPremiumActive(viewer))) {
      return {
        adsEnabled: false,
        providerMode: this.adSettings.providerMode,
        placements: [],
        updatedAt: this.adSettings.updatedAt,
      };
    }

    const isVerifiedAdult = Boolean(viewer && viewer.ageVerified && viewer.ageGroup === "adult");
    const placements = Array.from(this.adPlacements.values()).filter((p) => {
      if (!p.isEnabled) return false;
      // Minors or unverified visitors never see adult_only placements
      if (p.audience === "adult_only" && !isVerifiedAdult) return false;
      return true;
    });

    return {
      adsEnabled: true,
      providerMode: this.adSettings.providerMode,
      placements,
      updatedAt: this.adSettings.updatedAt,
    };
  }

  getAdminAdConfig(): AdConfig {
    return {
      adsEnabled: this.adSettings.adsEnabled,
      providerMode: this.adSettings.providerMode,
      placements: Array.from(this.adPlacements.values()).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      ),
      updatedAt: this.adSettings.updatedAt,
    };
  }

  adminUpdateAdSettings(
    admin: StoredUser,
    patch: { adsEnabled?: boolean; providerMode?: AdProviderMode },
  ): AdConfig {
    this.requireAdmin(admin);
    if (patch.adsEnabled !== undefined) this.adSettings.adsEnabled = Boolean(patch.adsEnabled);
    if (patch.providerMode !== undefined) {
      if (
        patch.providerMode === "custom_sponsor" ||
        patch.providerMode === "adsense_env" ||
        patch.providerMode === "gam_env"
      ) {
        this.adSettings.providerMode = patch.providerMode;
      }
    }
    this.adSettings.updatedAt = new Date().toISOString();
    this.recordAuditLog(admin, "update_ad_settings", "ad_settings", "1", {
      adsEnabled: this.adSettings.adsEnabled,
      providerMode: this.adSettings.providerMode,
    });
    return this.getAdminAdConfig();
  }

  adminSaveAdPlacement(
    admin: StoredUser,
    input: {
      id?: string;
      slot: AdSlotLocation;
      title: string;
      description: string;
      ctaLabel?: string;
      targetUrl: string;
      imageUrl?: string | null;
      providerPlacementId?: string | null;
      audience?: "all_safe" | "adult_only";
      isEnabled?: boolean;
    },
  ): AdPlacement {
    this.requireAdmin(admin);
    const title = input.title.trim();
    const description = input.description.trim();
    if (title.length < 3 || title.length > 80) {
      throw new AppError(400, "Ad title must be 3–80 characters.", "INVALID_AD_TITLE");
    }
    if (description.length < 5 || description.length > 200) {
      throw new AppError(400, "Ad description must be 5–200 characters.", "INVALID_AD_DESCRIPTION");
    }
    const targetUrl = this.validateHttpsUrl(input.targetUrl, "Ad target URL");
    if (!targetUrl) {
      throw new AppError(400, "Target HTTPS URL is required.", "INVALID_URL");
    }
    const imageUrl = this.validateUploadedImageUrl(input.imageUrl, true);
    const nowIso = new Date().toISOString();

    const existing = input.id ? this.adPlacements.get(input.id) : undefined;
    const record: AdPlacement = {
      id: existing?.id ?? crypto.randomUUID(),
      slot: input.slot,
      title,
      description,
      ctaLabel: (input.ctaLabel ?? "Learn more").trim().slice(0, 32) || "Learn more",
      targetUrl,
      imageUrl,
      providerPlacementId: input.providerPlacementId?.trim().slice(0, 80) || null,
      audience: input.audience === "adult_only" ? "adult_only" : "all_safe",
      isEnabled: input.isEnabled ?? true,
      impressions: existing?.impressions ?? 0,
      clicks: existing?.clicks ?? 0,
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nowIso,
    };
    this.adPlacements.set(record.id, record);
    this.recordAuditLog(
      admin,
      existing ? "update_ad_placement" : "create_ad_placement",
      "ad",
      record.id,
      {
        slot: record.slot,
        audience: record.audience,
        isEnabled: record.isEnabled,
      },
    );
    return record;
  }

  adminDeleteAdPlacement(admin: StoredUser, adId: string) {
    this.requireAdmin(admin);
    if (!this.adPlacements.has(adId)) {
      throw new AppError(404, "Ad placement not found.", "NOT_FOUND");
    }
    this.adPlacements.delete(adId);
    this.recordAuditLog(admin, "delete_ad_placement", "ad", adId, {});
  }

  trackAdEvent(adId: string, event: "impression" | "click") {
    const ad = this.adPlacements.get(adId);
    if (!ad || !this.adSettings.adsEnabled || !ad.isEnabled) return;
    if (event === "impression") ad.impressions += 1;
    else ad.clicks += 1;
  }

  // ==================== CENTRALIZED WEBSITE SETTINGS, ANNOUNCEMENTS & AUDIT ====================

  private validateHexColor(raw: string | undefined, fallback: string): string {
    if (!raw) return fallback;
    const clean = raw.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(clean) || /^#[0-9a-fA-F]{3}$/.test(clean)) {
      return clean.toLowerCase();
    }
    throw new AppError(400, "Color must be a valid hex code (e.g. #2563eb).", "INVALID_COLOR");
  }

  private validateOptionalUrl(raw: string | null | undefined, field: string): string {
    if (raw === undefined || raw === null || raw === "") return "";
    if (typeof raw !== "string") {
      throw new AppError(400, `${field} must be an HTTPS URL.`, "INVALID_URL");
    }
    if (raw.trim() === "") return "";
    return this.validateHttpsUrl(raw, field) ?? "";
  }

  getPublicWebsiteConfig(): PublicWebsiteConfig {
    const {
      bankAccountNumber: _secret,
      premiumFeatures: _premiumFeatureFlags,
      ...safePayment
    } = this.paymentBankSettings;
    return {
      branding: { ...this.brandingSettings },
      chatExperience: {
        ...this.chatExperienceSettings,
        skipMessages: [...this.chatExperienceSettings.skipMessages],
      },
      paymentSummary: {
        ...safePayment,
        // Only manually configured UPI details are public. Never expose bank
        // account fields or enable direct gateway/bank-transfer collection.
        upiEnabled: Boolean(this.paymentBankSettings.upiEnabled && this.paymentBankSettings.upiId),
        gatewayEnabled: false,
        walletEnabled: true,
        bankTransferEnabled: false,
        upiId: this.paymentBankSettings.upiEnabled ? this.paymentBankSettings.upiId : "",
        upiLink: this.paymentBankSettings.upiEnabled ? this.paymentBankSettings.upiLink : "",
        payeeName: this.paymentBankSettings.upiEnabled ? this.paymentBankSettings.payeeName : "",
        qrImageUrl: this.paymentBankSettings.upiEnabled
          ? this.paymentBankSettings.qrImageUrl
          : null,
        upiInstructions: this.paymentBankSettings.upiEnabled
          ? this.paymentBankSettings.upiInstructions
          : "",
        bankAccountHolderName: "",
        bankName: "",
        maskedBankAccountNumber: "",
        bankIfscCode: "",
        bankAccountType: "",
        bankBranchName: "",
        bankInstructions: "",
        minTopupInr: 0,
        // Quick top-up presets are public numeric choices, not payment secrets.
        refundPolicyText: "Wallet balance credits require administrator approval.",
      },
      referralConfig: {
        ...this.referralConfigSettings,
        rules: [...this.referralConfigSettings.rules],
      },
      groupConfig: { ...this.groupConfigSettings },
      downloadMaintenance: { ...this.downloadMaintenanceSettings },
      contentPages: { ...this.contentPagesSettings },
      notificationConfig: { ...this.notificationConfigSettings },
      versions: { ...this.settingsVersions },
    };
  }

  private defaultAppDownloadSettings(): AppDownloadSettings {
    return {
      version: "",
      releaseNotes: "",
      installInstructions: "",
      announcement: `The official ${BRAND_NAME} Android app is not yet available.`,
      downloadUrl: null,
      isPublished: false,
      updatedAt: new Date().toISOString(),
    };
  }

  private hydrateAppDownloadSettings(value: unknown): void {
    const defaults = this.defaultAppDownloadSettings();
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      this.appDownloadSettings = defaults;
      return;
    }

    const input = value as Record<string, unknown>;
    let downloadUrl: string | null = null;
    if (typeof input["downloadUrl"] === "string" && input["downloadUrl"].trim()) {
      try {
        downloadUrl = this.validatePublicDownloadUrl(input["downloadUrl"]);
      } catch {
        downloadUrl = null;
      }
    }

    this.appDownloadSettings = {
      version: typeof input["version"] === "string" ? input["version"].trim().slice(0, 24) : "",
      releaseNotes:
        typeof input["releaseNotes"] === "string"
          ? input["releaseNotes"].trim().slice(0, 1200)
          : "",
      installInstructions:
        typeof input["installInstructions"] === "string"
          ? input["installInstructions"].trim().slice(0, 1200)
          : "",
      announcement:
        typeof input["announcement"] === "string"
          ? input["announcement"].trim().slice(0, 300)
          : defaults.announcement,
      downloadUrl,
      isPublished: input["isPublished"] === true && Boolean(downloadUrl),
      updatedAt:
        typeof input["updatedAt"] === "string" && !Number.isNaN(Date.parse(input["updatedAt"]))
          ? input["updatedAt"]
          : defaults.updatedAt,
    };
  }

  hydratePersistentWebsiteSettings(input: {
    settings: Array<{
      section: WebsiteSettingsSection;
      version: number;
      value: Record<string, unknown>;
    }>;
    history: WebsiteSettingsHistoryEntry[];
  }): void {
    // Start from trusted defaults on every hydration so deleted/missing rows
    // never leave stale process-local settings behind after a restart or test.
    this.brandingSettings = createDefaultBrandingSettings();
    this.chatExperienceSettings = createDefaultChatExperienceSettings();
    this.paymentBankSettings = createDefaultPaymentBankSettings();
    this.referralConfigSettings = createDefaultReferralConfigSettings();
    this.groupConfigSettings = createDefaultGroupConfigSettings();
    this.downloadMaintenanceSettings = createDefaultDownloadMaintenanceSettings();
    this.appDownloadSettings = this.defaultAppDownloadSettings();
    this.contentPagesSettings = createDefaultContentPagesSettings();
    this.notificationConfigSettings = createDefaultNotificationConfigSettings();
    this.settingsVersions = {
      branding: 1,
      chat_experience: 1,
      payments_bank: 1,
      referral_config: 1,
      group_config: 1,
      download_maintenance: 1,
      content_pages: 1,
      notification_config: 1,
    };
    this.settingsHistory = [];

    const settings = new Map(input.settings.map((row) => [row.section, row]));
    const apply = (section: WebsiteSettingsSection) => {
      const row = settings.get(section);
      if (!row || !Number.isInteger(row.version) || row.version < 1) return;
      const value = row.value;

      if (section === "branding") {
        this.brandingSettings = {
          ...createDefaultBrandingSettings(),
          ...value,
        } as BrandingSettings;
      } else if (section === "chat_experience") {
        this.chatExperienceSettings = {
          ...createDefaultChatExperienceSettings(),
          ...value,
          skipMessages: Array.isArray(value["skipMessages"])
            ? value["skipMessages"].filter((item): item is string => typeof item === "string")
            : createDefaultChatExperienceSettings().skipMessages,
        } as ChatExperienceSettings;
      } else if (section === "payments_bank") {
        this.paymentBankSettings = {
          ...createDefaultPaymentBankSettings(),
          ...value,
        } as PaymentBankSettings;
        this.paymentBankSettings.quickTopupAmounts = Array.isArray(value["quickTopupAmounts"])
          ? value["quickTopupAmounts"].filter(
              (item): item is number => typeof item === "number" && Number.isFinite(item),
            )
          : createDefaultPaymentBankSettings().quickTopupAmounts;
        const defaultPaymentSettings = createDefaultPaymentBankSettings();
        const premiumPrice = Number(value["premiumPriceInr"]);
        const premiumDuration = Number(value["premiumDurationDays"]);
        this.paymentBankSettings.premiumEnabled = value["premiumEnabled"] === true;
        this.paymentBankSettings.premiumPriceInr =
          Number.isInteger(premiumPrice) && premiumPrice >= 1 && premiumPrice <= 99999
            ? premiumPrice
            : defaultPaymentSettings.premiumPriceInr;
        this.paymentBankSettings.premiumDurationDays =
          Number.isInteger(premiumDuration) && premiumDuration >= 1 && premiumDuration <= 365
            ? premiumDuration
            : defaultPaymentSettings.premiumDurationDays;
        this.paymentBankSettings.premiumFeatures = { ...defaultPaymentSettings.premiumFeatures };
        const premiumFeatures = value["premiumFeatures"];
        if (
          premiumFeatures &&
          typeof premiumFeatures === "object" &&
          !Array.isArray(premiumFeatures)
        ) {
          for (const key of Object.keys(defaultPaymentSettings.premiumFeatures) as Array<
            keyof PremiumFeatureFlags
          >) {
            const featureValue = (premiumFeatures as Record<string, unknown>)[key];
            if (typeof featureValue === "boolean") {
              this.paymentBankSettings.premiumFeatures[key] = featureValue;
            }
          }
        }
      } else if (section === "referral_config") {
        this.referralConfigSettings = {
          ...createDefaultReferralConfigSettings(),
          ...value,
        } as ReferralConfigSettings;
        this.referralConfigSettings.rules = Array.isArray(value["rules"])
          ? value["rules"].filter((item): item is string => typeof item === "string")
          : createDefaultReferralConfigSettings().rules;
      } else if (section === "group_config") {
        this.groupConfigSettings = {
          ...createDefaultGroupConfigSettings(),
          ...value,
        } as GroupConfigSettings;
      } else if (section === "download_maintenance") {
        const { appDownloadSettings, ...maintenanceValue } = value;
        this.downloadMaintenanceSettings = {
          ...createDefaultDownloadMaintenanceSettings(),
          ...maintenanceValue,
        } as DownloadMaintenanceSettings;
        this.hydrateAppDownloadSettings(appDownloadSettings);
      } else if (section === "content_pages") {
        this.contentPagesSettings = {
          ...createDefaultContentPagesSettings(),
          ...value,
        } as ContentPagesSettings;
      } else {
        this.notificationConfigSettings = {
          ...createDefaultNotificationConfigSettings(),
          ...value,
        } as NotificationConfigSettings;
      }

      this.settingsVersions[section] = row.version;
    };

    for (const section of [
      "branding",
      "chat_experience",
      "payments_bank",
      "referral_config",
      "group_config",
      "download_maintenance",
      "content_pages",
      "notification_config",
    ] satisfies WebsiteSettingsSection[]) {
      apply(section);
    }

    this.settingsHistory = input.history
      .filter(
        (entry) =>
          typeof entry.id === "string" &&
          Number.isInteger(entry.version) &&
          typeof entry.value === "object" &&
          entry.value !== null &&
          !Array.isArray(entry.value),
      )
      .slice(0, 250);
  }

  getWebsiteSettingsSectionSnapshot(section: WebsiteSettingsSection): Record<string, unknown> {
    return this.getSectionSnapshot(section);
  }

  getAdminWebsiteConfig(admin: StoredUser): AdminWebsiteConfig {
    this.requireAdmin(admin);
    return {
      branding: { ...this.brandingSettings },
      chatExperience: {
        ...this.chatExperienceSettings,
        skipMessages: [...this.chatExperienceSettings.skipMessages],
      },
      paymentBank: {
        ...this.paymentBankSettings,
        upiEnabled: Boolean(this.paymentBankSettings.upiEnabled && this.paymentBankSettings.upiId),
        gatewayEnabled: false,
        walletEnabled: true,
        bankTransferEnabled: false,
        bankAccountHolderName: "",
        bankName: "",
        bankAccountNumber: "",
        maskedBankAccountNumber: "",
        bankIfscCode: "",
        bankAccountType: "",
        bankBranchName: "",
        bankInstructions: "",
        minTopupInr: 0,
        // Quick top-up presets are public numeric choices, not payment secrets.
      },
      referralConfig: {
        ...this.referralConfigSettings,
        rules: [...this.referralConfigSettings.rules],
      },
      groupConfig: { ...this.groupConfigSettings },
      downloadMaintenance: { ...this.downloadMaintenanceSettings },
      contentPages: { ...this.contentPagesSettings },
      notificationConfig: { ...this.notificationConfigSettings },
      versions: { ...this.settingsVersions },
      // Payment/bank settings history can contain account and payment details.
      // Restore uses the private in-memory/database snapshot by ID, so never
      // serialize those raw values into the admin settings response.
      history: [...this.settingsHistory]
        .slice(0, 120)
        .map((entry) => (entry.section === "payments_bank" ? { ...entry, value: {} } : entry)),
    };
  }

  private broadcastWebsiteConfig() {
    const config = this.getPublicWebsiteConfig();
    const event: RealtimeEvent = { type: "website-settings:update", config };
    for (const subs of this.listeners.values()) {
      for (const fn of subs) {
        try {
          fn(event);
        } catch {
          // ignore closed SSE
        }
      }
    }
    for (const fn of this.presenceListeners.values()) {
      try {
        fn(event);
      } catch {
        // ignore closed SSE
      }
    }
  }

  private getSectionSnapshot(section: WebsiteSettingsSection): Record<string, unknown> {
    if (section === "branding") return { ...this.brandingSettings };
    if (section === "chat_experience") {
      return {
        ...this.chatExperienceSettings,
        skipMessages: [...this.chatExperienceSettings.skipMessages],
      };
    }
    if (section === "payments_bank") {
      return {
        ...this.paymentBankSettings,
        quickTopupAmounts: [...this.paymentBankSettings.quickTopupAmounts],
      };
    }
    if (section === "referral_config") {
      return {
        ...this.referralConfigSettings,
        rules: [...this.referralConfigSettings.rules],
      };
    }
    if (section === "group_config") return { ...this.groupConfigSettings };
    if (section === "download_maintenance") {
      return {
        ...this.downloadMaintenanceSettings,
        appDownloadSettings: { ...this.appDownloadSettings },
      };
    }
    if (section === "content_pages") return { ...this.contentPagesSettings };
    return { ...this.notificationConfigSettings };
  }

  private pushSettingsSnapshot(
    admin: StoredUser,
    section: WebsiteSettingsSection,
    note: string,
    snapshotOverride?: Record<string, unknown>,
  ) {
    const entry: WebsiteSettingsHistoryEntry = {
      id: crypto.randomUUID(),
      section,
      version: this.settingsVersions[section],
      value: snapshotOverride ?? this.getSectionSnapshot(section),
      changedByUserId: admin.id,
      changedByLabel: admin.username || admin.email || "Admin",
      changeNote: note.slice(0, 200),
      createdAt: new Date().toISOString(),
    };
    this.settingsHistory.unshift(entry);
    if (this.settingsHistory.length > 250) {
      this.settingsHistory = this.settingsHistory.slice(0, 250);
    }
  }

  adminUpdateWebsiteSettingsSection(
    admin: StoredUser,
    section: WebsiteSettingsSection,
    patch: Record<string, unknown>,
    note = "",
    confirmSecret?: string,
  ): AdminWebsiteConfig {
    this.requireAdmin(admin);
    if (section === "payments_bank") {
      this.verifySensitiveAuth(admin, confirmSecret);
    }

    if (section === "payments_bank") {
      const p = patch as Partial<PaymentBankSettings>;
      if (p.upiId !== undefined) {
        if (typeof p.upiId !== "string") {
          throw new AppError(400, "Receiving UPI ID must be text.", "INVALID_UPI_ID");
        }
        const candidateUpiId = p.upiId.trim().slice(0, 80);
        if (
          candidateUpiId &&
          !/^[A-Za-z0-9][A-Za-z0-9._-]{1,63}@[A-Za-z0-9][A-Za-z0-9.-]{1,31}$/.test(candidateUpiId)
        ) {
          throw new AppError(400, "Enter a valid receiving UPI ID.", "INVALID_UPI_ID");
        }
      }
      if (p.payeeName !== undefined && typeof p.payeeName !== "string") {
        throw new AppError(400, "UPI payee name must be text.", "INVALID_PAYEE_NAME");
      }
      if (p.qrImageUrl !== undefined) {
        this.validateUploadedImageUrl(p.qrImageUrl, true);
      }
      if (p.upiEnabled !== undefined && typeof p.upiEnabled !== "boolean") {
        throw new AppError(400, "UPI enablement must be a boolean.", "INVALID_UPI_ENABLED");
      }
      if (
        p.premiumPriceInr !== undefined &&
        (typeof p.premiumPriceInr !== "number" ||
          !Number.isInteger(p.premiumPriceInr) ||
          p.premiumPriceInr < 1 ||
          p.premiumPriceInr > 99999)
      ) {
        throw new AppError(
          400,
          "Premium price must be between ₹1 and ₹99,999.",
          "INVALID_PREMIUM_PRICE",
        );
      }
      if (
        p.premiumDurationDays !== undefined &&
        (typeof p.premiumDurationDays !== "number" ||
          !Number.isInteger(p.premiumDurationDays) ||
          p.premiumDurationDays < 1 ||
          p.premiumDurationDays > 365)
      ) {
        throw new AppError(
          400,
          "Premium duration must be between 1 and 365 days.",
          "INVALID_PREMIUM_DURATION",
        );
      }
      if (p.premiumEnabled !== undefined && typeof p.premiumEnabled !== "boolean") {
        throw new AppError(400, "Premium enablement must be a boolean.", "INVALID_PREMIUM_ENABLED");
      }
      if (p.premiumFeatures !== undefined) {
        if (
          !p.premiumFeatures ||
          typeof p.premiumFeatures !== "object" ||
          Array.isArray(p.premiumFeatures)
        ) {
          throw new AppError(
            400,
            "Premium feature settings must be an object.",
            "INVALID_PREMIUM_FEATURES",
          );
        }
        const allowed = new Set(Object.keys(this.paymentBankSettings.premiumFeatures));
        for (const [key, enabled] of Object.entries(p.premiumFeatures)) {
          if (!allowed.has(key) || typeof enabled !== "boolean") {
            throw new AppError(
              400,
              "Premium feature settings contain an invalid value.",
              "INVALID_PREMIUM_FEATURES",
            );
          }
        }
      }
      if (p.quickTopupAmounts !== undefined) {
        const requestedMinimum =
          p.minTopupInr !== undefined
            ? Math.round(Number(p.minTopupInr))
            : this.paymentBankSettings.minTopupInr;
        const minimumAmount = Math.max(100, Math.min(5000, requestedMinimum || 100));
        if (
          !Array.isArray(p.quickTopupAmounts) ||
          p.quickTopupAmounts.length > 6 ||
          p.quickTopupAmounts.some(
            (amount) =>
              typeof amount !== "number" ||
              !Number.isSafeInteger(amount) ||
              amount < minimumAmount ||
              amount > 50000,
          ) ||
          new Set(p.quickTopupAmounts).size !== p.quickTopupAmounts.length
        ) {
          throw new AppError(
            400,
            "Recharge presets must be up to six unique whole-number amounts within the configured range.",
            "INVALID_RECHARGE_AMOUNTS",
          );
        }
      }
      const nextUpiEnabled = p.upiEnabled ?? this.paymentBankSettings.upiEnabled;
      const nextUpiId = p.upiId?.trim() ?? this.paymentBankSettings.upiId;
      const nextPayeeName = p.payeeName?.trim() ?? this.paymentBankSettings.payeeName;
      if (p.premiumEnabled === true) {
        const validUpiId = /^[A-Za-z0-9][A-Za-z0-9._-]{1,63}@[A-Za-z0-9][A-Za-z0-9.-]{1,31}$/.test(
          nextUpiId,
        );
        if (!nextUpiEnabled || !validUpiId || !nextPayeeName) {
          throw new AppError(
            400,
            "Configure and enable a valid manual UPI receiving account before enabling Premium purchases.",
            "PREMIUM_UPI_REQUIRED",
          );
        }
      }
    }
    const nowIso = new Date().toISOString();
    // Save prior snapshot before mutating so v1 is always restorable cleanly
    const alreadyHasInitial = this.settingsHistory.some(
      (h) => h.section === section && h.version === this.settingsVersions[section],
    );
    if (!alreadyHasInitial) {
      this.pushSettingsSnapshot(admin, section, "Saved snapshot before update");
    }

    if (section === "branding") {
      const p = patch as Partial<BrandingSettings>;
      if (p.appName !== undefined) {
        const clean = p.appName.trim().slice(0, 40);
        if (clean.length < 2)
          throw new AppError(400, "App name must be 2–40 chars.", "INVALID_INPUT");
        this.brandingSettings.appName = clean;
      }
      if (p.tagline !== undefined) this.brandingSettings.tagline = p.tagline.trim().slice(0, 140);
      if (p.logoUrl !== undefined) {
        this.brandingSettings.logoUrl = this.validateUploadedImageUrl(p.logoUrl, true);
      }
      if (p.faviconUrl !== undefined) {
        this.brandingSettings.faviconUrl = this.validateUploadedImageUrl(p.faviconUrl, true);
      }
      if (p.appIconUrl !== undefined) {
        this.brandingSettings.appIconUrl = this.validateUploadedImageUrl(p.appIconUrl, true);
      }
      if (p.homepageBannerUrl !== undefined) {
        this.brandingSettings.homepageBannerUrl = this.validateUploadedImageUrl(
          p.homepageBannerUrl,
          true,
        );
      }
      if (p.homepageBackgroundUrl !== undefined) {
        this.brandingSettings.homepageBackgroundUrl = this.validateUploadedImageUrl(
          p.homepageBackgroundUrl,
          true,
        );
      }
      if (p.loginTitle !== undefined) {
        this.brandingSettings.loginTitle = p.loginTitle.trim().slice(0, 80);
      }
      if (p.loginSubtitle !== undefined) {
        this.brandingSettings.loginSubtitle = p.loginSubtitle.trim().slice(0, 160);
      }
      if (p.primaryColor !== undefined) {
        this.brandingSettings.primaryColor = this.validateHexColor(
          p.primaryColor,
          this.brandingSettings.primaryColor,
        );
      }
      if (p.secondaryColor !== undefined) {
        this.brandingSettings.secondaryColor = this.validateHexColor(
          p.secondaryColor,
          this.brandingSettings.secondaryColor,
        );
      }
      if (p.buttonColor !== undefined) {
        this.brandingSettings.buttonColor = this.validateHexColor(
          p.buttonColor,
          this.brandingSettings.buttonColor,
        );
      }
      if (p.accentColor !== undefined) {
        this.brandingSettings.accentColor = this.validateHexColor(
          p.accentColor,
          this.brandingSettings.accentColor,
        );
      }
      if (p.footerText !== undefined)
        this.brandingSettings.footerText = p.footerText.trim().slice(0, 180);
      if (p.contactEmail !== undefined) {
        if (typeof p.contactEmail !== "string") {
          throw new AppError(400, "Enter a valid support email address.", "INVALID_SUPPORT_EMAIL");
        }
        const email = p.contactEmail.trim().slice(0, 120);
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          throw new AppError(400, "Enter a valid support email address.", "INVALID_SUPPORT_EMAIL");
        }
        this.brandingSettings.contactEmail = email;
      }
      if (p.supportPhone !== undefined) {
        if (typeof p.supportPhone !== "string") {
          throw new AppError(400, "Enter a valid support phone number.", "INVALID_SUPPORT_PHONE");
        }
        const phone = p.supportPhone
          .trim()
          .replace(/[^\d+().\-\s]/g, "")
          .slice(0, 32);
        const digits = phone.replace(/\D/g, "").length;
        if (phone && (!/^\+?[\d\s().-]{7,32}$/.test(phone) || digits < 7 || digits > 15)) {
          throw new AppError(400, "Enter a valid support phone number.", "INVALID_SUPPORT_PHONE");
        }
        this.brandingSettings.supportPhone = phone;
      }
      if (p.telegramUrl !== undefined) {
        this.brandingSettings.telegramUrl = this.validateOptionalUrl(p.telegramUrl, "Telegram URL");
      }
      if (p.redditUrl !== undefined) {
        this.brandingSettings.redditUrl = this.validateOptionalUrl(p.redditUrl, "Reddit URL");
      }
      if (p.announcementBarEnabled !== undefined) {
        if (typeof p.announcementBarEnabled !== "boolean") {
          throw new AppError(
            400,
            "Announcement bar enabled must be true or false.",
            "INVALID_ANNOUNCEMENT",
          );
        }
        this.brandingSettings.announcementBarEnabled = p.announcementBarEnabled;
      }
      if (p.announcementBarText !== undefined) {
        if (typeof p.announcementBarText !== "string") {
          throw new AppError(400, "Announcement text must be plain text.", "INVALID_ANNOUNCEMENT");
        }
        this.brandingSettings.announcementBarText = p.announcementBarText.trim().slice(0, 180);
      }
      if (p.announcementBarUrl !== undefined) {
        if (typeof p.announcementBarUrl !== "string") {
          throw new AppError(
            400,
            "Announcement links must stay inside the app.",
            "INVALID_ANNOUNCEMENT_URL",
          );
        }
        const target = p.announcementBarUrl.trim().slice(0, 180);
        if (
          target &&
          (!target.startsWith("/") ||
            target.startsWith("//") ||
            target.includes(String.fromCharCode(92)) ||
            /[\r\n]/.test(target))
        ) {
          throw new AppError(
            400,
            "Announcement links must stay inside the app.",
            "INVALID_ANNOUNCEMENT_URL",
          );
        }
        this.brandingSettings.announcementBarUrl = target || "/support";
      }
      if (p.supportUrl !== undefined) {
        this.brandingSettings.supportUrl = this.validateOptionalUrl(p.supportUrl, "Support URL");
      }
      if (p.instagramUrl !== undefined) {
        this.brandingSettings.instagramUrl = this.validateOptionalUrl(
          p.instagramUrl,
          "Instagram URL",
        );
      }
      if (p.twitterUrl !== undefined) {
        this.brandingSettings.twitterUrl = this.validateOptionalUrl(p.twitterUrl, "X/Twitter URL");
      }
      if (p.discordUrl !== undefined) {
        this.brandingSettings.discordUrl = this.validateOptionalUrl(p.discordUrl, "Discord URL");
      }
      this.brandingSettings.updatedAt = nowIso;
    } else if (section === "chat_experience") {
      const p = patch as Partial<ChatExperienceSettings>;
      if (p.skipMessagesEnabled !== undefined) {
        this.chatExperienceSettings.skipMessagesEnabled = Boolean(p.skipMessagesEnabled);
      }
      if (p.skipMessagesRotation !== undefined) {
        this.chatExperienceSettings.skipMessagesRotation =
          p.skipMessagesRotation === "fixed" ? "fixed" : "random";
      }
      if (p.skipDurationMs !== undefined) {
        const ms = Math.round(Number(p.skipDurationMs));
        this.chatExperienceSettings.skipDurationMs = Math.max(1000, Math.min(12000, ms || 3200));
      }
      if (p.skipMessages !== undefined && Array.isArray(p.skipMessages)) {
        this.chatExperienceSettings.skipMessages = p.skipMessages
          .map((m) => String(m).trim().slice(0, 220))
          .filter(Boolean)
          .slice(0, 20);
      }
      if (p.promoEnabled !== undefined) {
        this.chatExperienceSettings.promoEnabled = Boolean(p.promoEnabled);
      }
      if (p.promoEveryNSkips !== undefined) {
        const n = Math.round(Number(p.promoEveryNSkips));
        this.chatExperienceSettings.promoEveryNSkips = Math.max(2, Math.min(50, n || 5));
      }
      if (p.promoTitle !== undefined) {
        this.chatExperienceSettings.promoTitle = p.promoTitle.trim().slice(0, 120);
      }
      if (p.promoBody !== undefined) {
        this.chatExperienceSettings.promoBody = p.promoBody.trim().slice(0, 320);
      }
      if (p.promoCtaLabel !== undefined) {
        this.chatExperienceSettings.promoCtaLabel = p.promoCtaLabel.trim().slice(0, 60);
      }
      if (p.welcomeMessage !== undefined) {
        this.chatExperienceSettings.welcomeMessage = p.welcomeMessage.trim().slice(0, 240);
      }
      if (p.loadingMessage !== undefined) {
        this.chatExperienceSettings.loadingMessage = p.loadingMessage.trim().slice(0, 160);
      }
      if (p.emptyStateMessage !== undefined) {
        this.chatExperienceSettings.emptyStateMessage = p.emptyStateMessage.trim().slice(0, 220);
      }
      if (p.matchingMessage !== undefined) {
        this.chatExperienceSettings.matchingMessage = p.matchingMessage.trim().slice(0, 160);
      }
      if (p.noUserFoundMessage !== undefined) {
        this.chatExperienceSettings.noUserFoundMessage = p.noUserFoundMessage.trim().slice(0, 220);
      }
      if (p.friendRequestMessage !== undefined) {
        this.chatExperienceSettings.friendRequestMessage = p.friendRequestMessage
          .trim()
          .slice(0, 220);
      }
      if (p.errorMessage !== undefined) {
        this.chatExperienceSettings.errorMessage = p.errorMessage.trim().slice(0, 220);
      }
      if (p.maintenanceNotice !== undefined) {
        this.chatExperienceSettings.maintenanceNotice = p.maintenanceNotice.trim().slice(0, 260);
      }
      this.chatExperienceSettings.updatedAt = nowIso;
    } else if (section === "payments_bank") {
      const p = patch as Partial<PaymentBankSettings>;
      const nextUpiId = (p.upiId ?? this.paymentBankSettings.upiId).trim().slice(0, 80);
      const nextPayeeName = (p.payeeName ?? this.paymentBankSettings.payeeName).trim().slice(0, 80);
      const nextUpiEnabled =
        p.upiEnabled !== undefined ? Boolean(p.upiEnabled) : this.paymentBankSettings.upiEnabled;
      if (
        nextUpiId &&
        !/^[A-Za-z0-9][A-Za-z0-9._-]{1,63}@[A-Za-z0-9][A-Za-z0-9.-]{1,31}$/.test(nextUpiId)
      ) {
        throw new AppError(400, "Enter a valid receiving UPI ID.", "INVALID_UPI_ID");
      }
      if (nextUpiEnabled && (!nextUpiId || !nextPayeeName)) {
        throw new AppError(
          400,
          "Enter a valid receiving UPI ID and payee name before enabling manual UPI.",
          "UPI_DETAILS_REQUIRED",
        );
      }
      if (p.upiEnabled !== undefined) this.paymentBankSettings.upiEnabled = nextUpiEnabled;
      if (p.gatewayEnabled !== undefined) {
        this.paymentBankSettings.gatewayEnabled = Boolean(p.gatewayEnabled);
      }
      if (p.walletEnabled !== undefined) {
        this.paymentBankSettings.walletEnabled = Boolean(p.walletEnabled);
      }
      if (p.bankTransferEnabled !== undefined) {
        this.paymentBankSettings.bankTransferEnabled = Boolean(p.bankTransferEnabled);
      }
      if (p.upiId !== undefined) {
        this.paymentBankSettings.upiId = nextUpiId;
        this.premiumSettings.upiId = nextUpiId;
      }
      if (p.upiLink !== undefined) {
        this.paymentBankSettings.upiLink = p.upiLink.trim().slice(0, 300);
      }
      if (p.payeeName !== undefined) {
        this.paymentBankSettings.payeeName = nextPayeeName;
        this.premiumSettings.payeeName = nextPayeeName;
      }
      if (p.qrImageUrl !== undefined) {
        const qr = this.validateUploadedImageUrl(p.qrImageUrl, true);
        this.paymentBankSettings.qrImageUrl = qr;
        this.premiumSettings.qrImageUrl = qr;
      }
      if (p.upiInstructions !== undefined) {
        this.paymentBankSettings.upiInstructions = p.upiInstructions.trim().slice(0, 400);
      }
      if (p.bankAccountHolderName !== undefined) {
        this.paymentBankSettings.bankAccountHolderName = p.bankAccountHolderName
          .trim()
          .slice(0, 100);
      }
      if (p.bankName !== undefined) {
        this.paymentBankSettings.bankName = p.bankName.trim().slice(0, 100);
      }
      if (p.bankAccountNumber !== undefined) {
        const acct = p.bankAccountNumber.trim().replace(/\s+/g, "").slice(0, 34);
        this.paymentBankSettings.bankAccountNumber = acct;
        this.paymentBankSettings.maskedBankAccountNumber = maskBankAccountNumber(acct);
      }
      if (p.bankIfscCode !== undefined) {
        this.paymentBankSettings.bankIfscCode = p.bankIfscCode.trim().toUpperCase().slice(0, 20);
      }
      if (p.bankAccountType !== undefined) {
        this.paymentBankSettings.bankAccountType = p.bankAccountType.trim().slice(0, 30);
      }
      if (p.bankBranchName !== undefined) {
        this.paymentBankSettings.bankBranchName = p.bankBranchName.trim().slice(0, 80);
      }
      if (p.bankInstructions !== undefined) {
        this.paymentBankSettings.bankInstructions = p.bankInstructions.trim().slice(0, 400);
      }
      if (p.minTopupInr !== undefined) {
        const min = Math.round(Number(p.minTopupInr));
        this.paymentBankSettings.minTopupInr = Math.max(100, Math.min(5000, min || 100));
      }
      if (p.quickTopupAmounts !== undefined) {
        this.paymentBankSettings.quickTopupAmounts = [...p.quickTopupAmounts];
      }
      if (p.premiumPriceInr !== undefined) {
        const price = Number(p.premiumPriceInr);
        if (
          typeof p.premiumPriceInr !== "number" ||
          !Number.isInteger(price) ||
          price < 1 ||
          price > 99999
        ) {
          throw new AppError(
            400,
            "Premium price must be between ₹1 and ₹99,999.",
            "INVALID_PREMIUM_PRICE",
          );
        }
        this.paymentBankSettings.premiumPriceInr = price;
      }
      if (p.premiumDurationDays !== undefined) {
        const days = Number(p.premiumDurationDays);
        if (
          typeof p.premiumDurationDays !== "number" ||
          !Number.isInteger(days) ||
          days < 1 ||
          days > 365
        ) {
          throw new AppError(
            400,
            "Premium duration must be between 1 and 365 days.",
            "INVALID_PREMIUM_DURATION",
          );
        }
        this.paymentBankSettings.premiumDurationDays = days;
      }
      if (p.premiumFeatures !== undefined) {
        if (
          !p.premiumFeatures ||
          typeof p.premiumFeatures !== "object" ||
          Array.isArray(p.premiumFeatures)
        ) {
          throw new AppError(
            400,
            "Premium feature settings must be an object.",
            "INVALID_PREMIUM_FEATURES",
          );
        }
        const allowedKeys = Object.keys(this.paymentBankSettings.premiumFeatures) as Array<
          keyof PremiumFeatureFlags
        >;
        const nextFeatures = { ...this.paymentBankSettings.premiumFeatures };
        for (const [rawKey, enabled] of Object.entries(p.premiumFeatures)) {
          if (
            !allowedKeys.includes(rawKey as keyof PremiumFeatureFlags) ||
            typeof enabled !== "boolean"
          ) {
            throw new AppError(
              400,
              "Premium feature settings contain an invalid value.",
              "INVALID_PREMIUM_FEATURES",
            );
          }
          nextFeatures[rawKey as keyof PremiumFeatureFlags] = enabled;
        }
        this.paymentBankSettings.premiumFeatures = nextFeatures;
      }
      if (p.premiumEnabled !== undefined) {
        if (typeof p.premiumEnabled !== "boolean") {
          throw new AppError(
            400,
            "Premium enablement must be a boolean.",
            "INVALID_PREMIUM_ENABLED",
          );
        }
        const enablePremium = p.premiumEnabled;
        if (
          enablePremium &&
          (!this.paymentBankSettings.upiEnabled ||
            !this.paymentBankSettings.upiId ||
            !this.paymentBankSettings.payeeName)
        ) {
          throw new AppError(
            400,
            "Configure and enable a valid manual UPI receiving account before enabling Premium purchases.",
            "PREMIUM_UPI_REQUIRED",
          );
        }
        this.paymentBankSettings.premiumEnabled = enablePremium;
      }
      // Turning off or removing the receiving account automatically pauses Premium.
      if (
        !this.paymentBankSettings.upiEnabled ||
        !this.paymentBankSettings.upiId ||
        !this.paymentBankSettings.payeeName
      ) {
        this.paymentBankSettings.premiumEnabled = false;
      }
      if (p.refundPolicyText !== undefined) {
        this.paymentBankSettings.refundPolicyText = p.refundPolicyText.trim().slice(0, 600);
      }
      this.paymentBankSettings.updatedAt = nowIso;
    } else if (section === "referral_config") {
      const p = patch as Partial<ReferralConfigSettings>;
      if (p.enabled !== undefined) this.referralConfigSettings.enabled = Boolean(p.enabled);
      if (p.rewardAmountInr !== undefined) {
        const amt = Math.round(Number(p.rewardAmountInr));
        if (!Number.isFinite(amt) || amt < 0 || amt > 500) {
          throw new AppError(400, "Referral reward must be between ₹0 and ₹500.", "INVALID_AMOUNT");
        }
        this.referralConfigSettings.rewardAmountInr = amt;
      }
      if (p.rules !== undefined && Array.isArray(p.rules)) {
        this.referralConfigSettings.rules = p.rules
          .map((r) => String(r).trim().slice(0, 220))
          .filter(Boolean)
          .slice(0, 8);
      }
      this.referralConfigSettings.updatedAt = nowIso;
    } else if (section === "group_config") {
      const p = patch as Partial<GroupConfigSettings>;
      if (p.officialEntryFeeInr !== undefined) {
        const fee = Math.max(0, Math.min(199, Math.round(Number(p.officialEntryFeeInr))));
        this.groupConfigSettings.officialEntryFeeInr = fee;
        for (const g of this.groups.values()) {
          if (g.isOfficial) g.entryFeeInr = fee;
        }
      }
      if (p.userCreationFeeInr !== undefined) {
        const fee = Math.max(0, Math.min(10, Math.round(Number(p.userCreationFeeInr))));
        this.groupConfigSettings.userCreationFeeInr = fee;
        this.groupCreationFeeInr = fee;
      }
      if (p.maxUserEntryFeeInr !== undefined) {
        this.groupConfigSettings.maxUserEntryFeeInr = Math.max(
          0,
          Math.min(10, Math.round(Number(p.maxUserEntryFeeInr))),
        );
      }
      if (p.allowUserGroupCreation !== undefined) {
        this.groupConfigSettings.allowUserGroupCreation = Boolean(p.allowUserGroupCreation);
      }
      this.groupConfigSettings.updatedAt = nowIso;
    } else if (section === "download_maintenance") {
      const p = patch as Partial<DownloadMaintenanceSettings>;
      if (p.maintenanceMode !== undefined) {
        this.downloadMaintenanceSettings.maintenanceMode = Boolean(p.maintenanceMode);
      }
      if (p.maintenanceMessage !== undefined) {
        this.downloadMaintenanceSettings.maintenanceMessage = p.maintenanceMessage
          .trim()
          .slice(0, 320);
      }
      if (p.maintenanceEndEstimate !== undefined) {
        this.downloadMaintenanceSettings.maintenanceEndEstimate = p.maintenanceEndEstimate
          .trim()
          .slice(0, 80);
      }
      if (p.androidAppEnabled !== undefined) {
        this.downloadMaintenanceSettings.androidAppEnabled = Boolean(p.androidAppEnabled);
      }
      this.downloadMaintenanceSettings.updatedAt = nowIso;
    } else if (section === "content_pages") {
      const p = patch as Partial<ContentPagesSettings>;
      if (p.homepageHeroTitle !== undefined) {
        this.contentPagesSettings.homepageHeroTitle = p.homepageHeroTitle.trim().slice(0, 140);
      }
      if (p.homepageHeroSubtitle !== undefined) {
        this.contentPagesSettings.homepageHeroSubtitle = p.homepageHeroSubtitle
          .trim()
          .slice(0, 280);
      }
      if (p.aboutTitle !== undefined) {
        this.contentPagesSettings.aboutTitle = p.aboutTitle.trim().slice(0, 120);
      }
      if (p.aboutBody !== undefined) {
        this.contentPagesSettings.aboutBody = p.aboutBody.trim().slice(0, 6000);
      }
      if (p.termsTitle !== undefined) {
        this.contentPagesSettings.termsTitle = p.termsTitle.trim().slice(0, 120);
      }
      if (p.termsBody !== undefined) {
        this.contentPagesSettings.termsBody = p.termsBody.trim().slice(0, 8000);
      }
      if (p.privacyTitle !== undefined) {
        this.contentPagesSettings.privacyTitle = p.privacyTitle.trim().slice(0, 120);
      }
      if (p.privacyBody !== undefined) {
        this.contentPagesSettings.privacyBody = p.privacyBody.trim().slice(0, 8000);
      }
      if (p.guidelinesTitle !== undefined) {
        this.contentPagesSettings.guidelinesTitle = p.guidelinesTitle.trim().slice(0, 120);
      }
      if (p.guidelinesBody !== undefined) {
        this.contentPagesSettings.guidelinesBody = p.guidelinesBody.trim().slice(0, 6000);
      }
      if (p.safetyTitle !== undefined) {
        this.contentPagesSettings.safetyTitle = p.safetyTitle.trim().slice(0, 120);
      }
      if (p.safetyBody !== undefined) {
        this.contentPagesSettings.safetyBody = p.safetyBody.trim().slice(0, 6000);
      }
      if (p.defaultLanguage !== undefined) {
        this.contentPagesSettings.defaultLanguage =
          p.defaultLanguage.trim().slice(0, 40) || "English";
      }
      this.contentPagesSettings.updatedAt = nowIso;
    } else if (section === "notification_config") {
      const p = patch as Partial<NotificationConfigSettings>;
      if (p.notificationsEnabled !== undefined) {
        this.notificationConfigSettings.notificationsEnabled = Boolean(p.notificationsEnabled);
      }
      if (p.friendOnlineNotificationsEnabled !== undefined) {
        this.notificationConfigSettings.friendOnlineNotificationsEnabled = Boolean(
          p.friendOnlineNotificationsEnabled,
        );
      }
      if (p.announcementsEnabled !== undefined) {
        this.notificationConfigSettings.announcementsEnabled = Boolean(p.announcementsEnabled);
      }
      if (p.defaultShowMessagePreview !== undefined) {
        this.notificationConfigSettings.defaultShowMessagePreview = Boolean(
          p.defaultShowMessagePreview,
        );
      }
      this.notificationConfigSettings.updatedAt = nowIso;
    }

    this.settingsVersions[section] += 1;
    this.pushSettingsSnapshot(
      admin,
      section,
      note || `Updated ${section.replace("_", " ")} (v${this.settingsVersions[section]})`,
    );
    this.recordAuditLog(admin, `update_website_settings_${section}`, "website_settings", section, {
      version: this.settingsVersions[section],
      note,
    });
    this.broadcastWebsiteConfig();
    return this.getAdminWebsiteConfig(admin);
  }

  adminRestoreWebsiteSettingsVersion(
    admin: StoredUser,
    historyId: string,
    confirmSecret?: string,
  ): AdminWebsiteConfig {
    this.requireAdmin(admin);
    const entry = this.settingsHistory.find((h) => h.id === historyId);
    if (!entry) throw new AppError(404, "Settings version not found.", "HISTORY_NOT_FOUND");
    if (entry.section === "payments_bank") {
      this.verifySensitiveAuth(admin, confirmSecret);
    }

    const snap = entry.value;
    if (entry.section === "branding") {
      this.brandingSettings = {
        ...(snap as BrandingSettings),
        updatedAt: new Date().toISOString(),
      };
    } else if (entry.section === "chat_experience") {
      const val = snap as ChatExperienceSettings;
      this.chatExperienceSettings = {
        ...val,
        skipMessages: [...(val.skipMessages ?? [])],
        updatedAt: new Date().toISOString(),
      };
    } else if (entry.section === "payments_bank") {
      const val = snap as PaymentBankSettings;
      this.paymentBankSettings = {
        ...val,
        maskedBankAccountNumber: maskBankAccountNumber(val.bankAccountNumber ?? ""),
        quickTopupAmounts: [...(val.quickTopupAmounts ?? [100, 200, 500, 1000])],
        updatedAt: new Date().toISOString(),
      };
      this.premiumSettings.upiId = this.paymentBankSettings.upiId;
      this.premiumSettings.payeeName = this.paymentBankSettings.payeeName;
      this.premiumSettings.qrImageUrl = this.paymentBankSettings.qrImageUrl;
    } else if (entry.section === "referral_config") {
      const val = snap as ReferralConfigSettings;
      this.referralConfigSettings = {
        ...val,
        rules: [...(val.rules ?? [])],
        updatedAt: new Date().toISOString(),
      };
    } else if (entry.section === "group_config") {
      this.groupConfigSettings = {
        ...(snap as GroupConfigSettings),
        updatedAt: new Date().toISOString(),
      };
    } else if (entry.section === "download_maintenance") {
      this.downloadMaintenanceSettings = {
        ...(snap as DownloadMaintenanceSettings),
        updatedAt: new Date().toISOString(),
      };
    } else if (entry.section === "content_pages") {
      this.contentPagesSettings = {
        ...(snap as ContentPagesSettings),
        updatedAt: new Date().toISOString(),
      };
    } else if (entry.section === "notification_config") {
      this.notificationConfigSettings = {
        ...(snap as NotificationConfigSettings),
        updatedAt: new Date().toISOString(),
      };
    }

    this.settingsVersions[entry.section] += 1;
    this.pushSettingsSnapshot(admin, entry.section, `Restored from v${entry.version}`);
    this.recordAuditLog(admin, "restore_website_settings", "website_settings", entry.section, {
      restoredFromVersion: entry.version,
      newVersion: this.settingsVersions[entry.section],
    });
    this.broadcastWebsiteConfig();
    return this.getAdminWebsiteConfig(admin);
  }

  adminBroadcastAnnouncement(
    admin: StoredUser,
    input: {
      title: string;
      body: string;
      targetUrl?: string;
      audience?: "all" | "adult" | "teen" | "premium";
    },
  ): { sentCount: number } {
    this.requireAdmin(admin);
    const title = input.title.trim().slice(0, 100);
    const body = input.body.trim().slice(0, 500);
    if (title.length < 2 || body.length < 3) {
      throw new AppError(
        400,
        "Announcement title and message are required.",
        "INVALID_ANNOUNCEMENT",
      );
    }
    const targetUrl = input.targetUrl?.trim().startsWith("/")
      ? input.targetUrl.trim()
      : "/notifications";
    const audience = input.audience ?? "all";

    let sentCount = 0;
    for (const u of this.users.values()) {
      if (u.role === "super_admin" || u.isBanned || u.accountStatus !== "active") continue;
      if (audience === "adult" && u.ageGroup !== "adult") continue;
      if (audience === "teen" && u.ageGroup !== "teen") continue;
      if (audience === "premium" && !this.isUserPremiumActive(u)) continue;

      const sent = this.pushNotification(u.id, {
        type: "announcement",
        title: `[Announcement] ${title}`,
        body,
        targetUrl,
        metadata: { fromAdminId: admin.id, isAnnouncement: true },
      });
      if (sent) sentCount++;
    }

    this.recordAuditLog(admin, "broadcast_announcement", "announcement", crypto.randomUUID(), {
      title,
      audience,
      sentCount,
    });
    return { sentCount };
  }

  // ==================== APP DOWNLOAD SETTINGS & ADMIN AUDIT LOGS ====================

  getAppDownloadSettings(): AppDownloadSettings {
    return { ...this.appDownloadSettings };
  }

  getPublicAppDownloadSettings(): AppDownloadSettings {
    const settings = this.appDownloadSettings;
    let downloadUrl: string | null = null;
    if (
      this.downloadMaintenanceSettings.androidAppEnabled &&
      settings.isPublished &&
      settings.downloadUrl
    ) {
      try {
        downloadUrl = this.validatePublicDownloadUrl(settings.downloadUrl);
      } catch {
        downloadUrl = null;
      }
    }
    const isPublished = Boolean(downloadUrl);
    return {
      version: isPublished ? settings.version : "",
      releaseNotes: isPublished ? settings.releaseNotes : "",
      installInstructions: isPublished ? settings.installInstructions : "",
      announcement: settings.announcement,
      downloadUrl,
      isPublished,
      updatedAt: settings.updatedAt,
    };
  }

  private validatePublicDownloadUrl(raw: string | null | undefined): string | null {
    if (raw === undefined || raw === null || (typeof raw === "string" && raw.trim() === "")) {
      return null;
    }
    if (typeof raw !== "string" || raw.length > 2048) {
      throw new AppError(400, "Enter a valid HTTPS APK download URL.", "INVALID_URL");
    }

    try {
      const parsed = new URL(raw.trim());
      const host = parsed.hostname.toLowerCase();
      const privateIpv4 =
        /^(?:0|10|127|169\.254|192\.168)\./.test(host) || /^172\.(?:1[6-9]|2\d|3[01])\./.test(host);
      if (
        parsed.protocol !== "https:" ||
        !host ||
        !host.includes(".") ||
        parsed.username ||
        parsed.password ||
        host === "localhost" ||
        host.endsWith(".localhost") ||
        host.endsWith(".local") ||
        host.endsWith(".internal") ||
        privateIpv4 ||
        host.startsWith("[")
      ) {
        throw new AppError(400, "APK download URL must be a public HTTPS link.", "INVALID_URL");
      }
      const normalized = parsed.toString();
      if (normalized.length > 600) {
        throw new AppError(400, "APK download URL is too long.", "INVALID_URL");
      }
      return normalized;
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(400, "Enter a valid public HTTPS APK download URL.", "INVALID_URL");
    }
  }

  adminUpdateDownloadSettings(
    admin: StoredUser,
    patch: Partial<AppDownloadSettings>,
  ): AppDownloadSettings {
    this.requireAdmin(admin);
    if (patch.version !== undefined) {
      if (typeof patch.version !== "string") {
        throw new AppError(400, "Enter a valid app version.", "INVALID_VERSION");
      }
      this.appDownloadSettings.version = patch.version.trim().slice(0, 24);
    }
    if (patch.releaseNotes !== undefined) {
      if (typeof patch.releaseNotes !== "string") {
        throw new AppError(400, "Enter valid release notes.", "INVALID_RELEASE_NOTES");
      }
      this.appDownloadSettings.releaseNotes = patch.releaseNotes.trim().slice(0, 1200);
    }
    if (patch.installInstructions !== undefined) {
      if (typeof patch.installInstructions !== "string") {
        throw new AppError(400, "Enter valid installation instructions.", "INVALID_INSTRUCTIONS");
      }
      this.appDownloadSettings.installInstructions = patch.installInstructions
        .trim()
        .slice(0, 1200);
    }
    if (patch.announcement !== undefined) {
      if (typeof patch.announcement !== "string") {
        throw new AppError(400, "Enter a valid app announcement.", "INVALID_ANNOUNCEMENT");
      }
      this.appDownloadSettings.announcement = patch.announcement.trim().slice(0, 300);
    }
    if (patch.downloadUrl !== undefined) {
      this.appDownloadSettings.downloadUrl = this.validatePublicDownloadUrl(patch.downloadUrl);
    }
    if (patch.isPublished !== undefined && typeof patch.isPublished !== "boolean") {
      throw new AppError(
        400,
        "Choose whether the APK release is published.",
        "INVALID_PUBLISH_STATE",
      );
    }
    if (patch.isPublished !== undefined) {
      this.appDownloadSettings.isPublished =
        patch.isPublished && Boolean(this.appDownloadSettings.downloadUrl);
    }
    this.appDownloadSettings.updatedAt = new Date().toISOString();
    this.recordAuditLog(admin, "update_app_download_settings", "app_download", "1", {
      version: this.appDownloadSettings.version,
      isPublished: this.appDownloadSettings.isPublished,
    });
    return this.getAppDownloadSettings();
  }

  private recordAuditLog(
    admin: StoredUser,
    action: string,
    targetType: string,
    targetId: string,
    details: Record<string, unknown>,
  ) {
    this.auditLogs.unshift({
      id: crypto.randomUUID(),
      adminUserId: admin.id,
      adminLabel: admin.username || admin.email || "Admin",
      action,
      targetType,
      targetId,
      details,
      createdAt: new Date().toISOString(),
    });
    if (this.auditLogs.length > 500) {
      this.auditLogs = this.auditLogs.slice(0, 500);
    }
  }
}

const globalKey = Symbol.for("girlloop.server.store.v2");
const g = globalThis as Record<symbol, GirlLoopStore | undefined>;
export const serverStore = g[globalKey] ?? (g[globalKey] = new GirlLoopStore());
