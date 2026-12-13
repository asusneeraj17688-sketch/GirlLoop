import { createHash } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type {
  AgeGroup,
  AppNotification,
  CallSession,
  CallSignalPayload,
  CallSignalType,
  CallStatus,
  CallType,
  AppNotificationType,
  CallReport,
  CallReportStatus,
  CommunityGroup,
  DirectMessage,
  GroupMemberSummary,
  GroupMessage,
  GroupReport,
  GroupStatus,
  GroupVisibility,
  PremiumPaymentRequest,
  RandomChatMessage,
  RandomChatSession,
  RandomChatSkipResult,
  ReferralRecord,
  UserProfile,
  WalletCreditRequest,
  WalletTransaction,
  WebsiteSettingsHistoryEntry,
  WebsiteSettingsSection,
} from "../lib/types";
import { AppError } from "./store";

type DbWalletAccount = {
  user_email: string;
  app_user_id: string;
  username: string;
  balance_inr: number | string;
  total_credited_inr: number | string;
  total_debited_inr: number | string;
  updated_at: string;
};

type DbWalletRequest = {
  id: string;
  user_email: string;
  app_user_id: string;
  username: string;
  amount_inr: number | string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  admin_note: string;
  reviewed_by_email: string | null;
  reviewed_at: string | null;
  created_at: string;
};

type DbWalletLedger = {
  id: string;
  user_email: string;
  app_user_id: string;
  username: string;
  kind: "credit" | "debit";
  source:
    | "admin_approved_request"
    | "admin_adjustment"
    | "premium_purchase"
    | "referral_reward"
    | "referral_reversal"
    | "group_entry_fee";
  amount_inr: number | string;
  balance_after_inr: number | string;
  reason: string;
  actor_email: string;
  created_at: string;
};

type DbReferral = {
  id: string;
  referrer_user_id: string;
  referrer_email: string;
  referrer_username: string;
  referred_user_id: string;
  referred_email: string;
  referred_username: string;
  referral_code: string;
  status: ReferralRecord["status"];
  reward_amount_inr: number | string;
  qualifying_payment_ref: string | null;
  reward_ledger_id: string | null;
  reversal_ledger_id: string | null;
  amount_clawed_back_inr: number | string;
  reversed_reason: string | null;
  created_at: string;
  rewarded_at: string | null;
  reversed_at: string | null;
};

type DbWebsiteSetting = {
  section: WebsiteSettingsSection;
  version: number;
  value: Record<string, unknown>;
  updated_by_user_id: string;
  updated_by_label: string;
  change_note: string;
  updated_at: string;
};

type DbWebsiteSettingsHistory = {
  id: string;
  section: WebsiteSettingsSection;
  version: number;
  value: Record<string, unknown>;
  changed_by_user_id: string;
  changed_by_label: string;
  change_note: string;
  created_at: string;
};

export type PersistentWebsiteSettings = {
  settings: Array<{
    section: WebsiteSettingsSection;
    version: number;
    value: Record<string, unknown>;
  }>;
  history: WebsiteSettingsHistoryEntry[];
};

const WEBSITE_SETTINGS_SECTIONS = new Set<WebsiteSettingsSection>([
  "branding",
  "chat_experience",
  "payments_bank",
  "referral_config",
  "group_config",
  "download_maintenance",
  "content_pages",
  "notification_config",
]);

export type WalletOverviewData = {
  balanceInr: number;
  totalCreditedInr: number;
  totalDebitedInr: number;
  pendingRequest: WalletCreditRequest | null;
  creditRequests: WalletCreditRequest[];
  transactions: WalletTransaction[];
};

export type AdminWalletData = {
  wallets: Array<{ userId: string; username: string; email: string; balanceInr: number }>;
  walletTransactions: WalletTransaction[];
  walletCreditRequests: WalletCreditRequest[];
};

export type PersistentAppAccountRow = {
  app_user_id: string;
  email: string | null;
  username: string;
  password_hash: string | null;
  is_guest: boolean;
  profile_data: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};

export type PersistentAppSessionAccount = {
  app_user_id: string;
  expires_at: string;
  account: PersistentAppAccountRow;
};

function persistentAuthIsConfigured(): boolean {
  const url = process.env["SUPABASE_URL"] || process.env["VITE_SUPABASE_URL"];
  return Boolean(url && url.startsWith("https://") && process.env["SUPABASE_SERVICE_ROLE_KEY"]);
}

export function isPersistentAuthConfigured(): boolean {
  return persistentAuthIsConfigured();
}

export function requirePersistentAuthConfiguration(): void {
  if (process.env["NODE_ENV"] === "production" && !persistentAuthIsConfigured()) {
    throw new AppError(
      503,
      "Secure persistent sign-in is not configured. Please contact the site administrator.",
      "SECURE_BACKEND_NOT_CONFIGURED",
    );
  }
}

function hashSessionToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export async function findPersistentAppAccountByEmail(
  email: string,
): Promise<PersistentAppAccountRow | null> {
  const client = getSupabaseAdminClient();
  const { data, error } = await client
    .from("girlloop_app_accounts")
    .select("app_user_id,email,username,password_hash,is_guest,profile_data,created_at,updated_at")
    .eq("email", normalizeEmail(email))
    .maybeSingle();

  if (error) throwDatabaseError(error, "The account could not be loaded.");
  return (data as PersistentAppAccountRow | null) ?? null;
}

export async function findPersistentAppSession(
  token: string,
): Promise<PersistentAppSessionAccount | null> {
  if (!token || token.length > 512) return null;
  const client = getSupabaseAdminClient();
  const { data: session, error: sessionError } = await client
    .from("girlloop_app_sessions")
    .select("app_user_id,expires_at")
    .eq("token_hash", hashSessionToken(token))
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();

  if (sessionError) {
    throwDatabaseError(sessionError, "The sign-in session could not be verified.");
  }
  if (!session) return null;

  const { data: account, error: accountError } = await client
    .from("girlloop_app_accounts")
    .select("app_user_id,email,username,password_hash,is_guest,profile_data,created_at,updated_at")
    .eq("app_user_id", session.app_user_id)
    .maybeSingle();

  if (accountError) {
    throwDatabaseError(accountError, "The account linked to this session could not be loaded.");
  }
  if (!account) {
    throw new AppError(401, "Account not found. Please sign in again.", "UNAUTHORIZED");
  }

  return {
    app_user_id: session.app_user_id,
    expires_at: session.expires_at,
    account: account as PersistentAppAccountRow,
  };
}

export async function persistPersistentAppAccount(input: {
  profileData: Record<string, unknown>;
  passwordHash: string | null;
}): Promise<void> {
  const client = getSupabaseAdminClient();
  const profile = input.profileData;
  const appUserId = typeof profile["id"] === "string" ? profile["id"] : "";
  const rawEmail = typeof profile["email"] === "string" ? profile["email"] : "";
  const username = typeof profile["username"] === "string" ? profile["username"].trim() : "";
  const isGuest = Boolean(profile["isGuest"]);
  const email = isGuest ? null : normalizeEmail(rawEmail);

  if (
    !appUserId ||
    !username ||
    (isGuest ? Boolean(rawEmail) || input.passwordHash !== null : !email || !input.passwordHash)
  ) {
    throw new AppError(
      400,
      "The account cannot be saved because its identity is invalid.",
      "INVALID_ACCOUNT",
    );
  }

  const { error } = await client.from("girlloop_app_accounts").upsert(
    {
      app_user_id: appUserId,
      email,
      username,
      password_hash: isGuest ? null : input.passwordHash,
      is_guest: isGuest,
      profile_data: profile,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "app_user_id" },
  );

  if (error?.code === "23505") {
    throw new AppError(409, "An account with this email already exists.", "EMAIL_TAKEN");
  }
  if (error) throwDatabaseError(error, "The account could not be saved securely.");
}

export async function persistPersistentAppSession(
  token: string,
  userId: string,
  expiresAt: string,
): Promise<void> {
  if (!token || token.length > 512) {
    throw new AppError(400, "The sign-in session is invalid.", "INVALID_SESSION");
  }
  const expiry = Date.parse(expiresAt);
  if (!Number.isFinite(expiry) || expiry <= Date.now()) {
    throw new AppError(400, "The sign-in session has expired.", "SESSION_EXPIRED");
  }

  const client = getSupabaseAdminClient();
  const { error } = await client.from("girlloop_app_sessions").upsert(
    {
      token_hash: hashSessionToken(token),
      app_user_id: userId,
      expires_at: new Date(expiry).toISOString(),
    },
    { onConflict: "token_hash" },
  );
  if (error) throwDatabaseError(error, "The sign-in session could not be saved securely.");
}

export async function persistInitialAdminBootstrap(input: {
  profileData: Record<string, unknown>;
  passwordHash: string;
  token: string;
  expiresAt: string;
}): Promise<void> {
  const appUserId = typeof input.profileData["id"] === "string" ? input.profileData["id"] : "";
  const email =
    typeof input.profileData["email"] === "string"
      ? normalizeEmail(input.profileData["email"])
      : "";
  const username =
    typeof input.profileData["username"] === "string" ? input.profileData["username"].trim() : "";
  const expiry = Date.parse(input.expiresAt);
  const [salt, derived] = input.passwordHash.split(":");

  if (
    !appUserId ||
    !email ||
    !username ||
    !salt ||
    !/^[0-9a-f]{32}$/i.test(salt) ||
    !derived ||
    !/^[0-9a-f]{128}$/i.test(derived) ||
    !input.token ||
    !Number.isFinite(expiry) ||
    expiry <= Date.now() ||
    expiry > Date.now() + 8 * 24 * 60 * 60 * 1000 ||
    input.profileData["role"] !== "super_admin" ||
    input.profileData["ageVerified"] !== false ||
    input.profileData["ageGroup"] !== "teen" ||
    input.profileData["isGuest"] !== false
  ) {
    throw new AppError(
      400,
      "The initial administrator bootstrap payload is invalid.",
      "INVALID_ADMIN_BOOTSTRAP",
    );
  }

  const { data, error } = await getSupabaseAdminClient().rpc("gl_admin_bootstrap_once", {
    p_app_user_id: appUserId,
    p_email: email,
    p_username: username,
    p_password_hash: input.passwordHash,
    p_profile_data: input.profileData,
    p_session_token_hash: hashSessionToken(input.token),
    p_expires_at: new Date(expiry).toISOString(),
  });

  if (error) throwDatabaseError(error, "The initial administrator could not be saved securely.");
  if (data !== true) {
    throw new AppError(
      409,
      "Initial administrator setup has already been used or an administrator already exists.",
      "ADMIN_BOOTSTRAP_ALREADY_USED",
    );
  }
}

export async function deletePersistentAppSession(token: string): Promise<void> {
  if (!token || token.length > 512) return;
  const client = getSupabaseAdminClient();
  const { error } = await client
    .from("girlloop_app_sessions")
    .delete()
    .eq("token_hash", hashSessionToken(token));
  if (error) throwDatabaseError(error, "The sign-in session could not be revoked.");
}

export async function revokePersistentAppSessions(userId: string): Promise<void> {
  if (!userId) {
    throw new AppError(400, "A valid account is required.", "INVALID_ACCOUNT");
  }

  const { error } = await getSupabaseAdminClient()
    .from("girlloop_app_sessions")
    .delete()
    .eq("app_user_id", userId);

  if (error) {
    throwDatabaseError(error, "The account sessions could not be revoked.");
  }
}

type DbNotification = {
  id: string;
  recipient_user_id: string;
  notification_type: AppNotificationType;
  title: string;
  body: string;
  target_url: string | null;
  metadata: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
};

function mapPersistentNotification(row: DbNotification): AppNotification {
  return {
    id: row.id,
    userId: row.recipient_user_id,
    type: row.notification_type,
    title: row.title,
    body: row.body,
    targetUrl: row.target_url,
    metadata: row.metadata ?? {},
    readAt: row.read_at,
    createdAt: row.created_at,
  };
}

export async function listPersistentNotifications(userId: string): Promise<AppNotification[]> {
  const client = getSupabaseAdminClient();
  const { data, error } = await client
    .from("girlloop_notifications")
    .select(
      "id,recipient_user_id,notification_type,title,body,target_url,metadata,read_at,created_at",
    )
    .eq("recipient_user_id", userId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(150);
  if (error) throwDatabaseError(error, "Notifications could not be loaded.");
  return ((data ?? []) as DbNotification[]).map(mapPersistentNotification);
}

export type PersistentNotificationPage = {
  notifications: AppNotification[];
  nextCursor: string | null;
  hasMore: boolean;
};

const NOTIFICATION_CURSOR_VERSION = 1;
const NOTIFICATION_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function encodeNotificationCursor(row: Pick<DbNotification, "created_at" | "id">): string {
  return Buffer.from(
    JSON.stringify({ v: NOTIFICATION_CURSOR_VERSION, createdAt: row.created_at, id: row.id }),
    "utf8",
  ).toString("base64url");
}

function decodeNotificationCursor(cursor: string): { createdAt: string; id: string } {
  if (!cursor || cursor.length > 512 || !/^[A-Za-z0-9_-]+$/.test(cursor)) {
    throw new AppError(400, "Notification cursor is invalid.", "INVALID_NOTIFICATION_CURSOR");
  }
  try {
    const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as {
      v?: unknown;
      createdAt?: unknown;
      id?: unknown;
    };
    if (
      parsed.v !== NOTIFICATION_CURSOR_VERSION ||
      typeof parsed.createdAt !== "string" ||
      !Number.isFinite(Date.parse(parsed.createdAt)) ||
      new Date(parsed.createdAt).toISOString() !== parsed.createdAt ||
      typeof parsed.id !== "string" ||
      !NOTIFICATION_ID_PATTERN.test(parsed.id)
    ) {
      throw new Error("invalid cursor fields");
    }
    return { createdAt: parsed.createdAt, id: parsed.id };
  } catch {
    throw new AppError(400, "Notification cursor is invalid.", "INVALID_NOTIFICATION_CURSOR");
  }
}

export async function listPersistentNotificationsPage(
  userId: string,
  cursor: string | null,
  pageSize: number,
): Promise<PersistentNotificationPage> {
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    throw new AppError(
      400,
      "Notification page size must be between 1 and 100.",
      "INVALID_NOTIFICATION_LIMIT",
    );
  }
  const client = getSupabaseAdminClient();
  let query = client
    .from("girlloop_notifications")
    .select(
      "id,recipient_user_id,notification_type,title,body,target_url,metadata,read_at,created_at",
    )
    .eq("recipient_user_id", userId);
  if (cursor) {
    const decoded = decodeNotificationCursor(cursor);
    query = query.or(
      `created_at.lt.${decoded.createdAt},and(created_at.eq.${decoded.createdAt},id.lt.${decoded.id})`,
    );
  }
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(pageSize + 1);
  if (error) throwDatabaseError(error, "Notifications could not be loaded.");
  const rows = (data ?? []) as DbNotification[];
  const hasMore = rows.length > pageSize;
  const pageRows = hasMore ? rows.slice(0, pageSize) : rows;
  return {
    notifications: pageRows.map(mapPersistentNotification),
    nextCursor:
      hasMore && pageRows.length > 0
        ? encodeNotificationCursor(pageRows[pageRows.length - 1]!)
        : null,
    hasMore,
  };
}

export async function markPersistentNotificationsRead(
  userId: string,
  ids?: string[],
): Promise<void> {
  if (
    ids &&
    (!Array.isArray(ids) ||
      ids.length > 100 ||
      ids.some((id) => typeof id !== "string" || id.length > 64))
  ) {
    throw new AppError(400, "Choose up to 100 valid notifications.", "INVALID_NOTIFICATION_IDS");
  }
  const client = getSupabaseAdminClient();
  let query = client
    .from("girlloop_notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("recipient_user_id", userId)
    .is("read_at", null);
  if (ids) {
    if (ids.length === 0) return;
    query = query.in("id", ids);
  }
  const { error } = await query;
  if (error) throwDatabaseError(error, "Notification read status could not be saved.");
}

export async function createPersistentNotification(input: {
  recipientUserId: string;
  type: AppNotificationType;
  title: string;
  body: string;
  targetUrl?: string | null;
  metadata?: Record<string, unknown>;
  dedupeKey: string;
}): Promise<AppNotification> {
  const client = getSupabaseAdminClient();
  const { data, error } = await client.rpc("gl_notification_create", {
    p_recipient_user_id: input.recipientUserId,
    p_notification_type: input.type,
    p_title: input.title,
    p_body: input.body,
    p_target_url: input.targetUrl ?? null,
    p_metadata: input.metadata ?? {},
    p_dedupe_key: input.dedupeKey,
  });
  if (error) throwDatabaseError(error, "The notification could not be saved.");
  return mapPersistentNotification(data as DbNotification);
}

let adminClient: SupabaseClient | null = null;

export function getSupabaseAdminClient(): SupabaseClient {
  if (adminClient) return adminClient;

  const url = process.env["SUPABASE_URL"] || process.env["VITE_SUPABASE_URL"];
  const serviceRoleKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];

  if (!url || !url.startsWith("https://") || !serviceRoleKey) {
    throw new AppError(
      503,
      "The secure account service is not configured. Contact the site administrator.",
      "SECURE_BACKEND_NOT_CONFIGURED",
    );
  }

  adminClient = createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
  return adminClient;
}

export async function checkPersistentAuthStorage(): Promise<void> {
  const client = getSupabaseAdminClient();
  const requiredTables = [
    "girlloop_app_accounts",
    "girlloop_app_sessions",
    "girlloop_notifications",
    "girlloop_notification_outbox",
    "girlloop_api_rate_limits",
    "girlloop_call_sessions",
    "girlloop_call_signals",
    "girlloop_referrals",
    "girlloop_website_settings",
    "girlloop_website_settings_history",
  ];
  // Bound the readiness probe so an unreachable Supabase endpoint cannot
  // leave the platform health check hanging until the deployment times out.
  const timeoutSignal = AbortSignal.timeout(8_000);
  const checks = await Promise.all(
    requiredTables.map((table) =>
      client.from(table).select("*", { head: true }).limit(1).abortSignal(timeoutSignal),
    ),
  );
  if (timeoutSignal.aborted) {
    throw new AppError(
      503,
      "The database readiness check timed out.",
      "DATABASE_READINESS_TIMEOUT",
    );
  }
  const failedCheck = checks.find((check) => check.error);
  if (failedCheck?.error) {
    // Log only the database error code; never emit SQL, credentials, or row data.
    console.warn("[readiness] Supabase table probe failed", {
      code: failedCheck.error.code ?? "UNKNOWN",
    });
    throwDatabaseError(
      failedCheck.error,
      "A required production database table is missing or unavailable.",
    );
  }
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isPendingPremiumRequestDatabaseError(error: {
  code?: string;
  message?: string;
}): boolean {
  return (
    (error.code === "P0001" &&
      /Premium payment request is already pending/i.test(error.message ?? "")) ||
    (error.code === "23505" &&
      /girlloop_premium_utr_one_pending_per_user_idx/i.test(error.message ?? ""))
  );
}

function throwDatabaseError(
  error: { code?: string; message?: string; constraint?: string },
  fallback: string,
): never {
  if (isPendingPremiumRequestDatabaseError(error)) {
    throw new AppError(
      409,
      "You already have a Premium payment request waiting for review.",
      "PAYMENT_REQUEST_PENDING",
    );
  }
  if (error.code === "P0001" && /UTR.*already been submitted/i.test(error.message ?? "")) {
    throw new AppError(
      409,
      "This UTR / transaction reference has already been submitted.",
      "DUPLICATE_UTR",
    );
  }
  if (
    error.code === "P0001" &&
    /Insufficient Wallet balance for this Group entry fee/i.test(error.message ?? "")
  ) {
    throw new AppError(
      402,
      "Your Wallet balance is too low for this Group entry fee. Add funds or choose a free Group.",
      "INSUFFICIENT_WALLET_BALANCE",
    );
  }
  if (error.code === "23505") {
    throw new AppError(409, error.message || "This request already exists.", "DUPLICATE_REQUEST");
  }
  if (error.code === "42501") {
    throw new AppError(403, error.message || "This action is not permitted.", "FORBIDDEN");
  }
  if (error.code === "22023") {
    throw new AppError(400, error.message || "Please check the submitted values.", "INVALID_INPUT");
  }
  if (error.code === "55000") {
    throw new AppError(
      409,
      error.message || "This request has already been processed.",
      "ALREADY_REVIEWED",
    );
  }
  if (error.code === "23514") {
    throw new AppError(
      409,
      error.message || "The wallet balance is insufficient.",
      "WALLET_CONSTRAINT",
    );
  }
  if (error.code === "P0002") {
    throw new AppError(404, error.message || "The requested record was not found.", "NOT_FOUND");
  }
  throw new AppError(503, fallback, "SECURE_BACKEND_ERROR");
}

function mapCreditRequest(row: DbWalletRequest): WalletCreditRequest {
  return {
    id: row.id,
    userEmail: row.user_email,
    userId: row.app_user_id,
    username: row.username,
    amountInr: Number(row.amount_inr),
    reason: row.reason,
    status: row.status,
    adminNote: row.admin_note ?? "",
    reviewedByEmail: row.reviewed_by_email,
    reviewedAt: row.reviewed_at,
    createdAt: row.created_at,
  };
}

function mapLedger(row: DbWalletLedger): WalletTransaction {
  return {
    id: row.id,
    userId: row.app_user_id,
    username: row.username,
    kind: row.kind,
    purpose:
      row.source === "group_entry_fee"
        ? "group_entry"
        : row.source === "premium_purchase"
          ? "premium_purchase"
          : row.source === "referral_reward"
            ? "referral_reward"
            : row.source === "referral_reversal"
              ? "refund"
              : "admin_adjustment",
    amountInr: Number(row.amount_inr),
    status: "succeeded",
    referenceId: row.id,
    utrNumber: null,
    description: row.reason,
    createdAt: row.created_at,
    reviewedAt: null,
  };
}

function mapPersistentReferral(row: DbReferral): ReferralRecord {
  return {
    id: row.id,
    referrerUserId: row.referrer_user_id,
    referrerUsername: row.referrer_username,
    referredUserId: row.referred_user_id,
    referredUsername: row.referred_username,
    referralCode: row.referral_code,
    status: row.status,
    rewardAmountInr: Number(row.reward_amount_inr),
    qualifyingPaymentRef: row.qualifying_payment_ref,
    reversedReason: row.reversed_reason,
    createdAt: row.created_at,
    rewardedAt: row.rewarded_at,
    reversedAt: row.reversed_at,
  };
}

export async function createPersistentReferralClaim(
  input: { referredUserId: string; referralCode: string },
  client: SupabaseClient = getSupabaseAdminClient(),
): Promise<ReferralRecord | null> {
  const code = input.referralCode.trim().toUpperCase();
  if (!input.referredUserId || !code) return null;
  if (!UUID_PATTERN.test(input.referredUserId) || code.length > 64) {
    throw new AppError(400, "The referral details are invalid.", "INVALID_REFERRAL");
  }

  const { data, error } = await client.rpc("gl_referral_create_claim", {
    p_referred_user_id: input.referredUserId,
    p_referral_code: code,
  });
  if (error) throwDatabaseError(error, "The referral claim could not be saved.");
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  return mapPersistentReferral(data as DbReferral);
}

export async function getPersistentReferralRecordsForUser(
  referrerUserId: string,
  client: SupabaseClient = getSupabaseAdminClient(),
): Promise<ReferralRecord[]> {
  if (!UUID_PATTERN.test(referrerUserId)) {
    throw new AppError(400, "The referral account is invalid.", "INVALID_ID");
  }
  const { data, error } = await client
    .from("girlloop_referrals")
    .select("*")
    .eq("referrer_user_id", referrerUserId)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throwDatabaseError(error, "Referral history could not be loaded.");
  return ((data ?? []) as DbReferral[]).map(mapPersistentReferral);
}

export async function listPersistentReferralRecordsForAdmin(
  client: SupabaseClient = getSupabaseAdminClient(),
): Promise<ReferralRecord[]> {
  const { data, error } = await client
    .from("girlloop_referrals")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throwDatabaseError(error, "Referral administration records could not be loaded.");
  return ((data ?? []) as DbReferral[]).map(mapPersistentReferral);
}

export async function reversePersistentReferralReward(input: {
  referralId: string;
  reason: string;
  adminEmail: string;
}): Promise<{
  referral: ReferralRecord;
  balanceInr: number;
  amountClawedBackInr: number;
  deduplicated: boolean;
}> {
  if (!UUID_PATTERN.test(input.referralId)) {
    throw new AppError(400, "The referral ID is invalid.", "INVALID_ID");
  }
  const reason = input.reason.trim();
  if (reason.length < 3 || reason.length > 200) {
    throw new AppError(
      400,
      "Provide a reversal reason between 3 and 200 characters.",
      "INVALID_REASON",
    );
  }
  const client = getSupabaseAdminClient();
  const { data, error } = await client.rpc("gl_referral_reverse", {
    p_referral_id: input.referralId,
    p_reason: reason,
    p_admin_email: normalizeEmail(input.adminEmail),
  });
  if (error) throwDatabaseError(error, "The referral reward could not be reversed.");
  const result = data as {
    referral: DbReferral;
    balanceInr: number | string;
    amountClawedBackInr: number | string;
    deduplicated: boolean;
  };
  return {
    referral: mapPersistentReferral(result.referral),
    balanceInr: Number(result.balanceInr),
    amountClawedBackInr: Number(result.amountClawedBackInr),
    deduplicated: result.deduplicated === true,
  };
}

export async function getPersistentWebsiteSettings(
  options: { includeHistory?: boolean } = {},
  client: SupabaseClient = getSupabaseAdminClient(),
): Promise<PersistentWebsiteSettings> {
  const { data: settingsData, error: settingsError } = await client
    .from("girlloop_website_settings")
    .select("section,version,value")
    .order("section", { ascending: true });

  if (settingsError) {
    throwDatabaseError(settingsError, "Website settings could not be loaded.");
  }

  const settings = (
    (settingsData ?? []) as Array<Pick<DbWebsiteSetting, "section" | "version" | "value">>
  ).map((row) => ({
    section: row.section,
    version: Number(row.version),
    value: row.value,
  }));

  // Public page loads only need the current settings snapshot. The larger,
  // potentially sensitive audit history is fetched only by authenticated admins.
  let history: WebsiteSettingsHistoryEntry[] = [];
  if (options.includeHistory) {
    const { data, error } = await client
      .from("girlloop_website_settings_history")
      .select("id,section,version,value,changed_by_user_id,changed_by_label,change_note,created_at")
      .order("created_at", { ascending: false })
      .limit(2000);

    if (error) {
      throwDatabaseError(error, "Website settings history could not be loaded.");
    }

    history = ((data ?? []) as DbWebsiteSettingsHistory[]).map((row) => ({
      id: row.id,
      section: row.section,
      version: Number(row.version),
      value: row.value,
      changedByUserId: row.changed_by_user_id,
      changedByLabel: row.changed_by_label,
      changeNote: row.change_note,
      createdAt: row.created_at,
    }));
  }

  return { settings, history };
}

export async function updatePersistentWebsiteSettings(
  input: {
    section: WebsiteSettingsSection;
    expectedVersion: number;
    previousValue: Record<string, unknown>;
    value: Record<string, unknown>;
    changedByUserId: string;
    changedByLabel: string;
    actorEmail: string;
    changeNote: string;
  },
  client: SupabaseClient = getSupabaseAdminClient(),
): Promise<{
  section: WebsiteSettingsSection;
  version: number;
  value: Record<string, unknown>;
  updatedAt: string;
}> {
  if (
    !WEBSITE_SETTINGS_SECTIONS.has(input.section) ||
    !UUID_PATTERN.test(input.changedByUserId) ||
    !Number.isInteger(input.expectedVersion) ||
    input.expectedVersion < 1 ||
    !input.previousValue ||
    typeof input.previousValue !== "object" ||
    Array.isArray(input.previousValue) ||
    !input.value ||
    typeof input.value !== "object" ||
    Array.isArray(input.value) ||
    new TextEncoder().encode(JSON.stringify(input.value)).byteLength > 100_000 ||
    input.changedByLabel.trim().length < 1 ||
    input.changedByLabel.trim().length > 120 ||
    input.actorEmail.trim().length < 3 ||
    input.actorEmail.trim().length > 254
  ) {
    throw new AppError(400, "The website settings update is invalid.", "INVALID_SETTINGS");
  }

  const { data, error } = await client.rpc("gl_website_settings_update", {
    p_section: input.section,
    p_expected_version: input.expectedVersion,
    p_previous_value: input.previousValue,
    p_value: input.value,
    p_changed_by_user_id: input.changedByUserId,
    p_changed_by_label: input.changedByLabel.trim(),
    p_actor_email: normalizeEmail(input.actorEmail),
    p_change_note: input.changeNote.trim().slice(0, 200),
  });

  if (error?.code === "40001") {
    throw new AppError(
      409,
      "Website settings changed on another server. Reload the settings before saving.",
      "SETTINGS_VERSION_CONFLICT",
    );
  }
  if (error) throwDatabaseError(error, "Website settings could not be saved.");
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new AppError(
      503,
      "The website settings update was not confirmed.",
      "SETTINGS_WRITE_UNCONFIRMED",
    );
  }

  const row = data as {
    section?: WebsiteSettingsSection;
    version?: number;
    value?: Record<string, unknown>;
    updated_at?: string;
  };
  if (
    row.section !== input.section ||
    !Number.isInteger(row.version) ||
    !row.value ||
    typeof row.value !== "object" ||
    Array.isArray(row.value) ||
    typeof row.updated_at !== "string"
  ) {
    throw new AppError(
      503,
      "The website settings response was invalid.",
      "SETTINGS_WRITE_UNCONFIRMED",
    );
  }

  return {
    section: row.section,
    version: row.version as number,
    value: row.value,
    updatedAt: row.updated_at,
  };
}

export async function assertAccountNotBanned(email: string): Promise<void> {
  const client = getSupabaseAdminClient();
  const { data, error } = await client
    .from("girlloop_account_moderation")
    .select("is_banned, reason")
    .eq("user_email", normalizeEmail(email))
    .maybeSingle();

  if (error) throwDatabaseError(error, "Account moderation status could not be verified.");
  if (data?.is_banned) {
    throw new AppError(
      403,
      data.reason
        ? `This account is banned. Reason: ${String(data.reason).slice(0, 240)}`
        : "This account is banned. Contact support for an appeal.",
      "ACCOUNT_BANNED",
    );
  }
}

export async function getWalletOverviewData(email: string): Promise<WalletOverviewData> {
  const client = getSupabaseAdminClient();
  const userEmail = normalizeEmail(email);

  const [accountResult, requestResult, ledgerResult] = await Promise.all([
    client
      .from("girlloop_wallet_accounts")
      .select("balance_inr,total_credited_inr,total_debited_inr")
      .eq("user_email", userEmail)
      .maybeSingle(),
    client
      .from("girlloop_wallet_credit_requests")
      .select("*")
      .eq("user_email", userEmail)
      .order("created_at", { ascending: false })
      .limit(10),
    client
      .from("girlloop_wallet_ledger")
      .select("*")
      .eq("user_email", userEmail)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  if (accountResult.error)
    throwDatabaseError(accountResult.error, "Wallet balance could not be loaded.");
  if (requestResult.error)
    throwDatabaseError(requestResult.error, "Wallet requests could not be loaded.");
  if (ledgerResult.error)
    throwDatabaseError(ledgerResult.error, "Wallet history could not be loaded.");

  const account = accountResult.data as Pick<
    DbWalletAccount,
    "balance_inr" | "total_credited_inr" | "total_debited_inr"
  > | null;
  const requests = (requestResult.data ?? []) as DbWalletRequest[];
  const ledger = (ledgerResult.data ?? []) as DbWalletLedger[];
  const creditRequests = requests.map(mapCreditRequest);

  return {
    balanceInr: Number(account?.balance_inr ?? 0),
    totalCreditedInr: Number(account?.total_credited_inr ?? 0),
    totalDebitedInr: Number(account?.total_debited_inr ?? 0),
    pendingRequest: creditRequests.find((request) => request.status === "pending") ?? null,
    creditRequests,
    transactions: ledger.map(mapLedger),
  };
}

export async function requestWalletCredit(input: {
  email: string;
  userId: string;
  username: string;
  amountInr: number;
  reason: string;
  utrNumber: string;
}): Promise<WalletCreditRequest> {
  const client = getSupabaseAdminClient();
  const amount = Number(input.amountInr);
  const utrNumber = input.utrNumber.trim().toUpperCase().replace(/\s+/g, "");
  const reason = input.reason.trim();

  if (!Number.isSafeInteger(amount) || amount < 1 || amount > 50000) {
    throw new AppError(
      400,
      "Enter a whole-number amount between ₹1 and ₹50,000.",
      "INVALID_AMOUNT",
    );
  }
  if (!/^[A-Z0-9]{10,24}$/.test(utrNumber)) {
    throw new AppError(
      400,
      "Please enter a valid 10–24 character UTR / UPI transaction reference.",
      "INVALID_UTR",
    );
  }
  if (reason.length < 3 || reason.length > 120) {
    throw new AppError(
      400,
      "Please provide a reason between 3 and 120 characters.",
      "INVALID_REASON",
    );
  }

  const [walletDuplicate, premiumDuplicate] = await Promise.all([
    client
      .from("girlloop_wallet_credit_requests")
      .select("id")
      .ilike("reason", `UPI UTR: ${utrNumber} |%`)
      .in("status", ["pending", "approved"])
      .limit(1),
    client
      .from("girlloop_premium_utr_requests")
      .select("id")
      .eq("utr_number", utrNumber)
      .in("status", ["pending", "approved"])
      .limit(1),
  ]);
  if (walletDuplicate.error) {
    throwDatabaseError(walletDuplicate.error, "Existing wallet references could not be checked.");
  }
  if (premiumDuplicate.error) {
    throwDatabaseError(premiumDuplicate.error, "Existing payment references could not be checked.");
  }
  if ((walletDuplicate.data?.length ?? 0) > 0 || (premiumDuplicate.data?.length ?? 0) > 0) {
    throw new AppError(
      409,
      "This UTR / transaction reference has already been submitted.",
      "DUPLICATE_UTR",
    );
  }

  const requestReason = `UPI UTR: ${utrNumber} | ${reason}`;
  const { data, error } = await client.rpc("gl_wallet_request_credit", {
    p_user_email: normalizeEmail(input.email),
    p_app_user_id: input.userId,
    p_username: input.username,
    p_amount_inr: amount,
    p_reason: requestReason,
  });

  if (error) throwDatabaseError(error, "Your wallet credit request could not be saved.");
  return mapCreditRequest(data as DbWalletRequest);
}

export async function findWalletAccountByAppUserId(userId: string): Promise<{
  email: string;
  userId: string;
  username: string;
} | null> {
  const client = getSupabaseAdminClient();
  const { data, error } = await client
    .from("girlloop_wallet_accounts")
    .select("user_email, app_user_id, username")
    .eq("app_user_id", userId)
    .maybeSingle();

  if (error) throwDatabaseError(error, "The saved wallet account could not be found.");
  if (!data) return null;
  return {
    email: data.user_email,
    userId: data.app_user_id,
    username: data.username,
  };
}

export async function listAdminWalletData(): Promise<AdminWalletData> {
  const client = getSupabaseAdminClient();
  const [accountsResult, requestsResult, ledgerResult] = await Promise.all([
    client
      .from("girlloop_wallet_accounts")
      .select("user_email,app_user_id,username,balance_inr")
      .order("updated_at", { ascending: false })
      .limit(500),
    client
      .from("girlloop_wallet_credit_requests")
      .select("*")
      .eq("status", "pending")
      .order("created_at", { ascending: true })
      .limit(200),
    client
      .from("girlloop_wallet_ledger")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  if (accountsResult.error)
    throwDatabaseError(accountsResult.error, "Wallet accounts could not be loaded.");
  if (requestsResult.error)
    throwDatabaseError(requestsResult.error, "Wallet credit queue could not be loaded.");
  if (ledgerResult.error)
    throwDatabaseError(ledgerResult.error, "Wallet ledger could not be loaded.");

  const accounts = (accountsResult.data ?? []) as Array<
    Pick<DbWalletAccount, "user_email" | "app_user_id" | "username" | "balance_inr">
  >;
  const requests = (requestsResult.data ?? []) as DbWalletRequest[];
  const ledger = (ledgerResult.data ?? []) as DbWalletLedger[];

  return {
    wallets: accounts.map((row) => ({
      userId: row.app_user_id,
      username: row.username,
      email: row.user_email,
      balanceInr: Number(row.balance_inr),
    })),
    walletTransactions: ledger.map(mapLedger),
    walletCreditRequests: requests.map(mapCreditRequest),
  };
}

export async function reviewWalletCreditRequest(input: {
  requestId: string;
  approve: boolean;
  adminNote?: string;
  adminEmail: string;
  paymentVerified: boolean;
}) {
  const client = getSupabaseAdminClient();
  const { data, error } = await client.rpc("gl_wallet_review_credit_request_verified", {
    p_request_id: input.requestId,
    p_approve: input.approve,
    p_admin_note: input.adminNote?.trim() ?? "",
    p_admin_email: normalizeEmail(input.adminEmail),
    p_payment_verified: input.paymentVerified,
  });

  if (error) throwDatabaseError(error, "The wallet request could not be reviewed.");
  return data as {
    request: DbWalletRequest;
    ledger?: DbWalletLedger;
    balanceInr: number;
  };
}

export async function adjustWalletBalance(input: {
  email: string;
  userId: string;
  username: string;
  kind: "credit" | "debit";
  amountInr: number;
  reason: string;
  idempotencyKey: string;
  adminEmail: string;
}) {
  const client = getSupabaseAdminClient();
  const amount = Number(input.amountInr);
  if (!Number.isSafeInteger(amount) || amount < 1 || amount > 50000) {
    throw new AppError(
      400,
      "Enter a whole-number amount between ₹1 and ₹50,000.",
      "INVALID_AMOUNT",
    );
  }

  const { data, error } = await client.rpc("gl_wallet_admin_adjust", {
    p_target_email: normalizeEmail(input.email),
    p_app_user_id: input.userId,
    p_username: input.username,
    p_kind: input.kind,
    p_amount_inr: amount,
    p_reason: input.reason.trim(),
    p_idempotency_key: input.idempotencyKey,
    p_admin_email: normalizeEmail(input.adminEmail),
  });

  if (error) throwDatabaseError(error, "Wallet adjustment could not be saved.");
  const result = data as { ledger: DbWalletLedger; balanceInr: number; deduplicated: boolean };
  return {
    transaction: mapLedger(result.ledger),
    balanceInr: Number(result.balanceInr),
    deduplicated: Boolean(result.deduplicated),
  };
}

export async function setPersistentAccountBan(input: {
  email: string;
  userId: string;
  username: string;
  isBanned: boolean;
  reason: string;
  adminEmail: string;
}) {
  const client = getSupabaseAdminClient();
  const { data, error } = await client.rpc("gl_moderation_set_ban", {
    p_target_email: normalizeEmail(input.email),
    p_app_user_id: input.userId,
    p_username: input.username,
    p_is_banned: input.isBanned,
    p_reason: input.reason.trim(),
    p_admin_email: normalizeEmail(input.adminEmail),
  });

  if (error) throwDatabaseError(error, "Account moderation change could not be saved.");
  return data as {
    user_email: string;
    is_banned: boolean;
    reason: string;
    banned_by_email: string | null;
    banned_at: string | null;
  };
}

export type PersistentFriendshipRow = {
  id: string;
  requester_user_id: string;
  addressee_user_id: string;
  status: "pending" | "accepted" | "declined";
  created_at: string;
  updated_at: string;
};

export type PersistentUserBlockRow = {
  blocker_user_id: string;
  blocked_user_id: string;
  created_at: string;
};

type PersistentDirectMessageRow = {
  id: string;
  sender_user_id: string;
  recipient_user_id: string;
  body: string;
  created_at: string;
  read_at?: string | null;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function assertValidAppUserId(value: string, label: string): void {
  if (!UUID_PATTERN.test(value)) {
    throw new AppError(400, `Invalid ${label} account identifier.`, "INVALID_ID");
  }
}

export async function resolvePersistentAppAccount(
  identifier: string,
): Promise<PersistentAppAccountRow | null> {
  const clean = identifier.trim();
  if (!clean || clean.length > 80) return null;

  if (UUID_PATTERN.test(clean)) {
    const client = getSupabaseAdminClient();
    const { data, error } = await client
      .from("girlloop_app_accounts")
      .select(
        "app_user_id,email,username,password_hash,is_guest,profile_data,created_at,updated_at",
      )
      .eq("app_user_id", clean)
      .maybeSingle();
    if (error) throwDatabaseError(error, "The selected account could not be loaded.");
    return (data as PersistentAppAccountRow | null) ?? null;
  }

  const safePattern = clean.replace(/[\\%_]/g, (character) => `\${character}`);
  const client = getSupabaseAdminClient();
  const { data, error } = await client
    .from("girlloop_app_accounts")
    .select("app_user_id,email,username,password_hash,is_guest,profile_data,created_at,updated_at")
    .ilike("username", safePattern)
    .order("created_at", { ascending: true })
    .limit(2);

  if (error) throwDatabaseError(error, "The selected account could not be loaded.");
  const matches = (data ?? []) as PersistentAppAccountRow[];
  if (matches.length > 1) {
    throw new AppError(
      409,
      "More than one account uses that username. Use the account's exact ID or ask support.",
      "USERNAME_AMBIGUOUS",
    );
  }
  return matches[0] ?? null;
}

export async function searchPersistentFriendAccounts(
  viewerUserId: string,
  query: string,
  limit = 20,
  offset = 0,
): Promise<PersistentAppAccountRow[]> {
  assertValidAppUserId(viewerUserId, "viewer");
  const client = getSupabaseAdminClient();
  const { data, error } = await client.rpc("gl_search_friend_accounts", {
    p_viewer_user_id: viewerUserId,
    p_query: query,
    p_limit: limit,
    p_offset: offset,
  });

  if (error) throwDatabaseError(error, "User search could not be completed.");
  return (data ?? []) as PersistentAppAccountRow[];
}

export async function getPersistentAppAccountsByIds(
  userIds: string[],
): Promise<PersistentAppAccountRow[]> {
  const ids = Array.from(new Set(userIds.filter((id) => UUID_PATTERN.test(id))));
  if (ids.length === 0) return [];
  const client = getSupabaseAdminClient();
  const { data, error } = await client
    .from("girlloop_app_accounts")
    .select("app_user_id,email,username,password_hash,is_guest,profile_data,created_at,updated_at")
    .in("app_user_id", ids);

  if (error) throwDatabaseError(error, "Friend account profiles could not be loaded.");
  return (data ?? []) as PersistentAppAccountRow[];
}

export async function listPersistentAppAccountsForAdmin(): Promise<PersistentAppAccountRow[]> {
  const client = getSupabaseAdminClient();
  const { data, error } = await client
    .from("girlloop_app_accounts")
    .select("app_user_id,email,username,password_hash,is_guest,profile_data,created_at,updated_at")
    .order("created_at", { ascending: false })
    .limit(500);

  if (error) throwDatabaseError(error, "Administrator account records could not be loaded.");
  return (data ?? []) as PersistentAppAccountRow[];
}

export async function listPersistentFriendshipsForUser(
  userId: string,
): Promise<PersistentFriendshipRow[]> {
  const client = getSupabaseAdminClient();
  const [outgoing, incoming] = await Promise.all([
    client
      .from("girlloop_friendships")
      .select("id,requester_user_id,addressee_user_id,status,created_at,updated_at")
      .eq("requester_user_id", userId),
    client
      .from("girlloop_friendships")
      .select("id,requester_user_id,addressee_user_id,status,created_at,updated_at")
      .eq("addressee_user_id", userId),
  ]);

  if (outgoing.error) throwDatabaseError(outgoing.error, "Friend connections could not be loaded.");
  if (incoming.error) throwDatabaseError(incoming.error, "Friend requests could not be loaded.");

  const rows = [...(outgoing.data ?? []), ...(incoming.data ?? [])] as PersistentFriendshipRow[];
  const unique = new Map(rows.map((row) => [row.id, row]));
  return Array.from(unique.values()).sort(
    (left, right) => Date.parse(right.created_at) - Date.parse(left.created_at),
  );
}

export async function listPersistentBlocksForUser(userId: string): Promise<{
  outgoing: PersistentUserBlockRow[];
  incoming: PersistentUserBlockRow[];
}> {
  const client = getSupabaseAdminClient();
  const [outgoing, incoming] = await Promise.all([
    client
      .from("girlloop_user_blocks")
      .select("blocker_user_id,blocked_user_id,created_at")
      .eq("blocker_user_id", userId),
    client
      .from("girlloop_user_blocks")
      .select("blocker_user_id,blocked_user_id,created_at")
      .eq("blocked_user_id", userId),
  ]);

  if (outgoing.error)
    throwDatabaseError(outgoing.error, "Your blocked accounts could not be loaded.");
  if (incoming.error) throwDatabaseError(incoming.error, "Block status could not be loaded.");

  return {
    outgoing: (outgoing.data ?? []) as PersistentUserBlockRow[],
    incoming: (incoming.data ?? []) as PersistentUserBlockRow[],
  };
}

export async function requestPersistentFriendship(
  requesterUserId: string,
  addresseeUserId: string,
): Promise<PersistentFriendshipRow> {
  assertValidAppUserId(requesterUserId, "requester");
  assertValidAppUserId(addresseeUserId, "recipient");
  if (requesterUserId === addresseeUserId) {
    throw new AppError(400, "You cannot add yourself.", "INVALID_TARGET");
  }
  const client = getSupabaseAdminClient();
  const { data, error } = await client.rpc("gl_friend_request", {
    p_requester_user_id: requesterUserId,
    p_addressee_user_id: addresseeUserId,
  });
  if (error) throwDatabaseError(error, "The friend request could not be saved.");
  return data as PersistentFriendshipRow;
}

export async function respondPersistentFriendship(input: {
  friendshipId: string;
  actorUserId: string;
  action: "accept" | "decline";
}): Promise<PersistentFriendshipRow> {
  assertValidAppUserId(input.actorUserId, "actor");
  if (!UUID_PATTERN.test(input.friendshipId)) {
    throw new AppError(400, "Invalid friendship identifier.", "INVALID_ID");
  }
  const client = getSupabaseAdminClient();
  const { data, error } = await client.rpc("gl_friend_respond", {
    p_friendship_id: input.friendshipId,
    p_actor_user_id: input.actorUserId,
    p_action: input.action,
  });
  if (error) throwDatabaseError(error, "The friend request response could not be saved.");
  return data as PersistentFriendshipRow;
}

export async function cancelPersistentFriendRequest(input: {
  friendshipId: string;
  requesterUserId: string;
}): Promise<PersistentFriendshipRow> {
  assertValidAppUserId(input.requesterUserId, "requester");
  if (!UUID_PATTERN.test(input.friendshipId)) {
    throw new AppError(400, "Invalid friendship identifier.", "INVALID_ID");
  }

  const client = getSupabaseAdminClient();
  const { data, error } = await client
    .from("girlloop_friendships")
    .delete()
    .eq("id", input.friendshipId)
    .eq("requester_user_id", input.requesterUserId)
    .eq("status", "pending")
    .select("id,requester_user_id,addressee_user_id,status,created_at,updated_at")
    .maybeSingle();

  if (error) throwDatabaseError(error, "The outgoing friend request could not be cancelled.");
  if (!data) {
    throw new AppError(
      404,
      "Pending outgoing friend request was not found or was already handled.",
      "REQUEST_NOT_FOUND",
    );
  }
  return data as PersistentFriendshipRow;
}

export async function removePersistentFriendship(
  userId: string,
  friendUserId: string,
): Promise<PersistentFriendshipRow> {
  assertValidAppUserId(userId, "account");
  assertValidAppUserId(friendUserId, "friend");
  if (userId === friendUserId) {
    throw new AppError(400, "You cannot remove yourself as a friend.", "INVALID_TARGET");
  }

  const low = userId < friendUserId ? userId : friendUserId;
  const high = userId < friendUserId ? friendUserId : userId;
  const client = getSupabaseAdminClient();
  const { data, error } = await client
    .from("girlloop_friendships")
    .delete()
    .eq("user_low_id", low)
    .eq("user_high_id", high)
    .eq("status", "accepted")
    .select("id,requester_user_id,addressee_user_id,status,created_at,updated_at")
    .maybeSingle();

  if (error) throwDatabaseError(error, "The friend connection could not be removed.");
  if (!data) {
    throw new AppError(404, "An accepted friend connection was not found.", "NOT_FRIENDS");
  }
  return data as PersistentFriendshipRow;
}

export async function createPersistentUserBlock(
  blockerUserId: string,
  blockedUserId: string,
): Promise<void> {
  assertValidAppUserId(blockerUserId, "blocker");
  assertValidAppUserId(blockedUserId, "block target");
  if (blockerUserId === blockedUserId) {
    throw new AppError(400, "You cannot block yourself.", "INVALID_TARGET");
  }
  const client = getSupabaseAdminClient();
  const { error } = await client.rpc("gl_user_block", {
    p_blocker_user_id: blockerUserId,
    p_blocked_user_id: blockedUserId,
  });
  if (error) throwDatabaseError(error, "This account could not be blocked.");
}

export async function removePersistentUserBlock(
  blockerUserId: string,
  blockedUserId: string,
): Promise<void> {
  assertValidAppUserId(blockerUserId, "blocker");
  assertValidAppUserId(blockedUserId, "block target");
  const client = getSupabaseAdminClient();
  const { error } = await client.rpc("gl_user_unblock", {
    p_blocker_user_id: blockerUserId,
    p_blocked_user_id: blockedUserId,
  });
  if (error) throwDatabaseError(error, "The account could not be unblocked.");
}

async function assertPersistentAcceptedFriendship(
  firstUserId: string,
  secondUserId: string,
): Promise<void> {
  const client = getSupabaseAdminClient();
  const low = firstUserId < secondUserId ? firstUserId : secondUserId;
  const high = firstUserId < secondUserId ? secondUserId : firstUserId;
  const [friendship, firstBlock, secondBlock] = await Promise.all([
    client
      .from("girlloop_friendships")
      .select("id")
      .eq("user_low_id", low)
      .eq("user_high_id", high)
      .eq("status", "accepted")
      .maybeSingle(),
    client
      .from("girlloop_user_blocks")
      .select("blocker_user_id")
      .eq("blocker_user_id", firstUserId)
      .eq("blocked_user_id", secondUserId)
      .maybeSingle(),
    client
      .from("girlloop_user_blocks")
      .select("blocker_user_id")
      .eq("blocker_user_id", secondUserId)
      .eq("blocked_user_id", firstUserId)
      .maybeSingle(),
  ]);

  if (friendship.error) throwDatabaseError(friendship.error, "Friendship could not be verified.");
  const blockLookupError = firstBlock.error ?? secondBlock.error;
  if (blockLookupError) {
    throwDatabaseError(blockLookupError, "Block status could not be verified.");
  }
  if (!friendship.data) {
    throw new AppError(403, "Only accepted friends can message each other.", "FRIENDS_ONLY");
  }
  if (firstBlock.data || secondBlock.data) {
    throw new AppError(403, "Messaging is unavailable with this user.", "USER_BLOCKED");
  }
  const bannedIds = await listPersistentlyBannedAppAccountIds([firstUserId, secondUserId]);
  if (bannedIds.size > 0) {
    throw new AppError(403, "Messaging is unavailable with this account.", "ACCOUNT_BANNED");
  }
}

export async function listPersistentlyBannedAppAccountIds(userIds: string[]): Promise<Set<string>> {
  const ids = Array.from(new Set(userIds.filter((id) => UUID_PATTERN.test(id))));
  if (ids.length === 0) return new Set();
  const client = getSupabaseAdminClient();
  const { data, error } = await client
    .from("girlloop_account_moderation")
    .select("app_user_id")
    .eq("is_banned", true)
    .in("app_user_id", ids);

  if (error) throwDatabaseError(error, "Account moderation status could not be checked.");
  return new Set((data ?? []).map((row) => String(row.app_user_id)));
}

export async function listPersistentDirectMessages(
  viewerUserId: string,
  friendUserId: string,
): Promise<DirectMessage[]> {
  assertValidAppUserId(viewerUserId, "viewer");
  assertValidAppUserId(friendUserId, "message recipient");
  if (viewerUserId === friendUserId) {
    throw new AppError(400, "You cannot open a chat with yourself.", "INVALID_TARGET");
  }
  await assertPersistentAcceptedFriendship(viewerUserId, friendUserId);
  const client = getSupabaseAdminClient();
  const { data, error } = await client
    .from("girlloop_direct_messages")
    .select("id,sender_user_id,recipient_user_id,body,created_at,read_at")
    .or(
      `and(sender_user_id.eq.${viewerUserId},recipient_user_id.eq.${friendUserId}),and(sender_user_id.eq.${friendUserId},recipient_user_id.eq.${viewerUserId})`,
    )
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) throwDatabaseError(error, "Direct messages could not be loaded.");
  return ((data ?? []) as PersistentDirectMessageRow[]).reverse().map((row) => ({
    id: row.id,
    senderId: row.sender_user_id,
    recipientId: row.recipient_user_id,
    body: row.body,
    createdAt: row.created_at,
    ...(row.read_at ? { readAt: row.read_at } : {}),
  }));
}

export async function markPersistentDirectMessagesRead(
  viewerUserId: string,
  friendUserId: string,
): Promise<void> {
  assertValidAppUserId(viewerUserId, "viewer");
  assertValidAppUserId(friendUserId, "message sender");
  if (viewerUserId === friendUserId) {
    throw new AppError(400, "Invalid conversation.", "INVALID_TARGET");
  }
  await assertPersistentAcceptedFriendship(viewerUserId, friendUserId);
  const { error } = await getSupabaseAdminClient().rpc("gl_direct_message_mark_read", {
    p_viewer_user_id: viewerUserId,
    p_friend_user_id: friendUserId,
  });
  if (error) throwDatabaseError(error, "Message read status could not be saved.");
}

export async function sendPersistentDirectMessage(input: {
  senderUserId: string;
  recipientUserId: string;
  body: string;
}): Promise<DirectMessage> {
  assertValidAppUserId(input.senderUserId, "sender");
  assertValidAppUserId(input.recipientUserId, "recipient");
  if (input.senderUserId === input.recipientUserId) {
    throw new AppError(400, "You cannot message yourself.", "INVALID_TARGET");
  }
  const client = getSupabaseAdminClient();
  const { data, error } = await client.rpc("gl_direct_message_send", {
    p_sender_user_id: input.senderUserId,
    p_recipient_user_id: input.recipientUserId,
    p_body: input.body,
  });

  if (error) throwDatabaseError(error, "The direct message could not be sent.");
  const row = data as PersistentDirectMessageRow;
  return {
    id: row.id,
    senderId: row.sender_user_id,
    recipientId: row.recipient_user_id,
    body: row.body,
    createdAt: row.created_at,
  };
}

type DbPersistentGroup = {
  id: string;
  slug: string | null;
  name: string;
  description: string;
  category: string;
  cover_image_url: string | null;
  rules: string[];
  is_official: boolean;
  visibility: GroupVisibility;
  age_space: AgeGroup;
  entry_fee_inr: number | string;
  creation_fee_inr: number | string;
  owner_user_id: string | null;
  status: GroupStatus;
  is_enabled: boolean;
  created_at: string;
  updated_at: string;
};

type DbPersistentGroupMember = {
  id: string;
  group_id: string;
  user_id: string;
  age_space: AgeGroup;
  role: "owner" | "member";
  status: "active" | "pending" | "declined" | "removed" | "left";
  joined_at: string;
  updated_at: string;
};

type DbPersistentGroupMessage = {
  id: string;
  group_id: string;
  sender_user_id: string;
  age_space: AgeGroup;
  body: string;
  deleted_by_user_id: string | null;
  deleted_at: string | null;
  created_at: string;
};

type DbPersistentUserReport = {
  id: string;
  reporter_user_id: string | null;
  reporter_username: string;
  reported_user_id: string | null;
  reported_username: string;
  source: CallReport["source"];
  call_id: string | null;
  call_type: CallReport["callType"];
  reason: string;
  details: string;
  status: CallReportStatus;
  admin_notes: string;
  reviewed_by_user_id: string | null;
  created_at: string;
  reviewed_at: string | null;
};

function mapPersistentUserReport(row: DbPersistentUserReport): CallReport {
  return {
    id: row.id,
    source: row.source,
    reporterId: row.reporter_user_id ?? "",
    reporterUsername: row.reporter_username,
    reportedUserId: row.reported_user_id ?? "",
    reportedUsername: row.reported_username,
    callId: row.call_id,
    callType: row.call_type,
    reason: row.reason,
    details: row.details,
    status: row.status,
    adminNotes: row.admin_notes,
    createdAt: row.created_at,
    reviewedAt: row.reviewed_at,
  };
}

export async function createPersistentUserReport(
  reporter: UserProfile,
  input: {
    source: CallReport["source"];
    reportedUserId: string;
    callId?: string | null;
    callType?: CallReport["callType"];
    reason: string;
    details?: string;
  },
): Promise<CallReport> {
  assertValidAppUserId(reporter.id, "reporter");
  assertValidAppUserId(input.reportedUserId, "reported");
  if (!["friend_call", "random_video", "profile"].includes(input.source)) {
    throw new AppError(400, "Invalid report source.", "INVALID_SOURCE");
  }
  if (typeof input.reason !== "string") {
    throw new AppError(400, "Please provide a short report reason.", "INVALID_REASON");
  }
  const reason = input.reason.trim();
  if (!reason || reason.length > 120) {
    throw new AppError(400, "Please provide a short report reason.", "INVALID_REASON");
  }
  if (input.details !== undefined && typeof input.details !== "string") {
    throw new AppError(400, "Report details must be text.", "INVALID_DETAILS");
  }
  const details = (input.details ?? "").trim();
  if (details.length > 1000) {
    throw new AppError(400, "Report details must be 1000 characters or fewer.", "INVALID_DETAILS");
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

  const client = getSupabaseAdminClient();
  const { data, error } = await client.rpc("gl_user_report_create", {
    p_reporter_user_id: reporter.id,
    p_reported_user_id: input.reportedUserId,
    p_source: input.source,
    p_call_id: input.callId ?? null,
    p_call_type: input.callType ?? null,
    p_reason: reason,
    p_details: details,
  });
  if (error) throwDatabaseError(error, "The safety report could not be submitted.");
  return mapPersistentUserReport(data as DbPersistentUserReport);
}

export async function listPersistentUserReports(): Promise<CallReport[]> {
  const client = getSupabaseAdminClient();
  const { data, error } = await client
    .from("girlloop_user_reports")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throwDatabaseError(error, "Safety reports could not be loaded.");
  return ((data ?? []) as DbPersistentUserReport[]).map(mapPersistentUserReport);
}

export async function reviewPersistentUserReport(input: {
  admin: UserProfile;
  reportId: string;
  status: CallReportStatus;
  adminNotes?: string;
  restrictCalls?: boolean;
  restrictRandomVideo?: boolean;
  banUser?: boolean;
}): Promise<CallReport> {
  if (!["admin", "super_admin", "moderator"].includes(input.admin.role)) {
    throw new AppError(403, "Moderator access is required.", "FORBIDDEN");
  }
  if (!UUID_PATTERN.test(input.reportId)) {
    throw new AppError(400, "Invalid report identifier.", "INVALID_ID");
  }
  if (!["open", "reviewed", "dismissed", "action_taken"].includes(input.status)) {
    throw new AppError(400, "Invalid report status.", "INVALID_STATUS");
  }
  if (input.adminNotes !== undefined && typeof input.adminNotes !== "string") {
    throw new AppError(400, "Moderator notes must be text.", "INVALID_ADMIN_NOTES");
  }
  const client = getSupabaseAdminClient();
  const { data, error } = await client.rpc("gl_user_report_review", {
    p_report_id: input.reportId,
    p_actor_user_id: input.admin.id,
    p_status: input.status,
    p_admin_notes: (input.adminNotes ?? "").slice(0, 500),
    p_restrict_calls: Boolean(input.restrictCalls),
    p_restrict_random_video: Boolean(input.restrictRandomVideo),
    p_ban_user: Boolean(input.banUser),
  });
  if (error) throwDatabaseError(error, "The safety report review could not be saved.");
  return mapPersistentUserReport(data as DbPersistentUserReport);
}

type DbPersistentGroupReport = {
  id: string;
  group_id: string;
  message_id: string | null;
  reporter_user_id: string;
  reason: string;
  details: string;
  status: CallReportStatus;
  admin_notes: string;
  reviewed_by_user_id: string | null;
  created_at: string;
  reviewed_at: string | null;
};

const GROUP_UUID_PATTERN = UUID_PATTERN;

function assertValidGroupId(groupId: string): void {
  if (!GROUP_UUID_PATTERN.test(groupId)) {
    throw new AppError(400, "Invalid group identifier.", "INVALID_ID");
  }
}

function isPersistentGroupAdmin(user: UserProfile): boolean {
  return user.role === "admin" || user.role === "super_admin";
}

function mapPersistentGroup(
  row: DbPersistentGroup,
  viewer: UserProfile | null,
  memberships: DbPersistentGroupMember[],
  ownerUsername: string | null,
): CommunityGroup {
  const activeMembers = memberships.filter(
    (member) => member.group_id === row.id && member.status === "active",
  );
  const ownMembership = viewer
    ? memberships.find((member) => member.group_id === row.id && member.user_id === viewer.id)
    : undefined;
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    category: row.category,
    coverImageUrl: row.cover_image_url,
    rules: Array.isArray(row.rules) ? row.rules : [],
    isOfficial: row.is_official,
    visibility: row.visibility,
    ageSpace: row.age_space,
    entryFeeInr: Number(row.entry_fee_inr ?? 0),
    creationFeeInr: Number(row.creation_fee_inr ?? 0),
    ownerUserId: row.owner_user_id,
    ownerUsername: row.owner_user_id ? (ownerUsername ?? "Member") : "Random Loop Official",
    status: row.status,
    isEnabled: row.is_enabled,
    memberCount: activeMembers.length,
    myMembershipStatus: ownMembership?.status ?? null,
    myRole: ownMembership?.role ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function profileIsPremium(profile: Record<string, unknown>): boolean {
  return profile["isPremium"] === true || profile["premiumStatus"] === "active";
}

function mapPersistentGroupReport(
  row: DbPersistentGroupReport,
  groupName: string,
  reporterUsername: string,
): GroupReport {
  return {
    id: row.id,
    groupId: row.group_id,
    groupName,
    messageId: row.message_id,
    reporterId: row.reporter_user_id,
    reporterUsername,
    reason: row.reason,
    details: row.details,
    status: row.status,
    adminNotes: row.admin_notes,
    createdAt: row.created_at,
    reviewedAt: row.reviewed_at,
  };
}

export async function listPersistentGroups(
  viewer: UserProfile | null,
  includeAllAgeSpaces = false,
): Promise<CommunityGroup[]> {
  if (!viewer) return [];
  if (includeAllAgeSpaces && !isPersistentGroupAdmin(viewer)) {
    throw new AppError(403, "Administrator access is required.", "FORBIDDEN");
  }

  const client = getSupabaseAdminClient();
  let groupsQuery = client
    .from("girlloop_groups")
    .select(
      "id,slug,name,description,category,cover_image_url,rules,is_official,visibility,age_space,entry_fee_inr,creation_fee_inr,owner_user_id,status,is_enabled,created_at,updated_at",
    )
    .neq("status", "deleted")
    .order("is_official", { ascending: false })
    .order("created_at", { ascending: false });

  if (!includeAllAgeSpaces) {
    groupsQuery = groupsQuery.eq("age_space", viewer.ageGroup);
  }

  const { data: groupRows, error: groupsError } = await groupsQuery;
  if (groupsError) throwDatabaseError(groupsError, "Community groups could not be loaded.");
  const groups = (groupRows ?? []) as DbPersistentGroup[];
  if (groups.length === 0) return [];

  const groupIds = groups.map((group) => group.id);
  const { data: memberRows, error: membersError } = await client
    .from("girlloop_group_members")
    .select("id,group_id,user_id,age_space,role,status,joined_at,updated_at")
    .in("group_id", groupIds);
  if (membersError) throwDatabaseError(membersError, "Group memberships could not be loaded.");
  const memberships = (memberRows ?? []) as DbPersistentGroupMember[];

  const ownerIds = Array.from(
    new Set(groups.map((group) => group.owner_user_id).filter((id): id is string => Boolean(id))),
  );
  const ownerAccounts = await getPersistentAppAccountsByIds(ownerIds);
  const owners = new Map(ownerAccounts.map((account) => [account.app_user_id, account.username]));

  return groups
    .filter((group) => {
      if (includeAllAgeSpaces) return true;
      const own = memberships.find(
        (member) => member.group_id === group.id && member.user_id === viewer.id,
      );
      return (
        (group.visibility === "public" && group.is_enabled && group.status === "active") ||
        group.owner_user_id === viewer.id ||
        Boolean(own && ["active", "pending"].includes(own.status))
      );
    })
    .map((group) =>
      mapPersistentGroup(
        group,
        viewer,
        memberships,
        group.owner_user_id ? (owners.get(group.owner_user_id) ?? null) : null,
      ),
    );
}

export async function getPersistentGroupDetail(
  viewer: UserProfile,
  groupId: string,
): Promise<{
  group: CommunityGroup;
  messages: GroupMessage[];
  members: GroupMemberSummary[];
  pendingRequests: GroupMemberSummary[];
}> {
  assertValidAppUserId(viewer.id, "viewer");
  assertValidGroupId(groupId);
  const client = getSupabaseAdminClient();
  let groupQuery = client
    .from("girlloop_groups")
    .select(
      "id,slug,name,description,category,cover_image_url,rules,is_official,visibility,age_space,entry_fee_inr,creation_fee_inr,owner_user_id,status,is_enabled,created_at,updated_at",
    )
    .eq("id", groupId)
    .neq("status", "deleted");
  if (!isPersistentGroupAdmin(viewer)) {
    groupQuery = groupQuery.eq("age_space", viewer.ageGroup);
  }
  const { data: groupData, error: groupError } = await groupQuery.maybeSingle();

  if (groupError) throwDatabaseError(groupError, "The group could not be loaded.");
  if (!groupData) throw new AppError(404, "Group not found.", "GROUP_NOT_FOUND");
  const group = groupData as DbPersistentGroup;

  const { data: membershipData, error: membershipError } = await client
    .from("girlloop_group_members")
    .select("id,group_id,user_id,age_space,role,status,joined_at,updated_at")
    .eq("group_id", groupId)
    .eq("age_space", group.age_space);
  if (membershipError) throwDatabaseError(membershipError, "Group membership could not be loaded.");
  const memberships = (membershipData ?? []) as DbPersistentGroupMember[];
  const own = memberships.find((member) => member.user_id === viewer.id);
  const isOwner = group.owner_user_id === viewer.id;
  const isAdmin = isPersistentGroupAdmin(viewer);
  if (!isAdmin && !isOwner && own?.status !== "active") {
    throw new AppError(403, "Join this group to view messages and members.", "MEMBERS_ONLY");
  }

  const { data: messageData, error: messageError } = await client
    .from("girlloop_group_messages")
    .select("id,group_id,sender_user_id,age_space,body,deleted_by_user_id,deleted_at,created_at")
    .eq("group_id", groupId)
    .eq("age_space", group.age_space)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(80);
  if (messageError) throwDatabaseError(messageError, "Group messages could not be loaded.");
  const messageRows = ((messageData ?? []) as DbPersistentGroupMessage[]).reverse();

  const participantIds = Array.from(
    new Set([
      ...memberships
        .filter((member) => member.status === "active" || (isOwner && member.status === "pending"))
        .map((member) => member.user_id),
      ...messageRows.map((message) => message.sender_user_id),
      ...(group.owner_user_id ? [group.owner_user_id] : []),
    ]),
  );
  const accounts = await getPersistentAppAccountsByIds(participantIds);
  const accountById = new Map(accounts.map((account) => [account.app_user_id, account]));
  const members: GroupMemberSummary[] = [];
  const pendingRequests: GroupMemberSummary[] = [];

  for (const member of memberships) {
    if (member.status !== "active" && !((isOwner || isAdmin) && member.status === "pending"))
      continue;
    const account = accountById.get(member.user_id);
    if (!account) continue;
    const summary: GroupMemberSummary = {
      userId: member.user_id,
      username: account.username,
      avatarUrl:
        typeof account.profile_data["avatarUrl"] === "string"
          ? account.profile_data["avatarUrl"]
          : null,
      isPremium: profileIsPremium(account.profile_data),
      role: member.role,
      status: member.status === "pending" ? "pending" : "active",
      joinedAt: member.joined_at,
    };
    if (member.status === "active") members.push(summary);
    else pendingRequests.push(summary);
  }

  const messages: GroupMessage[] = messageRows.map((message) => {
    const account = accountById.get(message.sender_user_id);
    return {
      id: message.id,
      groupId: message.group_id,
      senderId: message.sender_user_id,
      senderUsername: account?.username ?? "Member",
      senderIsPremium: account ? profileIsPremium(account.profile_data) : false,
      ageSpace: message.age_space,
      body: message.body,
      createdAt: message.created_at,
    };
  });

  const owner = group.owner_user_id ? accountById.get(group.owner_user_id) : undefined;
  return {
    group: mapPersistentGroup(group, viewer, memberships, owner?.username ?? null),
    messages,
    members,
    pendingRequests,
  };
}

export async function createPersistentGroup(input: {
  user: UserProfile;
  name: string;
  description: string;
  category: string;
  visibility: GroupVisibility;
  coverImageUrl: string | null;
  rules: string[];
}): Promise<{ group: CommunityGroup; walletBalanceInr: number }> {
  assertValidAppUserId(input.user.id, "owner");
  const name = input.name.trim().replace(/\s+/g, " ");
  const description = input.description.trim();
  const category = input.category.trim().slice(0, 48) || "Community";
  if (name.length < 3 || name.length > 48) {
    throw new AppError(400, "Group name must be 3–48 characters.", "INVALID_GROUP_NAME");
  }
  if (description.length < 10 || description.length > 280) {
    throw new AppError(400, "Description must be 10–280 characters.", "INVALID_DESCRIPTION");
  }
  if (input.visibility !== "public" && input.visibility !== "private") {
    throw new AppError(400, "Group visibility is invalid.", "INVALID_VISIBILITY");
  }
  if (
    input.coverImageUrl &&
    (!input.coverImageUrl.startsWith("https://") || input.coverImageUrl.length > 2048)
  ) {
    throw new AppError(400, "Group cover image URL must use HTTPS.", "INVALID_IMAGE_URL");
  }
  const rules = input.rules
    .map((rule) => rule.trim())
    .filter(Boolean)
    .slice(0, 6);
  const client = getSupabaseAdminClient();
  const { data, error } = await client.rpc("gl_group_create", {
    p_owner_user_id: input.user.id,
    p_name: name,
    p_description: description,
    p_category: category,
    p_visibility: input.visibility,
    p_cover_image_url: input.coverImageUrl,
    p_rules: rules,
  });
  if (error) throwDatabaseError(error, "The group could not be created.");
  const created = data as DbPersistentGroup;
  const group: CommunityGroup = {
    id: created.id,
    slug: created.slug,
    name: created.name,
    description: created.description,
    category: created.category,
    coverImageUrl: created.cover_image_url,
    rules: created.rules ?? [],
    isOfficial: created.is_official,
    visibility: created.visibility,
    ageSpace: created.age_space,
    entryFeeInr: Number(created.entry_fee_inr ?? 0),
    creationFeeInr: Number(created.creation_fee_inr ?? 0),
    ownerUserId: created.owner_user_id,
    ownerUsername: input.user.username,
    status: created.status,
    isEnabled: created.is_enabled,
    memberCount: 1,
    myMembershipStatus: "active",
    myRole: "owner",
    createdAt: created.created_at,
    updatedAt: created.updated_at,
  };
  return { group, walletBalanceInr: input.user.walletBalanceInr };
}

export async function joinPersistentGroup(
  user: UserProfile,
  groupId: string,
): Promise<{ group: CommunityGroup; status: "active" | "pending"; walletBalanceInr: number }> {
  assertValidAppUserId(user.id, "member");
  assertValidGroupId(groupId);
  const client = getSupabaseAdminClient();
  const { data, error } = await client.rpc("gl_group_join", {
    p_user_id: user.id,
    p_group_id: groupId,
  });
  if (error) throwDatabaseError(error, "The group join request could not be saved.");
  const result = data as { status: "active" | "pending" };
  const groups = await listPersistentGroups(user);
  const group = groups.find((item) => item.id === groupId);
  if (!group) throw new AppError(404, "Group not found.", "GROUP_NOT_FOUND");
  const wallet = user.email ? await getWalletOverviewData(user.email) : null;
  return {
    group,
    status: result.status,
    walletBalanceInr: wallet?.balanceInr ?? user.walletBalanceInr,
  };
}

export async function leavePersistentGroup(user: UserProfile, groupId: string): Promise<void> {
  assertValidAppUserId(user.id, "member");
  assertValidGroupId(groupId);
  const client = getSupabaseAdminClient();
  const { error } = await client.rpc("gl_group_leave", {
    p_user_id: user.id,
    p_group_id: groupId,
  });
  if (error) throwDatabaseError(error, "You could not leave this group.");
}

export async function sendPersistentGroupMessage(
  user: UserProfile,
  groupId: string,
  body: string,
): Promise<GroupMessage> {
  assertValidAppUserId(user.id, "sender");
  assertValidGroupId(groupId);
  const clean = body.trim();
  if (!clean || clean.length > 1200) {
    throw new AppError(400, "Message must be 1–1200 characters.", "INVALID_MESSAGE");
  }
  const client = getSupabaseAdminClient();
  const { data, error } = await client.rpc("gl_group_send_message", {
    p_sender_user_id: user.id,
    p_group_id: groupId,
    p_body: clean,
  });
  if (error) throwDatabaseError(error, "The group message could not be saved.");
  const row = data as DbPersistentGroupMessage;
  return {
    id: row.id,
    groupId: row.group_id,
    senderId: row.sender_user_id,
    senderUsername: user.username,
    senderIsPremium: user.isPremium,
    ageSpace: row.age_space,
    body: row.body,
    createdAt: row.created_at,
  };
}

export async function reportPersistentGroup(
  user: UserProfile,
  groupId: string,
  input: { messageId?: string | null; reason: string; details?: string },
): Promise<GroupReport> {
  assertValidAppUserId(user.id, "reporter");
  assertValidGroupId(groupId);
  const reason = input.reason.trim();
  if (reason.length < 3 || reason.length > 140) {
    throw new AppError(400, "Please enter a brief report reason.", "INVALID_REASON");
  }
  const messageId = input.messageId ?? null;
  if (messageId) assertValidGroupId(messageId);
  const client = getSupabaseAdminClient();
  const { data, error } = await client.rpc("gl_group_report", {
    p_reporter_user_id: user.id,
    p_group_id: groupId,
    p_message_id: messageId,
    p_reason: reason,
    p_details: (input.details ?? "").trim().slice(0, 800),
  });
  if (error) throwDatabaseError(error, "The group report could not be submitted.");
  const report = data as DbPersistentGroupReport;
  const [{ data: groupData, error: groupError }] = await Promise.all([
    client.from("girlloop_groups").select("name").eq("id", groupId).single(),
  ]);
  if (groupError) throwDatabaseError(groupError, "The reported group could not be loaded.");
  return mapPersistentGroupReport(report, String(groupData.name), user.username);
}

export async function moderatePersistentGroup(input: {
  actor: UserProfile;
  groupId: string;
  action: "approve_member" | "decline_member" | "remove_member" | "delete_message";
  targetUserId?: string;
  messageId?: string;
}): Promise<void> {
  assertValidAppUserId(input.actor.id, "moderator");
  assertValidGroupId(input.groupId);
  if (input.targetUserId) assertValidAppUserId(input.targetUserId, "target member");
  if (input.messageId) assertValidGroupId(input.messageId);
  const client = getSupabaseAdminClient();
  const { error } = await client.rpc("gl_group_moderate", {
    p_actor_user_id: input.actor.id,
    p_group_id: input.groupId,
    p_action: input.action,
    p_target_user_id: input.targetUserId ?? null,
    p_message_id: input.messageId ?? null,
  });
  if (error) throwDatabaseError(error, "The group moderation action could not be saved.");
}

export async function adminUpdatePersistentGroup(input: {
  admin: UserProfile;
  groupId: string;
  entryFeeInr?: number;
  isEnabled?: boolean;
  status?: GroupStatus;
}): Promise<CommunityGroup> {
  if (!isPersistentGroupAdmin(input.admin)) {
    throw new AppError(403, "Administrator access is required.", "FORBIDDEN");
  }
  assertValidGroupId(input.groupId);
  if (
    input.entryFeeInr !== undefined &&
    (!Number.isSafeInteger(input.entryFeeInr) || input.entryFeeInr < 0 || input.entryFeeInr > 50000)
  ) {
    throw new AppError(
      400,
      "Group entry fee must be a whole INR amount between ₹0 and ₹50,000.",
      "INVALID_GROUP_ENTRY_FEE",
    );
  }
  const client = getSupabaseAdminClient();
  const { error } = await client.rpc("gl_group_admin_update", {
    p_actor_user_id: input.admin.id,
    p_group_id: input.groupId,
    p_entry_fee_inr: input.entryFeeInr ?? null,
    p_is_enabled: input.isEnabled ?? null,
    p_status: input.status ?? null,
  });
  if (error) throwDatabaseError(error, "The group settings could not be saved.");
  const { data: groupData, error: groupError } = await client
    .from("girlloop_groups")
    .select(
      "id,slug,name,description,category,cover_image_url,rules,is_official,visibility,age_space,entry_fee_inr,creation_fee_inr,owner_user_id,status,is_enabled,created_at,updated_at",
    )
    .eq("id", input.groupId)
    .maybeSingle();
  if (groupError) throwDatabaseError(groupError, "The updated group could not be loaded.");
  if (!groupData) throw new AppError(404, "Group not found.", "GROUP_NOT_FOUND");
  const updatedRow = groupData as DbPersistentGroup;
  const [{ data: memberData, error: memberError }, ownerAccounts] = await Promise.all([
    client
      .from("girlloop_group_members")
      .select("id,group_id,user_id,age_space,role,status,joined_at,updated_at")
      .eq("group_id", input.groupId),
    updatedRow.owner_user_id
      ? getPersistentAppAccountsByIds([updatedRow.owner_user_id])
      : Promise.resolve([] as PersistentAppAccountRow[]),
  ]);
  if (memberError) throwDatabaseError(memberError, "Updated group membership could not be loaded.");
  return mapPersistentGroup(
    updatedRow,
    input.admin,
    (memberData ?? []) as DbPersistentGroupMember[],
    ownerAccounts[0]?.username ?? null,
  );
}

export async function listPersistentGroupReports(): Promise<GroupReport[]> {
  const client = getSupabaseAdminClient();
  const { data, error } = await client
    .from("girlloop_group_reports")
    .select(
      "id,group_id,message_id,reporter_user_id,reason,details,status,admin_notes,reviewed_by_user_id,created_at,reviewed_at",
    )
    .order("created_at", { ascending: false })
    .limit(300);
  if (error) throwDatabaseError(error, "Group reports could not be loaded.");
  const rows = (data ?? []) as DbPersistentGroupReport[];
  if (rows.length === 0) return [];
  const groupIds = Array.from(new Set(rows.map((row) => row.group_id)));
  const reporterIds = Array.from(new Set(rows.map((row) => row.reporter_user_id)));
  const [{ data: groupRows, error: groupError }, reporterAccounts] = await Promise.all([
    client.from("girlloop_groups").select("id,name").in("id", groupIds),
    getPersistentAppAccountsByIds(reporterIds),
  ]);
  if (groupError) throwDatabaseError(groupError, "Reported groups could not be loaded.");
  const groupNames = new Map((groupRows ?? []).map((row) => [String(row.id), String(row.name)]));
  const usernames = new Map(
    reporterAccounts.map((account) => [account.app_user_id, account.username]),
  );
  return rows.map((row) =>
    mapPersistentGroupReport(
      row,
      groupNames.get(row.group_id) ?? "Group",
      usernames.get(row.reporter_user_id) ?? "Member",
    ),
  );
}

export async function reviewPersistentGroupReport(input: {
  admin: UserProfile;
  reportId: string;
  status: CallReportStatus;
  adminNotes?: string;
  suspendGroup?: boolean;
}): Promise<GroupReport> {
  if (!isPersistentGroupAdmin(input.admin)) {
    throw new AppError(403, "Administrator access is required.", "FORBIDDEN");
  }
  assertValidGroupId(input.reportId);
  const client = getSupabaseAdminClient();
  const { error } = await client.rpc("gl_group_review_report", {
    p_actor_user_id: input.admin.id,
    p_report_id: input.reportId,
    p_status: input.status,
    p_admin_notes: input.adminNotes ?? "",
    p_suspend_group: Boolean(input.suspendGroup),
  });
  if (error) throwDatabaseError(error, "The group report review could not be saved.");
  const report = (await listPersistentGroupReports()).find((item) => item.id === input.reportId);
  if (!report) throw new AppError(404, "Group report not found.", "NOT_FOUND");
  return report;
}

type DbPremiumUtrRequest = {
  id: string;
  app_user_id: string;
  user_email: string;
  username: string;
  utr_number: string;
  amount_inr: number | string;
  kind: "subscription" | "renewal";
  payment_app: string;
  status: "pending" | "approved" | "rejected";
  admin_notes: string;
  reviewed_by_email: string | null;
  reviewed_at: string | null;
  created_at: string;
};

function mapPremiumUtrRequest(row: DbPremiumUtrRequest): PremiumPaymentRequest {
  return {
    id: row.id,
    userId: row.app_user_id,
    username: row.username,
    email: row.user_email,
    utrNumber: row.utr_number,
    amountInr: Number(row.amount_inr),
    kind: row.kind,
    paymentApp: row.payment_app,
    status: row.status,
    adminNotes: row.admin_notes ?? "",
    createdAt: row.created_at,
    reviewedAt: row.reviewed_at,
  };
}

export async function listPersistentPremiumPaymentRequests(): Promise<PremiumPaymentRequest[]> {
  const client = getSupabaseAdminClient();
  const { data, error } = await client
    .from("girlloop_premium_utr_requests")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throwDatabaseError(error, "Premium payment requests could not be loaded.");
  return ((data ?? []) as DbPremiumUtrRequest[]).map(mapPremiumUtrRequest);
}

export async function submitPersistentPremiumPaymentRequest(input: {
  userId: string;
  utrNumber: string;
  amountInr: number;
  kind: "subscription" | "renewal";
  paymentApp?: string;
}): Promise<{ request: PremiumPaymentRequest; user: UserProfile }> {
  const client = getSupabaseAdminClient();
  const utrNumber = input.utrNumber.trim().toUpperCase().replace(/\s+/g, "");
  if (!/^[A-Z0-9]{10,24}$/.test(utrNumber)) {
    throw new AppError(400, "Please enter a valid UTR / transaction reference.", "INVALID_UTR");
  }

  const [pendingResult, walletDuplicate, premiumDuplicate] = await Promise.all([
    client
      .from("girlloop_premium_utr_requests")
      .select("id")
      .eq("app_user_id", input.userId)
      .eq("status", "pending")
      .limit(1),
    client
      .from("girlloop_wallet_credit_requests")
      .select("id")
      .ilike("reason", `UPI UTR: ${utrNumber} |%`)
      .in("status", ["pending", "approved"])
      .limit(1),
    client
      .from("girlloop_premium_utr_requests")
      .select("id")
      .eq("utr_number", utrNumber)
      .in("status", ["pending", "approved"])
      .limit(1),
  ]);
  if (pendingResult.error) {
    throwDatabaseError(pendingResult.error, "Existing Premium requests could not be checked.");
  }
  if (walletDuplicate.error || premiumDuplicate.error) {
    throwDatabaseError(
      walletDuplicate.error ?? premiumDuplicate.error!,
      "Existing payment references could not be checked.",
    );
  }
  if ((pendingResult.data?.length ?? 0) > 0) {
    throw new AppError(
      409,
      "You already have a Premium payment request waiting for review.",
      "PAYMENT_REQUEST_PENDING",
    );
  }
  if ((walletDuplicate.data?.length ?? 0) > 0 || (premiumDuplicate.data?.length ?? 0) > 0) {
    throw new AppError(
      409,
      "This UTR / transaction reference has already been submitted.",
      "DUPLICATE_UTR",
    );
  }

  const { data, error } = await client.rpc("gl_premium_submit_utr", {
    p_user_id: input.userId,
    p_utr: utrNumber,
    p_amount_inr: input.amountInr,
    p_kind: input.kind,
    p_payment_app: input.paymentApp ?? "UPI",
  });
  if (error) throwDatabaseError(error, "The premium payment request could not be saved.");
  const result = data as { request: DbPremiumUtrRequest; user: UserProfile };
  return { request: mapPremiumUtrRequest(result.request), user: result.user };
}

export async function reviewPersistentPremiumPaymentRequest(input: {
  requestId: string;
  status: "approved" | "rejected";
  adminNotes?: string;
  extendDays: number;
  adminEmail: string;
  paymentVerified: boolean;
}): Promise<{ request: PremiumPaymentRequest; targetUser: UserProfile | null }> {
  const client = getSupabaseAdminClient();
  const { data, error } = await client.rpc("gl_premium_review_utr_verified", {
    p_request_id: input.requestId,
    p_status: input.status,
    p_admin_notes: input.adminNotes ?? "",
    p_extend_days: input.extendDays,
    p_admin_email: normalizeEmail(input.adminEmail),
    p_payment_verified: input.paymentVerified,
  });
  if (error) throwDatabaseError(error, "The premium payment request could not be reviewed.");
  const result = data as { request: DbPremiumUtrRequest; targetUser: UserProfile | null };
  return { request: mapPremiumUtrRequest(result.request), targetUser: result.targetUser };
}

function throwPersistentRandomChatError(
  error: { code?: string; message?: string },
  fallback: string,
): never {
  if (error.code === "42501") {
    throw new AppError(
      403,
      error.message || "This Random Chat action is not permitted.",
      "RANDOM_CHAT_FORBIDDEN",
    );
  }
  if (error.code === "22023") {
    throw new AppError(
      400,
      error.message || "Please check the Random Chat request.",
      "INVALID_RANDOM_CHAT_INPUT",
    );
  }
  if (error.code === "P0001") {
    throw new AppError(
      429,
      error.message || "The free skip allowance has been reached.",
      "FREE_SKIP_LIMIT_REACHED",
    );
  }
  if (error.code === "P0002") {
    throw new AppError(
      404,
      error.message || "Random Chat session not found.",
      "RANDOM_CHAT_SESSION_NOT_FOUND",
    );
  }
  if (error.code === "23505" || error.code === "55000") {
    throw new AppError(
      409,
      error.message || "The Random Chat state has changed.",
      "RANDOM_CHAT_CONFLICT",
    );
  }
  throwDatabaseError(error, fallback);
}

function mapPersistentRandomChatMessage(value: unknown): RandomChatMessage {
  if (!value || typeof value !== "object") {
    throw new AppError(
      503,
      "The saved Random Chat message is invalid.",
      "INVALID_RANDOM_CHAT_MESSAGE",
    );
  }
  const row = value as Record<string, unknown>;
  if (
    typeof row["id"] !== "string" ||
    typeof row["sessionId"] !== "string" ||
    typeof row["senderId"] !== "string" ||
    typeof row["body"] !== "string" ||
    typeof row["createdAt"] !== "string"
  ) {
    throw new AppError(
      503,
      "The saved Random Chat message is incomplete.",
      "INVALID_RANDOM_CHAT_MESSAGE",
    );
  }
  return {
    id: row["id"],
    sessionId: row["sessionId"],
    senderId: row["senderId"],
    body: row["body"],
    createdAt: row["createdAt"],
  };
}

function mapPersistentRandomChatSession(value: unknown): RandomChatSession | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "object") {
    throw new AppError(
      503,
      "The saved Random Chat session is invalid.",
      "INVALID_RANDOM_CHAT_SESSION",
    );
  }
  const row = value as Record<string, unknown>;
  if (
    typeof row["id"] !== "string" ||
    typeof row["userAId"] !== "string" ||
    typeof row["userBId"] !== "string" ||
    (row["status"] !== "connected" && row["status"] !== "ended") ||
    typeof row["startedAt"] !== "string"
  ) {
    throw new AppError(
      503,
      "The saved Random Chat session is incomplete.",
      "INVALID_RANDOM_CHAT_SESSION",
    );
  }
  const messages = Array.isArray(row["messages"])
    ? row["messages"].map(mapPersistentRandomChatMessage)
    : [];
  return {
    id: row["id"],
    userAId: row["userAId"],
    userBId: row["userBId"],
    status: row["status"],
    startedAt: row["startedAt"],
    endedAt: typeof row["endedAt"] === "string" ? row["endedAt"] : null,
    endReason: typeof row["endReason"] === "string" ? row["endReason"] : null,
    messages,
  };
}

function assertRandomChatId(value: string, label: string): void {
  if (!UUID_PATTERN.test(value)) {
    throw new AppError(400, `Invalid Random Chat ${label} identifier.`, "INVALID_ID");
  }
}

export async function joinPersistentRandomChat(
  input: {
    userId: string;
    preferredGender?: string;
    preferredAgeRange?: string;
  },
  client: SupabaseClient = getSupabaseAdminClient(),
): Promise<{ status: "searching" | "matched"; session: RandomChatSession | null }> {
  assertRandomChatId(input.userId, "account");
  const { data, error } = await client.rpc("gl_random_chat_join", {
    p_app_user_id: input.userId,
    p_preferred_gender: input.preferredGender ?? "any",
    p_preferred_age_range: input.preferredAgeRange ?? "any",
  });
  if (error) throwPersistentRandomChatError(error, "The Random Chat queue could not be joined.");
  if (!data || typeof data !== "object") {
    throw new AppError(
      503,
      "The saved Random Chat queue result is invalid.",
      "INVALID_RANDOM_CHAT_RESULT",
    );
  }
  const result = data as Record<string, unknown>;
  return {
    status: result["status"] === "matched" ? "matched" : "searching",
    session: mapPersistentRandomChatSession(result["session"]),
  };
}

export async function getPersistentActiveRandomChat(
  userId: string,
  client: SupabaseClient = getSupabaseAdminClient(),
): Promise<RandomChatSession | null> {
  assertRandomChatId(userId, "account");
  const { data, error } = await client.rpc("gl_random_chat_active", {
    p_app_user_id: userId,
  });
  if (error)
    throwPersistentRandomChatError(error, "The active Random Chat session could not be loaded.");
  return mapPersistentRandomChatSession(data);
}

export async function heartbeatPersistentRandomChat(
  userId: string,
  client: SupabaseClient = getSupabaseAdminClient(),
): Promise<{
  waiting: boolean;
  queueCount: number;
  session: RandomChatSession | null;
}> {
  assertRandomChatId(userId, "account");
  const { data, error } = await client.rpc("gl_random_chat_heartbeat", {
    p_app_user_id: userId,
  });
  if (error) throwPersistentRandomChatError(error, "The Random Chat heartbeat failed.");
  const result = (data ?? {}) as Record<string, unknown>;
  return {
    waiting: result["waiting"] === true,
    queueCount: typeof result["queueCount"] === "number" ? result["queueCount"] : 0,
    session: mapPersistentRandomChatSession(result["session"]),
  };
}

export async function leavePersistentRandomChatQueue(
  userId: string,
  client: SupabaseClient = getSupabaseAdminClient(),
): Promise<void> {
  assertRandomChatId(userId, "account");
  const { error } = await client.rpc("gl_random_chat_leave", {
    p_app_user_id: userId,
  });
  if (error) throwPersistentRandomChatError(error, "The Random Chat queue could not be left.");
}

export async function nextPersistentRandomChat(
  userId: string,
  sessionId?: string,
  preferences?: { preferredGender?: string; preferredAgeRange?: string },
  client: SupabaseClient = getSupabaseAdminClient(),
): Promise<
  RandomChatSkipResult & { status: "searching" | "matched"; session: RandomChatSession | null }
> {
  assertRandomChatId(userId, "account");
  if (sessionId) assertRandomChatId(sessionId, "session");
  const { data, error } = await client.rpc("gl_random_chat_next", {
    p_app_user_id: userId,
    p_session_id: sessionId ?? null,
    p_preferred_gender: preferences?.preferredGender ?? "any",
    p_preferred_age_range: preferences?.preferredAgeRange ?? "any",
  });
  if (error)
    throwPersistentRandomChatError(error, "The next Random Chat partner could not be found.");
  const result = (data ?? {}) as Record<string, unknown>;
  return {
    status: result["status"] === "matched" ? "matched" : "searching",
    session: mapPersistentRandomChatSession(result["session"]),
    chatSkipCount: typeof result["chatSkipCount"] === "number" ? result["chatSkipCount"] : 0,
    showPremiumPromo: result["showPremiumPromo"] === true,
    skipMessage: typeof result["skipMessage"] === "string" ? result["skipMessage"] : null,
    skipDurationMs: typeof result["skipDurationMs"] === "number" ? result["skipDurationMs"] : 3200,
  };
}

export async function sendPersistentRandomChatMessage(
  userId: string,
  sessionId: string,
  body: string,
  client: SupabaseClient = getSupabaseAdminClient(),
): Promise<RandomChatMessage> {
  assertRandomChatId(userId, "account");
  assertRandomChatId(sessionId, "session");
  const { data, error } = await client.rpc("gl_random_chat_send_message", {
    p_app_user_id: userId,
    p_session_id: sessionId,
    p_body: body,
  });
  if (error) throwPersistentRandomChatError(error, "The Random Chat message could not be saved.");
  return mapPersistentRandomChatMessage(data);
}

export async function endPersistentRandomChatSession(
  userId: string,
  sessionId: string,
  reason = "ended",
  client: SupabaseClient = getSupabaseAdminClient(),
): Promise<void> {
  assertRandomChatId(userId, "account");
  assertRandomChatId(sessionId, "session");
  const allowed = new Set([
    "ended",
    "disconnected",
    "skipped",
    "user_blocked",
    "abandoned",
    "access_revoked",
    "peer_unavailable",
  ]);
  const { error } = await client.rpc("gl_random_chat_end", {
    p_app_user_id: userId,
    p_session_id: sessionId,
    p_reason: allowed.has(reason) ? reason : "ended",
  });
  if (error) throwPersistentRandomChatError(error, "The Random Chat session could not be ended.");
}

export async function getPersistentRandomChatEventCursor(
  userId: string,
  client: SupabaseClient = getSupabaseAdminClient(),
): Promise<number> {
  assertRandomChatId(userId, "account");
  const { data, error } = await client
    .from("girlloop_random_chat_events")
    .select("id")
    .eq("recipient_user_id", userId)
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throwDatabaseError(error, "Random Chat events could not be read.");
  return data ? Number(data.id) || 0 : 0;
}

export async function listPersistentRandomChatEventsAfter(
  userId: string,
  cursor: number,
  limit = 100,
  client: SupabaseClient = getSupabaseAdminClient(),
): Promise<Array<{ id: number; payload: Record<string, unknown> }>> {
  assertRandomChatId(userId, "account");
  const safeCursor = Number.isSafeInteger(cursor) && cursor >= 0 ? cursor : 0;
  const safeLimit = Math.max(1, Math.min(200, Math.round(limit)));
  const { data, error } = await client
    .from("girlloop_random_chat_events")
    .select("id,payload")
    .eq("recipient_user_id", userId)
    .gt("id", safeCursor)
    .order("id", { ascending: true })
    .limit(safeLimit);
  if (error) throwDatabaseError(error, "Random Chat events could not be read.");
  return ((data ?? []) as Array<{ id: number | string; payload: Record<string, unknown> }>).map(
    (row) => ({ id: Number(row.id), payload: row.payload }),
  );
}

type PersistentCallSessionRow = {
  id: string;
  caller_user_id: string;
  callee_user_id: string;
  call_type: CallType;
  status: CallStatus;
  started_at: string;
  answered_at: string | null;
  ended_at: string | null;
  duration_seconds: number | string;
  end_reason: string | null;
  caller_last_seen_at: string;
  callee_last_seen_at: string | null;
  updated_at: string;
};

type PersistentCallSignalRow = {
  id: number | string;
  call_id: string;
  sender_user_id: string;
  recipient_user_id: string;
  signal_type: CallSignalType;
  payload: Record<string, unknown>;
  created_at: string;
};

export type PersistentCallState = {
  call: CallSession;
  updatedAt: string;
};

export type PersistentCallSignal = {
  id: number;
  signal: CallSignalPayload;
};

const ACTIVE_PERSISTENT_CALL_STATUSES: CallStatus[] = [
  "calling",
  "ringing",
  "connecting",
  "connected",
  "reconnecting",
];

function mapPersistentCall(row: PersistentCallSessionRow): CallSession {
  return {
    id: row.id,
    callerId: row.caller_user_id,
    calleeId: row.callee_user_id,
    callType: row.call_type,
    status: row.status,
    startedAt: row.started_at,
    answeredAt: row.answered_at,
    endedAt: row.ended_at,
    durationSeconds: Number(row.duration_seconds),
    endReason: row.end_reason,
  };
}

function mapPersistentCallSignal(row: PersistentCallSignalRow): PersistentCallSignal {
  return {
    id: Number(row.id),
    signal: {
      callId: row.call_id,
      senderId: row.sender_user_id,
      recipientId: row.recipient_user_id,
      signalType: row.signal_type,
      payload: row.payload,
      createdAt: row.created_at,
    },
  };
}

function throwPersistentCallError(
  error: { code?: string; message?: string },
  fallback: string,
): never {
  if (error.code === "42501") {
    throw new AppError(403, error.message || "This call is not permitted.", "FORBIDDEN");
  }
  if (error.code === "22023") {
    throw new AppError(400, error.message || "Please check the call request.", "INVALID_CALL");
  }
  if (error.code === "55000") {
    throw new AppError(409, error.message || "The call state has changed.", "CALL_CONFLICT");
  }
  if (error.code === "P0002") {
    throw new AppError(404, error.message || "Call session not found.", "CALL_NOT_FOUND");
  }
  if (error.code === "23514") {
    throw new AppError(409, error.message || "The call state is invalid.", "INVALID_CALL_STATE");
  }
  throw new AppError(503, fallback, "SECURE_BACKEND_ERROR");
}

export async function startPersistentFriendCall(
  callerUserId: string,
  calleeUserId: string,
  callType: CallType,
  ringTimeoutSeconds = 35,
): Promise<CallSession> {
  assertValidAppUserId(callerUserId, "caller");
  assertValidAppUserId(calleeUserId, "recipient");
  const client = getSupabaseAdminClient();
  const { data, error } = await client.rpc("gl_call_start", {
    p_caller_user_id: callerUserId,
    p_callee_user_id: calleeUserId,
    p_call_type: callType,
    p_ring_timeout_seconds: Math.min(90, Math.max(15, Math.round(ringTimeoutSeconds))),
  });
  if (error) throwPersistentCallError(error, "The friend call could not be started.");
  if (!data || typeof data !== "object") {
    throw new AppError(503, "The saved call session is invalid.", "INVALID_PERSISTED_CALL");
  }
  return mapPersistentCall(data as PersistentCallSessionRow);
}

export async function transitionPersistentFriendCall(
  actorUserId: string,
  callId: string,
  action: "ringing" | "accept" | "decline" | "end" | "heartbeat" | "reconnecting" | "connected",
  endReason?: string,
): Promise<CallSession> {
  assertValidAppUserId(actorUserId, "participant");
  assertValidAppUserId(callId, "call");
  const client = getSupabaseAdminClient();
  const { data, error } = await client.rpc("gl_call_transition", {
    p_actor_user_id: actorUserId,
    p_call_id: callId,
    p_action: action,
    p_end_reason: endReason ?? null,
  });
  if (error) throwPersistentCallError(error, "The call state could not be updated.");
  if (!data || typeof data !== "object") {
    throw new AppError(503, "The saved call state is invalid.", "INVALID_PERSISTED_CALL");
  }
  return mapPersistentCall(data as PersistentCallSessionRow);
}

export async function createPersistentFriendCallSignal(
  callId: string,
  senderUserId: string,
  signalType: CallSignalType,
  payload: Record<string, unknown>,
): Promise<PersistentCallSignal> {
  assertValidAppUserId(callId, "call");
  assertValidAppUserId(senderUserId, "sender");
  const client = getSupabaseAdminClient();
  const { data, error } = await client.rpc("gl_call_signal_create", {
    p_call_id: callId,
    p_sender_user_id: senderUserId,
    p_signal_type: signalType,
    p_payload: payload,
  });
  if (error) throwPersistentCallError(error, "The call signal could not be saved.");
  if (!data || typeof data !== "object") {
    throw new AppError(503, "The saved call signal is invalid.", "INVALID_PERSISTED_CALL_SIGNAL");
  }
  return mapPersistentCallSignal(data as PersistentCallSignalRow);
}

export async function getPersistentCallSignalCursor(recipientUserId: string): Promise<number> {
  assertValidAppUserId(recipientUserId, "recipient");
  const client = getSupabaseAdminClient();
  const { data, error } = await client
    .from("girlloop_call_signals")
    .select("id")
    .eq("recipient_user_id", recipientUserId)
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throwPersistentCallError(error, "The call signal cursor could not be loaded.");
  const cursor = data ? Number((data as { id: number | string }).id) : 0;
  if (!Number.isSafeInteger(cursor) || cursor < 0) {
    throw new AppError(503, "The call signal cursor is invalid.", "INVALID_CALL_CURSOR");
  }
  return cursor;
}

export async function listPersistentFriendCallSignalsAfter(
  recipientUserId: string,
  afterId: number,
  limit = 50,
): Promise<PersistentCallSignal[]> {
  assertValidAppUserId(recipientUserId, "recipient");
  const safeAfterId = Number.isSafeInteger(afterId) && afterId >= 0 ? afterId : 0;
  const safeLimit = Number.isInteger(limit) ? Math.min(100, Math.max(1, limit)) : 50;
  const client = getSupabaseAdminClient();
  const { data, error } = await client.rpc("gl_call_signals_after", {
    p_recipient_user_id: recipientUserId,
    p_after_id: safeAfterId,
    p_limit: safeLimit,
  });
  if (error) throwPersistentCallError(error, "Pending call signals could not be loaded.");
  return ((data ?? []) as PersistentCallSignalRow[]).map(mapPersistentCallSignal);
}

export async function getPersistentLatestFriendCallForUser(
  userId: string,
): Promise<PersistentCallState | null> {
  assertValidAppUserId(userId, "user");
  const client = getSupabaseAdminClient();
  const { data, error } = await client
    .from("girlloop_call_sessions")
    .select("*")
    .or(`caller_user_id.eq.${userId},callee_user_id.eq.${userId}`)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throwPersistentCallError(error, "The latest call state could not be loaded.");
  if (!data) return null;
  const row = data as PersistentCallSessionRow;
  return { call: mapPersistentCall(row), updatedAt: row.updated_at };
}

export async function cleanupPersistentStaleFriendCalls(userId: string): Promise<number> {
  assertValidAppUserId(userId, "user");
  const client = getSupabaseAdminClient();
  const { data, error } = await client.rpc("gl_call_cleanup_stale_sessions", {
    p_user_id: userId,
    p_limit: 100,
  });
  if (error) throwPersistentCallError(error, "Stale call sessions could not be cleaned up.");
  const count = Number(data ?? 0);
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new AppError(503, "The call cleanup result is invalid.", "INVALID_CALL_CLEANUP_RESULT");
  }
  return count;
}

export async function getPersistentActiveFriendCallForUser(
  userId: string,
): Promise<CallSession | null> {
  assertValidAppUserId(userId, "user");
  const client = getSupabaseAdminClient();
  const { data, error } = await client
    .from("girlloop_call_sessions")
    .select("*")
    .or(`caller_user_id.eq.${userId},callee_user_id.eq.${userId}`)
    .in("status", ACTIVE_PERSISTENT_CALL_STATUSES)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throwPersistentCallError(error, "The active call could not be loaded.");
  return data ? mapPersistentCall(data as PersistentCallSessionRow) : null;
}

export async function listPersistentFriendCallHistory(
  userId: string,
  friendUserId?: string,
): Promise<CallSession[]> {
  assertValidAppUserId(userId, "user");
  if (friendUserId) assertValidAppUserId(friendUserId, "friend");
  const client = getSupabaseAdminClient();
  let query = client
    .from("girlloop_call_sessions")
    .select("*")
    .order("started_at", { ascending: false })
    .limit(100);
  if (friendUserId) {
    query = query.or(
      `and(caller_user_id.eq.${userId},callee_user_id.eq.${friendUserId}),and(caller_user_id.eq.${friendUserId},callee_user_id.eq.${userId})`,
    );
  } else {
    query = query.or(`caller_user_id.eq.${userId},callee_user_id.eq.${userId}`);
  }
  const { data, error } = await query;
  if (error) throwPersistentCallError(error, "Call history could not be loaded.");
  return ((data ?? []) as PersistentCallSessionRow[]).map(mapPersistentCall);
}
