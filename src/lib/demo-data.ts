import type {
  BrandingSettings,
  ChatExperienceSettings,
  ChatTheme,
  ContentPagesSettings,
  DownloadMaintenanceSettings,
  GenderCategory,
  GroupConfigSettings,
  NotificationConfigSettings,
  NotificationPreferences,
  PaymentBankSettings,
  PreferredAdultAgeRange,
  PreferredMatchGender,
  PremiumFeatureKey,
  ProfileIdentity,
  ProfileTheme,
  ReferralConfigSettings,
  UserRole,
} from "./types";
import { BRAND_NAME, BRAND_TAGLINE } from "./brand";

export const INTERESTS = [
  "Gaming",
  "Coding",
  "Technology",
  "Music",
  "Movies",
  "Sports",
  "Study",
  "Books",
  "Travel",
  "Art",
  "Photography",
  "Fitness",
  "Entertainment",
  "Anime",
  "Food",
  "K-pop",
  "Fashion",
  "Memes",
  "Science",
];

export const SUGGESTED_INTERESTS_TOP = [
  "Gaming",
  "Coding",
  "Technology",
  "Music",
  "Movies",
  "Sports",
  "Study",
  "Books",
  "Travel",
  "Art",
  "Photography",
  "Fitness",
  "Entertainment",
] as const;

export const PROFILE_IDENTITY_OPTIONS: ReadonlyArray<{
  value: ProfileIdentity;
  label: string;
  symbol: string;
}> = [
  { value: "female", label: "Female", symbol: "♀" },
  { value: "male", label: "Male", symbol: "♂" },
  { value: "transgender", label: "Transgender", symbol: "⚧" },
  { value: "non_binary", label: "Non-binary", symbol: "NB" },
  { value: "prefer_not_to_say", label: "Prefer not to say", symbol: "•" },
  { value: "self_described", label: "Self-described", symbol: "✦" },
];

export function formatProfileIdentityBadge(
  identity?: ProfileIdentity | null,
  custom?: string | null,
  showOnProfile?: boolean,
): { label: string; symbol: string } | null {
  if (!showOnProfile || !identity) return null;
  if (identity === "self_described") {
    const clean = custom?.trim();
    if (!clean) return null;
    return { label: clean, symbol: "✦" };
  }
  const found = PROFILE_IDENTITY_OPTIONS.find((item) => item.value === identity);
  return found ? { label: found.label, symbol: found.symbol } : null;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  directMessages: true,
  friendRequests: true,
  friendOnline: true,
  groups: true,
  premium: true,
  wallet: true,
  referrals: true,
  reports: true,
  announcements: true,
  showMessagePreview: false,
};

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: "Super Admin",
  admin: "Admin",
  moderator: "Moderator",
  support_agent: "Support Agent",
  user: "User",
};

export const ROLE_PERMISSION_MATRIX: ReadonlyArray<{
  capability: string;
  super_admin: boolean;
  admin: boolean;
  moderator: boolean;
  support_agent: boolean;
  user: boolean;
}> = [
  {
    capability: "Appoint / remove Admin, Moderator & Support roles",
    super_admin: true,
    admin: false,
    moderator: false,
    support_agent: false,
    user: false,
  },
  {
    capability: "Edit UPI, QR & Bank Account payment configuration",
    super_admin: true,
    admin: true,
    moderator: false,
    support_agent: false,
    user: false,
  },
  {
    capability: "Approve/reject Wallet & Premium payments + issue Refunds",
    super_admin: true,
    admin: true,
    moderator: false,
    support_agent: false,
    user: false,
  },
  {
    capability: "Edit Global Branding, Legal Pages, Skip Messages & Maintenance",
    super_admin: true,
    admin: true,
    moderator: false,
    support_agent: false,
    user: false,
  },
  {
    capability: "Moderate reports, restrict chat/video/calls, suspend/ban users",
    super_admin: true,
    admin: true,
    moderator: true,
    support_agent: false,
    user: false,
  },
  {
    capability: "Respond to Priority Support & Age Support tickets",
    super_admin: true,
    admin: true,
    moderator: true,
    support_agent: true,
    user: false,
  },
];

export const GENDER_CATEGORIES: ReadonlyArray<{
  value: GenderCategory;
  label: string;
}> = [
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
  { value: "gay", label: "Gay" },
  { value: "lesbian", label: "Lesbian" },
  { value: "both", label: "Both" },
];

export const PREFERRED_MATCH_GENDER_OPTIONS: ReadonlyArray<{
  value: PreferredMatchGender;
  label: string;
}> = [
  { value: "any", label: "Everyone (Any)" },
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
  { value: "gay", label: "Gay" },
  { value: "lesbian", label: "Lesbian" },
  { value: "both", label: "Both" },
];

export const PREFERRED_ADULT_AGE_RANGES: ReadonlyArray<{
  value: PreferredAdultAgeRange;
  label: string;
}> = [
  { value: "any", label: "Any adult age (18+)" },
  { value: "18-22", label: "18–22 years" },
  { value: "23-27", label: "23–27 years" },
  { value: "28-35", label: "28–35 years" },
  { value: "36+", label: "36+ years" },
];

export const WALLET_QUICK_TOPUP_AMOUNTS = [100, 200, 500, 1000] as const;

export const OFFICIAL_PREMIUM_GROUP_SEEDS = [
  {
    id: "group-official-girls",
    slug: "girls-community",
    name: "Girls Community",
    description:
      "Verified supportive circle for conversations, self-care, friendships, and safe community vibes.",
    category: "Community",
    rules: [
      "Respect everyone and keep spaces welcoming",
      "Never share private contact details or pressure peers",
      "Zero harassment or hate speech",
    ],
  },
  {
    id: "group-official-gaming",
    slug: "gaming-community",
    name: "Gaming Community",
    description: "Squad up, talk RPGs, cozy sims, esports, and casual co-op sessions.",
    category: "Gaming",
    rules: [
      "Keep squad invites safe and friendly",
      "No toxic trash talk or suspicious links",
      "Use spoiler tags for new releases",
    ],
  },
  {
    id: "group-official-music",
    slug: "music-entertainment",
    name: "Music & Entertainment",
    description: "Share playlists, concerts, films, K-pop releases, and late-night soundtracks.",
    category: "Entertainment",
    rules: [
      "Share music & movie picks respectfully",
      "No pirated streams or suspicious links",
      "Celebrate diverse tastes",
    ],
  },
  {
    id: "group-official-coding",
    slug: "coding-technology",
    name: "Coding & Technology",
    description: "Build apps, trade debugging tips, learn UI design, and explore tech careers.",
    category: "Technology",
    rules: [
      "Keep advice constructive for beginners",
      "No malicious scripts or phishing links",
      "Credit open-source creators",
    ],
  },
  {
    id: "group-official-study",
    slug: "study-learning",
    name: "Study & Learning",
    description: "Co-study accountability, exam prep, language practice, and productivity tips.",
    category: "Education",
    rules: [
      "Keep rooms focused and encouraging",
      "Never trade exam answers or cheating services",
      "Stay kind during study sprints",
    ],
  },
] as const;

export const GROUP_CATEGORY_OPTIONS = [
  "Community",
  "Gaming",
  "Entertainment",
  "Technology",
  "Education",
  "Art & Design",
  "Wellness",
  "Books & Writing",
] as const;

export function formatGenderLabel(gender?: GenderCategory | null): string {
  const match = GENDER_CATEGORIES.find((item) => item.value === gender);
  return match ? match.label : "";
}

export const LANGUAGE_OPTIONS = [
  "English",
  "Hindi",
  "Spanish",
  "French",
  "Korean",
  "Japanese",
  "German",
  "Portuguese",
] as const;

export const CHAT_THEMES: ReadonlyArray<{
  id: ChatTheme;
  label: string;
  description: string;
  premiumOnly: boolean;
  accentClass: string;
  bubbleClass: string;
  surfaceClass: string;
}> = [
  {
    id: "default",
    label: "Random Loop Classic",
    description: "Clean cobalt-blue gradient theme",
    premiumOnly: false,
    accentClass: "bg-gradient-brand",
    bubbleClass: "bg-gradient-brand text-primary-foreground",
    surfaceClass: "bg-card border-border",
  },
  {
    id: "royal-gold",
    label: "Royal Gold",
    description: "Luxe dark obsidian with 24K gold accents",
    premiumOnly: true,
    accentClass: "bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-600",
    bubbleClass: "bg-gradient-to-r from-amber-500 to-yellow-500 text-slate-950 font-medium",
    surfaceClass: "bg-[#120e18] border-amber-500/30 shadow-[0_0_40px_-15px_rgba(245,158,11,0.35)]",
  },
  {
    id: "midnight-violet",
    label: "Midnight Violet",
    description: "Velvet purple aura & soft lavender highlights",
    premiumOnly: true,
    accentClass: "bg-gradient-to-r from-purple-600 via-fuchsia-500 to-indigo-500",
    bubbleClass: "bg-gradient-to-r from-purple-600 to-fuchsia-600 text-white",
    surfaceClass: "bg-[#130b20] border-purple-500/35 shadow-[0_0_40px_-15px_rgba(168,85,247,0.4)]",
  },
  {
    id: "aurora-blue",
    label: "Aurora Sapphire",
    description: "Deep electric indigo & glowing cyan edge",
    premiumOnly: true,
    accentClass: "bg-gradient-to-r from-blue-600 via-cyan-500 to-indigo-500",
    bubbleClass: "bg-gradient-to-r from-blue-600 to-cyan-500 text-white",
    surfaceClass: "bg-[#0a1224] border-cyan-500/30 shadow-[0_0_40px_-15px_rgba(6,182,212,0.35)]",
  },
];

export const PROFILE_THEMES: ReadonlyArray<{
  id: ProfileTheme;
  label: string;
  description: string;
  premiumOnly: boolean;
  frameClass: string;
}> = [
  {
    id: "default",
    label: "Standard",
    description: "Clean default profile border",
    premiumOnly: false,
    frameClass: "border-border bg-card",
  },
  {
    id: "gold-aura",
    label: "Gold Crown Aura",
    description: "Warm amber-gold frame & badge highlight",
    premiumOnly: true,
    frameClass: "border-amber-400/50 bg-gradient-to-br from-[#19130a] via-card to-[#1a1026]",
  },
  {
    id: "velvet-purple",
    label: "Velvet Purple",
    description: "Royal purple card glow",
    premiumOnly: true,
    frameClass: "border-purple-400/50 bg-gradient-to-br from-[#190d29] via-card to-[#0d1630]",
  },
  {
    id: "sapphire-glow",
    label: "Sapphire Elite",
    description: "Deep sapphire & cobalt shimmer",
    premiumOnly: true,
    frameClass: "border-blue-400/50 bg-gradient-to-br from-[#0b152c] via-card to-[#0e1c3f]",
  },
];

export const PREMIUM_FEATURES_CATALOG: ReadonlyArray<{
  key: PremiumFeatureKey;
  title: string;
  description: string;
}> = [
  {
    key: "interestConnections",
    title: "Interest-Based Discovery",
    description:
      "Use Find People Who Share Your Interests to discover friendship connections by hobbies like Coding, Gaming, Music, Sports & Study.",
  },
  {
    key: "advancedMatching",
    title: "Advanced Interest & Matching Preferences",
    description:
      "Save multi-interest preferences, filter 18+ random chat & video matches, and tailor your discovery space.",
  },
  {
    key: "advancedFilters",
    title: "Shared Interest Visibility & Filters",
    description:
      "See shared interests clearly and filter eligible connections by interests, language, and live online status.",
  },
  {
    key: "premiumBadge",
    title: "Premium Badge",
    description:
      "Display a special Gold Crown Premium badge across your profile, friends list & chats.",
  },
  {
    key: "exclusiveChatThemes",
    title: "Exclusive Themes",
    description: "Unlock Royal Gold, Midnight Violet & Aurora Sapphire chat appearances.",
  },
  {
    key: "enhancedProfileCustomization",
    title: "Enhanced Profile Customization",
    description:
      "Customize exclusive profile frames, aura borders, bio showcase & preferred languages.",
  },
  {
    key: "prioritySupport",
    title: "Priority Support",
    description: "Priority support queue for account, safety & billing inquiries.",
  },
  {
    key: "priorityConnections",
    title: "Advanced Community Discovery & Priority",
    description:
      "Priority placement in eligible community queues and rich interest discovery without bypassing safety rules.",
  },
];

export const PREMIUM_COMPARISON_ROWS = [
  { label: "Age-safe discovery, rooms & friend calls", free: "Included", premium: "Included" },
  { label: "Optional interest selection", free: "Included", premium: "Included" },
  {
    label: "Find People Who Share Your Interests",
    free: "—",
    premium: "Unlocked",
  },
  {
    label: "Random chat/video category & 18+ age preference",
    free: "—",
    premium: "Unlocked (18+)",
  },
  { label: "Shared interest & language discovery filters", free: "—", premium: "Unlocked" },
  { label: "Queue priority (same age space only)", free: "Standard", premium: "Priority" },
  { label: "Gold Crown Premium badge", free: "—", premium: "Displayed" },
  { label: "Exclusive chat & profile themes", free: "Classic only", premium: "All 4 themes" },
  { label: "Priority account & billing support", free: "Standard", premium: "Priority queue" },
] as const;

export type AgeGroup = "teen" | "adult";

export const ROOMS = [
  {
    id: "late-night",
    name: "Late Night Talks",
    topic: "For night owls who can't sleep",
    members: 0,
    group: "adult" as AgeGroup,
  },
  {
    id: "music",
    name: "Music Corner",
    topic: "Share what you're listening to",
    members: 0,
    group: "adult" as AgeGroup,
  },
  {
    id: "study",
    name: "Study Together",
    topic: "Focus sessions and homework help",
    members: 0,
    group: "teen" as AgeGroup,
  },
  {
    id: "gaming",
    name: "Gaming Lounge",
    topic: "Find teammates and talk games",
    members: 0,
    group: "teen" as AgeGroup,
  },
];

export const PREMIUM_PERKS = PREMIUM_FEATURES_CATALOG.map((item) => item.title);

export function createDefaultBrandingSettings(): BrandingSettings {
  const now = new Date().toISOString();
  return {
    appName: BRAND_NAME,
    tagline: BRAND_TAGLINE,
    logoUrl: null,
    faviconUrl: null,
    appIconUrl: null,
    homepageBannerUrl: null,
    homepageBackgroundUrl: null,
    loginTitle: `Sign in to ${BRAND_NAME}`,
    loginSubtitle: "Access friends, calls, Wallet, Groups & your verified profile.",
    primaryColor: "#2563eb",
    secondaryColor: "#6d28d9",
    buttonColor: "#2563eb",
    accentColor: "#60a5fa",
    footerText: `${BRAND_NAME} · ${BRAND_TAGLINE}`,
    contactEmail: "support@girlloop.app",
    supportPhone: "",
    supportUrl: "/safety",
    telegramUrl: "",
    instagramUrl: "",
    twitterUrl: "",
    redditUrl: "",
    discordUrl: "",
    announcementBarEnabled: false,
    announcementBarText: "",
    announcementBarUrl: "/support",
    updatedAt: now,
  };
}

export function createDefaultChatExperienceSettings(): ChatExperienceSettings {
  const now = new Date().toISOString();
  return {
    skipMessagesEnabled: true,
    skipMessagesRotation: "random",
    skipDurationMs: 3200,
    skipMessages: [
      "Keep exploring! Your next connection might be someone who shares your interests.",
      "Fresh room, fresh vibes — stay kind and curious.",
      "Great conversations start with a simple hello!",
    ],
    promoEnabled: true,
    promoEveryNSkips: 5,
    promoTitle: "Looking for more personalized connections?",
    promoBody: `Discover people who share your interests, unlock exclusive themes, and enjoy priority placement with ${BRAND_NAME} Premium.`,
    promoCtaLabel: "Explore Premium — ₹99/month",
    welcomeMessage:
      "Welcome to Random Loop! Meet people in moderated communities and connect with accepted friends.",
    loadingMessage: "Finding an age-safe match for you…",
    emptyStateMessage: "Tap Start Matching to connect with someone in your verified age space.",
    matchingMessage: "Matching you with a live online user…",
    noUserFoundMessage: "No one else is waiting right now — hang tight, we're keeping your spot!",
    friendRequestMessage: "Want to stay in touch? Send a friend request to message & call anytime.",
    errorMessage: "Something hiccupped while connecting. Please try again.",
    maintenanceNotice: "",
    updatedAt: now,
  };
}

export function createDefaultPaymentBankSettings(): PaymentBankSettings {
  const now = new Date().toISOString();
  return {
    // Manual UPI is disabled until an administrator configures and confirms
    // the receiving account. Gateway and bank-transfer payments stay disabled.
    upiEnabled: false,
    gatewayEnabled: false,
    walletEnabled: true,
    bankTransferEnabled: false,
    upiId: "",
    upiLink: "",
    payeeName: "",
    qrImageUrl: null,
    upiInstructions:
      "UPI payment instructions will appear here after an administrator configures them.",
    bankAccountHolderName: "",
    bankName: "",
    bankAccountNumber: "",
    maskedBankAccountNumber: "",
    bankIfscCode: "",
    bankAccountType: "Current",
    bankBranchName: "",
    bankInstructions:
      "Use NEFT/IMPS/RTGS only from a bank account in your own name and share the bank reference ID in support.",
    minTopupInr: 100,
    quickTopupAmounts: [100, 200, 500, 1000],
    // Premium purchase remains disabled until an administrator verifies and enables UPI.
    premiumEnabled: false,
    premiumPriceInr: 99,
    premiumDurationDays: 30,
    premiumFeatures: {
      advancedMatching: true,
      interestConnections: true,
      advancedFilters: true,
      priorityConnections: true,
      premiumBadge: true,
      exclusiveChatThemes: true,
      enhancedProfileCustomization: true,
      prioritySupport: true,
    },
    refundPolicyText: `Failed or declined paid group requests are automatically refunded to your ${BRAND_NAME} Wallet. Completed wallet transactions may be reviewed for refund by an admin.`,
    updatedAt: now,
  };
}

export function createDefaultReferralConfigSettings(): ReferralConfigSettings {
  const now = new Date().toISOString();
  return {
    enabled: true,
    rewardAmountInr: 20,
    rules: [
      "Referrals work strictly through your unique referral link — share the link directly with friends.",
      `Your friend must sign up via your referral link with a new registered ${BRAND_NAME} account.`,
      "Zero bonus is credited for registration alone — ₹20 is credited to your Wallet only after their verified ₹99 Premium purchase.",
      "Self-referrals, duplicate accounts, and reversed/failed payments never qualify.",
    ],
    updatedAt: now,
  };
}

export function createDefaultGroupConfigSettings(): GroupConfigSettings {
  const now = new Date().toISOString();
  return {
    officialEntryFeeInr: 15,
    userCreationFeeInr: 10,
    maxUserEntryFeeInr: 10,
    allowUserGroupCreation: true,
    updatedAt: now,
  };
}

export function createDefaultDownloadMaintenanceSettings(): DownloadMaintenanceSettings {
  const now = new Date().toISOString();
  return {
    maintenanceMode: false,
    maintenanceMessage: `${BRAND_NAME} is undergoing scheduled maintenance to improve your experience. Please check back soon.`,
    maintenanceEndEstimate: "",
    androidAppEnabled: true,
    updatedAt: now,
  };
}

export function createDefaultContentPagesSettings(): ContentPagesSettings {
  const now = new Date().toISOString();
  return {
    homepageHeroTitle: "Safe spaces, genuine voices, real friendships.",
    homepageHeroSubtitle:
      "Build friendships in moderated communities, stay connected through private messages, and use audio or video calls with accepted friends.",
    aboutTitle: `About ${BRAND_NAME}`,
    aboutBody: `${BRAND_NAME} is a safety-first social platform built to help teens (13–17) and adults (18+) meet friends, talk in moderated interest spaces, and connect over verified 1-on-1 messages and voice/video calls without ever mixing minor and adult spaces.`,
    termsTitle: "Terms & Conditions",
    termsBody: `By accessing or using ${BRAND_NAME}, you agree to enter your accurate age, follow our zero-harassment Community Guidelines, respect age-space separation (13–17 and 18+ strictly separated), and never engage in spam, impersonation, non-consensual recording, or payment abuse. Wallet credits are non-transferable and subject to our published refund policy.`,
    privacyTitle: "Privacy Policy",
    privacyBody: `${BRAND_NAME} stores only the essential information required to run your account safely. Voluntary profile identity labels are only shown if you explicitly opt in, direct message previews in notifications are turned off by default, online status visibility can be toggled in Settings, and minors are never exposed to adult advertisements or dating filters.`,
    guidelinesTitle: "Community Guidelines",
    guidelinesBody:
      "Be respectful, never pressure peers to share private personal details, never upload harmful links, and report inappropriate behavior immediately using the Report or Block tools.",
    safetyTitle: "Safety & Minor Protection",
    safetyBody: `${BRAND_NAME} keeps teen and adult community spaces separate. Stranger random text, audio, and video matching are unavailable while independent age assurance and required safety and privacy reviews remain incomplete. Private messaging and calls are limited to accepted friends and available age-appropriate spaces. Reports and blocks remain available for moderation.`,
    defaultLanguage: "English",
    updatedAt: now,
  };
}

export function createDefaultNotificationConfigSettings(): NotificationConfigSettings {
  const now = new Date().toISOString();
  return {
    notificationsEnabled: true,
    friendOnlineNotificationsEnabled: true,
    announcementsEnabled: true,
    defaultShowMessagePreview: false,
    updatedAt: now,
  };
}
