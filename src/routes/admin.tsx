import { createFileRoute, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Check,
  CreditCard,
  Crown,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Flag,
  Gift,
  History,
  Landmark,
  Lock,
  Megaphone,
  MessageSquare,
  Palette,
  Phone,
  QrCode,
  Radio,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  UserCheck,
  UserCog,
  Users,
  UsersRound,
  Video,
  Wallet as WalletIcon,
  Wrench,
  X,
} from "lucide-react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { toast } from "sonner";
import { AppShell, EmptyState, Panel } from "@/components/gl/AppShell";
import { useAuth } from "@/context/AuthContext";
import { ApiRequestError, apiRequest } from "@/lib/api-client";
import { parseQuickTopupAmounts } from "@/lib/payment-settings";
import {
  createDefaultBrandingSettings,
  createDefaultChatExperienceSettings,
  createDefaultContentPagesSettings,
  createDefaultDownloadMaintenanceSettings,
  createDefaultGroupConfigSettings,
  createDefaultNotificationConfigSettings,
  createDefaultPaymentBankSettings,
  createDefaultReferralConfigSettings,
  formatProfileIdentityBadge,
  INTERESTS,
  PREMIUM_FEATURES_CATALOG,
  ROLE_LABELS,
  ROLE_PERMISSION_MATRIX,
  ROOMS,
} from "@/lib/demo-data";
import { pageHead } from "@/lib/seo";
import { publicBrandName, replaceLegacyBrand } from "@/lib/brand";
import type {
  AccountStatus,
  AdAudience,
  AdConfig,
  AdPlacement,
  AdProviderMode,
  AdSlotLocation,
  AdminAuditLog,
  AdminWebsiteConfig,
  AgeGroup,
  AgeSupportRequest,
  AppDownloadSettings,
  BrandingSettings,
  CallingEnvStatus,
  CallingProviderMode,
  CallingSettings,
  CallReport,
  CallSession,
  CallStats,
  ChatExperienceSettings,
  CommunityGroup,
  ContentPagesSettings,
  DownloadMaintenanceSettings,
  GroupConfigSettings,
  GroupReport,
  GroupStatus,
  ModerationSettings,
  NotificationConfigSettings,
  PaymentBankSettings,
  PremiumFeatureFlags,
  PremiumPaymentRequest,
  PremiumSettings,
  PremiumStats,
  PremiumSupportTicket,
  RandomVideoSession,
  RealActiveUserAnalytics,
  ReferralConfigSettings,
  ReferralRecord,
  UserProfile,
  UserRole,
  WalletCreditRequest,
  WalletTransaction,
  WebsiteSettingsHistoryEntry,
  WebsiteSettingsSection,
} from "@/lib/types";

export const Route = createFileRoute("/admin")({
  head: () =>
    pageHead(
      "Admin",
      "Random Loop Super Admin control center, analytics, branding, payments, moderation & settings.",
      { noIndex: true },
    ),
  component: Admin,
});

type Tab =
  | "analytics"
  | "branding"
  | "chat_experience"
  | "payments_bank"
  | "users"
  | "roles"
  | "calling"
  | "sessions"
  | "reports"
  | "age_requests"
  | "moderation"
  | "premium"
  | "wallet"
  | "groups"
  | "referrals"
  | "ads"
  | "download"
  | "content_pages"
  | "announcements"
  | "audit"
  | "rooms"
  | "interests";

const STAFF_ROLES: ReadonlySet<UserRole> = new Set([
  "super_admin",
  "admin",
  "moderator",
  "support_agent",
]);

const NAV_ITEMS: ReadonlyArray<{
  key: Tab;
  label: string;
  icon: typeof BarChart3;
  minRoles: ReadonlyArray<UserRole>;
}> = [
  {
    key: "analytics",
    label: "Live Analytics",
    icon: BarChart3,
    minRoles: ["super_admin", "admin", "moderator", "support_agent"],
  },
  { key: "branding", label: "Branding & Theme", icon: Palette, minRoles: ["super_admin", "admin"] },
  {
    key: "chat_experience",
    label: "Chat & Skip Copy",
    icon: MessageSquare,
    minRoles: ["super_admin", "admin"],
  },
  {
    key: "payments_bank",
    label: "Wallet Credit Policy",
    icon: Landmark,
    minRoles: ["super_admin", "admin"],
  },
  {
    key: "users",
    label: "Users & Safety",
    icon: Users,
    minRoles: ["super_admin", "admin", "moderator", "support_agent"],
  },
  { key: "roles", label: "Super Admin & Roles", icon: UserCog, minRoles: ["super_admin", "admin"] },
  { key: "calling", label: "Video & Calling", icon: Video, minRoles: ["super_admin", "admin"] },
  {
    key: "sessions",
    label: "Active Sessions",
    icon: Activity,
    minRoles: ["super_admin", "admin", "moderator"],
  },
  {
    key: "reports",
    label: "Safety Reports",
    icon: Flag,
    minRoles: ["super_admin", "admin", "moderator"],
  },
  {
    key: "age_requests",
    label: "Age Support",
    icon: UserCheck,
    minRoles: ["super_admin", "admin", "moderator", "support_agent"],
  },
  {
    key: "moderation",
    label: "Moderation & Age",
    icon: ShieldCheck,
    minRoles: ["super_admin", "admin"],
  },
  {
    key: "premium",
    label: "Premium & Tickets",
    icon: CreditCard,
    minRoles: ["super_admin", "admin", "support_agent"],
  },
  { key: "wallet", label: "Wallet & Orders", icon: WalletIcon, minRoles: ["super_admin", "admin"] },
  {
    key: "groups",
    label: "Groups & Fees",
    icon: UsersRound,
    minRoles: ["super_admin", "admin", "moderator"],
  },
  { key: "referrals", label: "Referrals & Rules", icon: Gift, minRoles: ["super_admin", "admin"] },
  { key: "ads", label: "Advertisements", icon: Radio, minRoles: ["super_admin", "admin"] },
  {
    key: "download",
    label: "Download & Maintenance",
    icon: Wrench,
    minRoles: ["super_admin", "admin"],
  },
  {
    key: "content_pages",
    label: "Legal & Content Pages",
    icon: FileText,
    minRoles: ["super_admin", "admin"],
  },
  {
    key: "announcements",
    label: "Announcements & Alerts",
    icon: Megaphone,
    minRoles: ["super_admin", "admin"],
  },
  {
    key: "audit",
    label: "Audit & Rollback",
    icon: History,
    minRoles: ["super_admin", "admin", "moderator"],
  },
  {
    key: "rooms",
    label: "Rooms",
    icon: UsersRound,
    minRoles: ["super_admin", "admin", "moderator"],
  },
  {
    key: "interests",
    label: "Interests",
    icon: Tag,
    minRoles: ["super_admin", "admin", "moderator"],
  },
];

const INITIAL_STATS: CallStats = {
  totalCalls: 0,
  activeCalls: 0,
  audioCalls: 0,
  videoCalls: 0,
  completedCalls: 0,
  missedCalls: 0,
  declinedCalls: 0,
  averageDurationSeconds: 0,
  totalUsers: 0,
  registeredUsers: 0,
  guestUsers: 0,
  teenUsers: 0,
  adultUsers: 0,
  activeRandomVideoSessions: 0,
  totalRandomVideoSessions: 0,
  randomVideoQueueCount: 0,
};

const INITIAL_ANALYTICS: RealActiveUserAnalytics = {
  onlineNow: 0,
  activeLast5Min: 0,
  activeLast24Hours: 0,
  totalRegisteredUsers: 0,
  newRegistrationsToday: 0,
  activeRandomTextSessions: 0,
  activeRandomVideoSessions: 0,
  activeFriendCalls: 0,
  activeChatSessionsTotal: 0,
  activeGroupMembersCount: 0,
  updatedAt: new Date(0).toISOString(),
};

type ConfirmDialogState = {
  title: string;
  description: string;
  actionLabel: string;
  onConfirm: (secret: string) => Promise<void>;
} | null;

function readSafeImageFile(file: File, onSuccess: (dataUrl: string) => void, label = "Image") {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    toast.error(`${label} must be PNG, JPEG, or WebP (SVG files are blocked for security).`);
    return;
  }
  if (file.size > 250 * 1024) {
    toast.error(`${label} must be 250 KB or smaller.`);
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    if (typeof reader.result === "string") {
      onSuccess(reader.result);
    }
  };
  reader.readAsDataURL(file);
}

function ImageAssetField(props: {
  label: string;
  value: string | null;
  onChange: (next: string | null) => void;
  previewClass?: string;
}) {
  return (
    <div className="space-y-2 rounded-xl border border-border bg-background/50 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium">{props.label}</span>
        {props.value && (
          <button
            type="button"
            onClick={() => props.onChange(null)}
            className="inline-flex items-center gap-1 rounded-md border border-destructive/40 px-2 py-0.5 text-[11px] text-destructive hover:bg-destructive/15"
          >
            <Trash2 className="h-3 w-3" /> Clear
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {props.value ? (
          <img
            src={props.value}
            alt={props.label}
            className={
              props.previewClass ??
              "h-14 w-14 rounded-lg border border-border bg-white object-contain p-1"
            }
          />
        ) : (
          <div className="grid h-14 w-14 place-items-center rounded-lg border border-dashed border-border text-[10px] text-muted-foreground">
            None
          </div>
        )}
        <div className="min-w-0 flex-1 space-y-1.5">
          <input
            type="url"
            value={props.value?.startsWith("data:") ? "" : (props.value ?? "")}
            onChange={(e) => props.onChange(e.target.value.trim() ? e.target.value.trim() : null)}
            placeholder={
              props.value?.startsWith("data:")
                ? "Uploaded image stored (paste https:// URL to replace)"
                : "https://example.com/asset.png"
            }
            className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
          />
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border px-2.5 py-1 text-[11px] font-medium hover:bg-accent">
            <Upload className="h-3 w-3" /> Upload PNG/JPG/WebP (≤250KB)
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) readSafeImageFile(file, (url) => props.onChange(url), props.label);
                e.target.value = "";
              }}
              className="hidden"
            />
          </label>
        </div>
      </div>
    </div>
  );
}

function Admin() {
  const { user, refreshMe, envStatus } = useAuth();
  const [tab, setTab] = useState<Tab>("analytics");
  const [viewerRole, setViewerRole] = useState<UserRole>("user");

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [reports, setReports] = useState<CallReport[]>([]);
  const [ageRequests, setAgeRequests] = useState<AgeSupportRequest[]>([]);
  const [activeCalls, setActiveCalls] = useState<CallSession[]>([]);
  const [activeRandomVideos, setActiveRandomVideos] = useState<RandomVideoSession[]>([]);
  const [stats, setStats] = useState<CallStats>(INITIAL_STATS);
  const [analytics, setAnalytics] = useState<RealActiveUserAnalytics>(INITIAL_ANALYTICS);
  const [callingSettings, setCallingSettings] = useState<CallingSettings | null>(null);
  const [moderationSettings, setModerationSettings] = useState<ModerationSettings | null>(null);
  const [premiumSettings, setPremiumSettings] = useState<PremiumSettings | null>(null);
  const [premiumRequests, setPremiumRequests] = useState<PremiumPaymentRequest[]>([]);
  const [premiumTickets, setPremiumTickets] = useState<PremiumSupportTicket[]>([]);
  const [premiumStats, setPremiumStats] = useState<PremiumStats>({
    activePremiumUsers: 0,
    pendingPaymentRequests: 0,
    approvedPaymentRequests: 0,
    totalRevenueInr: 0,
    expiredOrRevokedUsers: 0,
    openSupportTickets: 0,
  });
  const [walletTransactions, setWalletTransactions] = useState<WalletTransaction[]>([]);
  const [walletCreditRequests, setWalletCreditRequests] = useState<WalletCreditRequest[]>([]);
  const [wallets, setWallets] = useState<
    Array<{ userId: string; username: string; email: string; balanceInr: number }>
  >([]);
  const [groups, setGroups] = useState<CommunityGroup[]>([]);
  const [groupReports, setGroupReports] = useState<GroupReport[]>([]);
  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);
  const [adConfig, setAdConfig] = useState<AdConfig | null>(null);
  const [appDownloadSettings, setAppDownloadSettings] = useState<AppDownloadSettings | null>(null);
  const [websiteConfig, setWebsiteConfig] = useState<AdminWebsiteConfig | null>(null);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [serverEnvStatus, setServerEnvStatus] = useState<CallingEnvStatus>(envStatus);

  // Legacy/Domain control drafts
  const [stunInput, setStunInput] = useState("");
  const [turnInput, setTurnInput] = useState("");
  const [ringSeconds, setRingSeconds] = useState(35);
  const [providerMode, setProviderMode] = useState<CallingProviderMode>("webrtc-stun-turn");
  const [minAgeInput, setMinAgeInput] = useState(13);
  const [autoThresholdInput, setAutoThresholdInput] = useState(3);
  const [ticketReplies, setTicketReplies] = useState<Record<string, string>>({});

  // Wallet adjustment form state
  const [adjustUserId, setAdjustUserId] = useState("");
  const [adjustKind, setAdjustKind] = useState<"credit" | "debit">("credit");
  const [adjustAmount, setAdjustAmount] = useState("100");
  const [adjustReason, setAdjustReason] = useState("");
  const adjustmentIdempotencyRef = useRef<{ signature: string; key: string } | null>(null);
  const [adjustmentSaving, setAdjustmentSaving] = useState(false);

  // Group fee inline edits
  const [groupFees, setGroupFees] = useState<Record<string, string>>({});

  // Ad placement form state
  const [adSlot, setAdSlot] = useState<AdSlotLocation>("homepage_banner");
  const [adTitle, setAdTitle] = useState("");
  const [adDesc, setAdDesc] = useState("");
  const [adCta, setAdCta] = useState("Learn More");
  const [adTargetUrl, setAdTargetUrl] = useState("https://");
  const [adImageUrl, setAdImageUrl] = useState("");
  const [adAudience, setAdAudience] = useState<AdAudience>("all_safe");
  const [adProviderPlacementId, setAdProviderPlacementId] = useState("");

  // Download settings state
  const [dlVersion, setDlVersion] = useState("");
  const [dlAnnouncement, setDlAnnouncement] = useState("");
  const [dlReleaseNotes, setDlReleaseNotes] = useState("");
  const [dlInstructions, setDlInstructions] = useState("");
  const [dlUrl, setDlUrl] = useState("");
  const [dlPublished, setDlPublished] = useState(false);

  // Centralized Super Admin Website Settings Drafts
  const [brandingDraft, setBrandingDraft] = useState<BrandingSettings>(
    createDefaultBrandingSettings,
  );
  const [brandingNote, setBrandingNote] = useState("");
  const [chatDraft, setChatDraft] = useState<ChatExperienceSettings>(
    createDefaultChatExperienceSettings,
  );
  const [newSkipMsg, setNewSkipMsg] = useState("");
  const [paymentDraft, setPaymentDraft] = useState<PaymentBankSettings>(
    createDefaultPaymentBankSettings,
  );
  const [quickAmountsInput, setQuickAmountsInput] = useState("100, 200, 500, 1000");
  const [paymentPackageError, setPaymentPackageError] = useState("");
  const [referralDraft, setReferralDraft] = useState<ReferralConfigSettings>(
    createDefaultReferralConfigSettings,
  );
  const [newRefRule, setNewRefRule] = useState("");
  const [groupCfgDraft, setGroupCfgDraft] = useState<GroupConfigSettings>(
    createDefaultGroupConfigSettings,
  );
  const [maintDraft, setMaintDraft] = useState<DownloadMaintenanceSettings>(
    createDefaultDownloadMaintenanceSettings,
  );
  const [contentDraft, setContentDraft] = useState<ContentPagesSettings>(
    createDefaultContentPagesSettings,
  );
  const [notifCfgDraft, setNotifCfgDraft] = useState<NotificationConfigSettings>(
    createDefaultNotificationConfigSettings,
  );
  const [savingSection, setSavingSection] = useState<WebsiteSettingsSection | null>(null);

  // Users search, filter & inspection modal
  const [userSearch, setUserSearch] = useState("");
  const [userRoleFilter, setUserRoleFilter] = useState<"all" | UserRole>("all");
  const [userStatusFilter, setUserStatusFilter] = useState<"all" | AccountStatus>("all");
  const [inspectUser, setInspectUser] = useState<UserProfile | null>(null);
  const [inspectSuspendHours, setInspectSuspendHours] = useState(24);
  const [inspectReason, setInspectReason] = useState("");
  const [inspectNotes, setInspectNotes] = useState("");
  const [inspectAuditLogs, setInspectAuditLogs] = useState<AdminAuditLog[]>([]);
  const [loadingInspectAudit, setLoadingInspectAudit] = useState(false);

  // Announcements form
  const [annTitle, setAnnTitle] = useState("");
  const [annBody, setAnnBody] = useState("");
  const [annTargetUrl, setAnnTargetUrl] = useState("/notifications");
  const [annAudience, setAnnAudience] = useState<"all" | "adult" | "teen" | "premium">("all");
  const [sendingAnn, setSendingAnn] = useState(false);

  // Audit & Version History filter
  const [auditView, setAuditView] = useState<"audit" | "history">("history");
  const [historySectionFilter, setHistorySectionFilter] = useState<"all" | WebsiteSettingsSection>(
    "all",
  );
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);

  // Sensitive Auth Confirmation Modal
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState>(null);
  const [confirmSecretInput, setConfirmSecretInput] = useState("");
  const [confirmBusy, setConfirmBusy] = useState(false);

  // Claim access form
  const [passcode, setPasscode] = useState("");
  const [claiming, setClaiming] = useState(false);

  const syncWebsiteDrafts = useCallback((cfg: AdminWebsiteConfig) => {
    setWebsiteConfig(cfg);
    setBrandingDraft(cfg.branding);
    setChatDraft(cfg.chatExperience);
    setPaymentDraft(cfg.paymentBank);
    setQuickAmountsInput(cfg.paymentBank.quickTopupAmounts.join(", "));
    setPaymentPackageError("");
    setReferralDraft(cfg.referralConfig);
    setGroupCfgDraft(cfg.groupConfig);
    setMaintDraft(cfg.downloadMaintenance);
    setContentDraft(cfg.contentPages);
    setNotifCfgDraft(cfg.notificationConfig);
  }, []);

  const loadOverview = useCallback(async () => {
    if (!user || !STAFF_ROLES.has(user.role)) return;
    try {
      const data = await apiRequest<{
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
        walletCreditRequests: WalletCreditRequest[];
        wallets: Array<{ userId: string; username: string; email: string; balanceInr: number }>;
        groups: CommunityGroup[];
        groupReports: GroupReport[];
        referrals: ReferralRecord[];
        adConfig: AdConfig;
        appDownloadSettings: AppDownloadSettings;
        websiteConfig: AdminWebsiteConfig;
        auditLogs: AdminAuditLog[];
        envStatus: CallingEnvStatus;
      }>("/api/admin/overview");
      setViewerRole(data.viewerRole ?? user.role);
      setUsers(data.users);
      setReports(data.reports);
      setAgeRequests(data.ageSupportRequests);
      setActiveCalls(data.activeCalls);
      setActiveRandomVideos(data.activeRandomVideoSessions);
      setStats(data.stats);
      setAnalytics(data.analytics ?? INITIAL_ANALYTICS);
      setCallingSettings(data.callingSettings);
      setModerationSettings(data.moderationSettings);
      setPremiumSettings(data.premiumSettings);
      setPremiumRequests(data.premiumRequests ?? []);
      setPremiumTickets(data.premiumSupportTickets);
      setPremiumStats(data.premiumStats);
      setWalletTransactions(data.walletTransactions ?? []);
      setWalletCreditRequests(data.walletCreditRequests ?? []);
      setWallets(data.wallets ?? []);
      setGroups(data.groups ?? []);
      setGroupReports(data.groupReports ?? []);
      setReferrals(data.referrals ?? []);
      setAdConfig(data.adConfig ?? null);
      setAppDownloadSettings(data.appDownloadSettings ?? null);
      if (data.websiteConfig) {
        syncWebsiteDrafts(data.websiteConfig);
      }
      setAuditLogs(data.auditLogs ?? []);
      setServerEnvStatus(data.envStatus);

      setStunInput(data.callingSettings.stunUrls.join(", "));
      setTurnInput(data.callingSettings.turnUrls.join(", "));
      setRingSeconds(data.callingSettings.maxRingSeconds);
      setProviderMode(data.callingSettings.providerMode);
      setMinAgeInput(data.moderationSettings.minAge);
      setAutoThresholdInput(data.moderationSettings.autoRestrictThreshold);

      if (data.appDownloadSettings) {
        setDlVersion(data.appDownloadSettings.version);
        setDlAnnouncement(data.appDownloadSettings.announcement);
        setDlReleaseNotes(data.appDownloadSettings.releaseNotes);
        setDlInstructions(data.appDownloadSettings.installInstructions);
        setDlUrl(data.appDownloadSettings.downloadUrl ?? "");
        setDlPublished(data.appDownloadSettings.isPublished);
      }
      setGroupFees(
        Object.fromEntries((data.groups ?? []).map((g) => [g.id, String(g.entryFeeInr)])),
      );
      if (!adjustUserId) {
        const firstReg = data.users.find((u) => !u.isGuest);
        if (firstReg) setAdjustUserId(firstReg.id);
        else if (data.wallets[0]) setAdjustUserId(data.wallets[0].userId);
      }
    } catch {
      // ignore transient poll error
    }
  }, [user, adjustUserId, syncWebsiteDrafts]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const effectiveRole = viewerRole !== "user" ? viewerRole : (user?.role ?? "user");
  const isSuperAdmin = effectiveRole === "super_admin";
  const isAdmin = effectiveRole === "super_admin" || effectiveRole === "admin";
  const isModerator = isAdmin || effectiveRole === "moderator";
  const hasAnySuperAdmin = users.some((u) => u.role === "super_admin" && !u.isBanned);

  const visibleNavItems = useMemo(
    () => NAV_ITEMS.filter((item) => item.minRoles.includes(effectiveRole)),
    [effectiveRole],
  );

  const adjustmentTargets = useMemo(() => {
    const byId = new Map<
      string,
      { userId: string; username: string; email: string; balanceInr: number }
    >();
    for (const account of users) {
      if (!account.isGuest) {
        byId.set(account.id, {
          userId: account.id,
          username: account.username,
          email: account.email,
          balanceInr: account.walletBalanceInr ?? 0,
        });
      }
    }
    for (const wallet of wallets) byId.set(wallet.userId, wallet);
    return Array.from(byId.values()).sort((a, b) => a.username.localeCompare(b.username));
  }, [users, wallets]);

  useEffect(() => {
    if (visibleNavItems.length > 0 && !visibleNavItems.some((item) => item.key === tab)) {
      setTab(visibleNavItems[0]!.key);
    }
  }, [visibleNavItems, tab]);

  const dirtySections = useMemo(() => {
    if (!websiteConfig) return {} as Record<WebsiteSettingsSection, boolean>;
    return {
      branding: JSON.stringify(brandingDraft) !== JSON.stringify(websiteConfig.branding),
      chat_experience: JSON.stringify(chatDraft) !== JSON.stringify(websiteConfig.chatExperience),
      payments_bank:
        JSON.stringify(paymentDraft) !== JSON.stringify(websiteConfig.paymentBank) ||
        quickAmountsInput !== websiteConfig.paymentBank.quickTopupAmounts.join(", "),
      referral_config:
        JSON.stringify(referralDraft) !== JSON.stringify(websiteConfig.referralConfig),
      group_config: JSON.stringify(groupCfgDraft) !== JSON.stringify(websiteConfig.groupConfig),
      download_maintenance:
        JSON.stringify(maintDraft) !== JSON.stringify(websiteConfig.downloadMaintenance),
      content_pages: JSON.stringify(contentDraft) !== JSON.stringify(websiteConfig.contentPages),
      notification_config:
        JSON.stringify(notifCfgDraft) !== JSON.stringify(websiteConfig.notificationConfig),
    } satisfies Record<WebsiteSettingsSection, boolean>;
  }, [
    websiteConfig,
    brandingDraft,
    chatDraft,
    paymentDraft,
    quickAmountsInput,
    referralDraft,
    groupCfgDraft,
    maintDraft,
    contentDraft,
    notifCfgDraft,
  ]);

  const saveWebsiteSection = async (
    section: WebsiteSettingsSection,
    patch: Record<string, unknown>,
    note = "",
    confirmSecret?: string,
  ) => {
    setSavingSection(section);
    try {
      const res = await apiRequest<{ websiteConfig: AdminWebsiteConfig }>(
        `/api/admin/website-settings/${encodeURIComponent(section)}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            patch,
            note,
            ...(confirmSecret ? { confirmSecret } : {}),
          }),
        },
      );
      syncWebsiteDrafts(res.websiteConfig);
      await Promise.all([refreshMe(), loadOverview()]);
      toast.success(`Saved ${section.replace("_", " ")} settings.`);
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not save settings.");
      throw err;
    } finally {
      setSavingSection(null);
    }
  };

  const handleRestoreHistory = (entry: WebsiteSettingsHistoryEntry) => {
    if (entry.section === "payments_bank") {
      setConfirmSecretInput("");
      setConfirmDialog({
        title: `Restore Payments & Bank (v${entry.version})`,
        description:
          "Restoring payment or bank settings requires re-entering your account password or ADMIN_PASSCODE.",
        actionLabel: "Confirm & Restore",
        onConfirm: async (secret) => {
          const res = await apiRequest<{ websiteConfig: AdminWebsiteConfig }>(
            `/api/admin/website-settings/restore/${encodeURIComponent(entry.id)}`,
            {
              method: "POST",
              body: JSON.stringify({ confirmSecret: secret }),
            },
          );
          syncWebsiteDrafts(res.websiteConfig);
          await Promise.all([refreshMe(), loadOverview()]);
          toast.success(`Restored ${entry.section.replace("_", " ")} from v${entry.version}.`);
        },
      });
      return;
    }

    void (async () => {
      try {
        const res = await apiRequest<{ websiteConfig: AdminWebsiteConfig }>(
          `/api/admin/website-settings/restore/${encodeURIComponent(entry.id)}`,
          { method: "POST", body: JSON.stringify({}) },
        );
        syncWebsiteDrafts(res.websiteConfig);
        await Promise.all([refreshMe(), loadOverview()]);
        toast.success(`Restored ${entry.section.replace("_", " ")} from v${entry.version}.`);
      } catch (err) {
        toast.error(err instanceof ApiRequestError ? err.message : "Rollback failed.");
      }
    })();
  };

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setClaiming(true);
    try {
      await apiRequest("/api/admin/claim", {
        method: "POST",
        body: JSON.stringify({ passcode: passcode || undefined }),
      });
      await refreshMe();
      toast.success("Admin privileges activated.");
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not claim admin role.");
    } finally {
      setClaiming(false);
    }
  };

  const handleUpgradeSuperAdmin = () => {
    setConfirmSecretInput("");
    setConfirmDialog({
      title: "Claim Super Admin Ownership",
      description:
        "No Super Admin exists yet. Enter your account password or ADMIN_PASSCODE to promote your Admin account to Super Admin.",
      actionLabel: "Promote to Super Admin",
      onConfirm: async (secret) => {
        await apiRequest("/api/admin/claim-super-admin", {
          method: "POST",
          body: JSON.stringify({ confirmSecret: secret }),
        });
        await Promise.all([refreshMe(), loadOverview()]);
        toast.success("Your account is now Super Admin.");
      },
    });
  };

  const handleRoleAssign = (target: UserProfile, nextRole: UserRole) => {
    if (nextRole === target.role) return;
    setConfirmSecretInput("");
    setConfirmDialog({
      title: `Change Role for ${target.username}`,
      description: `Promote/change ${target.username} from "${ROLE_LABELS[target.role]}" to "${ROLE_LABELS[nextRole]}". Enter your password or ADMIN_PASSCODE to authorize.`,
      actionLabel: "Confirm Role Change",
      onConfirm: async (secret) => {
        const res = await apiRequest<{ user: UserProfile }>(
          `/api/admin/roles/${encodeURIComponent(target.id)}`,
          {
            method: "PATCH",
            body: JSON.stringify({ role: nextRole, confirmSecret: secret }),
          },
        );
        setUsers((prev) => prev.map((u) => (u.id === target.id ? res.user : u)));
        await Promise.all([refreshMe(), loadOverview()]);
        toast.success(`${target.username} is now ${ROLE_LABELS[nextRole]}.`);
      },
    });
  };

  const openInspectUser = async (target: UserProfile) => {
    setInspectUser(target);
    setInspectReason(target.moderationReason ?? "");
    setInspectNotes(target.moderationNotes ?? "");
    setInspectSuspendHours(24);
    setLoadingInspectAudit(true);
    try {
      const res = await apiRequest<{ logs: AdminAuditLog[] }>(
        `/api/admin/users/${encodeURIComponent(target.id)}/audit`,
      );
      setInspectAuditLogs(res.logs ?? []);
    } catch {
      setInspectAuditLogs([]);
    } finally {
      setLoadingInspectAudit(false);
    }
  };

  const updateUserControl = async (
    target: UserProfile,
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
    },
  ) => {
    try {
      const res = await apiRequest<{ user: UserProfile }>(
        `/api/admin/users/${encodeURIComponent(target.id)}`,
        {
          method: "PATCH",
          body: JSON.stringify(patch),
        },
      );
      setUsers((prev) => prev.map((u) => (u.id === target.id ? res.user : u)));
      if (inspectUser?.id === target.id) {
        setInspectUser(res.user);
      }
      await loadOverview();
      toast.success(`Updated controls for ${target.username}.`);
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Action failed.");
    }
  };

  const updateCallingToggle = async (
    patch: Partial<{
      audioCallingEnabled: boolean;
      videoCallingEnabled: boolean;
      randomVideoEnabled: boolean;
      providerMode: CallingProviderMode;
      stunUrls: string[];
      turnUrls: string[];
      maxRingSeconds: number;
    }>,
  ) => {
    try {
      const res = await apiRequest<{ callingSettings: CallingSettings }>(
        "/api/admin/calling-settings",
        { method: "PATCH", body: JSON.stringify(patch) },
      );
      setCallingSettings(res.callingSettings);
      await loadOverview();
      toast.success("Calling & video chat settings updated.");
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Update failed.");
    }
  };

  const updateModeration = async (patch: Partial<ModerationSettings>) => {
    try {
      const res = await apiRequest<{ moderationSettings: ModerationSettings }>(
        "/api/admin/moderation-settings",
        { method: "PATCH", body: JSON.stringify(patch) },
      );
      setModerationSettings(res.moderationSettings);
      toast.success("Moderation & age eligibility settings updated.");
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Update failed.");
    }
  };

  const terminateSession = async (kind: "call" | "random_video", sessionId: string) => {
    try {
      await apiRequest("/api/admin/sessions/terminate", {
        method: "POST",
        body: JSON.stringify({ kind, sessionId }),
      });
      toast.success("Session terminated.");
      await loadOverview();
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not terminate session.");
    }
  };

  const handleReportAction = async (
    report: CallReport,
    action: {
      status: CallReport["status"];
      restrictCalls?: boolean;
      restrictRandomVideo?: boolean;
      banUser?: boolean;
    },
  ) => {
    try {
      const res = await apiRequest<{ report: CallReport }>(
        `/api/admin/reports/${encodeURIComponent(report.id)}`,
        { method: "PATCH", body: JSON.stringify(action) },
      );
      setReports((prev) => prev.map((r) => (r.id === report.id ? res.report : r)));
      await loadOverview();
      toast.success("Report action saved.");
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not update report.");
    }
  };

  const handleAgeRequest = async (reqItem: AgeSupportRequest, status: "approved" | "rejected") => {
    try {
      await apiRequest(`/api/admin/age-requests/${encodeURIComponent(reqItem.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      await loadOverview();
      toast.success(`Age correction request ${status}.`);
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not process request.");
    }
  };

  const updatePremiumConfig = async (patch: {
    priceInr?: number;
    durationDays?: number;
    upiId?: string;
    payeeName?: string;
    qrImageUrl?: string | null;
    premiumEnabled?: boolean;
    features?: Partial<PremiumFeatureFlags>;
  }) => {
    const nextPaymentDraft: PaymentBankSettings = {
      ...paymentDraft,
      ...(patch.priceInr !== undefined ? { premiumPriceInr: patch.priceInr } : {}),
      ...(patch.durationDays !== undefined ? { premiumDurationDays: patch.durationDays } : {}),
      ...(patch.upiId !== undefined ? { upiId: patch.upiId } : {}),
      ...(patch.payeeName !== undefined ? { payeeName: patch.payeeName } : {}),
      ...(patch.qrImageUrl !== undefined ? { qrImageUrl: patch.qrImageUrl } : {}),
      ...(patch.premiumEnabled !== undefined ? { premiumEnabled: patch.premiumEnabled } : {}),
      ...(patch.features
        ? { premiumFeatures: { ...paymentDraft.premiumFeatures, ...patch.features } }
        : {}),
    };
    setPaymentDraft(nextPaymentDraft);
    setConfirmSecretInput("");
    setConfirmDialog({
      title: "Save Premium settings",
      description:
        "This saves the Premium price and feature entitlements in the audited payment settings. Confirm with your account password or ADMIN_PASSCODE. Premium purchases can only be enabled when manual UPI is configured.",
      actionLabel: "Save Premium settings",
      onConfirm: async (secret) => {
        await saveWebsiteSection(
          "payments_bank",
          {
            upiEnabled: nextPaymentDraft.upiEnabled,
            upiId: nextPaymentDraft.upiId,
            upiLink: nextPaymentDraft.upiLink,
            payeeName: nextPaymentDraft.payeeName,
            qrImageUrl: nextPaymentDraft.qrImageUrl,
            upiInstructions: nextPaymentDraft.upiInstructions,
            gatewayEnabled: false,
            bankTransferEnabled: false,
            premiumEnabled: nextPaymentDraft.premiumEnabled,
            premiumPriceInr: nextPaymentDraft.premiumPriceInr,
            premiumDurationDays: nextPaymentDraft.premiumDurationDays,
            premiumFeatures: nextPaymentDraft.premiumFeatures,
          },
          "Updated Premium membership settings",
          secret,
        );
      },
    });
  };
  const manageUserPremium = async (
    target: UserProfile,
    action: "activate" | "extend" | "revoke",
  ) => {
    try {
      await apiRequest(`/api/admin/users/${encodeURIComponent(target.id)}/premium`, {
        method: "POST",
        body: JSON.stringify({ action }),
      });
      await Promise.all([loadOverview(), refreshMe()]);
      toast.success(
        action === "revoke"
          ? `Revoked Premium for ${target.username}.`
          : action === "extend"
            ? `Extended Premium for ${target.username}.`
            : `Activated Premium for ${target.username}.`,
      );
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not update user Premium.");
    }
  };

  const replySupportTicket = async (
    ticket: PremiumSupportTicket,
    status: "open" | "in_progress" | "resolved",
  ) => {
    try {
      const reply = ticketReplies[ticket.id] ?? ticket.adminReply;
      await apiRequest(`/api/admin/premium-support/${encodeURIComponent(ticket.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ status, adminReply: reply }),
      });
      await loadOverview();
      toast.success("Support ticket updated.");
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not update ticket.");
    }
  };

  const reviewWalletCreditRequest = async (requestId: string, status: "approved" | "rejected") => {
    if (
      status === "approved" &&
      !window.confirm(
        "Before approval, inspect the receiving UPI/bank account and confirm the exact amount and payee. Do not approve based on the submitted UTR alone. Confirm only after the funds are actually received.",
      )
    ) {
      return;
    }
    try {
      await apiRequest(
        `/api/admin/wallet/credit-requests/${encodeURIComponent(requestId)}/review`,
        {
          method: "POST",
          body: JSON.stringify({ status, paymentVerified: status === "approved" }),
        },
      );
      toast.success(
        status === "approved"
          ? "Verified wallet payment approved and credited."
          : "Wallet credit request rejected.",
      );
      await Promise.all([loadOverview(), refreshMe()]);
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not review request.");
    }
  };

  const reviewPremiumPaymentRequest = async (
    requestId: string,
    status: "approved" | "rejected",
  ) => {
    if (
      status === "approved" &&
      !window.confirm(
        "Before approval, inspect the receiving UPI/bank account and confirm the exact amount and payee. Do not approve based on the submitted UTR alone. Confirm only after the funds are actually received.",
      )
    ) {
      return;
    }
    try {
      await apiRequest(`/api/admin/premium-requests/${encodeURIComponent(requestId)}`, {
        method: "PATCH",
        body: JSON.stringify({
          status,
          paymentVerified: status === "approved",
          adminNotes:
            status === "approved"
              ? "Manually verified against the receiving account."
              : "Rejected by an administrator.",
        }),
      });
      toast.success(
        status === "approved"
          ? "Verified Premium payment approved."
          : "Premium payment request rejected.",
      );
      await Promise.all([loadOverview(), refreshMe()]);
    } catch (err) {
      toast.error(
        err instanceof ApiRequestError ? err.message : "Could not review Premium request.",
      );
    }
  };

  const submitWalletAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (adjustmentSaving) return;
    if (
      !adjustUserId ||
      !Number.isInteger(Number(adjustAmount)) ||
      Number(adjustAmount) <= 0 ||
      adjustReason.trim().length < 3
    ) {
      toast.error("Select a user, enter a whole-number ₹ amount, and enter a reason.");
      return;
    }
    const signature = JSON.stringify([
      adjustUserId,
      adjustKind,
      Number(adjustAmount),
      adjustReason.trim(),
    ]);
    const existingKey = adjustmentIdempotencyRef.current;
    const idempotencyKey =
      existingKey?.signature === signature ? existingKey.key : crypto.randomUUID();
    adjustmentIdempotencyRef.current = { signature, key: idempotencyKey };

    setAdjustmentSaving(true);
    try {
      await apiRequest("/api/admin/wallet/adjust", {
        method: "POST",
        body: JSON.stringify({
          userId: adjustUserId,
          kind: adjustKind,
          amountInr: Number(adjustAmount),
          reason: adjustReason.trim(),
          idempotencyKey,
        }),
      });
      adjustmentIdempotencyRef.current = null;
      toast.success("Wallet ledger updated.");
      setAdjustReason("");
      await Promise.all([loadOverview(), refreshMe()]);
    } catch (err) {
      toast.error(
        err instanceof ApiRequestError
          ? err.message
          : "Wallet adjustment failed. Retry without changing the details to prevent duplicates.",
      );
    } finally {
      setAdjustmentSaving(false);
    }
  };

  const updateGroupAdmin = async (
    groupId: string,
    patch: { entryFeeInr?: number; isEnabled?: boolean; status?: GroupStatus },
  ) => {
    try {
      await apiRequest(`/api/admin/groups/${encodeURIComponent(groupId)}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      toast.success("Group updated.");
      await loadOverview();
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not update group.");
    }
  };

  const reviewGroupReport = async (
    reportId: string,
    action: { status: "reviewed" | "dismissed" | "action_taken"; suspendGroup?: boolean },
  ) => {
    try {
      await apiRequest(`/api/admin/group-reports/${encodeURIComponent(reportId)}`, {
        method: "PATCH",
        body: JSON.stringify(action),
      });
      toast.success("Group report updated.");
      await loadOverview();
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not update report.");
    }
  };

  const reverseReferral = async (referralId: string) => {
    try {
      await apiRequest(`/api/admin/referrals/${encodeURIComponent(referralId)}/reverse`, {
        method: "POST",
        body: JSON.stringify({ reason: "Reversed by administrator" }),
      });
      toast.success("Referral reward reversed.");
      await Promise.all([loadOverview(), refreshMe()]);
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not reverse referral.");
    }
  };

  const updateAdSettings = async (patch: {
    adsEnabled?: boolean;
    providerMode?: AdProviderMode;
  }) => {
    try {
      const res = await apiRequest<{ adConfig: AdConfig }>("/api/admin/ads/settings", {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      setAdConfig(res.adConfig);
      toast.success("Advertisement settings updated.");
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not update ad settings.");
    }
  };

  const saveAdPlacement = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest("/api/admin/ads/placements", {
        method: "POST",
        body: JSON.stringify({
          slot: adSlot,
          title: adTitle.trim(),
          description: adDesc.trim(),
          ctaLabel: adCta.trim() || "Learn More",
          targetUrl: adTargetUrl.trim(),
          imageUrl: adImageUrl.trim() ? adImageUrl.trim() : null,
          providerPlacementId: adProviderPlacementId.trim() ? adProviderPlacementId.trim() : null,
          audience: adAudience,
          isEnabled: true,
        }),
      });
      toast.success("Ad placement saved.");
      setAdTitle("");
      setAdDesc("");
      setAdTargetUrl("https://");
      setAdImageUrl("");
      setAdProviderPlacementId("");
      await loadOverview();
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not save ad placement.");
    }
  };

  const toggleAdPlacement = async (ad: AdPlacement) => {
    try {
      await apiRequest("/api/admin/ads/placements", {
        method: "POST",
        body: JSON.stringify({
          id: ad.id,
          slot: ad.slot,
          title: ad.title,
          description: ad.description,
          ctaLabel: ad.ctaLabel,
          targetUrl: ad.targetUrl,
          imageUrl: ad.imageUrl,
          providerPlacementId: ad.providerPlacementId,
          audience: ad.audience,
          isEnabled: !ad.isEnabled,
        }),
      });
      await loadOverview();
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not toggle ad.");
    }
  };

  const deleteAdPlacement = async (adId: string) => {
    try {
      await apiRequest(`/api/admin/ads/placements/${encodeURIComponent(adId)}`, {
        method: "DELETE",
      });
      toast.success("Ad placement removed.");
      await loadOverview();
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Could not delete ad.");
    }
  };

  const saveDownloadSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ appDownloadSettings: AppDownloadSettings }>(
        "/api/admin/download-settings",
        {
          method: "PATCH",
          body: JSON.stringify({
            version: dlVersion.trim(),
            announcement: dlAnnouncement.trim(),
            releaseNotes: dlReleaseNotes.trim(),
            installInstructions: dlInstructions.trim(),
            downloadUrl: dlUrl.trim() ? dlUrl.trim() : null,
            isPublished: dlPublished,
          }),
        },
      );
      setAppDownloadSettings(res.appDownloadSettings);
      toast.success("App download settings saved.");
      await loadOverview();
    } catch (err) {
      toast.error(
        err instanceof ApiRequestError ? err.message : "Could not update app download settings.",
      );
    }
  };

  const broadcastAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingAnn(true);
    try {
      const res = await apiRequest<{ sentCount: number }>("/api/admin/announcements", {
        method: "POST",
        body: JSON.stringify({
          title: annTitle.trim(),
          body: annBody.trim(),
          targetUrl: annTargetUrl.trim() || "/notifications",
          audience: annAudience,
        }),
      });
      toast.success(`Announcement delivered to ${res.sentCount} user(s).`);
      setAnnTitle("");
      setAnnBody("");
      await loadOverview();
    } catch (err) {
      toast.error(err instanceof ApiRequestError ? err.message : "Broadcast failed.");
    } finally {
      setSendingAnn(false);
    }
  };

  if (!user) {
    return (
      <AppShell title="Admin">
        <div className="mx-auto max-w-xl">
          <EmptyState
            icon={Shield}
            title="Staff sign-in required"
            text="Please log in with an authorized Super Admin, Admin, Moderator, or Support account."
          >
            <Link
              to="/auth"
              className="rounded-lg bg-gradient-brand px-5 py-2 text-sm font-medium text-primary-foreground shadow-glow"
            >
              Log in
            </Link>
          </EmptyState>
        </div>
      </AppShell>
    );
  }

  if (!STAFF_ROLES.has(user.role)) {
    return (
      <AppShell title="Admin">
        <div className="mx-auto max-w-md">
          <Panel title="Super Admin & Staff Authorization">
            <p className="text-sm text-muted-foreground">
              Only authorized Super Admins, Admins, Moderators, and Support Agents can access the
              control center. If no owner has been claimed yet, the first verified claim becomes
              Super Admin.
            </p>
            <form onSubmit={(e) => void handleClaimAdmin(e)} className="mt-4 space-y-3">
              {envStatus.adminPasscodeConfigured && (
                <label className="block text-sm">
                  Admin passcode
                  <input
                    type="password"
                    required
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="Enter server ADMIN_PASSCODE"
                    className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  />
                </label>
              )}
              <button
                type="submit"
                disabled={claiming}
                className="w-full rounded-lg bg-gradient-brand py-2.5 text-sm font-semibold text-primary-foreground shadow-glow disabled:opacity-50"
              >
                {claiming ? "Verifying…" : "Claim Admin / Super Admin Access"}
              </button>
            </form>
          </Panel>
        </div>
      </AppShell>
    );
  }

  const findUsername = (id: string) => users.find((u) => u.id === id)?.username ?? id.slice(0, 8);
  const openReportsCount = reports.filter((r) => r.status === "open").length;
  const openAgeReqCount = ageRequests.filter((r) => r.status === "open").length;
  const pendingWalletCount = walletCreditRequests.length;
  const openGroupReportsCount = groupReports.filter((r) => r.status === "open").length;

  const filteredUsers = users.filter((u) => {
    if (userRoleFilter !== "all" && u.role !== userRoleFilter) return false;
    if (userStatusFilter !== "all" && u.accountStatus !== userStatusFilter) return false;
    if (userSearch.trim()) {
      const q = userSearch.trim().toLowerCase();
      if (
        !u.username.toLowerCase().includes(q) &&
        !u.email.toLowerCase().includes(q) &&
        !u.id.toLowerCase().includes(q)
      ) {
        return false;
      }
    }
    return true;
  });

  const filteredHistory = (websiteConfig?.history ?? []).filter((h) =>
    historySectionFilter === "all" ? true : h.section === historySectionFilter,
  );

  const analyticsChartData = [
    { name: "Online", value: analytics.onlineNow },
    { name: "Active 5m", value: analytics.activeLast5Min },
    { name: "Active 24h", value: analytics.activeLast24Hours },
    { name: "Text Chats", value: analytics.activeRandomTextSessions },
    { name: "Video Chats", value: analytics.activeRandomVideoSessions },
    { name: "Calls", value: analytics.activeFriendCalls },
  ];

  return (
    <AppShell
      title="Control Center"
      actions={
        <div className="flex items-center gap-2">
          <span
            className={`hidden items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold sm:inline-flex ${
              isSuperAdmin
                ? "border-amber-400/50 bg-amber-400/15 text-amber-300"
                : "border-primary/40 bg-primary/15 text-primary"
            }`}
          >
            <Shield className="h-3 w-3" /> {ROLE_LABELS[effectiveRole]}
          </span>
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs hover:bg-accent"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>
      }
    >
      <div className="mx-auto max-w-7xl space-y-5">
        {effectiveRole === "admin" && !hasAnySuperAdmin && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/40 bg-amber-500/10 p-4 text-sm">
            <div>
              <p className="font-semibold text-amber-200">
                No Super Admin is assigned yet on this instance
              </p>
              <p className="text-xs text-muted-foreground">
                Claim Super Admin status to appoint Admins, Moderators, and Support Agents with
                password verification.
              </p>
            </div>
            <button
              type="button"
              onClick={handleUpgradeSuperAdmin}
              className="rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 px-4 py-2 text-xs font-bold text-slate-950"
            >
              Upgrade to Super Admin
            </button>
          </div>
        )}

        {/* Top Live KPI Strip */}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {[
            [
              "Online Now (Real)",
              `${analytics.onlineNow}`,
              `${analytics.activeLast5Min} active 5m · ${analytics.activeLast24Hours} in 24h`,
            ],
            [
              "Registered Users",
              `${analytics.totalRegisteredUsers}`,
              `${analytics.newRegistrationsToday} joined today · ${stats.guestUsers} guests`,
            ],
            [
              "Active Sessions",
              `${analytics.activeChatSessionsTotal}`,
              `${analytics.activeRandomTextSessions} text · ${analytics.activeRandomVideoSessions} video · ${analytics.activeFriendCalls} calls`,
            ],
            [
              "Premium Revenue",
              isAdmin ? `₹${premiumStats.totalRevenueInr}` : "Restricted",
              isAdmin
                ? `${premiumStats.activePremiumUsers} active · ${pendingWalletCount} UPI pending`
                : "Admin/Super Admin only",
            ],
            [
              "Safety Queue",
              `${openReportsCount + openAgeReqCount + openGroupReportsCount}`,
              `${openReportsCount} call · ${openGroupReportsCount} group · ${openAgeReqCount} age`,
            ],
          ].map(([label, val, sub]) => (
            <div key={String(label)} className="rounded-2xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="mt-1 font-display text-2xl font-bold">{val}</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">{sub}</p>
            </div>
          ))}
        </div>

        {/* Main Responsive Sidebar + Content Layout */}
        <div className="grid gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
          {/* Sidebar Navigation */}
          <nav
            aria-label="Admin sections"
            className="flex gap-1 overflow-x-auto rounded-2xl border border-border bg-card p-2 lg:flex-col lg:self-start"
          >
            {visibleNavItems.map(({ key, label, icon: Icon }) => {
              const badgeCount =
                key === "reports"
                  ? openReportsCount
                  : key === "age_requests"
                    ? openAgeReqCount
                    : key === "wallet"
                      ? pendingWalletCount
                      : key === "groups"
                        ? openGroupReportsCount
                        : key === "premium"
                          ? premiumStats.pendingPaymentRequests + premiumStats.openSupportTickets
                          : 0;
              const isDirty =
                (key === "branding" && dirtySections.branding) ||
                (key === "chat_experience" && dirtySections.chat_experience) ||
                (key === "payments_bank" && dirtySections.payments_bank) ||
                (key === "referrals" && dirtySections.referral_config) ||
                (key === "groups" && dirtySections.group_config) ||
                (key === "download" && dirtySections.download_maintenance) ||
                (key === "content_pages" && dirtySections.content_pages) ||
                (key === "announcements" && dirtySections.notification_config);

              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTab(key)}
                  className={`flex shrink-0 items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium transition-colors lg:w-full ${
                    tab === key
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:bg-accent hover:text-foreground"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{label}</span>
                  </span>
                  <span className="flex items-center gap-1">
                    {isDirty && (
                      <span
                        title="Unsaved draft changes"
                        className="h-2 w-2 rounded-full bg-amber-400"
                      />
                    )}
                    {badgeCount > 0 && (
                      <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                        {badgeCount}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Main Section Canvas */}
          <div className="min-w-0 space-y-5">
            {tab === "analytics" && (
              <div className="space-y-5">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    [
                      "Real Online Connections",
                      analytics.onlineNow,
                      "Deduplicated live SSE presence",
                    ],
                    ["Active in Last 5 Min", analytics.activeLast5Min, "Unique visitors/users"],
                    [
                      "Active in Last 24 Hours",
                      analytics.activeLast24Hours,
                      "Rolling 24h activity",
                    ],
                    [
                      "Active Group Memberships",
                      analytics.activeGroupMembersCount,
                      "Across all groups",
                    ],
                  ].map(([title, count, note]) => (
                    <div
                      key={String(title)}
                      className="rounded-2xl border border-border bg-card p-4"
                    >
                      <p className="text-xs text-muted-foreground">{title}</p>
                      <p className="mt-1 font-display text-2xl font-bold text-primary">{count}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">{note}</p>
                    </div>
                  ))}
                </div>

                <Panel title="Genuine Live Activity Breakdown (Zero Simulated Offsets)">
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={analyticsChartData}>
                        <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                        <Tooltip />
                        <Bar dataKey="value" fill="#2563eb" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Every metric above reflects real deduplicated backend state and presence
                    heartbeats without hardcoded baselines.
                  </p>
                </Panel>
              </div>
            )}

            {tab === "branding" && (
              <div className="space-y-5">
                <Panel
                  title={`Global Branding, Logos & Theme Colors (v${websiteConfig?.versions.branding ?? 1})`}
                >
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void saveWebsiteSection(
                        "branding",
                        brandingDraft as unknown as Record<string, unknown>,
                        brandingNote.trim() || "Updated branding & appearance",
                      ).then(() => setBrandingNote(""));
                    }}
                    className="space-y-4 text-sm"
                  >
                    {dirtySections.branding && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                        <span>Unsaved draft changes in Branding & Appearance.</span>
                        <button
                          type="button"
                          onClick={() => websiteConfig && setBrandingDraft(websiteConfig.branding)}
                          className="rounded-lg border border-amber-400/40 px-2.5 py-1 hover:bg-amber-500/20"
                        >
                          Cancel Draft
                        </button>
                      </div>
                    )}

                    {/* Live Preview Card */}
                    <div className="rounded-2xl border border-border bg-background/60 p-4">
                      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Live Header & Button Preview
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3">
                        <div className="flex items-center gap-2.5">
                          {brandingDraft.logoUrl ? (
                            <img
                              src={brandingDraft.logoUrl}
                              alt="Preview logo"
                              className="h-9 w-9 rounded-lg object-contain"
                            />
                          ) : (
                            <span
                              className="grid h-9 w-9 place-items-center rounded-lg text-xs font-bold text-white"
                              style={{ backgroundColor: brandingDraft.primaryColor }}
                            >
                              {publicBrandName(brandingDraft.appName).slice(0, 2).toUpperCase()}
                            </span>
                          )}
                          <div>
                            <p className="font-display text-base font-bold">
                              {publicBrandName(brandingDraft.appName)}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {replaceLegacyBrand(brandingDraft.tagline)}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="rounded-lg px-4 py-1.5 text-xs font-semibold text-white"
                          style={{ backgroundColor: brandingDraft.buttonColor }}
                        >
                          Sample Action Button
                        </button>
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block">
                        Application Name
                        <input
                          required
                          minLength={2}
                          maxLength={40}
                          value={publicBrandName(brandingDraft.appName)}
                          onChange={(e) =>
                            setBrandingDraft((prev) => ({ ...prev, appName: e.target.value }))
                          }
                          className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                        />
                      </label>
                      <label className="block">
                        Tagline
                        <input
                          value={replaceLegacyBrand(brandingDraft.tagline)}
                          onChange={(e) =>
                            setBrandingDraft((prev) => ({ ...prev, tagline: e.target.value }))
                          }
                          className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                        />
                      </label>
                    </div>

                    <div className="grid gap-3 md:grid-cols-2">
                      <ImageAssetField
                        label="App Logo"
                        value={brandingDraft.logoUrl}
                        onChange={(logoUrl) => setBrandingDraft((prev) => ({ ...prev, logoUrl }))}
                      />
                      <ImageAssetField
                        label="Browser Favicon"
                        value={brandingDraft.faviconUrl}
                        onChange={(faviconUrl) =>
                          setBrandingDraft((prev) => ({ ...prev, faviconUrl }))
                        }
                      />
                      <ImageAssetField
                        label="App Icon (Mobile/Share)"
                        value={brandingDraft.appIconUrl}
                        onChange={(appIconUrl) =>
                          setBrandingDraft((prev) => ({ ...prev, appIconUrl }))
                        }
                      />
                      <ImageAssetField
                        label="Homepage Banner"
                        value={brandingDraft.homepageBannerUrl}
                        onChange={(homepageBannerUrl) =>
                          setBrandingDraft((prev) => ({ ...prev, homepageBannerUrl }))
                        }
                      />
                    </div>
                    <ImageAssetField
                      label="Homepage Background Image"
                      value={brandingDraft.homepageBackgroundUrl}
                      onChange={(homepageBackgroundUrl) =>
                        setBrandingDraft((prev) => ({ ...prev, homepageBackgroundUrl }))
                      }
                    />

                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      {(
                        [
                          ["primaryColor", "Primary Color"],
                          ["secondaryColor", "Secondary Color"],
                          ["buttonColor", "Button Color"],
                          ["accentColor", "Accent Color"],
                        ] as const
                      ).map(([field, label]) => (
                        <label key={field} className="block text-xs">
                          {label}
                          <div className="mt-1 flex items-center gap-2 rounded-lg border border-input bg-background px-2 py-1.5">
                            <input
                              type="color"
                              value={brandingDraft[field]}
                              onChange={(e) =>
                                setBrandingDraft((prev) => ({ ...prev, [field]: e.target.value }))
                              }
                              className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent"
                            />
                            <input
                              value={brandingDraft[field]}
                              onChange={(e) =>
                                setBrandingDraft((prev) => ({ ...prev, [field]: e.target.value }))
                              }
                              className="w-full bg-transparent font-mono text-xs outline-hidden"
                            />
                          </div>
                        </label>
                      ))}
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block">
                        Login Screen Title
                        <input
                          value={brandingDraft.loginTitle}
                          onChange={(e) =>
                            setBrandingDraft((prev) => ({ ...prev, loginTitle: e.target.value }))
                          }
                          className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                        />
                      </label>
                      <label className="block">
                        Login Screen Subtitle
                        <input
                          value={brandingDraft.loginSubtitle}
                          onChange={(e) =>
                            setBrandingDraft((prev) => ({ ...prev, loginSubtitle: e.target.value }))
                          }
                          className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                        />
                      </label>
                    </div>

                    <label className="block">
                      Global Footer Text
                      <input
                        value={brandingDraft.footerText}
                        onChange={(e) =>
                          setBrandingDraft((prev) => ({ ...prev, footerText: e.target.value }))
                        }
                        className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                      />
                    </label>

                    <div className="rounded-xl border border-border bg-background/50 p-3">
                      <label className="flex items-center gap-2 text-xs font-medium">
                        <input
                          type="checkbox"
                          checked={brandingDraft.announcementBarEnabled}
                          onChange={(e) =>
                            setBrandingDraft((prev) => ({
                              ...prev,
                              announcementBarEnabled: e.target.checked,
                            }))
                          }
                          className="h-4 w-4 accent-primary"
                        />
                        Show slim homepage announcement bar
                      </label>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <label className="block text-xs sm:col-span-2">
                          Announcement text
                          <input
                            maxLength={180}
                            value={brandingDraft.announcementBarText}
                            onChange={(e) =>
                              setBrandingDraft((prev) => ({
                                ...prev,
                                announcementBarText: e.target.value,
                              }))
                            }
                            placeholder="A short update for visitors"
                            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                          />
                        </label>
                        <label className="block text-xs sm:col-span-2">
                          Internal link (optional)
                          <input
                            value={brandingDraft.announcementBarUrl}
                            onChange={(e) =>
                              setBrandingDraft((prev) => ({
                                ...prev,
                                announcementBarUrl: e.target.value,
                              }))
                            }
                            placeholder="/support"
                            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                          />
                        </label>
                      </div>
                      <p className="mt-2 text-[11px] text-muted-foreground">
                        The bar appears on the public homepage only. Announcement notifications
                        continue to use the Announcements tab.
                      </p>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      <label className="block text-xs">
                        Support Contact Email
                        <input
                          type="email"
                          value={brandingDraft.contactEmail}
                          onChange={(e) =>
                            setBrandingDraft((prev) => ({ ...prev, contactEmail: e.target.value }))
                          }
                          className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                        />
                      </label>
                      <label className="block text-xs">
                        Support Phone
                        <input
                          type="tel"
                          value={brandingDraft.supportPhone}
                          onChange={(e) =>
                            setBrandingDraft((prev) => ({ ...prev, supportPhone: e.target.value }))
                          }
                          placeholder="+91 98765 43210"
                          className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                        />
                      </label>
                      <label className="block text-xs">
                        Support URL
                        <input
                          value={brandingDraft.supportUrl}
                          onChange={(e) =>
                            setBrandingDraft((prev) => ({ ...prev, supportUrl: e.target.value }))
                          }
                          className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                        />
                      </label>
                      <label className="block text-xs">
                        Telegram URL
                        <input
                          value={brandingDraft.telegramUrl}
                          onChange={(e) =>
                            setBrandingDraft((prev) => ({ ...prev, telegramUrl: e.target.value }))
                          }
                          placeholder="https://t.me/yourchannel"
                          className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                        />
                      </label>
                      <label className="block text-xs">
                        Instagram URL
                        <input
                          value={brandingDraft.instagramUrl}
                          onChange={(e) =>
                            setBrandingDraft((prev) => ({ ...prev, instagramUrl: e.target.value }))
                          }
                          className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                        />
                      </label>
                      <label className="block text-xs">
                        X / Twitter URL
                        <input
                          value={brandingDraft.twitterUrl}
                          onChange={(e) =>
                            setBrandingDraft((prev) => ({ ...prev, twitterUrl: e.target.value }))
                          }
                          className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                        />
                      </label>
                      <label className="block text-xs">
                        Reddit URL
                        <input
                          value={brandingDraft.redditUrl}
                          onChange={(e) =>
                            setBrandingDraft((prev) => ({ ...prev, redditUrl: e.target.value }))
                          }
                          placeholder="https://reddit.com/r/yourcommunity"
                          className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                        />
                      </label>
                      <label className="block text-xs">
                        Discord URL
                        <input
                          value={brandingDraft.discordUrl}
                          onChange={(e) =>
                            setBrandingDraft((prev) => ({ ...prev, discordUrl: e.target.value }))
                          }
                          className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                        />
                      </label>
                      <label className="block text-xs">
                        Version Note (optional)
                        <input
                          value={brandingNote}
                          onChange={(e) => setBrandingNote(e.target.value)}
                          placeholder="e.g. Updated cobalt theme & logo"
                          className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                        />
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="submit"
                        disabled={savingSection === "branding"}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-brand px-5 py-2 text-xs font-semibold text-primary-foreground shadow-glow disabled:opacity-50"
                      >
                        <Save className="h-3.5 w-3.5" />
                        {savingSection === "branding" ? "Saving…" : "Save Branding & Publish"}
                      </button>
                      {websiteConfig && (
                        <button
                          type="button"
                          onClick={() => setBrandingDraft(websiteConfig.branding)}
                          className="rounded-lg border border-border px-4 py-2 text-xs hover:bg-accent"
                        >
                          Reset Draft
                        </button>
                      )}
                    </div>
                  </form>
                </Panel>
              </div>
            )}

            {tab === "chat_experience" && (
              <Panel
                title={`Chat Experience, Skip Banners & Promo (v${websiteConfig?.versions.chat_experience ?? 1})`}
              >
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void saveWebsiteSection(
                      "chat_experience",
                      chatDraft as unknown as Record<string, unknown>,
                      "Updated chat experience & skip messages",
                    );
                  }}
                  className="space-y-5 text-sm"
                >
                  {dirtySections.chat_experience && (
                    <div className="flex items-center justify-between rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                      <span>Unsaved draft changes in Chat Experience.</span>
                      <button
                        type="button"
                        onClick={() => websiteConfig && setChatDraft(websiteConfig.chatExperience)}
                        className="rounded-lg border border-amber-400/40 px-2.5 py-1"
                      >
                        Cancel Draft
                      </button>
                    </div>
                  )}

                  {/* Live Animated Skip Banner Preview */}
                  <div className="rounded-2xl border border-border bg-background/60 p-4">
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Live Skip Banner Preview
                    </p>
                    <div className="flex items-center gap-2.5 rounded-xl border border-blue-400/35 bg-blue-500/10 px-4 py-2.5 text-xs text-blue-200">
                      <Sparkles className="h-4 w-4 shrink-0 text-blue-300" />
                      <span>
                        {chatDraft.skipMessages[0] ??
                          "Keep exploring! Your next connection might be someone who shares your interests."}
                      </span>
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="flex items-center justify-between rounded-xl border border-border p-3">
                      <div>
                        <p className="font-medium">Show Skip Messages</p>
                        <p className="text-xs text-muted-foreground">Banner after Next</p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={chatDraft.skipMessagesEnabled}
                        onClick={() =>
                          setChatDraft((prev) => ({
                            ...prev,
                            skipMessagesEnabled: !prev.skipMessagesEnabled,
                          }))
                        }
                        className={`relative h-6 w-11 rounded-full transition-colors ${
                          chatDraft.skipMessagesEnabled ? "bg-primary" : "bg-muted"
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 h-5 w-5 rounded-full bg-foreground transition-all ${
                            chatDraft.skipMessagesEnabled ? "left-5" : "left-0.5"
                          }`}
                        />
                      </button>
                    </div>

                    <label className="block rounded-xl border border-border p-3 text-xs">
                      Rotation Mode
                      <select
                        value={chatDraft.skipMessagesRotation}
                        onChange={(e) =>
                          setChatDraft((prev) => ({
                            ...prev,
                            skipMessagesRotation: e.target.value === "fixed" ? "fixed" : "random",
                          }))
                        }
                        className="mt-1 w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
                      >
                        <option value="random">Random / Rotating</option>
                        <option value="fixed">Fixed (First Message)</option>
                      </select>
                    </label>

                    <label className="block rounded-xl border border-border p-3 text-xs">
                      Display Duration (ms)
                      <input
                        type="number"
                        min={1000}
                        max={12000}
                        step={200}
                        value={chatDraft.skipDurationMs}
                        onChange={(e) =>
                          setChatDraft((prev) => ({
                            ...prev,
                            skipDurationMs: Number(e.target.value),
                          }))
                        }
                        className="mt-1 w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
                      />
                    </label>
                  </div>

                  {/* Skip Messages Editor */}
                  <div className="space-y-2 rounded-xl border border-border p-4">
                    <p className="font-medium">Editable Skip Messages Pool</p>
                    <ul className="space-y-2">
                      {chatDraft.skipMessages.map((msg, idx) => (
                        <li key={idx} className="flex items-center gap-2">
                          <input
                            value={msg}
                            onChange={(e) =>
                              setChatDraft((prev) => ({
                                ...prev,
                                skipMessages: prev.skipMessages.map((m, i) =>
                                  i === idx ? e.target.value : m,
                                ),
                              }))
                            }
                            className="flex-1 rounded-lg border border-input bg-background px-3 py-1.5 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setChatDraft((prev) => ({
                                ...prev,
                                skipMessages: prev.skipMessages.filter((_, i) => i !== idx),
                              }))
                            }
                            className="rounded-lg border border-destructive/40 p-1.5 text-destructive hover:bg-destructive/15"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </li>
                      ))}
                    </ul>
                    <div className="flex gap-2 pt-1">
                      <input
                        value={newSkipMsg}
                        onChange={(e) => setNewSkipMsg(e.target.value)}
                        placeholder="Add another friendly skip message…"
                        className="flex-1 rounded-lg border border-input bg-background px-3 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const clean = newSkipMsg.trim();
                          if (!clean) return;
                          setChatDraft((prev) => ({
                            ...prev,
                            skipMessages: [...prev.skipMessages, clean],
                          }));
                          setNewSkipMsg("");
                        }}
                        className="rounded-lg border border-border px-3 py-1.5 text-xs hover:bg-accent"
                      >
                        Add Message
                      </button>
                    </div>
                  </div>

                  {/* 5-Skip Premium Promo Card Config */}
                  <div className="space-y-3 rounded-xl border border-amber-400/30 bg-amber-500/5 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-amber-300">
                          Every-N-Skips Non-Intrusive Premium Promo
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Dismissible banner triggered at skip N (non-blocking).
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={chatDraft.promoEnabled}
                        onClick={() =>
                          setChatDraft((prev) => ({ ...prev, promoEnabled: !prev.promoEnabled }))
                        }
                        className={`relative h-6 w-11 rounded-full transition-colors ${
                          chatDraft.promoEnabled ? "bg-amber-400" : "bg-muted"
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 h-5 w-5 rounded-full bg-background transition-all ${
                            chatDraft.promoEnabled ? "left-5" : "left-0.5"
                          }`}
                        />
                      </button>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <label className="block text-xs">
                        Show Every N Skips (default 5)
                        <input
                          type="number"
                          min={2}
                          max={50}
                          value={chatDraft.promoEveryNSkips}
                          onChange={(e) =>
                            setChatDraft((prev) => ({
                              ...prev,
                              promoEveryNSkips: Number(e.target.value),
                            }))
                          }
                          className="mt-1 w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
                        />
                      </label>
                      <label className="block text-xs">
                        Promo Title
                        <input
                          value={chatDraft.promoTitle}
                          onChange={(e) =>
                            setChatDraft((prev) => ({ ...prev, promoTitle: e.target.value }))
                          }
                          className="mt-1 w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
                        />
                      </label>
                      <label className="block text-xs">
                        CTA Button Label
                        <input
                          value={chatDraft.promoCtaLabel}
                          onChange={(e) =>
                            setChatDraft((prev) => ({ ...prev, promoCtaLabel: e.target.value }))
                          }
                          className="mt-1 w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
                        />
                      </label>
                    </div>
                    <label className="block text-xs">
                      Promo Body
                      <textarea
                        rows={2}
                        value={chatDraft.promoBody}
                        onChange={(e) =>
                          setChatDraft((prev) => ({ ...prev, promoBody: e.target.value }))
                        }
                        className="mt-1 w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
                      />
                    </label>
                  </div>

                  {/* Platform State Copy */}
                  <div className="grid gap-3 sm:grid-cols-2">
                    {(
                      [
                        ["welcomeMessage", "Welcome Message"],
                        ["loadingMessage", "Loading Message"],
                        ["emptyStateMessage", "Empty State Message"],
                        ["matchingMessage", "Matching Queue Message"],
                        ["noUserFoundMessage", "No User Found Message"],
                        ["friendRequestMessage", "Friend Request Prompt"],
                        ["errorMessage", "Fallback Error Message"],
                        ["maintenanceNotice", "Chat Maintenance Notice (optional)"],
                      ] as const
                    ).map(([field, label]) => (
                      <label key={field} className="block text-xs">
                        {label}
                        <input
                          value={chatDraft[field]}
                          onChange={(e) =>
                            setChatDraft((prev) => ({ ...prev, [field]: e.target.value }))
                          }
                          className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs"
                        />
                      </label>
                    ))}
                  </div>

                  <button
                    type="submit"
                    disabled={savingSection === "chat_experience"}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-brand px-5 py-2 text-xs font-semibold text-primary-foreground shadow-glow disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {savingSection === "chat_experience" ? "Saving…" : "Save Chat Experience"}
                  </button>
                </form>
              </Panel>
            )}

            {tab === "payments_bank" && (
              <Panel title="Manual UPI & QR payments">
                <div className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    Configure the receiving UPI ID and optional QR for manual payments. Submitted
                    UTRs stay pending until an administrator checks the actual transaction in the
                    receiving account and approves the request. A UTR by itself is not proof of
                    payment.
                  </p>
                  <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                    <label className="block min-w-0 text-sm font-medium">
                      Receiving UPI ID
                      <input
                        value={paymentDraft.upiId}
                        onChange={(event) =>
                          setPaymentDraft((current) => ({ ...current, upiId: event.target.value }))
                        }
                        maxLength={80}
                        placeholder="your-business@upi"
                        autoComplete="off"
                        className="mt-1.5 w-full min-w-0 rounded-lg border border-input bg-background px-3 py-2.5"
                      />
                    </label>
                    <label className="block min-w-0 text-sm font-medium">
                      Payee name
                      <input
                        value={paymentDraft.payeeName}
                        onChange={(event) =>
                          setPaymentDraft((current) => ({
                            ...current,
                            payeeName: event.target.value,
                          }))
                        }
                        maxLength={80}
                        placeholder="Account holder / business name"
                        className="mt-1.5 w-full min-w-0 rounded-lg border border-input bg-background px-3 py-2.5"
                      />
                    </label>
                    <label className="block min-w-0 text-sm font-medium sm:col-span-2">
                      Optional UPI app link
                      <input
                        value={paymentDraft.upiLink}
                        onChange={(event) =>
                          setPaymentDraft((current) => ({
                            ...current,
                            upiLink: event.target.value,
                          }))
                        }
                        maxLength={300}
                        placeholder="upi://pay?... (optional)"
                        className="mt-1.5 w-full min-w-0 rounded-lg border border-input bg-background px-3 py-2.5"
                      />
                    </label>
                    <label className="block min-w-0 text-sm font-medium sm:col-span-2">
                      QR image URL
                      <input
                        value={paymentDraft.qrImageUrl ?? ""}
                        onChange={(event) =>
                          setPaymentDraft((current) => ({
                            ...current,
                            qrImageUrl: event.target.value || null,
                          }))
                        }
                        maxLength={2000}
                        placeholder="https://…"
                        className="mt-1.5 w-full min-w-0 rounded-lg border border-input bg-background px-3 py-2.5"
                      />
                    </label>
                    <label className="block min-w-0 text-sm font-medium sm:col-span-2">
                      Payment instructions
                      <textarea
                        value={paymentDraft.upiInstructions}
                        onChange={(event) =>
                          setPaymentDraft((current) => ({
                            ...current,
                            upiInstructions: event.target.value,
                          }))
                        }
                        rows={3}
                        maxLength={400}
                        className="mt-1.5 w-full min-w-0 rounded-lg border border-input bg-background px-3 py-2.5"
                      />
                    </label>
                  </div>
                  {paymentDraft.qrImageUrl && (
                    <div className="rounded-xl border border-border bg-background p-3">
                      <p className="mb-2 text-xs font-medium text-muted-foreground">QR preview</p>
                      <img
                        src={paymentDraft.qrImageUrl}
                        alt="Configured UPI payment QR preview"
                        className="max-h-48 max-w-full rounded-lg object-contain"
                      />
                    </div>
                  )}
                  <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-border p-3 text-sm">
                    <input
                      type="checkbox"
                      checked={paymentDraft.upiEnabled}
                      onChange={(event) =>
                        setPaymentDraft((current) => ({
                          ...current,
                          upiEnabled: event.target.checked,
                          ...(!event.target.checked ? { premiumEnabled: false } : {}),
                        }))
                      }
                      className="mt-0.5"
                    />
                    <span>
                      <span className="block font-medium">Enable manual UPI instructions</span>
                      <span className="mt-1 block text-xs text-muted-foreground">
                        Users can view the configured UPI details and submit a UTR for manual
                        administrator review. This does not enable a payment gateway.
                      </span>
                    </span>
                  </label>
                  <label className="block text-sm font-medium">
                    Quick recharge amounts (INR)
                    <input
                      type="text"
                      value={quickAmountsInput}
                      onChange={(event) => {
                        setQuickAmountsInput(event.target.value);
                        setPaymentPackageError("");
                      }}
                      maxLength={80}
                      placeholder="100, 200, 500, 1000"
                      inputMode="numeric"
                      className="mt-1.5 w-full rounded-lg border border-input bg-background px-3 py-2.5"
                    />
                    <span className="mt-1 block text-xs font-normal text-muted-foreground">
                      Enter up to six unique whole-number amounts from INR 100 to INR 50,000,
                      separated by commas. Leave blank to hide preset buttons.
                    </span>
                  </label>
                  {paymentPackageError && (
                    <p role="alert" className="text-xs text-destructive">
                      {paymentPackageError}
                    </p>
                  )}
                  <div className="space-y-3 rounded-xl border border-amber-400/25 bg-amber-500/5 p-4">
                    <div>
                      <p className="font-medium">Premium package & manual UPI activation</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Premium remains paused by default. Enable it only after the receiving UPI
                        details are correct and authorized. Every submitted UTR remains pending
                        until an administrator checks the real transaction and approves it.
                      </p>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block text-sm">
                        Premium price (₹)
                        <input
                          type="number"
                          min={1}
                          max={99999}
                          step={1}
                          value={paymentDraft.premiumPriceInr}
                          onChange={(event) =>
                            setPaymentDraft((current) => ({
                              ...current,
                              premiumPriceInr: Number(event.target.value),
                            }))
                          }
                          className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2"
                        />
                      </label>
                      <label className="block text-sm">
                        Premium duration (days)
                        <input
                          type="number"
                          min={1}
                          max={365}
                          step={1}
                          value={paymentDraft.premiumDurationDays}
                          onChange={(event) =>
                            setPaymentDraft((current) => ({
                              ...current,
                              premiumDurationDays: Number(event.target.value),
                            }))
                          }
                          className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2"
                        />
                      </label>
                    </div>
                    <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-border p-3 text-sm">
                      <input
                        type="checkbox"
                        checked={paymentDraft.premiumEnabled}
                        disabled={
                          !paymentDraft.upiEnabled ||
                          !paymentDraft.upiId.trim() ||
                          !paymentDraft.payeeName.trim()
                        }
                        onChange={(event) =>
                          setPaymentDraft((current) => ({
                            ...current,
                            premiumEnabled: event.target.checked,
                          }))
                        }
                        className="mt-0.5"
                      />
                      <span>
                        <span className="block font-medium">Enable Premium UTR requests</span>
                        <span className="mt-1 block text-xs text-muted-foreground">
                          Requires manual UPI enabled, a valid receiving UPI ID and a payee name.
                          Disabling or removing the UPI recipient automatically pauses Premium.
                        </span>
                      </span>
                    </label>
                  </div>{" "}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs text-muted-foreground">
                      Gateway checkout and direct bank transfers remain disabled.
                    </p>
                    <button
                      type="button"
                      disabled={savingSection === "payments_bank"}
                      onClick={() => {
                        const quickTopupAmounts = parseQuickTopupAmounts(
                          quickAmountsInput,
                          paymentDraft.minTopupInr,
                        );
                        if (quickTopupAmounts === null) {
                          setPaymentPackageError(
                            "Enter up to six unique whole-number amounts from INR 100 to INR 50,000, separated by commas.",
                          );
                          return;
                        }
                        setPaymentPackageError("");
                        setConfirmSecretInput("");
                        setConfirmDialog({
                          title: "Save payment and Premium settings",
                          description:
                            "Confirm this change with your account password or ADMIN_PASSCODE. Only enable the UPI account that you are authorized to receive payments into.",
                          actionLabel: "Save payment settings",
                          onConfirm: async (secret) => {
                            await saveWebsiteSection(
                              "payments_bank",
                              {
                                upiEnabled: paymentDraft.upiEnabled,
                                upiId: paymentDraft.upiId,
                                upiLink: paymentDraft.upiLink,
                                payeeName: paymentDraft.payeeName,
                                qrImageUrl: paymentDraft.qrImageUrl,
                                upiInstructions: paymentDraft.upiInstructions,
                                quickTopupAmounts,
                                premiumEnabled: paymentDraft.premiumEnabled,
                                premiumPriceInr: paymentDraft.premiumPriceInr,
                                premiumDurationDays: paymentDraft.premiumDurationDays,
                                premiumFeatures: paymentDraft.premiumFeatures,
                                gatewayEnabled: false,
                                bankTransferEnabled: false,
                              },
                              "Updated manual UPI and Premium settings",
                              secret,
                            );
                          },
                        });
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-brand px-5 py-2 text-xs font-semibold text-primary-foreground shadow-glow disabled:opacity-50"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {savingSection === "payments_bank" ? "Saving…" : "Save payment settings"}
                    </button>
                  </div>
                </div>
              </Panel>
            )}

            {tab === "users" && (
              <Panel
                title={`User Directory & Safety Controls (${filteredUsers.length}/${users.length})`}
              >
                <div className="mb-4 flex flex-wrap gap-2">
                  <div className="relative min-w-[200px] flex-1">
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                    <input
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Search username, email, or user ID…"
                      className="w-full rounded-lg border border-input bg-background py-2 pl-8 pr-3 text-xs"
                    />
                  </div>
                  <select
                    value={userRoleFilter}
                    onChange={(e) => setUserRoleFilter(e.target.value as "all" | UserRole)}
                    className="rounded-lg border border-input bg-background px-3 py-2 text-xs"
                  >
                    <option value="all">All Roles</option>
                    <option value="super_admin">Super Admin</option>
                    <option value="admin">Admin</option>
                    <option value="moderator">Moderator</option>
                    <option value="support_agent">Support Agent</option>
                    <option value="user">User</option>
                  </select>
                  <select
                    value={userStatusFilter}
                    onChange={(e) => setUserStatusFilter(e.target.value as "all" | AccountStatus)}
                    className="rounded-lg border border-input bg-background px-3 py-2 text-xs"
                  >
                    <option value="all">All Statuses</option>
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                    <option value="temp_blocked">Temp Blocked</option>
                    <option value="banned">Banned</option>
                  </select>
                </div>

                {filteredUsers.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No matching users found.</p>
                ) : (
                  <ul className="divide-y divide-border text-sm">
                    {filteredUsers.map((u) => {
                      const identityBadge = formatProfileIdentityBadge(
                        u.profileIdentity,
                        u.profileIdentityCustom,
                        u.showIdentityOnProfile,
                      );
                      return (
                        <li
                          key={u.id}
                          className="flex flex-wrap items-center justify-between gap-3 py-3"
                        >
                          <div>
                            <p className="flex flex-wrap items-center gap-2 font-medium">
                              <span>{u.username}</span>
                              {identityBadge && (
                                <span className="rounded-full border border-border px-2 py-0.5 text-[10px]">
                                  {identityBadge.symbol} {identityBadge.label}
                                </span>
                              )}
                              {u.isPremium && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                                  <Crown className="h-2.5 w-2.5" /> Premium
                                </span>
                              )}
                              <span className="rounded-full bg-accent px-2 py-0.5 text-[11px]">
                                {u.ageGroup === "teen" ? "13–17 Teen" : "18+ Adult"}
                              </span>
                              <span className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">
                                {u.isGuest ? "Guest" : ROLE_LABELS[u.role]}
                              </span>
                              {u.accountStatus !== "active" && (
                                <span className="rounded-full bg-destructive/20 px-2 py-0.5 text-[10px] font-semibold uppercase text-destructive">
                                  {u.accountStatus.replace("_", " ")}
                                </span>
                              )}
                            </p>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              {u.isGuest ? "Guest session (no email)" : u.email} · Wallet: ₹
                              {(u.walletBalanceInr ?? 0).toFixed(2)} · Interests:{" "}
                              {u.interests.length > 0 ? u.interests.join(", ") : "None"}
                              {u.moderationReason ? ` · Note: ${u.moderationReason}` : ""}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {isModerator && (
                              <button
                                type="button"
                                onClick={() => void openInspectUser(u)}
                                className="inline-flex items-center gap-1 rounded-lg border border-primary/40 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary hover:bg-primary/20"
                              >
                                <ShieldAlert className="h-3 w-3" /> Inspect & Moderate
                              </button>
                            )}
                            {isAdmin &&
                              (u.isPremium ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void manageUserPremium(u, "extend")}
                                    className="rounded-lg border border-amber-400/40 bg-amber-400/10 px-2.5 py-1 text-xs text-amber-300 hover:bg-amber-400/20"
                                  >
                                    +30d
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void manageUserPremium(u, "revoke")}
                                    className="rounded-lg border border-destructive/40 px-2.5 py-1 text-xs text-destructive hover:bg-destructive/15"
                                  >
                                    Revoke Prem
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => void manageUserPremium(u, "activate")}
                                  className="rounded-lg border border-amber-400/40 bg-amber-400/10 px-2.5 py-1 text-xs text-amber-300 hover:bg-amber-400/20"
                                >
                                  Grant Prem
                                </button>
                              ))}
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() =>
                                  void updateUserControl(u, {
                                    ageGroup: u.ageGroup === "teen" ? "adult" : "teen",
                                  })
                                }
                                className="rounded-lg border border-border px-2.5 py-1 text-xs hover:bg-accent"
                              >
                                {u.ageGroup === "teen" ? "→ 18+" : "→ 13–17"}
                              </button>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Panel>
            )}

            {tab === "roles" && (
              <div className="space-y-5">
                <Panel title="Role-Based Access Control (Super Admin Governance)">
                  {!isSuperAdmin ? (
                    <div className="space-y-3 rounded-xl border border-amber-400/35 bg-amber-500/10 p-4 text-sm">
                      <p className="font-medium text-amber-200">
                        Only a Super Admin can appoint or demote Admins, Moderators, and Support
                        Agents.
                      </p>
                      {!hasAnySuperAdmin && (
                        <button
                          type="button"
                          onClick={handleUpgradeSuperAdmin}
                          className="rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 px-4 py-2 text-xs font-bold text-slate-950"
                        >
                          Upgrade My Account to Super Admin
                        </button>
                      )}
                    </div>
                  ) : (
                    <ul className="divide-y divide-border text-sm">
                      {users
                        .filter((u) => !u.isGuest)
                        .map((u) => (
                          <li
                            key={u.id}
                            className="flex flex-wrap items-center justify-between gap-3 py-3"
                          >
                            <div>
                              <p className="font-medium">
                                {u.username}{" "}
                                <span className="text-xs text-muted-foreground">({u.email})</span>
                              </p>
                              <p className="text-xs text-muted-foreground">
                                Current role:{" "}
                                <span className="font-semibold text-foreground">
                                  {ROLE_LABELS[u.role]}
                                </span>
                              </p>
                            </div>
                            <select
                              value={u.role}
                              onChange={(e) => handleRoleAssign(u, e.target.value as UserRole)}
                              className="rounded-lg border border-input bg-background px-3 py-1.5 text-xs font-medium"
                            >
                              <option value="super_admin">Super Admin</option>
                              <option value="admin">Admin</option>
                              <option value="moderator">Moderator</option>
                              <option value="support_agent">Support Agent</option>
                              <option value="user">User (Standard)</option>
                            </select>
                          </li>
                        ))}
                    </ul>
                  )}
                </Panel>

                <Panel title="Exact Role Permission Matrix">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[600px] text-left text-xs">
                      <thead>
                        <tr className="border-b border-border text-muted-foreground">
                          <th className="py-2 pr-3">Capability</th>
                          <th className="px-2 py-2">Super Admin</th>
                          <th className="px-2 py-2">Admin</th>
                          <th className="px-2 py-2">Moderator</th>
                          <th className="px-2 py-2">Support</th>
                          <th className="px-2 py-2">User</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {ROLE_PERMISSION_MATRIX.map((row) => (
                          <tr key={row.capability}>
                            <td className="py-2.5 pr-3 font-medium">{row.capability}</td>
                            {(
                              [
                                "super_admin",
                                "admin",
                                "moderator",
                                "support_agent",
                                "user",
                              ] as const
                            ).map((roleKey) => (
                              <td key={roleKey} className="px-2 py-2.5">
                                {row[roleKey] ? (
                                  <Check className="h-4 w-4 text-success" />
                                ) : (
                                  <span className="text-muted-foreground">—</span>
                                )}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Panel>
              </div>
            )}

            {tab === "calling" && (
              <div className="grid gap-5 lg:grid-cols-2">
                <Panel title="Video chat & calling controls">
                  {callingSettings && (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between border-b border-border pb-3 text-sm">
                        <div>
                          <p className="font-medium">Enable Random Video Chat (18+)</p>
                          <p className="text-xs text-muted-foreground">
                            Turns live stranger video chat on or off globally.
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={callingSettings.randomVideoEnabled}
                          onClick={() =>
                            void updateCallingToggle({
                              randomVideoEnabled: !callingSettings.randomVideoEnabled,
                            })
                          }
                          className={`relative h-6 w-11 rounded-full transition-colors ${
                            callingSettings.randomVideoEnabled ? "bg-primary" : "bg-muted"
                          }`}
                        >
                          <span
                            className={`absolute top-0.5 h-5 w-5 rounded-full bg-foreground transition-all ${
                              callingSettings.randomVideoEnabled ? "left-5" : "left-0.5"
                            }`}
                          />
                        </button>
                      </div>

                      <div className="flex items-center justify-between border-b border-border pb-3 text-sm">
                        <div>
                          <p className="font-medium">Enable friend audio calling</p>
                          <p className="text-xs text-muted-foreground">
                            Applies between accepted friends in the same age group.
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={callingSettings.audioCallingEnabled}
                          onClick={() =>
                            void updateCallingToggle({
                              audioCallingEnabled: !callingSettings.audioCallingEnabled,
                            })
                          }
                          className={`relative h-6 w-11 rounded-full transition-colors ${
                            callingSettings.audioCallingEnabled ? "bg-primary" : "bg-muted"
                          }`}
                        >
                          <span
                            className={`absolute top-0.5 h-5 w-5 rounded-full bg-foreground transition-all ${
                              callingSettings.audioCallingEnabled ? "left-5" : "left-0.5"
                            }`}
                          />
                        </button>
                      </div>

                      <div className="flex items-center justify-between border-b border-border pb-3 text-sm">
                        <div>
                          <p className="font-medium">Enable friend video calling</p>
                          <p className="text-xs text-muted-foreground">
                            Can be toggled independently of audio calling & random video.
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={callingSettings.videoCallingEnabled}
                          onClick={() =>
                            void updateCallingToggle({
                              videoCallingEnabled: !callingSettings.videoCallingEnabled,
                            })
                          }
                          className={`relative h-6 w-11 rounded-full transition-colors ${
                            callingSettings.videoCallingEnabled ? "bg-primary" : "bg-muted"
                          }`}
                        >
                          <span
                            className={`absolute top-0.5 h-5 w-5 rounded-full bg-foreground transition-all ${
                              callingSettings.videoCallingEnabled ? "left-5" : "left-0.5"
                            }`}
                          />
                        </button>
                      </div>

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void updateCallingToggle({
                            providerMode,
                            stunUrls: stunInput
                              .split(",")
                              .map((s) => s.trim())
                              .filter(Boolean),
                            turnUrls: turnInput
                              .split(",")
                              .map((s) => s.trim())
                              .filter(Boolean),
                            maxRingSeconds: ringSeconds,
                          });
                        }}
                        className="space-y-3 text-sm"
                      >
                        <label className="block">
                          WebRTC Provider mode
                          <select
                            value={providerMode}
                            onChange={(e) => setProviderMode(e.target.value as CallingProviderMode)}
                            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                          >
                            <option value="webrtc-stun-turn">WebRTC (STUN + TURN)</option>
                            <option value="webrtc-stun-only">WebRTC (STUN only)</option>
                            <option value="metered">Metered TURN Relay</option>
                            <option value="twilio">Twilio NTS TURN</option>
                          </select>
                        </label>
                        <label className="block">
                          STUN URLs (comma-separated)
                          <input
                            value={stunInput}
                            onChange={(e) => setStunInput(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                          />
                        </label>
                        <label className="block">
                          TURN URLs (non-secret endpoints only)
                          <input
                            value={turnInput}
                            onChange={(e) => setTurnInput(e.target.value)}
                            placeholder="turns:global.relay.metered.ca:443"
                            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                          />
                        </label>
                        <label className="block">
                          Max friend call ring timeout (seconds)
                          <input
                            type="number"
                            min={15}
                            max={90}
                            value={ringSeconds}
                            onChange={(e) => setRingSeconds(Number(e.target.value))}
                            className="mt-1 w-32 rounded-lg border border-input bg-background px-3 py-2 text-sm"
                          />
                        </label>
                        <button
                          type="submit"
                          className="rounded-lg bg-gradient-brand px-4 py-2 text-xs font-semibold text-primary-foreground shadow-glow"
                        >
                          Save provider settings
                        </button>
                      </form>
                    </div>
                  )}
                </Panel>

                <div className="space-y-5">
                  <Panel title="Usage statistics">
                    <div className="grid grid-cols-2 gap-3 text-sm">
                      <div className="rounded-xl border border-border p-3">
                        <p className="text-xs text-muted-foreground">Friend audio / video calls</p>
                        <p className="mt-1 font-display text-xl font-bold">
                          {stats.audioCalls} / {stats.videoCalls}
                        </p>
                      </div>
                      <div className="rounded-xl border border-border p-3">
                        <p className="text-xs text-muted-foreground">Completed / Missed</p>
                        <p className="mt-1 font-display text-xl font-bold">
                          {stats.completedCalls} / {stats.missedCalls + stats.declinedCalls}
                        </p>
                      </div>
                      <div className="rounded-xl border border-border p-3">
                        <p className="text-xs text-muted-foreground">Random Video Sessions</p>
                        <p className="mt-1 font-display text-xl font-bold">
                          {stats.totalRandomVideoSessions}
                        </p>
                      </div>
                      <div className="rounded-xl border border-border p-3">
                        <p className="text-xs text-muted-foreground">Waiting in 18+ Video Queue</p>
                        <p className="mt-1 font-display text-xl font-bold">
                          {stats.randomVideoQueueCount}
                        </p>
                      </div>
                    </div>
                  </Panel>

                  <Panel title="Server environment & credentials status">
                    <ul className="space-y-2 text-xs text-muted-foreground">
                      <li>
                        Supabase database:{" "}
                        <span className="font-semibold text-foreground">
                          {serverEnvStatus.supabaseConfigured
                            ? "Connected"
                            : "Not configured (using server relay)"}
                        </span>
                      </li>
                      <li>
                        TURN relay credentials:{" "}
                        <span className="font-semibold text-foreground">
                          {serverEnvStatus.turnEnvConfigured
                            ? `Configured (${serverEnvStatus.turnProviderName})`
                            : serverEnvStatus.turnDisabledByProviderMode
                              ? "Disabled by STUN-only provider mode"
                              : "Not configured (STUN-only fallback)"}
                        </span>
                      </li>
                      {(serverEnvStatus.turnInvalidUrlCount ?? 0) > 0 && (
                        <li>
                          Invalid TURN URL entries:{" "}
                          <span className="font-semibold text-foreground">
                            {serverEnvStatus.turnInvalidUrlCount}
                          </span>
                        </li>
                      )}
                      {!serverEnvStatus.turnEnvConfigured &&
                        !serverEnvStatus.turnDisabledByProviderMode &&
                        (serverEnvStatus.turnMissingEnvironmentVariables ?? []).length > 0 && (
                          <li className="break-words">
                            Missing TURN configuration:{" "}
                            <span className="font-mono text-foreground">
                              {serverEnvStatus.turnMissingEnvironmentVariables?.join("; ")}
                            </span>
                          </li>
                        )}
                      <li>
                        Payment webhook HMAC:{" "}
                        <span className="font-semibold text-foreground">
                          {serverEnvStatus.paymentWebhookConfigured
                            ? "Configured"
                            : "Test Mode fallback"}
                        </span>
                      </li>
                      <li>
                        Private secrets remain strictly server-side and are never exposed to client
                        bundles.
                      </li>
                    </ul>
                  </Panel>
                </div>
              </div>
            )}

            {tab === "sessions" && (
              <div className="grid gap-5 lg:grid-cols-2">
                <Panel title={`Active Random Video Sessions (${activeRandomVideos.length})`}>
                  {activeRandomVideos.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No active random video sessions right now.
                    </p>
                  ) : (
                    <ul className="divide-y divide-border text-sm">
                      {activeRandomVideos.map((s) => (
                        <li key={s.id} className="flex items-center justify-between gap-3 py-3">
                          <div>
                            <p className="font-medium">
                              {findUsername(s.callerId)} ↔ {findUsername(s.calleeId)}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              Status: {s.status} · Started{" "}
                              {new Date(s.startedAt).toLocaleTimeString()}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void terminateSession("random_video", s.id)}
                            className="rounded-lg border border-destructive/50 px-3 py-1.5 text-xs text-destructive hover:bg-destructive/15"
                          >
                            Terminate
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>

                <Panel title={`Active Friend Calls (${activeCalls.length})`}>
                  {activeCalls.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No active 1-on-1 friend calls right now.
                    </p>
                  ) : (
                    <ul className="divide-y divide-border text-sm">
                      {activeCalls.map((c) => (
                        <li key={c.id} className="flex items-center justify-between gap-3 py-3">
                          <div>
                            <p className="flex items-center gap-1.5 font-medium">
                              <Phone className="h-3.5 w-3.5 text-primary" />
                              {findUsername(c.callerId)} → {findUsername(c.calleeId)} ({c.callType})
                            </p>
                            <p className="text-xs text-muted-foreground">
                              Status: {c.status} · Started{" "}
                              {new Date(c.startedAt).toLocaleTimeString()}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void terminateSession("call", c.id)}
                            className="rounded-lg border border-destructive/50 px-3 py-1.5 text-xs text-destructive hover:bg-destructive/15"
                          >
                            Terminate
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>
              </div>
            )}

            {tab === "reports" && (
              <Panel title="Video chat & call reports">
                {reports.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No reports submitted yet.</p>
                ) : (
                  <ul className="divide-y divide-border text-sm">
                    {reports.map((r) => (
                      <li key={r.id} className="space-y-2 py-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-semibold">{r.reportedUsername}</span>{" "}
                            <span className="text-xs text-muted-foreground">
                              reported by {r.reporterUsername}
                              {r.callType ? ` · ${r.callType.replace("_", " ")}` : ""}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="rounded-full border border-border px-2.5 py-0.5 text-xs">
                              {r.source.replace("_", " ")}
                            </span>
                            <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs capitalize">
                              {r.status.replace("_", " ")}
                            </span>
                          </div>
                        </div>
                        <p className="text-xs">
                          <span className="font-medium">Reason:</span> {r.reason}
                          {r.details ? ` — ${r.details}` : ""}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => void handleReportAction(r, { status: "dismissed" })}
                            className="rounded-lg border border-border px-3 py-1 text-xs hover:bg-accent"
                          >
                            Dismiss
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleReportAction(r, {
                                status: "action_taken",
                                restrictRandomVideo: true,
                              })
                            }
                            className="rounded-lg border border-primary/50 px-3 py-1 text-xs text-primary hover:bg-primary/15"
                          >
                            Restrict random video
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleReportAction(r, {
                                status: "action_taken",
                                restrictCalls: true,
                              })
                            }
                            className="rounded-lg border border-chart-4/50 px-3 py-1 text-xs text-chart-4 hover:bg-chart-4/15"
                          >
                            Restrict all calling
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleReportAction(r, {
                                status: "action_taken",
                                banUser: true,
                              })
                            }
                            className="rounded-lg border border-destructive/50 px-3 py-1 text-xs text-destructive hover:bg-destructive/15"
                          >
                            Ban account
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            )}

            {tab === "age_requests" && (
              <Panel title="Age correction support requests">
                {ageRequests.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No age verification support requests submitted.
                  </p>
                ) : (
                  <ul className="divide-y divide-border text-sm">
                    {ageRequests.map((reqItem) => (
                      <li key={reqItem.id} className="space-y-2 py-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-semibold">{reqItem.username}</span>{" "}
                            <span className="text-xs text-muted-foreground">
                              {reqItem.currentAgeGroup === "teen" ? "13–17" : "18+"} →{" "}
                              {reqItem.requestedAgeGroup === "teen" ? "13–17" : "18+"}
                            </span>
                          </div>
                          <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs capitalize">
                            {reqItem.status}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground">{reqItem.reason}</p>
                        {reqItem.status === "open" && (
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => void handleAgeRequest(reqItem, "approved")}
                              className="inline-flex items-center gap-1 rounded-lg bg-gradient-brand px-3 py-1 text-xs font-medium text-primary-foreground"
                            >
                              <Check className="h-3.5 w-3.5" /> Approve & update age group
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleAgeRequest(reqItem, "rejected")}
                              className="inline-flex items-center gap-1 rounded-lg border border-destructive/50 px-3 py-1 text-xs text-destructive hover:bg-destructive/15"
                            >
                              <X className="h-3.5 w-3.5" /> Reject
                            </button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            )}

            {tab === "moderation" && moderationSettings && (
              <div className="grid gap-5 lg:grid-cols-2">
                <Panel title="Age eligibility & safety rules">
                  <div className="space-y-4 text-sm">
                    <div className="flex items-center justify-between border-b border-border pb-3">
                      <div>
                        <p className="font-medium">Strict teen/adult separation</p>
                        <p className="text-xs text-muted-foreground">
                          Minors (13–17) never match or call with 18+ adults.
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={moderationSettings.strictAgeSeparation}
                        onClick={() =>
                          void updateModeration({
                            strictAgeSeparation: !moderationSettings.strictAgeSeparation,
                          })
                        }
                        className={`relative h-6 w-11 rounded-full transition-colors ${
                          moderationSettings.strictAgeSeparation ? "bg-primary" : "bg-muted"
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 h-5 w-5 rounded-full bg-foreground transition-all ${
                            moderationSettings.strictAgeSeparation ? "left-5" : "left-0.5"
                          }`}
                        />
                      </button>
                    </div>

                    <div className="flex items-center justify-between border-b border-border pb-3">
                      <div>
                        <p className="font-medium">Random Video Chat 18+ only</p>
                        <p className="text-xs text-muted-foreground">
                          Locked on: minors are strictly blocked from stranger video chat.
                        </p>
                      </div>
                      <span className="rounded-full bg-primary/15 px-2.5 py-1 text-xs font-medium text-primary">
                        Enforced
                      </span>
                    </div>

                    <div className="flex items-center justify-between border-b border-border pb-3">
                      <div>
                        <p className="font-medium">Global offensive language filter</p>
                        <p className="text-xs text-muted-foreground">
                          Filters abusive messages across chats.
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={moderationSettings.filterOffensiveLanguage}
                        onClick={() =>
                          void updateModeration({
                            filterOffensiveLanguage: !moderationSettings.filterOffensiveLanguage,
                          })
                        }
                        className={`relative h-6 w-11 rounded-full transition-colors ${
                          moderationSettings.filterOffensiveLanguage ? "bg-primary" : "bg-muted"
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 h-5 w-5 rounded-full bg-foreground transition-all ${
                            moderationSettings.filterOffensiveLanguage ? "left-5" : "left-0.5"
                          }`}
                        />
                      </button>
                    </div>

                    <div className="flex items-center justify-between border-b border-border pb-3">
                      <div>
                        <p className="font-medium">Block links from strangers</p>
                        <p className="text-xs text-muted-foreground">
                          Prevents external links in non-friend spaces.
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={moderationSettings.blockStrangersLinks}
                        onClick={() =>
                          void updateModeration({
                            blockStrangersLinks: !moderationSettings.blockStrangersLinks,
                          })
                        }
                        className={`relative h-6 w-11 rounded-full transition-colors ${
                          moderationSettings.blockStrangersLinks ? "bg-primary" : "bg-muted"
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 h-5 w-5 rounded-full bg-foreground transition-all ${
                            moderationSettings.blockStrangersLinks ? "left-5" : "left-0.5"
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                </Panel>

                <Panel title="Thresholds & access policy">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void updateModeration({
                        minAge: minAgeInput,
                        autoRestrictThreshold: autoThresholdInput,
                      });
                    }}
                    className="space-y-4 text-sm"
                  >
                    <label className="block">
                      Minimum platform entry age (13–18)
                      <input
                        type="number"
                        min={13}
                        max={18}
                        value={minAgeInput}
                        onChange={(e) => setMinAgeInput(Number(e.target.value))}
                        className="mt-1 w-32 rounded-lg border border-input bg-background px-3 py-2 text-sm"
                      />
                    </label>

                    <label className="block">
                      Auto-restrict video chat after N open reports
                      <input
                        type="number"
                        min={1}
                        max={10}
                        value={autoThresholdInput}
                        onChange={(e) => setAutoThresholdInput(Number(e.target.value))}
                        className="mt-1 w-32 rounded-lg border border-input bg-background px-3 py-2 text-sm"
                      />
                    </label>

                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-brand px-4 py-2 text-xs font-semibold text-primary-foreground shadow-glow"
                    >
                      <Settings className="h-3.5 w-3.5" /> Save moderation rules
                    </button>
                  </form>
                </Panel>
              </div>
            )}

            {tab === "premium" && premiumSettings && (
              <div className="space-y-5">
                {isAdmin && (
                  <>
                    <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
                      {[
                        [
                          "Active Premium",
                          `${premiumStats.activePremiumUsers}`,
                          "Verified active accounts",
                        ],
                        [
                          "Pending Wallet Credits",
                          `${pendingWalletCount}`,
                          "Awaiting administrator approval",
                        ],
                        [
                          "Verified Revenue",
                          `₹${premiumStats.totalRevenueInr}`,
                          `${premiumStats.approvedPaymentRequests} approved`,
                        ],
                        [
                          "Expired / Revoked",
                          `${premiumStats.expiredOrRevokedUsers}`,
                          "Past or cancelled plans",
                        ],
                        [
                          "Support Queue",
                          `${premiumStats.openSupportTickets}`,
                          "Open/in-progress tickets",
                        ],
                      ].map(([label, val, sub]) => (
                        <div
                          key={String(label)}
                          className="rounded-2xl border border-amber-400/30 bg-card p-4"
                        >
                          <p className="text-xs text-muted-foreground">{label}</p>
                          <p className="mt-1 font-display text-2xl font-bold text-amber-300">
                            {val}
                          </p>
                          <p className="mt-0.5 text-[11px] text-muted-foreground">{sub}</p>
                        </div>
                      ))}
                    </div>

                    <div className="grid gap-5 lg:grid-cols-2">
                      <Panel
                        title={
                          premiumSettings.premiumEnabled
                            ? "Manual UPI Premium is enabled"
                            : "Premium purchases are paused"
                        }
                      >
                        <p className="text-sm">
                          Current package: ₹{premiumSettings.priceInr} for{" "}
                          {premiumSettings.durationDays} days.
                        </p>
                        <p className="mt-2 text-xs text-muted-foreground">
                          Premium UTR requests remain pending until an administrator verifies the
                          payment in the receiving account and approves the request. A submitted UTR
                          never activates Premium by itself.
                        </p>
                        <p className="mt-2 text-xs text-muted-foreground">
                          Configure the package and manual UPI recipient in the Payments tab.
                          Premium automatically pauses when the receiving UPI method is disabled or
                          removed.
                        </p>
                      </Panel>

                      <Panel title="Enable / Disable Individual Premium Features">
                        <ul className="divide-y divide-border text-sm">
                          {PREMIUM_FEATURES_CATALOG.map((feature) => {
                            const enabled = premiumSettings.features[feature.key];
                            return (
                              <li
                                key={feature.key}
                                className="flex items-center justify-between gap-3 py-2.5"
                              >
                                <div>
                                  <p className="font-medium">{feature.title}</p>
                                  <p className="text-xs text-muted-foreground">
                                    {feature.description}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={enabled}
                                  onClick={() =>
                                    void updatePremiumConfig({
                                      features: { [feature.key]: !enabled },
                                    })
                                  }
                                  className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                                    enabled ? "bg-amber-400" : "bg-muted"
                                  }`}
                                >
                                  <span
                                    className={`absolute top-0.5 h-5 w-5 rounded-full bg-background transition-all ${
                                      enabled ? "left-5" : "left-0.5"
                                    }`}
                                  />
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </Panel>
                    </div>
                  </>
                )}

                {isAdmin && (
                  <Panel title={`Premium Payment Requests (${premiumRequests.length})`}>
                    {premiumRequests.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        No Premium UTR requests have been submitted.
                      </p>
                    ) : (
                      <ul className="divide-y divide-border text-sm">
                        {premiumRequests.slice(0, 100).map((paymentRequest) => (
                          <li key={paymentRequest.id} className="space-y-2 py-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="font-medium">
                                {paymentRequest.username} · {paymentRequest.kind} · ₹
                                {paymentRequest.amountInr.toLocaleString("en-IN")}
                              </p>
                              <span className="rounded-full border border-border px-2 py-0.5 text-xs capitalize">
                                {paymentRequest.status}
                              </span>
                            </div>
                            <p className="break-all text-xs text-muted-foreground">
                              {paymentRequest.email} · {paymentRequest.paymentApp} ·{" "}
                              {new Date(paymentRequest.createdAt).toLocaleString("en-IN")}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              UTR:{" "}
                              <span className="break-all font-mono">
                                {paymentRequest.utrNumber}
                              </span>
                            </p>
                            {paymentRequest.status === "pending" && (
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void reviewPremiumPaymentRequest(paymentRequest.id, "approved")
                                  }
                                  className="rounded-lg bg-gradient-brand px-3 py-1.5 text-xs font-semibold text-primary-foreground"
                                >
                                  Approve verified payment
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void reviewPremiumPaymentRequest(paymentRequest.id, "rejected")
                                  }
                                  className="rounded-lg border border-destructive/50 px-3 py-1.5 text-xs text-destructive hover:bg-destructive/15"
                                >
                                  Reject
                                </button>
                              </div>
                            )}
                            {paymentRequest.adminNotes && (
                              <p className="text-xs text-muted-foreground">
                                Admin note: {paymentRequest.adminNotes}
                              </p>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </Panel>
                )}

                <Panel title={`Priority & Membership Support Tickets (${premiumTickets.length})`}>
                  {premiumTickets.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No support tickets submitted yet.
                    </p>
                  ) : (
                    <ul className="divide-y divide-border text-sm">
                      {premiumTickets.map((ticket) => (
                        <li key={ticket.id} className="space-y-2 py-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="flex items-center gap-2 font-medium">
                              {ticket.isPriority && (
                                <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                                  PRIORITY
                                </span>
                              )}
                              <span>{ticket.subject}</span>
                              <span className="text-xs text-muted-foreground">
                                by {ticket.username}
                              </span>
                            </p>
                            <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs capitalize">
                              {ticket.status.replace("_", " ")}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground">{ticket.message}</p>
                          <div className="flex flex-wrap gap-2">
                            <input
                              value={ticketReplies[ticket.id] ?? ticket.adminReply}
                              onChange={(e) =>
                                setTicketReplies((prev) => ({
                                  ...prev,
                                  [ticket.id]: e.target.value,
                                }))
                              }
                              placeholder="Write support reply…"
                              className="min-w-[220px] flex-1 rounded-lg border border-input bg-background px-3 py-1.5 text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => void replySupportTicket(ticket, "in_progress")}
                              className="rounded-lg border border-border px-3 py-1.5 text-xs hover:bg-accent"
                            >
                              Reply (In Progress)
                            </button>
                            <button
                              type="button"
                              onClick={() => void replySupportTicket(ticket, "resolved")}
                              className="rounded-lg bg-gradient-brand px-3 py-1.5 text-xs font-semibold text-primary-foreground"
                            >
                              Resolve
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>
              </div>
            )}

            {tab === "wallet" && (
              <div className="space-y-5">
                <div className="grid gap-5 lg:grid-cols-2">
                  <Panel title={`Pending Balance Credit Requests (${pendingWalletCount})`}>
                    {pendingWalletCount === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        No balance credit requests are waiting for review.
                      </p>
                    ) : (
                      <ul className="divide-y divide-border text-sm">
                        {walletCreditRequests.map((request) => (
                          <li
                            key={request.id}
                            className="flex flex-wrap items-center justify-between gap-3 py-3"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="font-medium">
                                {request.username} ·{" "}
                                <span className="font-bold text-primary">
                                  ₹{request.amountInr.toLocaleString("en-IN")}
                                </span>
                              </p>
                              <p className="break-all text-xs text-muted-foreground">
                                {request.userEmail}
                              </p>
                              <p className="mt-1 text-xs text-muted-foreground">
                                Reason: {request.reason}
                              </p>
                              <p className="mt-1 text-[11px] text-muted-foreground">
                                Requested {new Date(request.createdAt).toLocaleString()}
                              </p>
                            </div>
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  void reviewWalletCreditRequest(request.id, "approved")
                                }
                                className="inline-flex items-center gap-1 rounded-lg bg-gradient-brand px-3 py-1.5 text-xs font-semibold text-primary-foreground"
                              >
                                <Check className="h-3.5 w-3.5" /> Approve
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void reviewWalletCreditRequest(request.id, "rejected")
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-destructive/50 px-3 py-1.5 text-xs text-destructive hover:bg-destructive/15"
                              >
                                <X className="h-3.5 w-3.5" /> Reject
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Panel>

                  <Panel title="Manual Wallet Credit / Debit Adjustment">
                    <form
                      onSubmit={(e) => void submitWalletAdjustment(e)}
                      className="space-y-3 text-sm"
                    >
                      <label className="block">
                        Registered User
                        <select
                          value={adjustUserId}
                          onChange={(e) => setAdjustUserId(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                        >
                          {adjustmentTargets.map((account) => (
                            <option key={account.userId} value={account.userId}>
                              {account.username} ({account.email}) — ₹
                              {account.balanceInr.toLocaleString("en-IN")}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="grid grid-cols-2 gap-3">
                        <label className="block">
                          Action
                          <select
                            value={adjustKind}
                            onChange={(e) =>
                              setAdjustKind(e.target.value === "debit" ? "debit" : "credit")
                            }
                            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                          >
                            <option value="credit">Credit (+₹)</option>
                            <option value="debit">Debit (−₹)</option>
                          </select>
                        </label>
                        <label className="block">
                          Amount (₹)
                          <input
                            type="number"
                            min={1}
                            max={50000}
                            step={1}
                            disabled={adjustmentSaving}
                            value={adjustAmount}
                            onChange={(e) => setAdjustAmount(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                          />
                        </label>
                      </div>
                      <label className="block">
                        Audit Reason
                        <input
                          required
                          minLength={3}
                          disabled={adjustmentSaving}
                          value={adjustReason}
                          onChange={(e) => setAdjustReason(e.target.value)}
                          placeholder="e.g. Support compensation or reversal"
                          className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                        />
                      </label>
                      <button
                        type="submit"
                        disabled={adjustmentSaving || adjustmentTargets.length === 0}
                        className="rounded-lg bg-gradient-brand px-4 py-2 text-xs font-semibold text-primary-foreground shadow-glow disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {adjustmentSaving ? "Saving…" : "Apply Adjustment"}
                      </button>
                    </form>
                  </Panel>
                </div>

                <Panel title={`All Wallet Transactions (${walletTransactions.length})`}>
                  {walletTransactions.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No wallet ledger activity yet.</p>
                  ) : (
                    <ul className="divide-y divide-border text-sm">
                      {walletTransactions.slice(0, 40).map((tx) => (
                        <li
                          key={tx.id}
                          className="flex flex-wrap items-center justify-between gap-3 py-3"
                        >
                          <div>
                            <p className="font-medium">
                              {tx.username ?? tx.userId.slice(0, 8)} ·{" "}
                              <span className="capitalize">{tx.kind}</span> ₹{tx.amountInr} (
                              {tx.purpose.replace("_", " ")})
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {tx.description} · Ref:{" "}
                              <span className="font-mono">{tx.referenceId}</span> · Status:{" "}
                              <span className="font-semibold capitalize">{tx.status}</span> ·{" "}
                              {new Date(tx.createdAt).toLocaleString()}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>

                <Panel title={`Wallet accounts (${wallets.length})`}>
                  {wallets.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Wallet accounts appear after a user submits a balance credit request or an
                      administrator makes an adjustment.
                    </p>
                  ) : (
                    <ul className="divide-y divide-border text-sm">
                      {wallets.slice(0, 100).map((wallet) => (
                        <li
                          key={wallet.userId}
                          className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                        >
                          <div className="min-w-0">
                            <p className="font-medium">{wallet.username}</p>
                            <p className="break-all text-xs text-muted-foreground">
                              {wallet.email}
                            </p>
                          </div>
                          <p className="font-semibold">
                            ₹{wallet.balanceInr.toLocaleString("en-IN")}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>
              </div>
            )}

            {tab === "groups" && (
              <div className="space-y-5">
                {isAdmin && (
                  <Panel
                    title={`Global Group Fee & Creation Policy (v${websiteConfig?.versions.group_config ?? 1})`}
                  >
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void saveWebsiteSection(
                          "group_config",
                          groupCfgDraft as unknown as Record<string, unknown>,
                          "Updated global group fee policy",
                        );
                      }}
                      className="space-y-3 text-sm"
                    >
                      <div className="grid gap-3 sm:grid-cols-3">
                        <label className="block text-xs">
                          Official Group Entry Fee (₹)
                          <input
                            type="number"
                            min={0}
                            max={199}
                            value={groupCfgDraft.officialEntryFeeInr}
                            onChange={(e) =>
                              setGroupCfgDraft((prev) => ({
                                ...prev,
                                officialEntryFeeInr: Number(e.target.value),
                              }))
                            }
                            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs"
                          />
                        </label>
                        <label className="block text-xs">
                          User Group Creation Fee (₹0–₹10)
                          <input
                            type="number"
                            min={0}
                            max={10}
                            value={groupCfgDraft.userCreationFeeInr}
                            onChange={(e) =>
                              setGroupCfgDraft((prev) => ({
                                ...prev,
                                userCreationFeeInr: Number(e.target.value),
                              }))
                            }
                            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs"
                          />
                        </label>
                        <label className="block text-xs">
                          Max User Group Entry Fee (₹0–₹10)
                          <input
                            type="number"
                            min={0}
                            max={10}
                            value={groupCfgDraft.maxUserEntryFeeInr}
                            onChange={(e) =>
                              setGroupCfgDraft((prev) => ({
                                ...prev,
                                maxUserEntryFeeInr: Number(e.target.value),
                              }))
                            }
                            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs"
                          />
                        </label>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <label className="flex items-center gap-2 text-xs">
                          <input
                            type="checkbox"
                            checked={groupCfgDraft.allowUserGroupCreation}
                            onChange={(e) =>
                              setGroupCfgDraft((prev) => ({
                                ...prev,
                                allowUserGroupCreation: e.target.checked,
                              }))
                            }
                          />
                          Allow registered users to create paid groups
                        </label>
                        <button
                          type="submit"
                          disabled={savingSection === "group_config"}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-brand px-4 py-2 text-xs font-semibold text-primary-foreground shadow-glow"
                        >
                          <Save className="h-3.5 w-3.5" /> Save Global Group Policy
                        </button>
                      </div>
                    </form>
                  </Panel>
                )}

                <Panel title={`Official & User-Created Groups (${groups.length})`}>
                  {groups.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No groups found.</p>
                  ) : (
                    <ul className="divide-y divide-border text-sm">
                      {groups.map((g) => (
                        <li
                          key={g.id}
                          className="flex flex-wrap items-center justify-between gap-3 py-3.5"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="flex flex-wrap items-center gap-2 font-medium">
                              <span>{g.name}</span>
                              <span className="rounded-md bg-accent px-2 py-0.5 text-[11px]">
                                {g.isOfficial ? "Official" : `Owner: ${g.ownerUsername ?? "User"}`}
                              </span>
                              <span className="rounded-md border border-border px-2 py-0.5 text-[11px]">
                                {g.visibility} · {g.memberCount} members
                              </span>
                              <span className="rounded-md border border-border px-2 py-0.5 text-[11px] capitalize">
                                {g.status} · {g.isEnabled ? "Enabled" : "Disabled"}
                              </span>
                            </p>
                            <p className="mt-0.5 text-xs text-muted-foreground">{g.description}</p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {isAdmin && (
                              <>
                                <label className="inline-flex items-center gap-1 text-xs">
                                  Adult-group fee ₹
                                  <input
                                    type="number"
                                    min={0}
                                    max={50000}
                                    step={1}
                                    disabled={g.ageSpace !== "adult"}
                                    value={groupFees[g.id] ?? String(g.entryFeeInr)}
                                    onChange={(e) =>
                                      setGroupFees((prev) => ({
                                        ...prev,
                                        [g.id]: e.target.value,
                                      }))
                                    }
                                    className="w-16 rounded-lg border border-input bg-background px-2 py-1 text-xs"
                                  />
                                </label>
                                <button
                                  type="button"
                                  disabled={g.ageSpace !== "adult"}
                                  onClick={() =>
                                    void updateGroupAdmin(g.id, {
                                      entryFeeInr: Number(groupFees[g.id] ?? g.entryFeeInr),
                                    })
                                  }
                                  className="rounded-lg border border-border px-2.5 py-1 text-xs hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {g.ageSpace === "adult" ? "Save fee" : "Teen Groups stay free"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void updateGroupAdmin(g.id, { isEnabled: !g.isEnabled })
                                  }
                                  className="rounded-lg border border-border px-2.5 py-1 text-xs hover:bg-accent"
                                >
                                  {g.isEnabled ? "Disable" : "Enable"}
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                void updateGroupAdmin(g.id, {
                                  status: g.status === "suspended" ? "active" : "suspended",
                                })
                              }
                              className="rounded-lg border border-destructive/40 px-2.5 py-1 text-xs text-destructive hover:bg-destructive/15"
                            >
                              {g.status === "suspended" ? "Reactivate" : "Suspend"}
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>

                <Panel title={`Group Abuse Reports (${groupReports.length})`}>
                  {groupReports.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No group reports submitted.</p>
                  ) : (
                    <ul className="divide-y divide-border text-sm">
                      {groupReports.map((r) => (
                        <li key={r.id} className="space-y-2 py-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="font-medium">
                              {r.groupName}{" "}
                              <span className="text-xs text-muted-foreground">
                                reported by {r.reporterUsername}
                              </span>
                            </p>
                            <span className="rounded-md bg-accent px-2 py-0.5 text-xs capitalize">
                              {r.status}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {r.reason} {r.details ? `— ${r.details}` : ""}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => void reviewGroupReport(r.id, { status: "dismissed" })}
                              className="rounded-lg border border-border px-3 py-1 text-xs hover:bg-accent"
                            >
                              Dismiss
                            </button>
                            <button
                              type="button"
                              onClick={() => void reviewGroupReport(r.id, { status: "reviewed" })}
                              className="rounded-lg border border-primary/50 px-3 py-1 text-xs text-primary hover:bg-primary/15"
                            >
                              Mark Reviewed
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void reviewGroupReport(r.id, {
                                  status: "action_taken",
                                  suspendGroup: true,
                                })
                              }
                              className="rounded-lg border border-destructive/50 px-3 py-1 text-xs text-destructive hover:bg-destructive/15"
                            >
                              Suspend Group
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>
              </div>
            )}

            {tab === "referrals" && (
              <div className="space-y-5">
                <Panel
                  title={`Link-Only Referral System Config (v${websiteConfig?.versions.referral_config ?? 1})`}
                >
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void saveWebsiteSection(
                        "referral_config",
                        referralDraft as unknown as Record<string, unknown>,
                        "Updated referral reward & rules",
                      );
                    }}
                    className="space-y-4 text-sm"
                  >
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="flex items-center justify-between rounded-xl border border-border p-3">
                        <div>
                          <p className="font-medium">Enable Referral Program</p>
                          <p className="text-xs text-muted-foreground">
                            Link-only invites, ₹{referralDraft.rewardAmountInr} after Premium
                            purchase
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={referralDraft.enabled}
                          onClick={() =>
                            setReferralDraft((prev) => ({ ...prev, enabled: !prev.enabled }))
                          }
                          className={`relative h-6 w-11 rounded-full transition-colors ${
                            referralDraft.enabled ? "bg-primary" : "bg-muted"
                          }`}
                        >
                          <span
                            className={`absolute top-0.5 h-5 w-5 rounded-full bg-foreground transition-all ${
                              referralDraft.enabled ? "left-5" : "left-0.5"
                            }`}
                          />
                        </button>
                      </div>

                      <label className="block rounded-xl border border-border p-3 text-xs">
                        Reward Amount per Qualified Premium Purchase (₹0–₹500)
                        <input
                          type="number"
                          min={0}
                          max={500}
                          value={referralDraft.rewardAmountInr}
                          onChange={(e) =>
                            setReferralDraft((prev) => ({
                              ...prev,
                              rewardAmountInr: Number(e.target.value),
                            }))
                          }
                          className="mt-1 w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs"
                        />
                      </label>
                    </div>

                    <div className="space-y-2 rounded-xl border border-border p-3">
                      <p className="text-xs font-medium">Displayed Referral Rules</p>
                      <ul className="space-y-1.5">
                        {referralDraft.rules.map((rule, idx) => (
                          <li key={idx} className="flex items-center gap-2">
                            <input
                              value={rule}
                              onChange={(e) =>
                                setReferralDraft((prev) => ({
                                  ...prev,
                                  rules: prev.rules.map((r, i) => (i === idx ? e.target.value : r)),
                                }))
                              }
                              className="flex-1 rounded-lg border border-input bg-background px-2.5 py-1 text-xs"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setReferralDraft((prev) => ({
                                  ...prev,
                                  rules: prev.rules.filter((_, i) => i !== idx),
                                }))
                              }
                              className="rounded-lg border border-destructive/40 p-1 text-destructive"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </li>
                        ))}
                      </ul>
                      <div className="flex gap-2 pt-1">
                        <input
                          value={newRefRule}
                          onChange={(e) => setNewRefRule(e.target.value)}
                          placeholder="Add referral rule…"
                          className="flex-1 rounded-lg border border-input bg-background px-2.5 py-1 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const clean = newRefRule.trim();
                            if (!clean) return;
                            setReferralDraft((prev) => ({
                              ...prev,
                              rules: [...prev.rules, clean],
                            }));
                            setNewRefRule("");
                          }}
                          className="rounded-lg border border-border px-3 py-1 text-xs hover:bg-accent"
                        >
                          Add Rule
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={savingSection === "referral_config"}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-brand px-4 py-2 text-xs font-semibold text-primary-foreground shadow-glow"
                    >
                      <Save className="h-3.5 w-3.5" /> Save Referral Settings
                    </button>
                  </form>
                </Panel>

                <Panel title={`Referral Conversions (${referrals.length})`}>
                  {referrals.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      No referral signups recorded yet. Invited friends pay Premium to unlock the ₹
                      {referralDraft.rewardAmountInr} referral reward.
                    </p>
                  ) : (
                    <ul className="divide-y divide-border text-sm">
                      {referrals.map((ref) => (
                        <li
                          key={ref.id}
                          className="flex flex-wrap items-center justify-between gap-3 py-3"
                        >
                          <div>
                            <p className="font-medium">
                              {ref.referrerUsername} → {ref.referredUsername}{" "}
                              <span className="font-mono text-xs text-primary">
                                ({ref.referralCode})
                              </span>
                            </p>
                            <p className="text-xs text-muted-foreground">
                              Reward: ₹{ref.rewardAmountInr} · Status:{" "}
                              <span className="font-semibold capitalize text-foreground">
                                {ref.status}
                              </span>
                              {ref.qualifyingPaymentRef
                                ? ` · Ref: ${ref.qualifyingPaymentRef}`
                                : ""}
                              {ref.reversedReason ? ` · ${ref.reversedReason}` : ""}
                            </p>
                          </div>
                          {ref.status === "rewarded" && (
                            <button
                              type="button"
                              onClick={() => void reverseReferral(ref.id)}
                              className="rounded-lg border border-destructive/50 px-3 py-1.5 text-xs text-destructive hover:bg-destructive/15"
                            >
                              Reverse ₹{ref.rewardAmountInr}
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>
              </div>
            )}

            {tab === "ads" && adConfig && (
              <div className="space-y-5">
                <div className="grid gap-5 lg:grid-cols-2">
                  <Panel title="Global Advertisement Controls">
                    <div className="space-y-4 text-sm">
                      <div className="flex items-center justify-between border-b border-border pb-3">
                        <div>
                          <p className="font-medium">Enable Advertisements Globally</p>
                          <p className="text-xs text-muted-foreground">
                            Turns sponsored ad slots on/off platform-wide. Adult-only ads are always
                            hidden from minors.
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={adConfig.adsEnabled}
                          onClick={() =>
                            void updateAdSettings({ adsEnabled: !adConfig.adsEnabled })
                          }
                          className={`relative h-6 w-11 rounded-full transition-colors ${
                            adConfig.adsEnabled ? "bg-primary" : "bg-muted"
                          }`}
                        >
                          <span
                            className={`absolute top-0.5 h-5 w-5 rounded-full bg-foreground transition-all ${
                              adConfig.adsEnabled ? "left-5" : "left-0.5"
                            }`}
                          />
                        </button>
                      </div>

                      <label className="block">
                        Ad Provider Mode
                        <select
                          value={adConfig.providerMode}
                          onChange={(e) =>
                            void updateAdSettings({
                              providerMode: e.target.value as AdProviderMode,
                            })
                          }
                          className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                        >
                          <option value="custom_sponsor">Custom Admin Sponsor Cards</option>
                          <option value="adsense_env">Google AdSense (env configured)</option>
                          <option value="gam_env">Google Ad Manager (env configured)</option>
                        </select>
                      </label>
                      <p className="text-xs text-muted-foreground">
                        External ad env credentials configured:{" "}
                        <span className="font-semibold text-foreground">
                          {serverEnvStatus.adProviderConfigured
                            ? "Yes"
                            : "No (using custom placements)"}
                        </span>
                      </p>
                    </div>
                  </Panel>

                  <Panel title="Create / Publish Ad Placement">
                    <form onSubmit={(e) => void saveAdPlacement(e)} className="space-y-3 text-sm">
                      <div className="grid grid-cols-2 gap-3">
                        <label className="block">
                          Slot Location
                          <select
                            value={adSlot}
                            onChange={(e) => setAdSlot(e.target.value as AdSlotLocation)}
                            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                          >
                            <option value="homepage_banner">Homepage Banner</option>
                            <option value="dashboard_card">Dashboard Card</option>
                            <option value="groups_page">Groups Page</option>
                          </select>
                        </label>
                        <label className="block">
                          Age Audience Policy
                          <select
                            value={adAudience}
                            onChange={(e) => setAdAudience(e.target.value as AdAudience)}
                            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                          >
                            <option value="all_safe">All Ages Safe</option>
                            <option value="adult_only">18+ Adults Only</option>
                          </select>
                        </label>
                      </div>
                      <label className="block">
                        Title
                        <input
                          required
                          minLength={2}
                          value={adTitle}
                          onChange={(e) => setAdTitle(e.target.value)}
                          placeholder="Sponsored partner title"
                          className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                        />
                      </label>
                      <label className="block">
                        Description
                        <input
                          required
                          minLength={4}
                          value={adDesc}
                          onChange={(e) => setAdDesc(e.target.value)}
                          placeholder="Short safe promotional description"
                          className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                        />
                      </label>
                      <div className="grid grid-cols-2 gap-3">
                        <label className="block">
                          Target URL (https:// required)
                          <input
                            required
                            type="url"
                            value={adTargetUrl}
                            onChange={(e) => setAdTargetUrl(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                          />
                        </label>
                        <label className="block">
                          CTA Label
                          <input
                            value={adCta}
                            onChange={(e) => setAdCta(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                          />
                        </label>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <label className="block">
                          Optional Image URL (https://)
                          <input
                            value={adImageUrl}
                            onChange={(e) => setAdImageUrl(e.target.value)}
                            placeholder="https://…"
                            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                          />
                        </label>
                        <label className="block">
                          Provider Slot ID (optional)
                          <input
                            value={adProviderPlacementId}
                            onChange={(e) => setAdProviderPlacementId(e.target.value)}
                            placeholder="ca-pub-slot-..."
                            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                          />
                        </label>
                      </div>
                      <button
                        type="submit"
                        className="rounded-lg bg-gradient-brand px-4 py-2 text-xs font-semibold text-primary-foreground shadow-glow"
                      >
                        Save Ad Placement
                      </button>
                    </form>
                  </Panel>
                </div>

                <Panel title={`Active & Paused Placements (${adConfig.placements.length})`}>
                  {adConfig.placements.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No ad placements configured.</p>
                  ) : (
                    <ul className="divide-y divide-border text-sm">
                      {adConfig.placements.map((ad) => (
                        <li
                          key={ad.id}
                          className="flex flex-wrap items-center justify-between gap-3 py-3"
                        >
                          <div>
                            <p className="flex flex-wrap items-center gap-2 font-medium">
                              <span>{ad.title}</span>
                              <span className="rounded-md bg-accent px-2 py-0.5 text-[11px]">
                                {ad.slot}
                              </span>
                              <span className="rounded-md border border-border px-2 py-0.5 text-[11px]">
                                {ad.audience === "adult_only" ? "18+ Only" : "All Safe"}
                              </span>
                              <span className="text-xs text-muted-foreground">
                                {ad.impressions} impressions · {ad.clicks} clicks
                              </span>
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {ad.description} → <span className="font-mono">{ad.targetUrl}</span>
                            </p>
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => void toggleAdPlacement(ad)}
                              className="rounded-lg border border-border px-2.5 py-1 text-xs hover:bg-accent"
                            >
                              {ad.isEnabled ? "Pause" : "Enable"}
                            </button>
                            <button
                              type="button"
                              onClick={() => void deleteAdPlacement(ad.id)}
                              className="rounded-lg border border-destructive/50 px-2.5 py-1 text-xs text-destructive hover:bg-destructive/15"
                            >
                              Delete
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>
              </div>
            )}

            {tab === "download" && (
              <div className="space-y-5">
                <Panel
                  title={`Global Maintenance Mode & Android Availability (v${websiteConfig?.versions.download_maintenance ?? 1})`}
                >
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void saveWebsiteSection(
                        "download_maintenance",
                        maintDraft as unknown as Record<string, unknown>,
                        "Updated maintenance & download visibility",
                      );
                    }}
                    className="space-y-4 text-sm"
                  >
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="flex items-center justify-between rounded-xl border border-border p-3">
                        <div>
                          <p className="font-medium text-amber-300">Site-Wide Maintenance Banner</p>
                          <p className="text-xs text-muted-foreground">
                            Displays scheduled maintenance notice across the entire app
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={maintDraft.maintenanceMode}
                          onClick={() =>
                            setMaintDraft((prev) => ({
                              ...prev,
                              maintenanceMode: !prev.maintenanceMode,
                            }))
                          }
                          className={`relative h-6 w-11 rounded-full transition-colors ${
                            maintDraft.maintenanceMode ? "bg-amber-400" : "bg-muted"
                          }`}
                        >
                          <span
                            className={`absolute top-0.5 h-5 w-5 rounded-full bg-background transition-all ${
                              maintDraft.maintenanceMode ? "left-5" : "left-0.5"
                            }`}
                          />
                        </button>
                      </div>

                      <div className="flex items-center justify-between rounded-xl border border-border p-3">
                        <div>
                          <p className="font-medium">Show Android App Download</p>
                          <p className="text-xs text-muted-foreground">
                            Enables /download page download section
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={maintDraft.androidAppEnabled}
                          onClick={() =>
                            setMaintDraft((prev) => ({
                              ...prev,
                              androidAppEnabled: !prev.androidAppEnabled,
                            }))
                          }
                          className={`relative h-6 w-11 rounded-full transition-colors ${
                            maintDraft.androidAppEnabled ? "bg-primary" : "bg-muted"
                          }`}
                        >
                          <span
                            className={`absolute top-0.5 h-5 w-5 rounded-full bg-foreground transition-all ${
                              maintDraft.androidAppEnabled ? "left-5" : "left-0.5"
                            }`}
                          />
                        </button>
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block text-xs">
                        Maintenance Message
                        <input
                          value={maintDraft.maintenanceMessage}
                          onChange={(e) =>
                            setMaintDraft((prev) => ({
                              ...prev,
                              maintenanceMessage: e.target.value,
                            }))
                          }
                          className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                        />
                      </label>
                      <label className="block text-xs">
                        Estimated Return Time (optional)
                        <input
                          value={maintDraft.maintenanceEndEstimate}
                          onChange={(e) =>
                            setMaintDraft((prev) => ({
                              ...prev,
                              maintenanceEndEstimate: e.target.value,
                            }))
                          }
                          placeholder="e.g. Back online at 11:30 PM IST"
                          className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                        />
                      </label>
                    </div>

                    <button
                      type="submit"
                      disabled={savingSection === "download_maintenance"}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-brand px-4 py-2 text-xs font-semibold text-primary-foreground shadow-glow"
                    >
                      <Save className="h-3.5 w-3.5" /> Save Maintenance & Availability
                    </button>
                  </form>
                </Panel>

                <Panel title="Android APK Release Settings">
                  <form
                    onSubmit={(e) => void saveDownloadSettings(e)}
                    className="space-y-4 text-sm"
                  >
                    <div className="flex items-center justify-between border-b border-border pb-3">
                      <div>
                        <p className="font-medium">Publish Android App Download</p>
                        <p className="text-xs text-muted-foreground">
                          When disabled or without an HTTPS APK link, users see &quot;Coming
                          Soon&quot; with no dead link.
                        </p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={dlPublished}
                        onClick={() => setDlPublished((v) => !v)}
                        className={`relative h-6 w-11 rounded-full transition-colors ${
                          dlPublished ? "bg-primary" : "bg-muted"
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 h-5 w-5 rounded-full bg-foreground transition-all ${
                            dlPublished ? "left-5" : "left-0.5"
                          }`}
                        />
                      </button>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block">
                        App Version
                        <input
                          value={dlVersion}
                          onChange={(e) => setDlVersion(e.target.value)}
                          placeholder="Optional — e.g. 1.2.0"
                          className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                        />
                      </label>
                      <label className="block">
                        HTTPS APK Download URL (leave blank to remove/unpublish)
                        <input
                          type="url"
                          value={dlUrl}
                          onChange={(e) => setDlUrl(e.target.value)}
                          placeholder="https://cdn.example.com/random-loop-v1.apk"
                          className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                        />
                      </label>
                    </div>

                    <label className="block">
                      Announcement Banner
                      <input
                        value={dlAnnouncement}
                        onChange={(e) => setDlAnnouncement(e.target.value)}
                        placeholder="Optional release announcement banner"
                        className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                      />
                    </label>

                    <label className="block">
                      Release Notes
                      <textarea
                        rows={3}
                        value={dlReleaseNotes}
                        onChange={(e) => setDlReleaseNotes(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                      />
                    </label>

                    <label className="block">
                      Install Instructions
                      <textarea
                        rows={3}
                        value={dlInstructions}
                        onChange={(e) => setDlInstructions(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                      />
                    </label>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-brand px-5 py-2 text-xs font-semibold text-primary-foreground shadow-glow"
                      >
                        <Download className="h-3.5 w-3.5" /> Save App Download Settings
                      </button>
                      {appDownloadSettings && (
                        <span className="text-xs text-muted-foreground">
                          Updated {new Date(appDownloadSettings.updatedAt).toLocaleString()}
                        </span>
                      )}
                    </div>
                  </form>
                </Panel>
              </div>
            )}

            {tab === "content_pages" && (
              <Panel
                title={`Website Content & Public Legal Pages (v${websiteConfig?.versions.content_pages ?? 1})`}
              >
                <div className="mb-4 flex flex-wrap gap-2 text-xs">
                  {(
                    [
                      ["/about", "View /about"],
                      ["/safety", "View /safety"],
                      ["/terms", "View /terms"],
                      ["/privacy", "View /privacy"],
                    ] as const
                  ).map(([path, label]) => (
                    <Link
                      key={path}
                      to={path}
                      className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 hover:bg-accent"
                    >
                      {label} <ExternalLink className="h-3 w-3" />
                    </Link>
                  ))}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void saveWebsiteSection(
                      "content_pages",
                      contentDraft as unknown as Record<string, unknown>,
                      "Updated homepage & legal pages content",
                    );
                  }}
                  className="space-y-4 text-sm"
                >
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-xs">
                      Homepage Hero Title
                      <input
                        value={contentDraft.homepageHeroTitle}
                        onChange={(e) =>
                          setContentDraft((prev) => ({
                            ...prev,
                            homepageHeroTitle: e.target.value,
                          }))
                        }
                        className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                      />
                    </label>
                    <label className="block text-xs">
                      Default Platform Language
                      <input
                        value={contentDraft.defaultLanguage}
                        onChange={(e) =>
                          setContentDraft((prev) => ({ ...prev, defaultLanguage: e.target.value }))
                        }
                        className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                      />
                    </label>
                  </div>
                  <label className="block text-xs">
                    Homepage Hero Subtitle
                    <input
                      value={contentDraft.homepageHeroSubtitle}
                      onChange={(e) =>
                        setContentDraft((prev) => ({
                          ...prev,
                          homepageHeroSubtitle: e.target.value,
                        }))
                      }
                      className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                    />
                  </label>

                  {(
                    [
                      ["aboutTitle", "aboutBody", "About Page"],
                      ["safetyTitle", "safetyBody", "Safety & Minor Protection Page"],
                      ["termsTitle", "termsBody", "Terms & Conditions Page"],
                      ["privacyTitle", "privacyBody", "Privacy Policy Page"],
                      ["guidelinesTitle", "guidelinesBody", "Community Guidelines Section"],
                    ] as const
                  ).map(([titleKey, bodyKey, sectionLabel]) => (
                    <div key={titleKey} className="space-y-2 rounded-xl border border-border p-3">
                      <p className="text-xs font-semibold">{sectionLabel}</p>
                      <input
                        value={contentDraft[titleKey]}
                        onChange={(e) =>
                          setContentDraft((prev) => ({ ...prev, [titleKey]: e.target.value }))
                        }
                        className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs font-medium"
                      />
                      <textarea
                        rows={3}
                        value={contentDraft[bodyKey]}
                        onChange={(e) =>
                          setContentDraft((prev) => ({ ...prev, [bodyKey]: e.target.value }))
                        }
                        className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs"
                      />
                    </div>
                  ))}

                  <button
                    type="submit"
                    disabled={savingSection === "content_pages"}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-brand px-5 py-2 text-xs font-semibold text-primary-foreground shadow-glow"
                  >
                    <Save className="h-3.5 w-3.5" /> Save Content & Legal Pages
                  </button>
                </form>
              </Panel>
            )}

            {tab === "announcements" && (
              <div className="space-y-5">
                <Panel title="Broadcast Live Announcement to Users">
                  <form
                    onSubmit={(e) => void broadcastAnnouncement(e)}
                    className="space-y-3 text-sm"
                  >
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block text-xs">
                        Announcement Title
                        <input
                          required
                          minLength={2}
                          maxLength={100}
                          value={annTitle}
                          onChange={(e) => setAnnTitle(e.target.value)}
                          placeholder="e.g. Weekend Coding & Music Hangout"
                          className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                        />
                      </label>
                      <label className="block text-xs">
                        Target Audience
                        <select
                          value={annAudience}
                          onChange={(e) =>
                            setAnnAudience(e.target.value as "all" | "adult" | "teen" | "premium")
                          }
                          className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                        >
                          <option value="all">All Active Users</option>
                          <option value="adult">18+ Adults Only</option>
                          <option value="teen">13–17 Teens Only</option>
                          <option value="premium">Premium Members Only</option>
                        </select>
                      </label>
                    </div>
                    <label className="block text-xs">
                      Message Body
                      <textarea
                        required
                        minLength={3}
                        maxLength={500}
                        rows={3}
                        value={annBody}
                        onChange={(e) => setAnnBody(e.target.value)}
                        placeholder="Write announcement delivered immediately to matching users' notification bell…"
                        className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                      />
                    </label>
                    <label className="block text-xs">
                      Target App Route (optional, starts with /)
                      <input
                        value={annTargetUrl}
                        onChange={(e) => setAnnTargetUrl(e.target.value)}
                        placeholder="/notifications"
                        className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 font-mono text-xs"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={sendingAnn}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-brand px-5 py-2 text-xs font-semibold text-primary-foreground shadow-glow disabled:opacity-50"
                    >
                      <Megaphone className="h-3.5 w-3.5" />
                      {sendingAnn ? "Publishing…" : "Publish Live Announcement"}
                    </button>
                  </form>
                </Panel>

                <Panel title="Homepage Announcement Bar">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void saveWebsiteSection(
                        "branding",
                        {
                          announcementBarEnabled: brandingDraft.announcementBarEnabled,
                          announcementBarText: brandingDraft.announcementBarText,
                          announcementBarUrl: brandingDraft.announcementBarUrl,
                        },
                        "Updated homepage announcement bar",
                      );
                    }}
                    className="space-y-3 text-sm"
                  >
                    <label className="flex items-center gap-2 text-xs font-medium">
                      <input
                        type="checkbox"
                        checked={brandingDraft.announcementBarEnabled}
                        onChange={(e) =>
                          setBrandingDraft((prev) => ({
                            ...prev,
                            announcementBarEnabled: e.target.checked,
                          }))
                        }
                        className="h-4 w-4 accent-primary"
                      />
                      Display a slim announcement bar on the homepage and app
                    </label>
                    <label className="block text-xs">
                      Announcement text
                      <input
                        maxLength={180}
                        value={brandingDraft.announcementBarText}
                        onChange={(e) =>
                          setBrandingDraft((prev) => ({
                            ...prev,
                            announcementBarText: e.target.value,
                          }))
                        }
                        placeholder="A short update for visitors"
                        className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
                      />
                    </label>
                    <label className="block text-xs">
                      Internal link (optional)
                      <input
                        value={brandingDraft.announcementBarUrl}
                        onChange={(e) =>
                          setBrandingDraft((prev) => ({
                            ...prev,
                            announcementBarUrl: e.target.value,
                          }))
                        }
                        placeholder="/support"
                        className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 font-mono text-xs"
                      />
                    </label>
                    <p className="text-[11px] text-muted-foreground">
                      Only internal app paths are accepted for this link. User notifications are
                      still sent with the broadcast form above.
                    </p>
                    <button
                      type="submit"
                      disabled={savingSection === "branding"}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-brand px-5 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {savingSection === "branding" ? "Saving…" : "Save Homepage Announcement"}
                    </button>
                  </form>
                </Panel>

                <Panel
                  title={`Global Notification System Settings (v${websiteConfig?.versions.notification_config ?? 1})`}
                >
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void saveWebsiteSection(
                        "notification_config",
                        notifCfgDraft as unknown as Record<string, unknown>,
                        "Updated global notification policy",
                      );
                    }}
                    className="space-y-3 text-sm"
                  >
                    {(
                      [
                        [
                          "notificationsEnabled",
                          "Enable Platform Notifications",
                          "Master toggle for real-time notifications",
                        ],
                        [
                          "friendOnlineNotificationsEnabled",
                          "Enable Friend Online Alerts",
                          "Notify accepted friends (with online visibility ON) when peers come online",
                        ],
                        [
                          "announcementsEnabled",
                          "Enable Admin Announcements Delivery",
                          "Deliver platform announcements to user notification bells",
                        ],
                        [
                          "defaultShowMessagePreview",
                          "Default DM Preview Text for New Users (Privacy off recommended)",
                          "Keep OFF by default so DM bodies never show in notification banners unless opted in",
                        ],
                      ] as const
                    ).map(([field, title, desc]) => (
                      <div
                        key={field}
                        className="flex items-center justify-between rounded-xl border border-border p-3"
                      >
                        <div>
                          <p className="text-xs font-medium">{title}</p>
                          <p className="text-[11px] text-muted-foreground">{desc}</p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={notifCfgDraft[field]}
                          onClick={() =>
                            setNotifCfgDraft((prev) => ({ ...prev, [field]: !prev[field] }))
                          }
                          className={`relative h-6 w-11 rounded-full transition-colors ${
                            notifCfgDraft[field] ? "bg-primary" : "bg-muted"
                          }`}
                        >
                          <span
                            className={`absolute top-0.5 h-5 w-5 rounded-full bg-foreground transition-all ${
                              notifCfgDraft[field] ? "left-5" : "left-0.5"
                            }`}
                          />
                        </button>
                      </div>
                    ))}
                    <button
                      type="submit"
                      disabled={savingSection === "notification_config"}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-brand px-4 py-2 text-xs font-semibold text-primary-foreground shadow-glow"
                    >
                      <Save className="h-3.5 w-3.5" /> Save Notification Config
                    </button>
                  </form>
                </Panel>
              </div>
            )}

            {tab === "audit" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex gap-1 rounded-xl border border-border p-1 text-xs">
                    <button
                      type="button"
                      onClick={() => setAuditView("history")}
                      className={`rounded-lg px-3 py-1.5 font-medium ${
                        auditView === "history"
                          ? "bg-accent text-foreground"
                          : "text-muted-foreground"
                      }`}
                    >
                      Settings Version History & Rollback ({websiteConfig?.history.length ?? 0})
                    </button>
                    <button
                      type="button"
                      onClick={() => setAuditView("audit")}
                      className={`rounded-lg px-3 py-1.5 font-medium ${
                        auditView === "audit"
                          ? "bg-accent text-foreground"
                          : "text-muted-foreground"
                      }`}
                    >
                      Admin Audit Logs ({auditLogs.length})
                    </button>
                  </div>

                  {auditView === "history" && (
                    <select
                      value={historySectionFilter}
                      onChange={(e) =>
                        setHistorySectionFilter(e.target.value as "all" | WebsiteSettingsSection)
                      }
                      className="rounded-lg border border-input bg-background px-3 py-1.5 text-xs"
                    >
                      <option value="all">All Settings Sections</option>
                      <option value="branding">Branding</option>
                      <option value="chat_experience">Chat Experience</option>
                      <option value="referral_config">Referral Config</option>
                      <option value="group_config">Group Config</option>
                      <option value="download_maintenance">Download & Maintenance</option>
                      <option value="content_pages">Content Pages</option>
                      <option value="notification_config">Notification Config</option>
                    </select>
                  )}
                </div>

                {auditView === "history" ? (
                  <Panel title="Website Settings Snapshots (1-Click Rollback)">
                    {!isAdmin ? (
                      <p className="text-sm text-muted-foreground">
                        Settings rollback requires Admin or Super Admin role.
                      </p>
                    ) : filteredHistory.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        No version snapshots recorded yet. Edit any website settings section to
                        create version snapshots automatically.
                      </p>
                    ) : (
                      <ul className="divide-y divide-border text-xs">
                        {filteredHistory.map((entry) => (
                          <li key={entry.id} className="space-y-2 py-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <span className="rounded-md bg-primary/15 px-2 py-0.5 font-mono font-semibold text-primary">
                                  {entry.section} · v{entry.version}
                                </span>{" "}
                                <span className="font-medium">{entry.changeNote}</span>
                                <p className="mt-0.5 text-[11px] text-muted-foreground">
                                  By {entry.changedByLabel} ·{" "}
                                  {new Date(entry.createdAt).toLocaleString()}
                                </p>
                              </div>
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedHistoryId((cur) =>
                                      cur === entry.id ? null : entry.id,
                                    )
                                  }
                                  className="rounded-lg border border-border px-2.5 py-1 hover:bg-accent"
                                >
                                  {expandedHistoryId === entry.id ? "Hide Snapshot" : "Inspect"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRestoreHistory(entry)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/10 px-2.5 py-1 font-semibold text-amber-300 hover:bg-amber-500/20"
                                >
                                  <RotateCcw className="h-3 w-3" /> Restore v{entry.version}
                                </button>
                              </div>
                            </div>
                            {expandedHistoryId === entry.id && (
                              <pre className="max-h-48 overflow-auto rounded-lg border border-border bg-background/80 p-2.5 font-mono text-[11px] text-muted-foreground">
                                {JSON.stringify(entry.value, null, 2)}
                              </pre>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </Panel>
                ) : (
                  <Panel title={`Admin & Moderation Audit Trail (${auditLogs.length})`}>
                    {auditLogs.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        No admin audit events recorded yet.
                      </p>
                    ) : (
                      <ul className="divide-y divide-border text-xs">
                        {auditLogs.map((log) => (
                          <li key={log.id} className="flex flex-wrap justify-between gap-2 py-2.5">
                            <div>
                              <span className="font-mono font-semibold text-primary">
                                {log.action}
                              </span>{" "}
                              · <span>{log.adminLabel}</span> · {log.targetType}:
                              {log.targetId.slice(0, 12)}
                              <p className="text-muted-foreground">{JSON.stringify(log.details)}</p>
                            </div>
                            <span className="text-muted-foreground">
                              {new Date(log.createdAt).toLocaleString()}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Panel>
                )}
              </div>
            )}

            {tab === "rooms" && (
              <Panel title="Rooms">
                <ul className="divide-y divide-border text-sm">
                  {ROOMS.map((r) => (
                    <li key={r.id} className="flex justify-between py-2.5">
                      <span>{r.name}</span>
                      <span className="text-muted-foreground">
                        {r.group === "teen" ? "13–17" : "18+"}
                      </span>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}

            {tab === "interests" && (
              <Panel title="Interest categories (optional for users)">
                <div className="flex flex-wrap gap-2">
                  {INTERESTS.map((i) => (
                    <span key={i} className="rounded-full bg-accent px-3 py-1 text-sm">
                      {i}
                    </span>
                  ))}
                </div>
              </Panel>
            )}
          </div>
        </div>
      </div>

      {/* Inspect & Moderate User Modal */}
      {inspectUser && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
              <div>
                <h2 className="font-display text-lg font-bold">{inspectUser.username}</h2>
                <p className="text-xs text-muted-foreground">
                  {inspectUser.isGuest ? "Guest session" : inspectUser.email} ·{" "}
                  {inspectUser.ageGroup === "teen" ? "13–17 Teen" : "18+ Adult"} ·{" "}
                  {ROLE_LABELS[inspectUser.role]} · Status:{" "}
                  <span className="font-semibold capitalize text-foreground">
                    {inspectUser.accountStatus.replace("_", " ")}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectUser(null)}
                className="rounded-lg border border-border p-1.5 hover:bg-accent"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-border p-3">
                  <p className="font-semibold">Voluntary Profile Identity</p>
                  <p className="mt-1 text-muted-foreground">
                    {inspectUser.showIdentityOnProfile
                      ? (formatProfileIdentityBadge(
                          inspectUser.profileIdentity,
                          inspectUser.profileIdentityCustom,
                          true,
                        )?.label ?? "Not specified")
                      : "Private / Hidden on profile"}
                  </p>
                </div>
                <div className="rounded-xl border border-border p-3">
                  <p className="font-semibold">Wallet & Skip Activity</p>
                  <p className="mt-1 text-muted-foreground">
                    Wallet: ₹{(inspectUser.walletBalanceInr ?? 0).toFixed(2)} · Chat skips:{" "}
                    {inspectUser.chatSkipCount ?? 0}
                  </p>
                </div>
              </div>

              {/* Granular Feature Restriction Toggles */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(
                  [
                    ["chatRestricted", "Restrict Chat"],
                    ["groupRestricted", "Restrict Groups"],
                    ["callRestricted", "Restrict Calls"],
                    ["randomVideoRestricted", "Restrict Video"],
                  ] as const
                ).map(([field, label]) => {
                  const active = Boolean(inspectUser[field]);
                  return (
                    <button
                      key={field}
                      type="button"
                      onClick={() => void updateUserControl(inspectUser, { [field]: !active })}
                      className={`rounded-xl border px-3 py-2 text-left font-medium ${
                        active
                          ? "border-destructive/60 bg-destructive/15 text-destructive"
                          : "border-border hover:bg-accent"
                      }`}
                    >
                      {label}: {active ? "ON" : "OFF"}
                    </button>
                  );
                })}
              </div>

              {/* Moderation Reason, Notes & Suspend / Temp Block / Ban */}
              <div className="space-y-3 rounded-xl border border-border bg-background/50 p-3.5">
                <label className="block">
                  Moderation Reason (mandatory when banning)
                  <input
                    value={inspectReason}
                    onChange={(e) => setInspectReason(e.target.value)}
                    placeholder="e.g. Repeated harassment reports or payment abuse"
                    className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs"
                  />
                </label>
                <label className="block">
                  Internal Moderator Notes
                  <textarea
                    rows={2}
                    value={inspectNotes}
                    onChange={(e) => setInspectNotes(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs"
                  />
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5">
                    Suspend duration:
                    <select
                      value={inspectSuspendHours}
                      onChange={(e) => setInspectSuspendHours(Number(e.target.value))}
                      className="rounded-lg border border-input bg-background px-2 py-1 text-xs"
                    >
                      <option value={1}>1 hour</option>
                      <option value={6}>6 hours</option>
                      <option value={24}>24 hours</option>
                      <option value={72}>3 days</option>
                      <option value={168}>7 days</option>
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      void updateUserControl(inspectUser, {
                        accountStatus: "suspended",
                        suspendedHours: inspectSuspendHours,
                        moderationReason: inspectReason,
                        moderationNotes: inspectNotes,
                      })
                    }
                    className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 font-medium text-amber-300"
                  >
                    Suspend
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void updateUserControl(inspectUser, {
                        accountStatus: "temp_blocked",
                        suspendedHours: inspectSuspendHours,
                        moderationReason: inspectReason,
                        moderationNotes: inspectNotes,
                      })
                    }
                    className="rounded-lg border border-orange-400/40 bg-orange-500/15 px-3 py-1.5 font-medium text-orange-300"
                  >
                    Temp Block
                  </button>
                  {inspectUser.id !== user.id && !inspectUser.isGuest && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!inspectReason.trim() && inspectUser.accountStatus !== "banned") {
                          toast.error("Please enter a moderation reason before banning.");
                          return;
                        }
                        void updateUserControl(inspectUser, {
                          accountStatus:
                            inspectUser.accountStatus === "banned" ? "active" : "banned",
                          moderationReason: inspectReason,
                          moderationNotes: inspectNotes,
                        });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-destructive/50 bg-destructive/15 px-3 py-1.5 font-medium text-destructive"
                    >
                      <AlertTriangle className="h-3.5 w-3.5" />
                      {inspectUser.accountStatus === "banned" ? "Unban / Restore" : "Ban Account"}
                    </button>
                  )}
                  {inspectUser.accountStatus !== "active" && (
                    <button
                      type="button"
                      onClick={() =>
                        void updateUserControl(inspectUser, {
                          accountStatus: "active",
                          moderationNotes: inspectNotes,
                        })
                      }
                      className="rounded-lg border border-success/50 bg-success/15 px-3 py-1.5 font-medium text-success"
                    >
                      Restore Active
                    </button>
                  )}
                </div>
              </div>

              {/* Per-user Audit Logs */}
              <div className="space-y-2">
                <p className="font-semibold">Recent Moderation & Admin Actions for User</p>
                {loadingInspectAudit ? (
                  <p className="text-muted-foreground">Loading audit history…</p>
                ) : inspectAuditLogs.length === 0 ? (
                  <p className="text-muted-foreground">No audit events recorded for this user.</p>
                ) : (
                  <ul className="max-h-40 divide-y divide-border overflow-y-auto rounded-xl border border-border p-2">
                    {inspectAuditLogs.map((l) => (
                      <li key={l.id} className="py-1.5">
                        <span className="font-mono font-semibold text-primary">{l.action}</span> by{" "}
                        {l.adminLabel} · {new Date(l.createdAt).toLocaleString()}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Password / Passcode Re-Authentication Confirmation Modal */}
      {confirmDialog && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setConfirmBusy(true);
              void confirmDialog
                .onConfirm(confirmSecretInput)
                .then(() => {
                  setConfirmDialog(null);
                  setConfirmSecretInput("");
                })
                .catch((err) => {
                  toast.error(
                    err instanceof ApiRequestError ? err.message : "Authorization failed.",
                  );
                })
                .finally(() => setConfirmBusy(false));
            }}
            className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-card p-5 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-400/15 text-amber-300">
                <Lock className="h-5 w-5" />
              </span>
              <div>
                <h3 className="font-display text-base font-bold">{confirmDialog.title}</h3>
                <p className="mt-1 text-xs text-muted-foreground">{confirmDialog.description}</p>
              </div>
            </div>
            <label className="block text-xs font-medium">
              Account Password or Server ADMIN_PASSCODE
              <input
                type="password"
                autoFocus
                required
                value={confirmSecretInput}
                onChange={(e) => setConfirmSecretInput(e.target.value)}
                placeholder="Enter password to confirm"
                className="mt-1.5 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmDialog(null);
                  setConfirmSecretInput("");
                }}
                className="rounded-lg border border-border px-4 py-2 text-xs hover:bg-accent"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={confirmBusy}
                className="rounded-lg bg-gradient-brand px-4 py-2 text-xs font-semibold text-primary-foreground shadow-glow disabled:opacity-50"
              >
                {confirmBusy ? "Verifying…" : confirmDialog.actionLabel}
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
