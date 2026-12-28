export type AgeGroup = "teen" | "adult";

/** Version identifier for the explicit, user-entered 18+ declaration. */
export const AGE_DECLARATION_CONSENT_VERSION = "age-declaration-v1";
export const TERMS_PRIVACY_CONSENT_VERSION = "terms-privacy-v1";

// "not_applicable" is reserved for operations-only accounts; user signup rejects it.
export type GenderCategory = "male" | "female" | "gay" | "lesbian" | "both" | "not_applicable";

export type ProfileIdentity =
  "male" | "female" | "transgender" | "non_binary" | "prefer_not_to_say" | "self_described";

export type PremiumStatus = "free" | "pending" | "active" | "expired" | "revoked";

export type ChatTheme = "default" | "royal-gold" | "midnight-violet" | "aurora-blue";

export type ProfileTheme = "default" | "gold-aura" | "velvet-purple" | "sapphire-glow";

export type UserRole = "super_admin" | "admin" | "moderator" | "support_agent" | "user";

export type AccountStatus = "active" | "suspended" | "temp_blocked" | "banned";

export type PrivacySettings = {
  dms: boolean;
  online: boolean;
  interests: boolean;
  filter: boolean;
  links: boolean;
};

export type NotificationPreferences = {
  directMessages: boolean;
  friendRequests: boolean;
  friendOnline: boolean;
  groups: boolean;
  premium: boolean;
  wallet: boolean;
  referrals: boolean;
  reports: boolean;
  announcements: boolean;
  showMessagePreview: boolean;
};

export type PreferredMatchGender = "any" | GenderCategory;

export type PreferredAdultAgeRange = "any" | "18-22" | "23-27" | "28-35" | "36+";

export type UserProfile = {
  id: string;
  email: string;
  username: string;
  displayName?: string;
  bio: string;
  avatarUrl: string | null;
  ageGroup: AgeGroup;
  ageYears?: number | null;
  gender: GenderCategory;
  profileIdentity: ProfileIdentity | null;
  profileIdentityCustom: string;
  showIdentityOnProfile: boolean;
  ageLocked: boolean;
  /** True only after an independent provider-backed age-assurance result. */
  ageVerified: boolean;
  ageVerifiedAt: string | null;
  /** User-entered age category; it is not independent verification. */
  ageDeclarationAt?: string | null;
  /** Timestamp and version of the separate adult self-declaration consent. */
  ageDeclarationConsentAt?: string | null;
  ageDeclarationConsentVersion?: string | null;
  /** Separate, versioned acceptance of Terms and Privacy Policy. */
  termsConsentAt?: string | null;
  termsConsentVersion?: string | null;
  ageVerificationSource?: "independent_provider" | null;
  isGuest: boolean;
  interests: string[];
  preferredLanguages: string[];
  preferredMatchGender: PreferredMatchGender;
  preferredMatchAgeRange: PreferredAdultAgeRange;
  referralCode: string;
  referredByUserId: string | null;
  walletBalanceInr: number;
  lastActiveAt: string;
  isPremium: boolean;
  premiumStatus: PremiumStatus;
  premiumPlanName: string | null;
  premiumActivatedAt: string | null;
  premiumExpiresAt: string | null;
  premiumAutoRenew: boolean;
  chatTheme: ChatTheme;
  profileTheme: ProfileTheme;
  role: UserRole;
  accountStatus: AccountStatus;
  suspendedUntil: string | null;
  moderationReason: string;
  moderationNotes?: string;
  chatRestricted: boolean;
  groupRestricted: boolean;
  callRestricted: boolean;
  randomVideoRestricted: boolean;
  isBanned: boolean;
  chatSkipCount: number;
  privacySettings: PrivacySettings;
  notificationPreferences: NotificationPreferences;
  createdAt: string;
};

export type PublicUserSummary = {
  id: string;
  username: string;
  displayName?: string;
  bio: string;
  avatarUrl: string | null;
  ageGroup: AgeGroup;
  ageYears?: number | null;
  gender: GenderCategory;
  profileIdentity?: ProfileIdentity | null;
  profileIdentityCustom?: string;
  showIdentityOnProfile?: boolean;
  interests: string[];
  sharedInterests: string[];
  preferredLanguages: string[];
  isPremium: boolean;
  profileTheme: ProfileTheme;
  online: boolean;
  lastActiveAt?: string | null;
  isGuest?: boolean;
  callRestricted: boolean;
  randomVideoRestricted?: boolean;
  isBanned: boolean;
};

export type FriendRequestItem = {
  id: string;
  direction: "incoming" | "outgoing";
  status: "pending" | "accepted" | "declined";
  user: PublicUserSummary;
  createdAt: string;
};

export type DirectMessage = {
  id: string;
  senderId: string;
  recipientId: string;
  body: string;
  createdAt: string;
  readAt?: string | null;
};

export type CallType = "audio" | "video";

export type CallStatus =
  | "calling"
  | "ringing"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "declined"
  | "missed"
  | "busy"
  | "ended"
  | "failed";

export type CallSession = {
  id: string;
  callerId: string;
  calleeId: string;
  callType: CallType;
  status: CallStatus;
  startedAt: string;
  answeredAt: string | null;
  endedAt: string | null;
  durationSeconds: number;
  endReason: string | null;
  peer?: PublicUserSummary;
};

export type RandomVideoStatus = "connecting" | "connected" | "reconnecting" | "ended" | "failed";

export type RandomVideoSession = {
  id: string;
  callerId: string;
  calleeId: string;
  status: RandomVideoStatus;
  startedAt: string;
  connectedAt: string | null;
  endedAt: string | null;
  durationSeconds: number;
  endReason: string | null;
  peer?: PublicUserSummary;
};

export type RandomVideoAvailability = {
  enabled: boolean;
  eligible: boolean;
  reasonIfBlocked: string | null;
  waitingCount: number;
  activeSessionsCount: number;
};

export type RandomChatMessage = {
  id: string;
  sessionId: string;
  senderId: string;
  body: string;
  createdAt: string;
};

export type RandomChatSession = {
  id: string;
  userAId: string;
  userBId: string;
  status: "connected" | "ended";
  startedAt: string;
  endedAt: string | null;
  endReason: string | null;
  peer?: PublicUserSummary;
  messages: RandomChatMessage[];
};

export type RandomChatSkipResult = {
  status: "searching" | "matched";
  session: RandomChatSession | null;
  chatSkipCount: number;
  showPremiumPromo: boolean;
  skipMessage: string | null;
  skipDurationMs: number;
};

export type CallSignalType =
  "offer" | "answer" | "ice-candidate" | "ringing" | "renegotiate" | "media-state" | "hangup";

export type CallSignalPayload = {
  callId: string;
  senderId: string;
  recipientId: string;
  signalType: CallSignalType;
  payload: Record<string, unknown>;
  createdAt: string;
};

export type RandomVideoSignalPayload = {
  sessionId: string;
  senderId: string;
  recipientId: string;
  signalType: Exclude<CallSignalType, "ringing">;
  payload: Record<string, unknown>;
  createdAt: string;
};

export type CallReportStatus = "open" | "reviewed" | "dismissed" | "action_taken";

export type CallReport = {
  id: string;
  source: "friend_call" | "random_video" | "profile";
  reporterId: string;
  reporterUsername: string;
  reportedUserId: string;
  reportedUsername: string;
  callId: string | null;
  callType: CallType | "random_video" | null;
  reason: string;
  details: string;
  status: CallReportStatus;
  adminNotes: string;
  createdAt: string;
  reviewedAt: string | null;
};

export type AgeSupportRequest = {
  id: string;
  userId: string;
  username: string;
  currentAgeGroup: AgeGroup;
  requestedAgeGroup: AgeGroup;
  reason: string;
  status: "open" | "approved" | "rejected";
  adminNotes: string;
  createdAt: string;
  reviewedAt: string | null;
};

export type AppNotificationType =
  | "missed_audio_call"
  | "missed_video_call"
  | "friend_request"
  | "friend_accepted"
  | "direct_message"
  | "friend_online"
  | "group_join"
  | "group_invite"
  | "premium_approved"
  | "premium_expiring"
  | "wallet_credit"
  | "wallet_debit"
  | "referral_reward"
  | "report_reviewed"
  | "announcement"
  | "system"
  | "moderation";

export type AppNotification = {
  id: string;
  userId: string;
  type: AppNotificationType;
  title: string;
  body: string;
  targetUrl?: string | null;
  metadata: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
};

export type CallingProviderMode = "webrtc-stun-only" | "webrtc-stun-turn" | "metered" | "twilio";

export type CallingSettings = {
  audioCallingEnabled: boolean;
  videoCallingEnabled: boolean;
  randomVideoEnabled: boolean;
  providerMode: CallingProviderMode;
  stunUrls: string[];
  turnUrls: string[];
  maxRingSeconds: number;
  updatedAt: string;
};

export type ModerationSettings = {
  minAge: number;
  strictAgeSeparation: boolean;
  randomVideoAdultOnly: boolean;
  filterOffensiveLanguage: boolean;
  blockStrangersLinks: boolean;
  autoRestrictThreshold: number;
  updatedAt: string;
};

export type PremiumFeatureKey =
  | "advancedMatching"
  | "interestConnections"
  | "advancedFilters"
  | "priorityConnections"
  | "premiumBadge"
  | "exclusiveChatThemes"
  | "enhancedProfileCustomization"
  | "prioritySupport";

export type PremiumFeatureFlags = Record<PremiumFeatureKey, boolean>;

export type PremiumSettings = {
  priceInr: number;
  durationDays: number;
  upiId: string;
  payeeName: string;
  qrImageUrl: string | null;
  premiumEnabled: boolean;
  features: PremiumFeatureFlags;
  updatedAt: string;
};

export type PremiumPaymentRequest = {
  id: string;
  userId: string;
  username: string;
  email: string;
  utrNumber: string;
  amountInr: number;
  kind: "subscription" | "renewal";
  paymentApp: string;
  status: "pending" | "approved" | "rejected";
  adminNotes: string;
  createdAt: string;
  reviewedAt: string | null;
};

export type PremiumSupportTicket = {
  id: string;
  userId: string;
  username: string;
  isPriority: boolean;
  subject: string;
  message: string;
  status: "open" | "in_progress" | "resolved";
  adminReply: string;
  createdAt: string;
  updatedAt: string;
};

export type PremiumStats = {
  activePremiumUsers: number;
  pendingPaymentRequests: number;
  approvedPaymentRequests: number;
  totalRevenueInr: number;
  expiredOrRevokedUsers: number;
  openSupportTickets: number;
};

export type WalletTransactionKind = "credit" | "debit" | "refund";

export type WalletTransactionPurpose =
  | "topup_gateway"
  | "topup_upi"
  | "premium_purchase"
  | "group_entry"
  | "group_creation"
  | "referral_reward"
  | "admin_adjustment"
  | "refund";

export type WalletTransactionStatus = "pending" | "succeeded" | "failed" | "refunded";

export type WalletTransaction = {
  id: string;
  userId: string;
  username?: string;
  kind: WalletTransactionKind;
  purpose: WalletTransactionPurpose;
  amountInr: number;
  status: WalletTransactionStatus;
  referenceId: string;
  utrNumber: string | null;
  description: string;
  createdAt: string;
  reviewedAt: string | null;
};

export type WalletCreditRequest = {
  id: string;
  userEmail: string;
  userId: string;
  username: string;
  amountInr: number;
  reason: string;
  status: "pending" | "approved" | "rejected";
  adminNote: string;
  reviewedByEmail: string | null;
  reviewedAt: string | null;
  createdAt: string;
};

export type PaymentOrder = {
  id: string;
  userId: string;
  provider: "test_gateway" | "upi_manual";
  purpose: "wallet_topup" | "premium_subscription";
  amountInr: number;
  currency: "INR";
  status: "created" | "pending_verification" | "paid" | "failed" | "refunded";
  providerOrderId: string;
  providerPaymentId: string | null;
  utrNumber: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PublicBankTransferInfo = {
  accountHolderName: string;
  bankName: string;
  maskedAccountNumber: string;
  ifscCode: string;
  accountType: string;
  branchName: string;
  instructions: string;
};

export type WalletOverview = {
  userId: string;
  balanceInr: number;
  totalCreditedInr: number;
  totalDebitedInr: number;
  totalAddedInr: number;
  totalSpentInr: number;
  totalReferralRewardsInr: number;
  minTopupInr: number;
  quickTopupAmounts: number[];
  paymentMode: "test" | "live";
  upiId: string;
  upiLink: string;
  payeeName: string;
  qrImageUrl: string | null;
  upiInstructions: string;
  upiEnabled: boolean;
  gatewayEnabled: boolean;
  bankTransferEnabled: boolean;
  bankDetails: PublicBankTransferInfo | null;
  refundPolicyText: string;
  transactions: WalletTransaction[];
  pendingOrders: PaymentOrder[];
};

export type GroupVisibility = "public" | "private";

export type GroupStatus = "active" | "pending_review" | "suspended" | "deleted";

export type CommunityGroup = {
  id: string;
  slug: string | null;
  name: string;
  description: string;
  category: string;
  coverImageUrl: string | null;
  rules: string[];
  isOfficial: boolean;
  visibility: GroupVisibility;
  /** The age-separated audience this Group belongs to. */
  ageSpace?: AgeGroup;
  entryFeeInr: number;
  creationFeeInr: number;
  ownerUserId: string | null;
  ownerUsername: string | null;
  status: GroupStatus;
  isEnabled: boolean;
  memberCount: number;
  myMembershipStatus: "active" | "pending" | "declined" | "removed" | "left" | null;
  myRole: "owner" | "member" | null;
  createdAt: string;
  updatedAt: string;
};

export type GroupMemberSummary = {
  userId: string;
  username: string;
  avatarUrl: string | null;
  isPremium: boolean;
  role: "owner" | "member";
  status: "active" | "pending";
  joinedAt: string;
};

export type GroupMessage = {
  id: string;
  groupId: string;
  senderId: string;
  senderUsername: string;
  senderIsPremium: boolean;
  ageSpace: AgeGroup;
  body: string;
  createdAt: string;
};

export type GroupReport = {
  id: string;
  groupId: string;
  groupName: string;
  messageId: string | null;
  reporterId: string;
  reporterUsername: string;
  reason: string;
  details: string;
  status: CallReportStatus;
  adminNotes: string;
  createdAt: string;
  reviewedAt: string | null;
};

export type ReferralStatus = "pending" | "qualified" | "rewarded" | "reversed" | "rejected";

export type ReferralRecord = {
  id: string;
  referrerUserId: string;
  referrerUsername: string;
  referredUserId: string;
  referredUsername: string;
  referralCode: string;
  status: ReferralStatus;
  rewardAmountInr: number;
  qualifyingPaymentRef: string | null;
  reversedReason: string | null;
  createdAt: string;
  rewardedAt: string | null;
  reversedAt: string | null;
};

export type ReferralOverview = {
  referralCode: string;
  rewardPerConversionInr: number;
  referralsEnabled: boolean;
  totalReferrals: number;
  pendingReferrals: number;
  rewardedReferrals: number;
  totalEarnedInr: number;
  referrals: ReferralRecord[];
  rules: string[];
};

export type AdSlotLocation = "homepage_banner" | "dashboard_card" | "groups_page";
export type AdProviderMode = "custom_sponsor" | "adsense_env" | "gam_env";
export type AdAudience = "all_safe" | "adult_only";

export type AdPlacement = {
  id: string;
  slot: AdSlotLocation;
  title: string;
  description: string;
  ctaLabel: string;
  targetUrl: string;
  imageUrl: string | null;
  providerPlacementId: string | null;
  audience: AdAudience;
  isEnabled: boolean;
  impressions: number;
  clicks: number;
  createdAt: string;
  updatedAt: string;
};

export type AdConfig = {
  adsEnabled: boolean;
  providerMode: AdProviderMode;
  placements: AdPlacement[];
  updatedAt: string;
};

export type AppDownloadSettings = {
  version: string;
  releaseNotes: string;
  installInstructions: string;
  announcement: string;
  downloadUrl: string | null;
  isPublished: boolean;
  updatedAt: string;
};

export type AdminAuditLog = {
  id: string;
  adminUserId: string;
  adminLabel: string;
  action: string;
  targetType: string;
  targetId: string;
  details: Record<string, unknown>;
  createdAt: string;
};

// ==================== CENTRALIZED SUPER ADMIN WEBSITE SETTINGS ====================

export type WebsiteSettingsSection =
  | "branding"
  | "chat_experience"
  | "payments_bank"
  | "referral_config"
  | "group_config"
  | "download_maintenance"
  | "content_pages"
  | "notification_config";

export type BrandingSettings = {
  appName: string;
  tagline: string;
  logoUrl: string | null;
  faviconUrl: string | null;
  appIconUrl: string | null;
  homepageBannerUrl: string | null;
  homepageBackgroundUrl: string | null;
  loginTitle: string;
  loginSubtitle: string;
  primaryColor: string;
  secondaryColor: string;
  buttonColor: string;
  accentColor: string;
  footerText: string;
  contactEmail: string;
  supportPhone: string;
  supportUrl: string;
  telegramUrl: string;
  instagramUrl: string;
  twitterUrl: string;
  redditUrl: string;
  discordUrl: string;
  announcementBarEnabled: boolean;
  announcementBarText: string;
  announcementBarUrl: string;
  updatedAt: string;
};

export type ChatExperienceSettings = {
  skipMessagesEnabled: boolean;
  skipMessagesRotation: "fixed" | "random";
  skipDurationMs: number;
  skipMessages: string[];
  promoEnabled: boolean;
  promoEveryNSkips: number;
  promoTitle: string;
  promoBody: string;
  promoCtaLabel: string;
  welcomeMessage: string;
  loadingMessage: string;
  emptyStateMessage: string;
  matchingMessage: string;
  noUserFoundMessage: string;
  friendRequestMessage: string;
  errorMessage: string;
  maintenanceNotice: string;
  updatedAt: string;
};

export type PaymentBankSettings = {
  upiEnabled: boolean;
  gatewayEnabled: boolean;
  walletEnabled: boolean;
  bankTransferEnabled: boolean;
  upiId: string;
  upiLink: string;
  payeeName: string;
  qrImageUrl: string | null;
  upiInstructions: string;
  bankAccountHolderName: string;
  bankName: string;
  bankAccountNumber: string;
  maskedBankAccountNumber: string;
  bankIfscCode: string;
  bankAccountType: string;
  bankBranchName: string;
  bankInstructions: string;
  minTopupInr: number;
  quickTopupAmounts: number[];
  premiumEnabled: boolean;
  premiumPriceInr: number;
  premiumDurationDays: number;
  premiumFeatures: PremiumFeatureFlags;
  refundPolicyText: string;
  updatedAt: string;
};

export type PaymentBankPublicSummary = Omit<
  PaymentBankSettings,
  "bankAccountNumber" | "premiumFeatures"
>;

export type ReferralConfigSettings = {
  enabled: boolean;
  rewardAmountInr: number;
  rules: string[];
  updatedAt: string;
};

export type GroupConfigSettings = {
  officialEntryFeeInr: number;
  userCreationFeeInr: number;
  maxUserEntryFeeInr: number;
  allowUserGroupCreation: boolean;
  updatedAt: string;
};

export type DownloadMaintenanceSettings = {
  maintenanceMode: boolean;
  maintenanceMessage: string;
  maintenanceEndEstimate: string;
  androidAppEnabled: boolean;
  updatedAt: string;
};

export type ContentPagesSettings = {
  homepageHeroTitle: string;
  homepageHeroSubtitle: string;
  aboutTitle: string;
  aboutBody: string;
  termsTitle: string;
  termsBody: string;
  privacyTitle: string;
  privacyBody: string;
  guidelinesTitle: string;
  guidelinesBody: string;
  safetyTitle: string;
  safetyBody: string;
  defaultLanguage: string;
  updatedAt: string;
};

export type NotificationConfigSettings = {
  notificationsEnabled: boolean;
  friendOnlineNotificationsEnabled: boolean;
  announcementsEnabled: boolean;
  defaultShowMessagePreview: boolean;
  updatedAt: string;
};

export type WebsiteSettingsHistoryEntry = {
  id: string;
  section: WebsiteSettingsSection;
  version: number;
  value: Record<string, unknown>;
  changedByUserId: string;
  changedByLabel: string;
  changeNote: string;
  createdAt: string;
};

export type PublicWebsiteConfig = {
  branding: BrandingSettings;
  chatExperience: ChatExperienceSettings;
  paymentSummary: PaymentBankPublicSummary;
  referralConfig: ReferralConfigSettings;
  groupConfig: GroupConfigSettings;
  downloadMaintenance: DownloadMaintenanceSettings;
  contentPages: ContentPagesSettings;
  notificationConfig: NotificationConfigSettings;
  versions: Record<WebsiteSettingsSection, number>;
};

export type AdminWebsiteConfig = {
  branding: BrandingSettings;
  chatExperience: ChatExperienceSettings;
  paymentBank: PaymentBankSettings;
  referralConfig: ReferralConfigSettings;
  groupConfig: GroupConfigSettings;
  downloadMaintenance: DownloadMaintenanceSettings;
  contentPages: ContentPagesSettings;
  notificationConfig: NotificationConfigSettings;
  versions: Record<WebsiteSettingsSection, number>;
  history: WebsiteSettingsHistoryEntry[];
};

export type RealActiveUserAnalytics = {
  onlineNow: number;
  activeLast5Min: number;
  activeLast24Hours: number;
  totalRegisteredUsers: number;
  newRegistrationsToday: number;
  activeRandomTextSessions: number;
  activeRandomVideoSessions: number;
  activeFriendCalls: number;
  activeChatSessionsTotal: number;
  activeGroupMembersCount: number;
  updatedAt: string;
};

export type CallStats = {
  totalCalls: number;
  activeCalls: number;
  audioCalls: number;
  videoCalls: number;
  completedCalls: number;
  missedCalls: number;
  declinedCalls: number;
  averageDurationSeconds: number;
  totalUsers: number;
  registeredUsers: number;
  guestUsers: number;
  teenUsers: number;
  adultUsers: number;
  activeRandomVideoSessions: number;
  totalRandomVideoSessions: number;
  randomVideoQueueCount: number;
};

export type CallingEnvStatus = {
  supabaseConfigured: boolean;
  turnEnvConfigured: boolean;
  turnProviderName: string;
  /** Missing names only; secret values are never returned to the browser. */
  turnMissingEnvironmentVariables?: string[];
  /** Number of invalid TURN URL entries; raw server values are never returned. */
  turnInvalidUrlCount?: number;
  turnDisabledByProviderMode?: boolean;
  adminPasscodeConfigured: boolean;
  paymentGatewayMode: "disabled";
  paymentWebhookConfigured: boolean;
  adProviderConfigured: boolean;
};

export type IceServerEntry = {
  urls: string | string[];
  username?: string;
  credential?: string;
};

export type IceConfigResponse = {
  iceServers: IceServerEntry[];
  hasTurnConfigured: boolean;
  providerMode: CallingProviderMode;
};

export type PresenceSnapshot = {
  activeUsers: number;
  activeLast5Min: number;
  updatedAt: string;
};

export type RealtimeEvent =
  | { type: "connected"; userId: string }
  | { type: "presence:count"; activeUsers: number; activeLast5Min?: number; updatedAt: string }
  | { type: "presence:friend"; userId: string; online: boolean; lastActiveAt: string }
  | { type: "call:incoming"; call: CallSession; caller: PublicUserSummary }
  | { type: "call:state"; call: CallSession }
  | { type: "call:signal"; signal: CallSignalPayload }
  | { type: "random-video:matched"; session: RandomVideoSession }
  | { type: "random-video:state"; session: RandomVideoSession }
  | { type: "random-video:signal"; signal: RandomVideoSignalPayload }
  | { type: "random-chat:matched"; session: RandomChatSession }
  | { type: "random-chat:message"; message: RandomChatMessage }
  | { type: "random-chat:ended"; sessionId: string; reason: string }
  | { type: "group:message"; message: GroupMessage }
  | { type: "wallet:update"; userId: string; balanceInr: number }
  | { type: "dm:new"; message: DirectMessage }
  | { type: "friend:update" }
  | { type: "notification:new"; notification: AppNotification }
  | { type: "website-settings:update"; config: PublicWebsiteConfig }
  | {
      type: "settings:update";
      settings: CallingSettings;
      moderation?: ModerationSettings;
      premiumSettings?: PremiumSettings;
    };
