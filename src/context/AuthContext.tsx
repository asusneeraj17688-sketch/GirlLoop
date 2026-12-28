import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { apiRequest, getMemoryBearerToken, setMemoryBearerToken } from "@/lib/api-client";
import {
  createDefaultBrandingSettings,
  createDefaultChatExperienceSettings,
  createDefaultContentPagesSettings,
  createDefaultDownloadMaintenanceSettings,
  createDefaultGroupConfigSettings,
  createDefaultNotificationConfigSettings,
  createDefaultPaymentBankSettings,
  createDefaultReferralConfigSettings,
} from "@/lib/demo-data";
import { countUniquePresenceSubjects } from "@/lib/presence";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import type {
  AgeGroup,
  AppNotification,
  CallingEnvStatus,
  CallingSettings,
  ChatTheme,
  GenderCategory,
  ModerationSettings,
  NotificationPreferences,
  PreferredAdultAgeRange,
  PreferredMatchGender,
  PremiumSettings,
  PresenceSnapshot,
  PrivacySettings,
  ProfileIdentity,
  ProfileTheme,
  PublicWebsiteConfig,
  RealtimeEvent,
  UserProfile,
} from "@/lib/types";

export type PresenceStatus = "loading" | "live" | "unavailable";

const REF_LINK_STORAGE_KEY = "gl_referral_link_token";

export function captureReferralLinkFromUrl(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get("ref")?.trim();
    if (ref) {
      const clean = ref.toUpperCase().slice(0, 32);
      window.localStorage.setItem(REF_LINK_STORAGE_KEY, clean);
      return clean;
    }
    return window.localStorage.getItem(REF_LINK_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function getStoredReferralToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(REF_LINK_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function clearStoredReferralToken(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(REF_LINK_STORAGE_KEY);
  } catch {
    // ignore storage restriction
  }
}

function createDefaultPublicWebsiteConfig(): PublicWebsiteConfig {
  const { bankAccountNumber: _omitted, ...safePay } = createDefaultPaymentBankSettings();
  return {
    branding: createDefaultBrandingSettings(),
    chatExperience: createDefaultChatExperienceSettings(),
    paymentSummary: safePay,
    referralConfig: createDefaultReferralConfigSettings(),
    groupConfig: createDefaultGroupConfigSettings(),
    downloadMaintenance: createDefaultDownloadMaintenanceSettings(),
    contentPages: createDefaultContentPagesSettings(),
    notificationConfig: createDefaultNotificationConfigSettings(),
    versions: {
      branding: 1,
      chat_experience: 1,
      payments_bank: 1,
      referral_config: 1,
      group_config: 1,
      download_maintenance: 1,
      content_pages: 1,
      notification_config: 1,
    },
  };
}

type AuthContextValue = {
  user: UserProfile | null;
  loading: boolean;
  callingSettings: CallingSettings;
  moderationSettings: ModerationSettings;
  premiumSettings: PremiumSettings;
  websiteConfig: PublicWebsiteConfig;
  envStatus: CallingEnvStatus;
  realtimeConnected: boolean;
  activeUsersCount: number | null;
  presenceStatus: PresenceStatus;
  notifications: AppNotification[];
  unreadNotificationsCount: number;
  hasMoreNotifications: boolean;
  loadingMoreNotifications: boolean;
  refreshMe: () => Promise<UserProfile | null>;
  refreshNotifications: () => Promise<void>;
  loadMoreNotifications: () => Promise<void>;
  markNotificationsRead: (ids?: string[]) => Promise<void>;
  verifyAge: (input: {
    age: number;
    name?: string;
    gender?: GenderCategory;
    adultSelfDeclaration?: boolean;
    termsAccepted: boolean;
  }) => Promise<{ user: UserProfile; calculatedAge: number }>;
  signup: (input: {
    email: string;
    password: string;
    name?: string;
    username?: string;
    gender?: GenderCategory;
    ageGroup?: AgeGroup;
    age?: number;
    dob?: string;
    adultSelfDeclaration?: boolean;
    termsAccepted?: boolean;
    interests?: string[];
    referralCode?: string;
  }) => Promise<UserProfile>;
  login: (input: { email: string; password: string }) => Promise<UserProfile>;
  logout: () => Promise<void>;
  logoutAllSessions: () => Promise<void>;
  updateProfile: (patch: {
    username?: string;
    displayName?: string;
    bio?: string;
    avatarUrl?: string | null;
    ageGroup?: AgeGroup;
    gender?: GenderCategory;
    profileIdentity?: ProfileIdentity | null;
    profileIdentityCustom?: string;
    showIdentityOnProfile?: boolean;
    interests?: string[];
    preferredLanguages?: string[];
    preferredMatchGender?: PreferredMatchGender;
    preferredMatchAgeRange?: PreferredAdultAgeRange;
    chatTheme?: ChatTheme;
    profileTheme?: ProfileTheme;
  }) => Promise<UserProfile>;
  updatePrivacy: (patch: Partial<PrivacySettings>) => Promise<UserProfile>;
  updateNotificationPreferences: (patch: Partial<NotificationPreferences>) => Promise<UserProfile>;
  subscribeRealtime: (listener: (event: RealtimeEvent) => void) => () => void;
};

const DEFAULT_CALLING_SETTINGS: CallingSettings = {
  audioCallingEnabled: true,
  videoCallingEnabled: true,
  randomVideoEnabled: true,
  providerMode: "webrtc-stun-turn",
  stunUrls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"],
  turnUrls: [],
  maxRingSeconds: 35,
  updatedAt: new Date(0).toISOString(),
};

const DEFAULT_MODERATION_SETTINGS: ModerationSettings = {
  minAge: 13,
  strictAgeSeparation: true,
  randomVideoAdultOnly: true,
  filterOffensiveLanguage: true,
  blockStrangersLinks: true,
  autoRestrictThreshold: 3,
  updatedAt: new Date(0).toISOString(),
};

const DEFAULT_PREMIUM_SETTINGS: PremiumSettings = {
  priceInr: 99,
  durationDays: 30,
  upiId: "",
  payeeName: "",
  qrImageUrl: null,
  premiumEnabled: true,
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
  updatedAt: new Date(0).toISOString(),
};

const DEFAULT_ENV_STATUS: CallingEnvStatus = {
  supabaseConfigured: isSupabaseConfigured,
  turnEnvConfigured: false,
  turnProviderName: "unconfigured",
  adminPasscodeConfigured: false,
  paymentGatewayMode: "disabled",
  paymentWebhookConfigured: false,
  adProviderConfigured: false,
};

function createClientId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `gl_${Math.random().toString(36).slice(2)}_${Date.now()}`;
}

function compareNotificationsNewestFirst(a: AppNotification, b: AppNotification): number {
  const timestampDifference = Date.parse(b.createdAt) - Date.parse(a.createdAt);
  return timestampDifference || b.id.localeCompare(a.id);
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const canUseAgeSeparatedMemberFeatures = Boolean(
    user && (user.ageVerified || (user.ageGroup === "teen" && user.ageDeclarationAt)),
  );
  const [callingSettings, setCallingSettings] = useState<CallingSettings>(DEFAULT_CALLING_SETTINGS);
  const [moderationSettings, setModerationSettings] = useState<ModerationSettings>(
    DEFAULT_MODERATION_SETTINGS,
  );
  const [premiumSettings, setPremiumSettings] = useState<PremiumSettings>(DEFAULT_PREMIUM_SETTINGS);
  const [websiteConfig, setWebsiteConfig] = useState<PublicWebsiteConfig>(
    createDefaultPublicWebsiteConfig,
  );
  const [envStatus, setEnvStatus] = useState<CallingEnvStatus>(DEFAULT_ENV_STATUS);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [activeUsersCount, setActiveUsersCount] = useState<number | null>(null);
  const [presenceStatus, setPresenceStatus] = useState<PresenceStatus>("loading");
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [hasMoreNotifications, setHasMoreNotifications] = useState(false);
  const [loadingMoreNotifications, setLoadingMoreNotifications] = useState(false);
  const notificationCursorRef = useRef<string | null>(null);
  const loadedOlderNotificationsRef = useRef(false);

  const listenersRef = useRef<Set<(event: RealtimeEvent) => void>>(new Set());
  const anonClientIdRef = useRef<string>(createClientId());

  const subscribeRealtime = useCallback((listener: (event: RealtimeEvent) => void) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  const refreshNotifications = useCallback(async () => {
    try {
      const res = await apiRequest<{
        notifications: AppNotification[];
        nextCursor?: string | null;
        hasMore?: boolean;
      }>("/api/notifications?limit=50");
      setNotifications((prev) => {
        const byId = new Map<string, AppNotification>();
        for (const item of prev) byId.set(item.id, item);
        for (const item of res.notifications) byId.set(item.id, item);
        return [...byId.values()].sort(compareNotificationsNewestFirst);
      });
      if (!loadedOlderNotificationsRef.current) {
        notificationCursorRef.current = res.nextCursor ?? null;
        setHasMoreNotifications(Boolean(res.hasMore));
      }
    } catch {
      // Keep the last successful notification snapshot during transient failures.
    }
  }, []);

  const loadMoreNotifications = useCallback(async () => {
    const cursor = notificationCursorRef.current;
    if (!cursor || loadingMoreNotifications) return;
    loadedOlderNotificationsRef.current = true;
    setLoadingMoreNotifications(true);
    try {
      const query = new URLSearchParams({ cursor, limit: "50" });
      const page = await apiRequest<{
        notifications: AppNotification[];
        nextCursor: string | null;
        hasMore: boolean;
      }>(`/api/notifications?${query.toString()}`);
      setNotifications((prev) => {
        const byId = new Map(prev.map((item) => [item.id, item]));
        for (const item of page.notifications) byId.set(item.id, item);
        return [...byId.values()].sort(compareNotificationsNewestFirst);
      });
      notificationCursorRef.current = page.nextCursor;
      setHasMoreNotifications(page.hasMore);
      loadedOlderNotificationsRef.current = true;
    } catch {
      // Preserve the cursor so the user can retry.
    } finally {
      setLoadingMoreNotifications(false);
    }
  }, [loadingMoreNotifications]);

  const markNotificationsRead = useCallback(async (ids?: string[]) => {
    await apiRequest("/api/notifications/read", {
      method: "POST",
      body: JSON.stringify(ids ? { ids } : {}),
    }).catch(() => {});
    const now = new Date().toISOString();
    setNotifications((prev) =>
      prev.map((item) => {
        if (!ids || ids.includes(item.id)) {
          return { ...item, readAt: item.readAt ?? now };
        }
        return item;
      }),
    );
  }, []);

  const refreshMe = useCallback(async () => {
    try {
      const data = await apiRequest<{
        user: UserProfile | null;
        callingSettings?: CallingSettings;
        moderationSettings?: ModerationSettings;
        premiumSettings?: PremiumSettings;
        websiteConfig?: PublicWebsiteConfig;
        envStatus?: CallingEnvStatus;
      }>("/api/auth/me");
      setUser(data.user);
      if (data.callingSettings) setCallingSettings(data.callingSettings);
      if (data.moderationSettings) setModerationSettings(data.moderationSettings);
      if (data.premiumSettings) setPremiumSettings(data.premiumSettings);
      if (data.websiteConfig) setWebsiteConfig(data.websiteConfig);
      if (data.envStatus) setEnvStatus(data.envStatus);
      return data.user;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    captureReferralLinkFromUrl();
    void refreshMe();
  }, [refreshMe]);

  useEffect(() => {
    loadedOlderNotificationsRef.current = false;
    notificationCursorRef.current = null;
    setHasMoreNotifications(false);
    if (!user?.id) {
      setNotifications([]);
      return;
    }
    setNotifications([]);
  }, [user?.id]);

  // Durable polling closes the cross-instance gap left by the process-local SSE relay.
  // Poll only while the tab is visible; reconnect immediately on focus/visibility/online.
  useEffect(() => {
    if (!user?.id || !canUseAgeSeparatedMemberFeatures || typeof window === "undefined") {
      return undefined;
    }
    let closed = false;
    let inFlight = false;
    let timer: ReturnType<typeof setInterval> | null = null;

    const sync = async () => {
      if (closed || inFlight || document.visibilityState === "hidden" || !navigator.onLine) {
        return;
      }
      inFlight = true;
      try {
        await refreshNotifications();
      } finally {
        inFlight = false;
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") void sync();
    };
    const onOnline = () => void sync();
    const onFocus = () => void sync();

    void sync();
    timer = setInterval(() => void sync(), 30_000);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);
    window.addEventListener("focus", onFocus);

    return () => {
      closed = true;
      if (timer) clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("focus", onFocus);
    };
  }, [user?.id, canUseAgeSeparatedMemberFeatures, refreshNotifications]);

  // Apply dynamic website branding colors & favicon when customized in Admin
  useEffect(() => {
    if (typeof document === "undefined") return;
    const { branding } = websiteConfig;
    const root = document.documentElement;
    const defaultBrand = createDefaultBrandingSettings();

    if (branding.primaryColor && branding.primaryColor !== defaultBrand.primaryColor) {
      root.style.setProperty("--primary", branding.primaryColor);
      root.style.setProperty("--ring", branding.primaryColor);
    } else {
      root.style.removeProperty("--primary");
      root.style.removeProperty("--ring");
    }

    if (branding.accentColor && branding.accentColor !== defaultBrand.accentColor) {
      root.style.setProperty("--primary-glow", branding.accentColor);
    } else {
      root.style.removeProperty("--primary-glow");
    }

    if (
      (branding.buttonColor && branding.buttonColor !== defaultBrand.buttonColor) ||
      (branding.secondaryColor && branding.secondaryColor !== defaultBrand.secondaryColor)
    ) {
      root.style.setProperty(
        "--gradient-primary",
        `linear-gradient(135deg, ${branding.buttonColor || branding.primaryColor}, ${branding.secondaryColor})`,
      );
    } else {
      root.style.removeProperty("--gradient-primary");
    }

    if (branding.faviconUrl) {
      let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      if (!link) {
        link = document.createElement("link");
        link.rel = "icon";
        document.head.appendChild(link);
      }
      link.href = branding.faviconUrl;
    }
  }, [websiteConfig]);

  // Global real-time presence tracking (works for both anonymous visitors and signed-in/guest users)
  useEffect(() => {
    if ((user?.id && !canUseAgeSeparatedMemberFeatures) || typeof window === "undefined") {
      return undefined;
    }

    let closed = false;
    let source: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;
    let supabasePresenceAvailable = false;
    const clientId = anonClientIdRef.current;
    const connId = `pr_${createClientId()}`;
    const presenceKey = user?.id ? `user:${user.id}` : `anon:${clientId}`;

    const sb = isSupabaseConfigured ? getSupabaseClient() : null;
    const sbChannel = sb
      ? sb.channel("girlloop:presence", { config: { presence: { key: presenceKey } } })
      : null;

    if (sbChannel) {
      sbChannel
        .on("presence", { event: "sync" }, () => {
          if (closed) return;
          const state = sbChannel.presenceState();
          setActiveUsersCount(countUniquePresenceSubjects(state));
          setPresenceStatus("live");
        })
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            supabasePresenceAvailable = true;
            void sbChannel.track({ online_at: new Date().toISOString() });
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
            supabasePresenceAvailable = false;
          }
        });
    }

    const fetchInitialSnapshot = async () => {
      try {
        const snap = await apiRequest<PresenceSnapshot>("/api/presence/count");
        if (!closed && !supabasePresenceAvailable) {
          setActiveUsersCount(snap.activeUsers);
          setPresenceStatus("live");
        }
      } catch {
        if (!closed) {
          setPresenceStatus((prev) => (prev === "live" ? "live" : "unavailable"));
        }
      }
    };

    const connectPresenceStream = () => {
      if (closed) return;
      const query = new URLSearchParams({ clientId, connId }).toString();
      source = new EventSource(`/api/presence/stream?${query}`, { withCredentials: true });
      source.onopen = () => {
        attempt = 0;
        setPresenceStatus("live");
      };
      source.onmessage = (msg) => {
        try {
          const event = JSON.parse(msg.data) as RealtimeEvent;
          if (event.type === "presence:count" && !supabasePresenceAvailable) {
            setActiveUsersCount(event.activeUsers);
            setPresenceStatus("live");
          }
          if (event.type === "website-settings:update") {
            setWebsiteConfig(event.config);
          }
        } catch {
          // ignore malformed frames
        }
      };
      source.onerror = () => {
        source?.close();
        source = null;
        if (!closed) {
          const delay = Math.min(10000, 1200 * Math.pow(1.6, attempt++));
          retryTimer = setTimeout(connectPresenceStream, delay);
        }
      };
    };

    void fetchInitialSnapshot();
    connectPresenceStream();

    const notifyLeave = () => {
      const bearer = getMemoryBearerToken();
      void fetch("/api/presence/leave", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "GirlLoop",
          ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
        },
        body: JSON.stringify({ clientId, connectionId: connId }),
        keepalive: true,
        credentials: "include",
      }).catch(() => {});
    };

    window.addEventListener("beforeunload", notifyLeave);

    return () => {
      closed = true;
      window.removeEventListener("beforeunload", notifyLeave);
      if (retryTimer) clearTimeout(retryTimer);
      source?.close();
      if (sbChannel && sb) {
        void sb.removeChannel(sbChannel);
      }
      notifyLeave();
    };
    // Intentionally reconnect presence identity cleanly when authenticated user ID changes
  }, [user?.id, canUseAgeSeparatedMemberFeatures]);

  useEffect(() => {
    if (!user?.id || !canUseAgeSeparatedMemberFeatures) {
      setRealtimeConnected(false);
      return;
    }

    let closed = false;
    let source: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;
    let lastEventId = "";

    const connect = () => {
      if (closed) return;
      const streamUrl = lastEventId
        ? `/api/realtime/stream?lastEventId=${encodeURIComponent(lastEventId)}`
        : "/api/realtime/stream";
      source = new EventSource(streamUrl, { withCredentials: true });
      source.onopen = () => {
        attempt = 0;
        setRealtimeConnected(true);
      };
      source.onmessage = (msg) => {
        if (msg.lastEventId) lastEventId = msg.lastEventId;
        try {
          const event = JSON.parse(msg.data) as RealtimeEvent;
          if (event.type === "notification:new") {
            setNotifications((prev) =>
              prev.some((n) => n.id === event.notification.id)
                ? prev
                : [event.notification, ...prev],
            );
          }
          if (event.type === "wallet:update") {
            setUser((prev) =>
              prev && prev.id === event.userId
                ? { ...prev, walletBalanceInr: event.balanceInr }
                : prev,
            );
          }
          if (event.type === "settings:update") {
            setCallingSettings(event.settings);
            if (event.moderation) setModerationSettings(event.moderation);
            if (event.premiumSettings) setPremiumSettings(event.premiumSettings);
          }
          if (event.type === "website-settings:update") {
            setWebsiteConfig(event.config);
          }
          for (const fn of listenersRef.current) {
            fn(event);
          }
        } catch {
          // ignore malformed frames
        }
      };
      source.onerror = () => {
        setRealtimeConnected(false);
        source?.close();
        source = null;
        if (!closed) {
          const delay = Math.min(10000, 1000 * Math.pow(1.6, attempt++));
          retryTimer = setTimeout(connect, delay);
        }
      };
    };

    connect();

    return () => {
      closed = true;
      setRealtimeConnected(false);
      if (retryTimer) clearTimeout(retryTimer);
      source?.close();
    };
  }, [user?.id, canUseAgeSeparatedMemberFeatures]);

  const verifyAge = useCallback(
    async (input: {
      age: number;
      name?: string;
      gender?: GenderCategory;
      adultSelfDeclaration?: boolean;
      termsAccepted: boolean;
    }) => {
      const data = await apiRequest<{
        user: UserProfile;
        calculatedAge: number;
      }>("/api/age/verify", {
        method: "POST",
        body: JSON.stringify({
          age: input.age,
          ...(input.name ? { name: input.name } : {}),
          ...(input.gender ? { gender: input.gender } : {}),
          adultSelfDeclaration: input.adultSelfDeclaration === true,
          termsAccepted: input.termsAccepted === true,
          anonClientId: anonClientIdRef.current,
        }),
      });
      setUser(data.user);
      return { user: data.user, calculatedAge: data.calculatedAge };
    },
    [],
  );

  const signup = useCallback(
    async (input: {
      email: string;
      password: string;
      name?: string;
      username?: string;
      gender?: GenderCategory;
      ageGroup?: AgeGroup;
      age?: number;
      dob?: string;
      adultSelfDeclaration?: boolean;
      termsAccepted?: boolean;
      interests?: string[];
      referralCode?: string;
    }) => {
      if (isSupabaseConfigured) {
        const sb = getSupabaseClient();
        if (sb) {
          await sb.auth.signUp({ email: input.email, password: input.password }).catch(() => null);
        }
      }
      const capturedRef = input.referralCode || getStoredReferralToken() || undefined;
      const payload = {
        ...input,
        ...(capturedRef ? { referralCode: capturedRef } : {}),
      };
      const data = await apiRequest<{ user: UserProfile; token: string }>("/api/auth/signup", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      clearStoredReferralToken();
      setMemoryBearerToken(data.token);
      setUser(data.user);
      return data.user;
    },
    [],
  );

  const login = useCallback(async (input: { email: string; password: string }) => {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      if (sb) {
        await sb.auth
          .signInWithPassword({ email: input.email, password: input.password })
          .catch(() => null);
      }
    }
    const data = await apiRequest<{ user: UserProfile; token: string }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(input),
    });
    setMemoryBearerToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      if (sb) await sb.auth.signOut().catch(() => null);
    }
    await apiRequest("/api/auth/logout", { method: "POST" }).catch(() => null);
    setMemoryBearerToken(null);
    setUser(null);
    setNotifications([]);
    notificationCursorRef.current = null;
    setHasMoreNotifications(false);
    loadedOlderNotificationsRef.current = false;
  }, []);

  const logoutAllSessions = useCallback(async () => {
    await apiRequest("/api/auth/logout-all", { method: "POST" });
    if (isSupabaseConfigured) {
      const sb = getSupabaseClient();
      if (sb) await sb.auth.signOut().catch(() => null);
    }
    setMemoryBearerToken(null);
    setUser(null);
    setNotifications([]);
    notificationCursorRef.current = null;
    setHasMoreNotifications(false);
    loadedOlderNotificationsRef.current = false;
  }, []);

  const updateProfile = useCallback(
    async (patch: {
      username?: string;
      displayName?: string;
      bio?: string;
      avatarUrl?: string | null;
      ageGroup?: AgeGroup;
      gender?: GenderCategory;
      profileIdentity?: ProfileIdentity | null;
      profileIdentityCustom?: string;
      showIdentityOnProfile?: boolean;
      interests?: string[];
      preferredLanguages?: string[];
      preferredMatchGender?: PreferredMatchGender;
      preferredMatchAgeRange?: PreferredAdultAgeRange;
      chatTheme?: ChatTheme;
      profileTheme?: ProfileTheme;
    }) => {
      const data = await apiRequest<{ user: UserProfile }>("/api/profile", {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      setUser(data.user);
      return data.user;
    },
    [],
  );

  const updatePrivacy = useCallback(async (patch: Partial<PrivacySettings>) => {
    const data = await apiRequest<{ user: UserProfile }>("/api/settings/privacy", {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
    setUser(data.user);
    return data.user;
  }, []);

  const updateNotificationPreferences = useCallback(
    async (patch: Partial<NotificationPreferences>) => {
      const data = await apiRequest<{ user: UserProfile }>("/api/settings/notifications", {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      setUser(data.user);
      return data.user;
    },
    [],
  );

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => !n.readAt).length,
    [notifications],
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        callingSettings,
        moderationSettings,
        premiumSettings,
        websiteConfig,
        envStatus,
        realtimeConnected,
        activeUsersCount,
        presenceStatus,
        notifications,
        unreadNotificationsCount,
        hasMoreNotifications,
        loadingMoreNotifications,
        refreshMe,
        refreshNotifications,
        loadMoreNotifications,
        markNotificationsRead,
        verifyAge,
        signup,
        login,
        logout,
        logoutAllSessions,
        updateProfile,
        updatePrivacy,
        updateNotificationPreferences,
        subscribeRealtime,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
