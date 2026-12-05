import { createHash } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { WalletCreditRequest, WalletTransaction } from "../lib/types";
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
  source: "admin_approved_request" | "admin_adjustment";
  amount_inr: number | string;
  balance_after_inr: number | string;
  reason: string;
  actor_email: string;
  created_at: string;
};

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

export async function deletePersistentAppSession(token: string): Promise<void> {
  if (!token || token.length > 512) return;
  const client = getSupabaseAdminClient();
  const { error } = await client
    .from("girlloop_app_sessions")
    .delete()
    .eq("token_hash", hashSessionToken(token));
  if (error) throwDatabaseError(error, "The sign-in session could not be revoked.");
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

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function throwDatabaseError(error: { code?: string; message?: string }, fallback: string): never {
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
    purpose: "admin_adjustment",
    amountInr: Number(row.amount_inr),
    status: "succeeded",
    referenceId: row.id,
    utrNumber: null,
    description: row.reason,
    createdAt: row.created_at,
    reviewedAt: null,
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
}): Promise<WalletCreditRequest> {
  const client = getSupabaseAdminClient();
  const amount = Number(input.amountInr);

  if (!Number.isSafeInteger(amount) || amount < 1 || amount > 50000) {
    throw new AppError(
      400,
      "Enter a whole-number amount between ₹1 and ₹50,000.",
      "INVALID_AMOUNT",
    );
  }

  const { data, error } = await client.rpc("gl_wallet_request_credit", {
    p_user_email: normalizeEmail(input.email),
    p_app_user_id: input.userId,
    p_username: input.username,
    p_amount_inr: amount,
    p_reason: input.reason.trim(),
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
}) {
  const client = getSupabaseAdminClient();
  const { data, error } = await client.rpc("gl_wallet_review_credit_request", {
    p_request_id: input.requestId,
    p_approve: input.approve,
    p_admin_note: input.adminNote?.trim() ?? "",
    p_admin_email: normalizeEmail(input.adminEmail),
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

  const safePattern = clean.replace(/[\\%_]/g, (character) => `\\${character}`);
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
  if (firstBlock.error || secondBlock.error) {
    throwDatabaseError(
      firstBlock.error ?? secondBlock.error,
      "Block status could not be verified.",
    );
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
    .select("id,sender_user_id,recipient_user_id,body,created_at")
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
  }));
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
