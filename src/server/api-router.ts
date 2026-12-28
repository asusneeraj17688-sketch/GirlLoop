import { timingSafeEqual } from "node:crypto";
import type {
  AccountStatus,
  AdProviderMode,
  AdSlotLocation,
  AgeGroup,
  CallingProviderMode,
  CallReport,
  CallReportStatus,
  CallSession,
  CallSignalType,
  CallType,
  ChatTheme,
  GenderCategory,
  GroupStatus,
  GroupVisibility,
  ModerationSettings,
  NotificationPreferences,
  PreferredAdultAgeRange,
  PreferredMatchGender,
  PremiumFeatureFlags,
  PrivacySettings,
  ProfileIdentity,
  ProfileTheme,
  UserRole,
  WebsiteSettingsSection,
} from "../lib/types";
import { buildIceConfigForUser, getSafeCallingEnvStatus } from "./ice-config";
import { AppError, serverStore } from "./store";
import { consumeApiRateLimit } from "./api-rate-limit";
import {
  getProductionLaunchBlockers,
  isProductionLaunchHeld,
  isSafeDuringProductionLaunchHold,
} from "./launch-gates";
import {
  isDedicatedStagingService,
  isStagingMemberFeatureRoute,
  isStagingTestCreditModeEnabled,
  isStagingRestrictedPreviewEnabled,
  isStagingTesterEmail,
  isStagingTesterModeEnabled,
} from "./staging-features";
import {
  getStagingTestWalletOverview,
  isStagingTestWalletRequestId,
  listStagingTestWalletAdminData,
  requestStagingTestWalletCredit,
  reviewStagingTestWalletCreditRequest,
} from "./staging-test-wallet";
import {
  adjustWalletBalance,
  assertAccountNotBanned,
  findWalletAccountByAppUserId,
  findPersistentAppAccountByEmail,
  findPersistentAppSession,
  getWalletOverviewData,
  isPersistentAuthConfigured,
  checkPersistentAuthStorage,
  requirePersistentAuthConfiguration,
  persistPersistentAppAccount,
  persistPersistentAppSession,
  deletePersistentAppSession,
  persistInitialAdminBootstrap,
  revokePersistentAppSessions,
  listAdminWalletData,
  listPersistentPremiumPaymentRequests,
  submitPersistentPremiumPaymentRequest,
  reviewPersistentPremiumPaymentRequest,
  createPersistentUserReport,
  listPersistentUserReports,
  reviewPersistentUserReport,
  resolvePersistentAppAccount,
  searchPersistentFriendAccounts,
  getPersistentAppAccountsByIds,
  cleanupPersistentStaleFriendCalls,
  getPersistentActiveFriendCallForUser,
  getPersistentCallSignalCursor,
  getPersistentLatestFriendCallForUser,
  listPersistentFriendCallHistory,
  listPersistentFriendCallSignalsAfter,
  startPersistentFriendCall,
  transitionPersistentFriendCall,
  createPersistentFriendCallSignal,
  listPersistentAppAccountsForAdmin,
  listPersistentFriendshipsForUser,
  listPersistentBlocksForUser,
  listPersistentlyBannedAppAccountIds,
  requestPersistentFriendship,
  respondPersistentFriendship,
  cancelPersistentFriendRequest,
  removePersistentFriendship,
  createPersistentUserBlock,
  removePersistentUserBlock,
  listPersistentDirectMessages,
  sendPersistentDirectMessage,
  markPersistentDirectMessagesRead,
  createPersistentNotification,
  listPersistentNotifications,
  listPersistentNotificationsPage,
  markPersistentNotificationsRead,
  listPersistentGroups,
  getPersistentGroupDetail,
  joinPersistentRandomChat,
  getPersistentActiveRandomChat,
  heartbeatPersistentRandomChat,
  leavePersistentRandomChatQueue,
  nextPersistentRandomChat,
  sendPersistentRandomChatMessage,
  endPersistentRandomChatSession,
  getPersistentRandomChatEventCursor,
  listPersistentRandomChatEventsAfter,
  createPersistentGroup,
  joinPersistentGroup,
  leavePersistentGroup,
  sendPersistentGroupMessage,
  reportPersistentGroup,
  moderatePersistentGroup,
  adminUpdatePersistentGroup,
  listPersistentGroupReports,
  reviewPersistentGroupReport,
  requestWalletCredit,
  reviewWalletCreditRequest,
  setPersistentAccountBan,
  createPersistentReferralClaim,
  getPersistentReferralRecordsForUser,
  listPersistentReferralRecordsForAdmin,
  reversePersistentReferralReward,
  getPersistentWebsiteSettings,
  updatePersistentWebsiteSettings,
} from "./supabase-admin";

const SESSION_COOKIE_NAME = "gl_session";

async function refreshWebsiteSettingsFromPersistence(includeHistory = false): Promise<void> {
  if (!isPersistentAuthConfigured()) return;
  const persisted = await getPersistentWebsiteSettings({ includeHistory });
  serverStore.hydratePersistentWebsiteSettings(persisted);
}

async function persistWebsiteSettingsSection(input: {
  section: WebsiteSettingsSection;
  expectedVersion: number;
  previousValue: Record<string, unknown>;
  value: Record<string, unknown>;
  currentUser: { id: string; username: string; email: string };
  note: string;
}): Promise<void> {
  if (!isPersistentAuthConfigured()) return;

  try {
    await updatePersistentWebsiteSettings({
      section: input.section,
      expectedVersion: input.expectedVersion,
      previousValue: input.previousValue,
      value: input.value,
      changedByUserId: input.currentUser.id,
      changedByLabel: input.currentUser.username || input.currentUser.email || "Admin",
      actorEmail: input.currentUser.email,
      changeNote: input.note,
    });
    await refreshWebsiteSettingsFromPersistence(true);
  } catch (error) {
    // An optimistic-version conflict or database error must not leave this
    // process serving settings that were not durably committed.
    try {
      await refreshWebsiteSettingsFromPersistence(true);
    } catch {
      // Preserve the original persistence error. The next request will retry
      // hydration and remain protected by the server-side readiness gate.
    }
    throw error;
  }
}

function normalizedEmail(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function emailMatchesAllowlist(email: string, rawAllowlist: string | undefined): boolean {
  if (!email) return false;
  return (rawAllowlist ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean)
    .includes(email);
}

function isConfiguredAdminEmail(email: string): boolean {
  const normalized = normalizedEmail(email);
  return (
    emailMatchesAllowlist(normalized, process.env["ADMIN_EMAILS"]) ||
    emailMatchesAllowlist(normalized, process.env["SUPER_ADMIN_EMAILS"])
  );
}

function isConfiguredSuperAdminEmail(email: string): boolean {
  return emailMatchesAllowlist(normalizedEmail(email), process.env["SUPER_ADMIN_EMAILS"]);
}

async function requestTargetsAllowlistedAdmin(request: Request): Promise<boolean> {
  try {
    const body = await readJson<{ email?: unknown }>(request.clone());
    return isConfiguredAdminEmail(normalizedEmail(body.email));
  } catch {
    return false;
  }
}

function isAllowlistedStagingLoginEmail(email: unknown): boolean {
  if (!isDedicatedStagingService() || process.env["STAGING_LOGIN_ENABLED"] !== "true") {
    return false;
  }
  return emailMatchesAllowlist(normalizedEmail(email), process.env["STAGING_LOGIN_EMAILS"]);
}

function isAllowlistedStagingSignupEmail(email: unknown): boolean {
  if (!isAllowlistedStagingLoginEmail(email)) return false;
  return process.env["STAGING_TEST_SIGNUP_ENABLED"] === "true";
}

async function requestTargetsAllowlistedStagingLogin(request: Request): Promise<boolean> {
  try {
    const body = await readJson<{ email?: unknown }>(request.clone());
    return isAllowlistedStagingLoginEmail(body.email);
  } catch {
    return false;
  }
}

async function requestTargetsAllowlistedStagingSignup(request: Request): Promise<boolean> {
  try {
    const body = await readJson<{ email?: unknown }>(request.clone());
    return isAllowlistedStagingSignupEmail(body.email);
  } catch {
    return false;
  }
}

/**
 * Profile declarations during the production launch hold are restricted to an
 * already-authenticated, persistent, allowlisted Staging tester. This route is
 * not a public guest-account creation path and does not grant age verification.
 */
async function requestTargetsAllowlistedStagingMember(request: Request): Promise<boolean> {
  if (!isStagingTesterModeEnabled() || !isPersistentAuthConfigured()) return false;
  const token = getAuthToken(request).token;
  if (!token) return false;

  try {
    const saved = await findPersistentAppSession(token);
    return Boolean(saved && isStagingTesterEmail(saved.account.email ?? ""));
  } catch {
    return false;
  }
}

function constantTimeStringEquals(candidate: string, expected: string): boolean {
  const candidateBytes = Buffer.from(candidate, "utf8");
  const expectedBytes = Buffer.from(expected, "utf8");
  return (
    candidateBytes.length === expectedBytes.length &&
    expectedBytes.length > 0 &&
    timingSafeEqual(candidateBytes, expectedBytes)
  );
}

function parseCookies(cookieHeader: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) {
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        // Ignore malformed cookie values; a bad session cookie must not turn
        // an unauthenticated request into an internal server error.
      }
    }
  }
  return out;
}

function getAuthToken(request: Request): { token: string | null; viaCookie: boolean } {
  const auth = request.headers.get("authorization");
  if (auth && auth.toLowerCase().startsWith("bearer ")) {
    const token = auth.slice(7).trim();
    if (token) return { token, viaCookie: false };
  }
  const cookies = parseCookies(request.headers.get("cookie"));
  const cookieToken = cookies[SESSION_COOKIE_NAME] ?? null;
  return { token: cookieToken, viaCookie: Boolean(cookieToken) };
}

function isHttpsRequest(request: Request): boolean {
  const proto = request.headers.get("x-forwarded-proto");
  if (proto) return proto.split(",")[0]?.trim().toLowerCase() === "https";
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

function buildSessionCookie(request: Request, token: string, maxAgeSeconds: number): string {
  const https = isHttpsRequest(request);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (https) {
    parts.push("SameSite=None", "Secure", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  return parts.join("; ");
}

export function verifyMutationCsrf(request: Request, viaCookie: boolean) {
  if (!viaCookie) return;
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return;

  // A custom request header is not an origin check: an allowed cross-origin
  // CORS response could let an attacker send it. Cookie-authenticated writes
  // must carry an exact same-origin Origin header.
  const origin = request.headers.get("origin");
  let requestUrl: URL;
  try {
    requestUrl = new URL(request.url);
  } catch {
    throw new AppError(403, "Cross-site mutation blocked.", "CSRF_FORBIDDEN");
  }
  const expectedHost =
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    request.headers.get("host") ||
    requestUrl.host;
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const expectedProtocol =
    forwardedProto === "http" || forwardedProto === "https"
      ? forwardedProto
      : requestUrl.protocol.replace(":", "");

  if (origin && expectedHost && expectedProtocol) {
    try {
      const parsedOrigin = new URL(origin);
      if (
        parsedOrigin.origin === `${expectedProtocol}://${expectedHost}` &&
        parsedOrigin.username === "" &&
        parsedOrigin.password === ""
      ) {
        return;
      }
    } catch {
      // Reject malformed or opaque origins below.
    }
  }

  throw new AppError(403, "Cross-site mutation blocked.", "CSRF_FORBIDDEN");
}

function jsonResponse(data: unknown, status = 200, extraHeaders?: HeadersInit): Response {
  const headers = new Headers({
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  if (extraHeaders) {
    new Headers(extraHeaders).forEach((v, k) => headers.set(k, v));
  }
  return new Response(JSON.stringify(data), { status, headers });
}

const MAX_API_BODY_BYTES = 128 * 1024;

async function readJson<T = Record<string, unknown>>(request: Request): Promise<T> {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) {
      throw new AppError(400, "Invalid request body length.", "INVALID_CONTENT_LENGTH");
    }
    if (Number(contentLength) > MAX_API_BODY_BYTES) {
      throw new AppError(413, "Request body is too large.", "REQUEST_BODY_TOO_LARGE");
    }
  }

  const reader = request.body?.getReader();
  if (!reader) {
    throw new AppError(400, "Invalid JSON request body.", "INVALID_JSON");
  }

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_API_BODY_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new AppError(413, "Request body is too large.", "REQUEST_BODY_TOO_LARGE");
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(400, "Invalid JSON request body.", "INVALID_JSON");
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body)) as T;
  } catch {
    throw new AppError(400, "Invalid JSON request body.", "INVALID_JSON");
  }
}

async function hydratePersistentAccountIfMissing(userId: string): Promise<void> {
  if (!isPersistentAuthConfigured() || serverStore.users.has(userId)) return;
  const [account] = await getPersistentAppAccountsByIds([userId]);
  if (account) {
    serverStore.hydratePersistentAccount(account.profile_data, account.password_hash);
  }
}

async function hydratePersistentCallPeers(
  viewer: ReturnType<typeof serverStore.requireUser>,
  calls: CallSession[],
): Promise<CallSession[]> {
  if (calls.length === 0) return calls;
  const peerIds = Array.from(
    new Set(calls.map((call) => (call.callerId === viewer.id ? call.calleeId : call.callerId))),
  );
  const accounts = await getPersistentAppAccountsByIds(peerIds);
  const available = new Set(accounts.map((account) => account.app_user_id));
  for (const account of accounts) {
    serverStore.hydratePersistentAccount(account.profile_data, account.password_hash);
  }
  return calls.map((call) => {
    const peerId = call.callerId === viewer.id ? call.calleeId : call.callerId;
    if (!available.has(peerId)) return call;
    return { ...call, peer: serverStore.getPublicUserSummary(viewer, peerId) };
  });
}

function safePaymentBankDraft(value: Record<string, unknown>): Record<string, unknown> {
  return {
    ...value,
    // Allow only the admin-configured manual UPI instructions to be public.
    // Card/gateway and direct bank-transfer collection remain disabled.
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
  };
}

async function restorePersistentSession(token: string | null): Promise<void> {
  if (!token || !isPersistentAuthConfigured()) return;
  const saved = await findPersistentAppSession(token);
  if (!saved) {
    // A session in a warm process is not trusted once persistent auth is enabled.
    serverStore.logout(token);
    return;
  }
  serverStore.hydratePersistentAccount(saved.account.profile_data, saved.account.password_hash);
  serverStore.restorePersistentSession(token, saved.app_user_id, Date.parse(saved.expires_at));
}

async function persistUserAndSession(userId: string, token: string): Promise<void> {
  if (!isPersistentAuthConfigured()) return;
  const snapshot = serverStore.getPersistentAccountSnapshot(userId);
  const expiresAt = serverStore.getSessionExpiry(token);
  if (!snapshot || expiresAt === null) {
    throw new AppError(
      503,
      "The account or session could not be prepared for secure storage.",
      "PERSISTENT_AUTH_STATE_MISSING",
    );
  }
  await persistPersistentAppAccount(snapshot);
  await persistPersistentAppSession(token, userId, new Date(expiresAt).toISOString());
}

/**
 * Durable Random Chat storage is optional until the dedicated migration is
 * installed and reviewed in an isolated non-production database. This flag
 * only selects storage; it never disables the production stranger-chat hold.
 */
function isPersistentRandomChatEnabled(): boolean {
  return (
    isPersistentAuthConfigured() &&
    process.env["RANDOM_CHAT_PERSISTENCE_ENABLED"] === "true" &&
    process.env["NODE_ENV"] !== "production"
  );
}

export async function handleApiRequest(request: Request): Promise<Response | null> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/")) return null;

  const path = url.pathname;
  const method = request.method.toUpperCase();

  // Public, non-account feature signal for the synthetic-only Staging preview.
  // It exposes no account data and never grants member or age eligibility.
  if (method === "GET" && path === "/api/staging/preview-mode") {
    const enabled = isStagingRestrictedPreviewEnabled();
    return jsonResponse(
      { enabled, mode: enabled ? "synthetic_read_only" : "disabled" },
      enabled ? 200 : 404,
      { "cache-control": "no-store" },
    );
  }

  // Random stranger entry remains unavailable in production until the independent
  // age-assurance provider and the required teen-safety/privacy approvals are complete.
  // Local development and isolated tests may exercise the text engine, whose database
  // RPCs independently require provider-backed adult verification. Random Video stays
  // disabled in every environment; it is not the Friends WebRTC calling system.
  const isRandomChatPath = path === "/api/random-chat" || path.startsWith("/api/random-chat/");
  const isRandomAudioPath = path === "/api/random-audio" || path.startsWith("/api/random-audio/");
  const isRandomVideoPath = path === "/api/random-video" || path.startsWith("/api/random-video/");
  if (
    isRandomAudioPath ||
    isRandomVideoPath ||
    (isRandomChatPath && process.env["NODE_ENV"] === "production")
  ) {
    return jsonResponse(
      {
        error: isRandomVideoPath
          ? "Random stranger video is unavailable."
          : isRandomAudioPath
            ? "Random stranger audio is unavailable."
            : "Random stranger chat is unavailable while the public safety launch gate is active.",
        code: "SAFE_MODE_DISABLED",
      },
      410,
    );
  }

  // Gateway and user-entered payment submissions have been removed. Wallet
  // credit requests are reviewed manually by an administrator instead.
  const removedGatewayRoutes = new Set([
    "/api/payments/webhook",
    "/api/wallet/topup/order",
    "/api/wallet/topup/test-confirm",
    "/api/wallet/topup/upi",
  ]);
  if (method === "POST" && removedGatewayRoutes.has(path)) {
    return jsonResponse(
      {
        error:
          "Online payments are not accepted. Submit a wallet credit request for administrator review.",
        code: "PAYMENT_GATEWAY_REMOVED",
      },
      410,
    );
  }

  if (method === "PATCH" && path === "/api/admin/premium-settings") {
    return jsonResponse(
      {
        error: "Gateway, UPI, QR, and bank payment settings have been removed.",
        code: "PAYMENT_GATEWAY_REMOVED",
      },
      410,
    );
  }

  // A self-entered age is not age assurance. Keep user-facing APIs closed in
  // production until a real provider and independent teen-safety/privacy reviews exist.
  const allowlistedAdminLoginDuringHold =
    isProductionLaunchHeld() &&
    method === "POST" &&
    path === "/api/auth/login" &&
    (await requestTargetsAllowlistedAdmin(request));
  const allowlistedStagingLoginDuringHold =
    isProductionLaunchHeld() &&
    method === "POST" &&
    path === "/api/auth/login" &&
    (await requestTargetsAllowlistedStagingLogin(request));
  const allowlistedStagingSignupDuringHold =
    isProductionLaunchHeld() &&
    method === "POST" &&
    path === "/api/auth/signup" &&
    (await requestTargetsAllowlistedStagingSignup(request));
  const allowlistedStagingAgeDeclarationDuringHold =
    isProductionLaunchHeld() &&
    method === "POST" &&
    path === "/api/age/verify" &&
    (await requestTargetsAllowlistedStagingMember(request));
  const stagingMemberFeatureDuringHold =
    isProductionLaunchHeld() && isStagingMemberFeatureRoute(method, path);

  if (
    isProductionLaunchHeld() &&
    !isSafeDuringProductionLaunchHold(method, path) &&
    !allowlistedAdminLoginDuringHold &&
    !allowlistedStagingLoginDuringHold &&
    !allowlistedStagingSignupDuringHold &&
    !allowlistedStagingAgeDeclarationDuringHold &&
    !stagingMemberFeatureDuringHold
  ) {
    return jsonResponse(
      {
        error: "Random Loop is not open for public accounts yet. Please check back later.",
        code: "PUBLIC_LAUNCH_HOLD",
        blockers: getProductionLaunchBlockers(),
      },
      503,
      { "retry-after": "3600" },
    );
  }

  // The following operations mutate an in-memory wallet, purchase state, or paid access.
  // Keep them disabled until balances and settlements are persisted and reconciled.
  const isPaymentMutation =
    path === "/api/premium/pay-wallet" ||
    path.startsWith("/api/admin/wallet/transactions/") ||
    (path.startsWith("/api/admin/users/") &&
      path.endsWith("/premium") &&
      !isPersistentAuthConfigured() &&
      !isStagingTesterModeEnabled()) ||
    (path.startsWith("/api/admin/referrals/") && path.endsWith("/reverse")) ||
    (!isPersistentAuthConfigured() &&
      ((method === "POST" && path === "/api/groups") ||
        (method === "POST" && path.startsWith("/api/groups/") && path.endsWith("/join"))));

  const persistenceUserIds = new Set<string>();

  try {
    const { token, viaCookie } = getAuthToken(request);
    if (isPersistentAuthConfigured()) {
      const authPolicy =
        method === "POST" && path === "/api/auth/login"
          ? { scope: "auth-login-ip", limit: 10, windowSeconds: 15 * 60 }
          : method === "POST" && path === "/api/auth/signup"
            ? { scope: "auth-signup-ip", limit: 5, windowSeconds: 60 * 60 }
            : method === "POST" && path === "/api/age/verify"
              ? { scope: "age-verify-ip", limit: 10, windowSeconds: 60 * 60 }
              : method === "POST" && path === "/api/admin/bootstrap"
                ? { scope: "admin-bootstrap-ip", limit: 3, windowSeconds: 60 * 60 }
                : null;
      if (authPolicy) {
        const forwarded = request.headers.get("x-forwarded-for");
        const clientIp =
          request.headers.get("x-real-ip")?.trim() ||
          forwarded
            ?.split(",")
            .map((part) => part.trim())
            .filter(Boolean)
            .at(-1) ||
          "unknown";
        const limit = await consumeApiRateLimit({
          ...authPolicy,
          identifier: clientIp,
        });
        if (!limit.allowed) {
          return jsonResponse(
            {
              error: "Too many attempts. Please wait before trying again.",
              code: "RATE_LIMITED",
            },
            429,
            { "retry-after": String(limit.retryAfterSeconds) },
          );
        }

        // Add an account-scoped bucket for login so attempts from many IPs
        // cannot evade the per-IP limit. The limiter HMACs this identifier
        // before persistence; the email itself is never stored in the bucket.
        if (method === "POST" && path === "/api/auth/login") {
          const loginBody = await readJson<{ email?: unknown }>(request.clone()).catch(() => null);
          const normalizedEmail =
            typeof loginBody?.email === "string" ? loginBody.email.trim().toLowerCase() : "";
          if (normalizedEmail.length > 0 && normalizedEmail.length <= 320) {
            const accountLimit = await consumeApiRateLimit({
              scope: "auth-login-email",
              identifier: normalizedEmail,
              limit: 10,
              windowSeconds: 15 * 60,
            });
            if (!accountLimit.allowed) {
              return jsonResponse(
                {
                  error: "Too many attempts. Please wait before trying again.",
                  code: "RATE_LIMITED",
                },
                429,
                { "retry-after": String(accountLimit.retryAfterSeconds) },
              );
            }
          }
        }
      }
    }
    const persistentAuthRoutes = new Set([
      "/api/age/verify",
      "/api/auth/signup",
      "/api/auth/login",
      "/api/admin/bootstrap",
    ]);
    if (token || persistentAuthRoutes.has(path)) {
      requirePersistentAuthConfiguration();
    }
    await restorePersistentSession(token);
    verifyMutationCsrf(request, viaCookie);

    if (method === "GET" && path === "/api/health") {
      return jsonResponse({ ok: true, status: "alive" });
    }

    if (method === "GET" && path === "/api/ready") {
      const blockers: string[] = [];
      if (!isPersistentAuthConfigured()) {
        blockers.push("PERSISTENT_AUTH_NOT_CONFIGURED");
      } else {
        try {
          await checkPersistentAuthStorage();
        } catch (error) {
          // Log only a stable error code; never expose database details or secrets
          // in the public readiness response.
          console.warn("[readiness] Persistent storage probe failed", {
            code: error instanceof AppError ? error.code : "UNKNOWN",
          });
          blockers.push("DATABASE_SCHEMA_NOT_READY");
        }
      }
      const readiness = { ready: blockers.length === 0, blockers };
      if (process.env["NODE_ENV"] === "production") {
        const launchBlockers = getProductionLaunchBlockers();
        return jsonResponse(
          {
            ...readiness,
            launchEligible: launchBlockers.length === 0,
            launchBlockers,
          },
          readiness.ready ? 200 : 503,
        );
      }
      return jsonResponse(readiness, readiness.ready ? 200 : 503);
    }

    if (method === "POST" && path === "/api/admin/bootstrap") {
      if (!isHttpsRequest(request)) {
        throw new AppError(400, "Initial administrator setup requires HTTPS.", "HTTPS_REQUIRED");
      }

      const expectedToken = process.env["ADMIN_BOOTSTRAP_TOKEN"]?.trim() ?? "";
      const suppliedToken = request.headers.get("x-girlloop-bootstrap-token")?.trim() ?? "";
      if (expectedToken.length < 32) {
        throw new AppError(
          503,
          "Private administrator setup is not configured.",
          "ADMIN_BOOTSTRAP_NOT_CONFIGURED",
        );
      }
      if (!constantTimeStringEquals(suppliedToken, expectedToken)) {
        throw new AppError(
          403,
          "Administrator setup authorization failed.",
          "ADMIN_BOOTSTRAP_FORBIDDEN",
        );
      }

      const body = await readJson<{
        email?: string;
        password?: string;
        username?: string;
      }>(request);
      const email = normalizedEmail(body.email);
      if (!isConfiguredSuperAdminEmail(email)) {
        throw new AppError(
          403,
          "This email is not configured for initial Super Admin access.",
          "ADMIN_NOT_ALLOWLISTED",
        );
      }
      if (
        typeof body.password !== "string" ||
        body.password.length < 12 ||
        body.password.length > 128
      ) {
        throw new AppError(
          400,
          "Administrator password must be between 12 and 128 characters.",
          "INVALID_PASSWORD",
        );
      }
      if (
        typeof body.username !== "string" ||
        body.username.trim().length < 2 ||
        body.username.trim().length > 24
      ) {
        throw new AppError(
          400,
          "Administrator name must be between 2 and 24 characters.",
          "INVALID_NAME",
        );
      }

      const existingAccount = await findPersistentAppAccountByEmail(email);
      if (existingAccount) {
        throw new AppError(
          409,
          "An account already exists for the configured administrator email.",
          "EMAIL_TAKEN",
        );
      }

      const result = serverStore.createInitialSuperAdmin({
        email,
        password: body.password,
        username: body.username,
      });
      const snapshot = serverStore.getPersistentAccountSnapshot(result.user.id);
      const expiresAt = serverStore.getSessionExpiry(result.token);
      if (!snapshot?.passwordHash || expiresAt === null) {
        serverStore.discardInitialSuperAdmin(result.user.id, result.token);
        throw new AppError(
          503,
          "The administrator account could not be prepared for secure storage.",
          "ADMIN_BOOTSTRAP_FAILED",
        );
      }

      try {
        await persistInitialAdminBootstrap({
          profileData: snapshot.profileData,
          passwordHash: snapshot.passwordHash,
          token: result.token,
          expiresAt: new Date(expiresAt).toISOString(),
        });
      } catch (error) {
        serverStore.discardInitialSuperAdmin(result.user.id, result.token);
        throw error;
      }

      return jsonResponse(
        { user: result.user, token: result.token, bootstrapComplete: true },
        201,
        { "set-cookie": buildSessionCookie(request, result.token, 7 * 24 * 3600) },
      );
    }

    // ==================== LIVE PRESENCE STREAM & COUNT ====================
    if (method === "GET" && path === "/api/presence/count") {
      return jsonResponse(serverStore.getPresenceSnapshot());
    }

    if (method === "POST" && path === "/api/presence/leave") {
      const body = await readJson<{ clientId?: string; connectionId?: string }>(request).catch(
        () => ({ clientId: undefined, connectionId: undefined }),
      );
      let resolvedUserId: string | null = null;
      if (token) {
        try {
          resolvedUserId = serverStore.requireUser(token).id;
        } catch {
          resolvedUserId = null;
        }
      }
      const cleanClient = (body.clientId ?? "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
      const connId = (body.connectionId ?? "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80);
      if (connId) {
        // An authenticated caller may only remove their own user presence.
        // Anonymous client IDs are not credentials and must not let a signed-in
        // caller target another visitor's presence entry.
        if (resolvedUserId) {
          serverStore.unregisterPresence(`user:${resolvedUserId}`, connId);
        } else if (cleanClient) {
          serverStore.unregisterPresence(`anon:${cleanClient}`, connId);
        }
      }
      return jsonResponse(serverStore.getPresenceSnapshot());
    }

    if (method === "GET" && path === "/api/presence/stream") {
      const rawClientId = url.searchParams.get("clientId") ?? "";
      const cleanClientId =
        rawClientId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64) || crypto.randomUUID();
      const connId =
        url.searchParams
          .get("connId")
          ?.replace(/[^a-zA-Z0-9_-]/g, "")
          .slice(0, 80) || `pr_${crypto.randomUUID()}`;

      let resolvedUserId: string | null = null;
      if (token) {
        try {
          resolvedUserId = serverStore.requireUser(token).id;
        } catch {
          resolvedUserId = null;
        }
      }

      const presenceKey = resolvedUserId ? `user:${resolvedUserId}` : `anon:${cleanClientId}`;
      const replaceAnonKey = resolvedUserId && rawClientId ? `anon:${cleanClientId}` : undefined;

      const encoder = new TextEncoder();
      let unregister: (() => void) | null = null;
      let pingTimer: ReturnType<typeof setInterval> | null = null;

      const stream = new ReadableStream({
        start(controller) {
          const send = (data: unknown) => {
            try {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
            } catch {
              // ignore closed stream
            }
          };

          unregister = serverStore.registerPresence(presenceKey, connId, send, replaceAnonKey);
          pingTimer = setInterval(() => {
            serverStore.touchPresence(presenceKey, connId);
            try {
              controller.enqueue(encoder.encode(": keepalive\n\n"));
            } catch {
              // ignore
            }
          }, 15000);
        },
        cancel() {
          if (pingTimer) clearInterval(pingTimer);
          if (unregister) unregister();
        },
      });

      return new Response(stream, {
        status: 200,
        headers: {
          "content-type": "text/event-stream; charset=utf-8",
          "cache-control": "no-cache, no-transform",
          connection: "keep-alive",
        },
      });
    }

    // ==================== NAME & AGE GATE & AUTH ====================
    if (method === "POST" && path === "/api/age/verify") {
      const body = await readJson<{
        age?: number | string;
        dob?: string;
        name?: string;
        username?: string;
        gender?: GenderCategory | string;
        adultSelfDeclaration?: boolean;
        termsAccepted?: boolean;
        anonClientId?: string;
      }>(request);
      if (body.termsAccepted !== true) {
        throw new AppError(
          400,
          "Please accept the Terms and Privacy Policy before continuing.",
          "TERMS_CONSENT_REQUIRED",
        );
      }
      const parsedAge = body.age !== undefined && body.age !== "" ? Number(body.age) : undefined;
      const result = serverStore.verifyAge({
        ...(parsedAge !== undefined ? { age: parsedAge } : {}),
        ...(body.dob !== undefined ? { dob: body.dob } : {}),
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.username !== undefined ? { username: body.username } : {}),
        ...(body.gender !== undefined ? { gender: body.gender } : {}),
        ...(body.adultSelfDeclaration !== undefined
          ? { adultSelfDeclaration: body.adultSelfDeclaration }
          : {}),
        ...(body.termsAccepted !== undefined ? { termsAccepted: body.termsAccepted } : {}),
        ...(body.anonClientId !== undefined ? { anonClientId: body.anonClientId } : {}),
        existingToken: token,
      });
      await persistUserAndSession(result.user.id, result.token);
      return jsonResponse(
        {
          user: result.user,
          calculatedAge: result.calculatedAge,
        },
        200,
        { "set-cookie": buildSessionCookie(request, result.token, 7 * 24 * 3600) },
      );
    }

    if (method === "POST" && path === "/api/auth/signup") {
      const body = await readJson<{
        email?: string;
        password?: string;
        name?: string;
        username?: string;
        gender?: GenderCategory | string;
        ageGroup?: AgeGroup;
        age?: number | string;
        dob?: string;
        adultSelfDeclaration?: boolean;
        termsAccepted?: boolean;
        interests?: string[];
        referralCode?: string;
      }>(request);
      if (isProductionLaunchHeld() && !isAllowlistedStagingSignupEmail(body.email)) {
        throw new AppError(
          403,
          "Staging sign-up is limited to configured test email addresses.",
          "STAGING_SIGNUP_NOT_ALLOWED",
        );
      }
      if (body.termsAccepted !== true) {
        throw new AppError(
          400,
          "Please accept the Terms and Privacy Policy before creating an account.",
          "TERMS_CONSENT_REQUIRED",
        );
      }
      if (body.referralCode !== undefined && typeof body.referralCode !== "string") {
        throw new AppError(400, "The referral code must be text.", "INVALID_REFERRAL");
      }
      const referralCode = typeof body.referralCode === "string" ? body.referralCode.trim() : "";
      if (referralCode.length > 64) {
        throw new AppError(400, "The referral code is too long.", "INVALID_REFERRAL");
      }
      const parsedAge = body.age !== undefined && body.age !== "" ? Number(body.age) : undefined;
      await assertAccountNotBanned(body.email ?? "");
      if (isPersistentAuthConfigured()) {
        const existingAccount = await findPersistentAppAccountByEmail(body.email ?? "");
        if (existingAccount) {
          throw new AppError(409, "An account with this email already exists.", "EMAIL_TAKEN");
        }
      }
      const persistentAuth = isPersistentAuthConfigured();
      const result = serverStore.signup({
        email: body.email ?? "",
        password: body.password ?? "",
        existingToken: token,
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.username !== undefined ? { username: body.username } : {}),
        ...(body.gender !== undefined ? { gender: body.gender } : {}),
        ...(body.ageGroup !== undefined ? { ageGroup: body.ageGroup } : {}),
        ...(parsedAge !== undefined ? { age: parsedAge } : {}),
        ...(body.dob !== undefined ? { dob: body.dob } : {}),
        ...(body.adultSelfDeclaration !== undefined
          ? { adultSelfDeclaration: body.adultSelfDeclaration }
          : {}),
        ...(body.termsAccepted !== undefined ? { termsAccepted: body.termsAccepted } : {}),
        ...(body.interests !== undefined ? { interests: body.interests } : {}),
        ...(!persistentAuth && body.referralCode !== undefined
          ? { referralCode: body.referralCode }
          : {}),
      });
      await persistUserAndSession(result.user.id, result.token);
      persistenceUserIds.add(result.user.id);

      let referralApplied = !persistentAuth && Boolean(result.user.referredByUserId);
      if (persistentAuth && referralCode) {
        try {
          const referral = await createPersistentReferralClaim({
            referredUserId: result.user.id,
            referralCode,
          });
          referralApplied = Boolean(referral);
        } catch (error) {
          console.warn("[GirlLoop referral claim]", {
            code: error instanceof AppError ? error.code : "UNKNOWN",
          });
        }
      }

      return jsonResponse({ user: result.user, token: result.token, referralApplied }, 201, {
        "set-cookie": buildSessionCookie(request, result.token, 7 * 24 * 3600),
      });
    }

    if (method === "POST" && path === "/api/auth/login") {
      const body = await readJson<{ email?: string; password?: string }>(request);
      await assertAccountNotBanned(body.email ?? "");
      if (isPersistentAuthConfigured()) {
        const account = await findPersistentAppAccountByEmail(body.email ?? "");
        if (!account) {
          throw new AppError(401, "Invalid email or password.", "INVALID_CREDENTIALS");
        }
        serverStore.hydratePersistentAccount(account.profile_data, account.password_hash);
      }
      const result = serverStore.login({
        email: body.email ?? "",
        password: body.password ?? "",
      });
      if (
        isProductionLaunchHeld() &&
        result.user.role !== "admin" &&
        result.user.role !== "super_admin" &&
        !isAllowlistedStagingLoginEmail(body.email)
      ) {
        serverStore.logout(result.token);
        throw new AppError(
          403,
          "Only configured administrators can sign in while public registration is closed.",
          "ADMIN_LOGIN_ONLY",
        );
      }
      await persistUserAndSession(result.user.id, result.token);
      persistenceUserIds.add(result.user.id);
      return jsonResponse({ user: result.user, token: result.token }, 200, {
        "set-cookie": buildSessionCookie(request, result.token, 7 * 24 * 3600),
      });
    }

    if (method === "POST" && path === "/api/auth/logout") {
      if (token && isPersistentAuthConfigured()) {
        await deletePersistentAppSession(token);
      }
      serverStore.logout(token);
      return jsonResponse({ ok: true }, 200, { "set-cookie": buildSessionCookie(request, "", 0) });
    }

    if (method === "GET" && path === "/api/auth/me") {
      await refreshWebsiteSettingsFromPersistence();
      let resolvedUser = null;
      if (token) {
        try {
          const u = serverStore.requireUser(token);
          persistenceUserIds.add(u.id);
          await assertAccountNotBanned(u.email);
          resolvedUser = serverStore.getProfile(u);
        } catch {
          resolvedUser = null;
        }
      }
      if (
        isProductionLaunchHeld() &&
        resolvedUser &&
        !resolvedUser.isGuest &&
        resolvedUser.role !== "admin" &&
        resolvedUser.role !== "super_admin" &&
        !isAllowlistedStagingLoginEmail(resolvedUser.email)
      ) {
        resolvedUser = null;
      }
      return jsonResponse({
        user: resolvedUser,
        callingSettings: serverStore.getCallingSettings(),
        moderationSettings: serverStore.getModerationSettings(),
        premiumSettings: serverStore.getPremiumSettings(),
        websiteConfig: serverStore.getPublicWebsiteConfig(),
        envStatus: getSafeCallingEnvStatus(),
      });
    }

    if (method === "GET" && path === "/api/site-config") {
      await refreshWebsiteSettingsFromPersistence();
      return jsonResponse({ config: serverStore.getPublicWebsiteConfig() });
    }

    if (method === "GET" && path === "/api/premium/settings") {
      return jsonResponse({ premiumSettings: serverStore.getPremiumSettings() });
    }

    if (method === "GET" && path === "/api/random-video/availability") {
      let maybeUser = null;
      if (token) {
        try {
          maybeUser = serverStore.requireUser(token);
        } catch {
          maybeUser = null;
        }
      }
      return jsonResponse(serverStore.getRandomVideoAvailability(maybeUser));
    }

    if (method === "GET" && path === "/api/groups") {
      let maybeUser = null;
      if (token) {
        try {
          maybeUser = serverStore.requireUser(token);
        } catch {
          maybeUser = null;
        }
      }
      if (isPersistentAuthConfigured()) {
        return jsonResponse({ groups: await listPersistentGroups(maybeUser) });
      }
      return jsonResponse({ groups: serverStore.listGroups(maybeUser) });
    }

    if (method === "GET" && path === "/api/ads") {
      let maybeUser = null;
      if (token) {
        try {
          maybeUser = serverStore.requireUser(token);
        } catch {
          maybeUser = null;
        }
      }
      return jsonResponse(serverStore.getPublicAdConfig(maybeUser));
    }

    const adTrackMatch = path.match(/^\/api\/ads\/([^/]+)\/(impression|click)$/);
    if (method === "POST" && adTrackMatch && adTrackMatch[1] && adTrackMatch[2]) {
      const adId = decodeURIComponent(adTrackMatch[1]);
      const kind = adTrackMatch[2] === "click" ? "click" : "impression";
      serverStore.trackAdEvent(adId, kind);
      return jsonResponse({ ok: true });
    }

    if (method === "GET" && path === "/api/download") {
      await refreshWebsiteSettingsFromPersistence(false);
      return jsonResponse({ settings: serverStore.getPublicAppDownloadSettings() });
    }

    // All remaining routes require an active verified session (guest or registered).
    // Check persistent moderation state on every protected API request.
    const currentUser = serverStore.requireUser(token);
    persistenceUserIds.add(currentUser.id);
    await assertAccountNotBanned(currentUser.email);

    // This endpoint grants only the separate read-only preview page.
    // It is pinned to the dedicated Staging Render service and an existing
    // allowlisted tester; it never changes age fields or grants extra API permissions.
    if (method === "GET" && path === "/api/staging/preview-access") {
      const ageEligibleForPreview =
        currentUser.ageVerified === true ||
        (currentUser.ageGroup === "teen" && Boolean(currentUser.ageDeclarationAt));
      if (
        !isStagingRestrictedPreviewEnabled() ||
        !isStagingTesterEmail(currentUser.email) ||
        currentUser.role !== "user" ||
        !ageEligibleForPreview
      ) {
        throw new AppError(
          404,
          "Restricted preview is unavailable.",
          "STAGING_PREVIEW_UNAVAILABLE",
        );
      }
      return jsonResponse({
        allowed: true,
        mode: "read_only",
        scope: ["home_preview", "own_profile", "safety_information"],
        ageVerified: currentUser.ageVerified === true,
        profile: {
          username: currentUser.username,
          isGuest: currentUser.isGuest,
          ageGroup: currentUser.ageGroup,
          ageVerified: currentUser.ageVerified === true,
        },
      });
    }
    if (
      isProductionLaunchHeld() &&
      isStagingMemberFeatureRoute(method, path) &&
      !isStagingTesterEmail(currentUser.email)
    ) {
      throw new AppError(
        403,
        "This member feature is available only to allowlisted staging testers.",
        "STAGING_TESTER_NOT_ALLOWLISTED",
      );
    }
    const isStagingAgeSensitiveSocialRoute =
      path === "/api/friends" ||
      path.startsWith("/api/friends/") ||
      path.startsWith("/api/messages/") ||
      path === "/api/realtime/stream" ||
      path.startsWith("/api/calls/");
    const hasDeclaredTeenAccess =
      currentUser.ageGroup === "teen" && Boolean(currentUser.ageDeclarationAt);
    if (
      isProductionLaunchHeld() &&
      isStagingAgeSensitiveSocialRoute &&
      !currentUser.ageVerified &&
      !hasDeclaredTeenAccess
    ) {
      throw new AppError(
        403,
        "Independent age assurance is required before age-separated social features are available.",
        "AGE_ASSURANCE_REQUIRED",
      );
    }
    const isWebsiteSettingsAdminRoute =
      (method === "GET" && path === "/api/admin/website-settings") ||
      (method === "POST" && /^\/api\/admin\/website-settings\/restore\/[^/]+$/.test(path)) ||
      (method === "PATCH" && /^\/api\/admin\/website-settings\/[^/]+$/.test(path));
    if (isWebsiteSettingsAdminRoute) {
      serverStore.requireAdmin(currentUser);
      await refreshWebsiteSettingsFromPersistence(true);
    }
    if (
      isProductionLaunchHeld() &&
      path.startsWith("/api/admin/") &&
      path !== "/api/admin/claim" &&
      path !== "/api/admin/claim-super-admin"
    ) {
      serverStore.requireAdmin(currentUser);
    }

    // The bootstrap Super Admin is an operations identity, not a social account.
    // Keep it out of discovery, profiles, friendships, messaging, calls, groups,
    // wallet and other member-facing APIs even if the public launch gate is later lifted.
    const isOperationsAdminRoute =
      path.startsWith("/api/admin/") ||
      (path === "/api/auth/me" && method === "GET") ||
      (path === "/api/auth/logout" && method === "POST") ||
      (path === "/api/auth/logout-all" && method === "POST");
    if (currentUser.role === "super_admin" && !isOperationsAdminRoute) {
      throw new AppError(
        403,
        "This operations account cannot use member-facing features.",
        "OPERATIONS_ACCOUNT_ONLY",
      );
    }

    const shouldApplyAccountRateLimit =
      ["POST", "PUT", "PATCH", "DELETE"].includes(method) ||
      (method === "GET" && path === "/api/friends/search");
    if (isPersistentAuthConfigured() && shouldApplyAccountRateLimit) {
      const policy =
        method === "GET" && path === "/api/friends/search"
          ? { scope: "friend-search-user", limit: 30, windowSeconds: 60 }
          : path.includes("/messages") || path.includes("/direct-messages")
            ? { scope: "message-write-user", limit: 15, windowSeconds: 60 }
            : path.startsWith("/api/reports") || path.endsWith("/report")
              ? { scope: "report-write-user", limit: 5, windowSeconds: 60 * 60 }
              : path === "/api/wallet/credit-requests"
                ? { scope: "wallet-request-user", limit: 3, windowSeconds: 60 * 60 }
                : path === "/api/premium/requests"
                  ? { scope: "premium-request-user", limit: 3, windowSeconds: 60 * 60 }
                  : { scope: "mutation-write-user", limit: 60, windowSeconds: 60 };
      const limit = await consumeApiRateLimit({
        ...policy,
        identifier: currentUser.id,
      });
      if (!limit.allowed) {
        return jsonResponse(
          {
            error: "You are doing that too often. Please wait before trying again.",
            code: "RATE_LIMITED",
          },
          429,
          { "retry-after": String(limit.retryAfterSeconds) },
        );
      }
    }

    if (method === "POST" && path === "/api/auth/logout-all") {
      if (currentUser.isGuest) {
        throw new AppError(
          403,
          "Create a registered account before managing account sessions.",
          "ACCOUNT_REQUIRED",
        );
      }
      if (isPersistentAuthConfigured()) {
        await revokePersistentAppSessions(currentUser.id);
      }
      serverStore.logoutAll(currentUser.id);
      return jsonResponse({ ok: true }, 200, {
        "set-cookie": buildSessionCookie(request, "", 0),
      });
    }

    if (isPaymentMutation) {
      if (currentUser.isGuest) {
        return jsonResponse(
          {
            error: "Create an account before using paid features.",
            code: "REGISTRATION_REQUIRED",
          },
          401,
        );
      }
      return jsonResponse(
        {
          error:
            "Payments and wallet changes are temporarily paused. Your money and balance will not be changed.",
          code: "PAYMENTS_NOT_READY",
        },
        503,
      );
    }

    // ==================== PROFILE, AGE SUPPORT & SETTINGS ====================
    if (method === "PATCH" && path === "/api/profile") {
      const body = await readJson<{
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
      }>(request);
      const updated = serverStore.updateProfile(currentUser, body);
      return jsonResponse({ user: updated });
    }

    if (method === "PATCH" && path === "/api/settings/privacy") {
      const body = await readJson<Partial<PrivacySettings>>(request);
      const updated = serverStore.updatePrivacy(currentUser, body);
      return jsonResponse({ user: updated });
    }

    if (method === "PATCH" && path === "/api/settings/notifications") {
      const body = await readJson<Partial<NotificationPreferences>>(request);
      const updated = serverStore.updateNotificationPreferences(currentUser, body);
      return jsonResponse({ user: updated });
    }

    if (method === "POST" && path === "/api/age/support-request") {
      const body = await readJson<{
        requestedAgeGroup?: AgeGroup;
        reason?: string;
        adultSelfDeclaration?: boolean;
      }>(request);
      const reqItem = serverStore.submitAgeSupportRequest(currentUser, {
        requestedAgeGroup: body.requestedAgeGroup === "teen" ? "teen" : "adult",
        reason: body.reason ?? "",
        adultSelfDeclaration: body.adultSelfDeclaration === true,
      });
      return jsonResponse({ request: reqItem }, 201);
    }

    // ==================== PREMIUM MEMBERSHIP & SUPPORT ====================
    if (method === "GET" && path === "/api/premium/overview") {
      const overview = serverStore.getPremiumOverviewForUser(currentUser);
      if (isPersistentAuthConfigured()) {
        const requests = await listPersistentPremiumPaymentRequests();
        return jsonResponse({
          ...overview,
          requests: requests.filter((item) => item.userId === currentUser.id),
        });
      }
      return jsonResponse(overview);
    }

    if (method === "POST" && path === "/api/premium/requests") {
      const body = await readJson<{
        utrNumber?: string;
        kind?: "subscription" | "renewal";
        paymentApp?: string;
      }>(request);
      const cleanUtr = (body.utrNumber ?? "").trim().toUpperCase().replace(/\s+/g, "");
      if (!/^[A-Z0-9]{10,24}$/.test(cleanUtr)) {
        throw new AppError(
          400,
          "Please enter a valid 10–24 character UTR / UPI transaction reference.",
          "INVALID_UTR",
        );
      }
      await refreshWebsiteSettingsFromPersistence();
      if (!serverStore.getPublicWebsiteConfig().paymentSummary.upiEnabled) {
        throw new AppError(
          503,
          "Manual UPI payments are not configured. No Premium payment request can be accepted.",
          "UPI_NOT_CONFIGURED",
        );
      }
      if (isPersistentAuthConfigured()) {
        const settings = serverStore.getPremiumSettings();
        if (!settings.premiumEnabled) {
          throw new AppError(
            403,
            "Premium subscriptions are temporarily paused by an administrator.",
            "PREMIUM_PAUSED",
          );
        }
        const isActive =
          currentUser.premiumStatus === "active" &&
          currentUser.premiumExpiresAt !== null &&
          Date.parse(currentUser.premiumExpiresAt) > Date.now();
        const result = await submitPersistentPremiumPaymentRequest({
          userId: currentUser.id,
          utrNumber: cleanUtr,
          amountInr: settings.priceInr,
          kind:
            body.kind === "renewal" || isActive || currentUser.premiumStatus === "expired"
              ? "renewal"
              : "subscription",
          ...(body.paymentApp !== undefined ? { paymentApp: body.paymentApp } : {}),
        });
        return jsonResponse(result, 201);
      }
      const result = serverStore.submitPremiumPaymentRequest(currentUser, {
        utrNumber: cleanUtr,
        ...(body.kind !== undefined ? { kind: body.kind } : {}),
        ...(body.paymentApp !== undefined ? { paymentApp: body.paymentApp } : {}),
      });
      return jsonResponse(result, 201);
    }

    if (method === "PATCH" && path === "/api/premium/auto-renew") {
      const body = await readJson<{ autoRenew?: boolean }>(request);
      const user = serverStore.updatePremiumAutoRenew(currentUser, Boolean(body.autoRenew));
      return jsonResponse({ user });
    }

    if (method === "POST" && path === "/api/premium/support") {
      const body = await readJson<{ subject?: string; message?: string }>(request);
      const ticket = serverStore.submitPremiumSupportTicket(currentUser, {
        subject: body.subject ?? "",
        message: body.message ?? "",
      });
      return jsonResponse({ ticket }, 201);
    }

    // ==================== DISCOVERY & FRIENDS ====================
    if (method === "GET" && path === "/api/discovery") {
      const interest = url.searchParams.get("interest") ?? "";
      const language = url.searchParams.get("language") ?? "";
      const onlineOnly = url.searchParams.get("onlineOnly") === "true";
      return jsonResponse(
        serverStore.getDiscovery(currentUser, {
          ...(interest ? { interest } : {}),
          ...(language ? { language } : {}),
          ...(onlineOnly ? { onlineOnly } : {}),
        }),
      );
    }

    if (method === "GET" && path === "/api/discover/interests") {
      const rawInterests = url.searchParams.get("interests") ?? "";
      const interests = rawInterests
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);
      const language = url.searchParams.get("language") ?? "";
      const onlineOnly = url.searchParams.get("onlineOnly") === "true";
      return jsonResponse(
        serverStore.discoverByInterests(currentUser, {
          ...(interests.length > 0 ? { interests } : {}),
          ...(language ? { language } : {}),
          ...(onlineOnly ? { onlineOnly } : {}),
        }),
      );
    }

    if (method === "GET" && path === "/api/friends/search") {
      const query = (url.searchParams.get("q") ?? "").trim();
      if (query.length < 2 || query.length > 40) {
        throw new AppError(
          400,
          "Enter a username or display-name prefix between 2 and 40 characters.",
          "INVALID_SEARCH_QUERY",
        );
      }

      const rawLimit = Number(url.searchParams.get("limit") ?? "20");
      const rawOffset = Number(url.searchParams.get("offset") ?? "0");
      if (
        !Number.isInteger(rawLimit) ||
        rawLimit < 1 ||
        rawLimit > 50 ||
        !Number.isInteger(rawOffset) ||
        rawOffset < 0 ||
        rawOffset > 5000
      ) {
        throw new AppError(400, "Invalid search page.", "INVALID_SEARCH_PAGE");
      }

      const limit = rawLimit;
      const offset = rawOffset;
      if (!isPersistentAuthConfigured()) {
        const eligible = serverStore
          .getDiscovery(currentUser)
          .users.filter(
            (person) =>
              person.username.toLowerCase().startsWith(query.toLowerCase()) ||
              (person.displayName ?? "").toLowerCase().startsWith(query.toLowerCase()),
          )
          .sort((left, right) => left.username.localeCompare(right.username));
        const page = eligible.slice(offset, offset + limit);
        return jsonResponse({
          users: page,
          nextOffset: offset + page.length,
          hasMore: offset + page.length < eligible.length,
        });
      }

      const matches = await searchPersistentFriendAccounts(
        currentUser.id,
        query,
        limit + 1,
        offset,
      );
      const page = matches.slice(0, limit);
      const bannedIds = await listPersistentlyBannedAppAccountIds(
        page.map((account) => account.app_user_id),
      );
      const users: Array<ReturnType<typeof serverStore.getPublicUserSummary>> = [];
      for (const account of page) {
        if (bannedIds.has(account.app_user_id)) continue;
        serverStore.hydratePersistentAccount(account.profile_data, account.password_hash);
        users.push(serverStore.getPublicUserSummary(currentUser, account.app_user_id));
      }

      return jsonResponse({
        users,
        nextOffset: matches.length > limit ? offset + limit : null,
        hasMore: matches.length > limit,
      });
    }

    if (method === "GET" && path === "/api/friends") {
      if (!isPersistentAuthConfigured()) {
        return jsonResponse(serverStore.listFriendsAndRequests(currentUser));
      }

      const [friendships, blocks] = await Promise.all([
        listPersistentFriendshipsForUser(currentUser.id),
        listPersistentBlocksForUser(currentUser.id),
      ]);
      const blockedIds = new Set([
        ...blocks.outgoing.map((block) => block.blocked_user_id),
        ...blocks.incoming.map((block) => block.blocker_user_id),
      ]);
      const profileIds = new Set<string>();
      for (const friendship of friendships) {
        profileIds.add(
          friendship.requester_user_id === currentUser.id
            ? friendship.addressee_user_id
            : friendship.requester_user_id,
        );
      }
      for (const block of blocks.outgoing) profileIds.add(block.blocked_user_id);

      const bannedIds = await listPersistentlyBannedAppAccountIds(Array.from(profileIds));
      const accounts = await getPersistentAppAccountsByIds(Array.from(profileIds));
      for (const account of accounts) {
        serverStore.hydratePersistentAccount(account.profile_data, account.password_hash);
      }

      const friends = [];
      const requests = [];
      for (const friendship of friendships) {
        const otherId =
          friendship.requester_user_id === currentUser.id
            ? friendship.addressee_user_id
            : friendship.requester_user_id;
        if (blockedIds.has(otherId) || bannedIds.has(otherId)) continue;
        if (!serverStore.users.has(otherId)) continue;
        const summary = serverStore.getPublicUserSummary(currentUser, otherId);
        if (friendship.status === "accepted") {
          friends.push(summary);
        } else if (friendship.status === "pending") {
          requests.push({
            id: friendship.id,
            direction: friendship.requester_user_id === currentUser.id ? "outgoing" : "incoming",
            status: friendship.status,
            user: summary,
            createdAt: friendship.created_at,
          });
        }
      }

      const blocked = blocks.outgoing
        .filter(
          (block) =>
            !bannedIds.has(block.blocked_user_id) && serverStore.users.has(block.blocked_user_id),
        )
        .map((block) => serverStore.getPublicUserSummary(currentUser, block.blocked_user_id));

      return jsonResponse({ friends, requests, blocked });
    }

    if (method === "POST" && path === "/api/friends/request") {
      const body = await readJson<{ target?: string }>(request);
      const target = typeof body.target === "string" ? body.target.trim() : "";
      if (!target) {
        throw new AppError(400, "Choose a user to add.", "INVALID_TARGET");
      }
      if (!isPersistentAuthConfigured()) {
        const item = serverStore.sendFriendRequest(currentUser, target);
        return jsonResponse({ request: item }, 201);
      }

      const account = await resolvePersistentAppAccount(target);
      if (!account) throw new AppError(404, "User not found.", "USER_NOT_FOUND");
      serverStore.hydratePersistentAccount(account.profile_data, account.password_hash);
      const friendship = await requestPersistentFriendship(currentUser.id, account.app_user_id);
      serverStore.notifyPersistentFriendshipChanged(currentUser.id, account.app_user_id);
      const targetUser = serverStore.users.get(account.app_user_id);
      if (targetUser?.notificationPreferences?.friendRequests !== false) {
        try {
          const notification = await createPersistentNotification({
            recipientUserId: account.app_user_id,
            type: "friend_request",
            title: "New friend request",
            body: currentUser.username + " sent you a friend request.",
            targetUrl: "/friends",
            metadata: { requesterId: currentUser.id, friendshipId: friendship.id },
            dedupeKey: "friend-request:" + friendship.id,
          });
          serverStore.publishPersistentNotification(notification);
        } catch (notificationError) {
          console.error("[GirlLoop friend request notification]", notificationError);
        }
      }
      const item = {
        id: friendship.id,
        direction:
          friendship.requester_user_id === currentUser.id
            ? ("outgoing" as const)
            : ("incoming" as const),
        status: friendship.status,
        user: serverStore.getPublicUserSummary(currentUser, account.app_user_id),
        createdAt: friendship.created_at,
      };
      return jsonResponse({ request: item }, 201);
    }

    if (method === "POST" && path === "/api/friends/respond") {
      const body = await readJson<{ friendshipId?: string; action?: "accept" | "decline" }>(
        request,
      );
      if (body.action !== "accept" && body.action !== "decline") {
        throw new AppError(400, "Choose accept or decline.", "INVALID_ACTION");
      }
      const action = body.action;
      if (!isPersistentAuthConfigured()) {
        serverStore.respondFriendRequest(currentUser, body.friendshipId ?? "", action);
        return jsonResponse({ ok: true });
      }

      const friendship = await respondPersistentFriendship({
        friendshipId: body.friendshipId ?? "",
        actorUserId: currentUser.id,
        action,
      });
      const otherId =
        friendship.requester_user_id === currentUser.id
          ? friendship.addressee_user_id
          : friendship.requester_user_id;
      serverStore.notifyPersistentFriendshipChanged(currentUser.id, otherId);
      return jsonResponse({ ok: true });
    }

    if (method === "POST" && path === "/api/friends/cancel") {
      const body = await readJson<{ friendshipId?: string }>(request);
      const friendshipId = typeof body.friendshipId === "string" ? body.friendshipId.trim() : "";
      if (!friendshipId) {
        throw new AppError(400, "Choose an outgoing request to cancel.", "INVALID_REQUEST");
      }
      if (!isPersistentAuthConfigured()) {
        serverStore.cancelFriendRequest(currentUser, friendshipId);
        return jsonResponse({ ok: true });
      }

      const friendship = await cancelPersistentFriendRequest({
        friendshipId,
        requesterUserId: currentUser.id,
      });
      serverStore.notifyPersistentFriendshipChanged(currentUser.id, friendship.addressee_user_id);
      return jsonResponse({ ok: true });
    }

    if (method === "POST" && path === "/api/friends/remove") {
      const body = await readJson<{ userId?: string }>(request);
      const friendUserId = typeof body.userId === "string" ? body.userId.trim() : "";
      if (!friendUserId || friendUserId === currentUser.id) {
        throw new AppError(400, "Choose another account to remove.", "INVALID_TARGET");
      }
      if (!isPersistentAuthConfigured()) {
        serverStore.removeFriend(currentUser, friendUserId);
        return jsonResponse({ ok: true });
      }

      const friendship = await removePersistentFriendship(currentUser.id, friendUserId);
      const otherId =
        friendship.requester_user_id === currentUser.id
          ? friendship.addressee_user_id
          : friendship.requester_user_id;
      serverStore.notifyPersistentFriendshipChanged(currentUser.id, otherId);
      return jsonResponse({ ok: true });
    }

    if (method === "POST" && path === "/api/friends/block") {
      const body = await readJson<{ userId?: string }>(request);
      const targetId = typeof body.userId === "string" ? body.userId.trim() : "";
      if (!targetId || targetId === currentUser.id) {
        throw new AppError(400, "Choose another account to block.", "INVALID_TARGET");
      }
      if (!isPersistentAuthConfigured()) {
        serverStore.blockUser(currentUser, targetId);
        return jsonResponse({ ok: true });
      }

      const account = await resolvePersistentAppAccount(targetId);
      if (!account) throw new AppError(404, "User not found.", "USER_NOT_FOUND");
      serverStore.hydratePersistentAccount(account.profile_data, account.password_hash);
      await createPersistentUserBlock(currentUser.id, account.app_user_id);
      serverStore.blockUser(currentUser, account.app_user_id);
      return jsonResponse({ ok: true });
    }

    if (method === "POST" && path === "/api/friends/unblock") {
      const body = await readJson<{ userId?: string }>(request);
      const targetId = typeof body.userId === "string" ? body.userId.trim() : "";
      if (!targetId || targetId === currentUser.id) {
        throw new AppError(400, "Choose another account to unblock.", "INVALID_TARGET");
      }
      if (!isPersistentAuthConfigured()) {
        serverStore.unblockUser(currentUser, targetId);
        return jsonResponse({ ok: true });
      }

      const account = await resolvePersistentAppAccount(targetId);
      if (!account) throw new AppError(404, "User not found.", "USER_NOT_FOUND");
      await removePersistentUserBlock(currentUser.id, account.app_user_id);
      serverStore.unblockUser(currentUser, account.app_user_id);
      return jsonResponse({ ok: true });
    }

    // ==================== DIRECT MESSAGES ====================
    const dmReadMatch = path.match(new RegExp("^/api/messages/([^/]+)/read$"));
    if (method === "POST" && dmReadMatch && dmReadMatch[1]) {
      const friendId = decodeURIComponent(dmReadMatch[1]);
      if (!isPersistentAuthConfigured()) {
        throw new AppError(
          503,
          "Message read receipts require persistent message storage.",
          "PERSISTENCE_REQUIRED",
        );
      }
      await markPersistentDirectMessagesRead(currentUser.id, friendId);
      return jsonResponse({ ok: true });
    }

    const dmMatch = path.match(/^\/api\/messages\/([^/]+)$/);
    if (dmMatch && dmMatch[1]) {
      const friendId = decodeURIComponent(dmMatch[1]);
      if (method === "GET") {
        const messages = isPersistentAuthConfigured()
          ? await listPersistentDirectMessages(currentUser.id, friendId)
          : serverStore.getDirectMessages(currentUser, friendId);
        return jsonResponse({ messages });
      }
      if (method === "POST") {
        const body = await readJson<{ body?: string }>(request);
        if (!isPersistentAuthConfigured()) {
          const msg = serverStore.sendDirectMessage(currentUser, friendId, body.body ?? "");
          return jsonResponse({ message: msg }, 201);
        }

        const account = await resolvePersistentAppAccount(friendId);
        if (!account) throw new AppError(404, "Friend not found.", "USER_NOT_FOUND");
        let target = serverStore.users.get(account.app_user_id);
        if (!target) {
          serverStore.hydratePersistentAccount(account.profile_data, account.password_hash);
          target = serverStore.users.get(account.app_user_id);
        }
        if (!target) throw new AppError(404, "Friend not found.", "USER_NOT_FOUND");

        const message = await sendPersistentDirectMessage({
          senderUserId: currentUser.id,
          recipientUserId: target.id,
          body: body.body ?? "",
        });
        serverStore.publishPersistentDirectMessage(currentUser, target, message, false);
        if (target.notificationPreferences?.directMessages !== false) {
          try {
            const previewAllowed = Boolean(target.notificationPreferences?.showMessagePreview);
            const notification = await createPersistentNotification({
              recipientUserId: target.id,
              type: "direct_message",
              title: `New message from ${currentUser.username}`,
              body: previewAllowed
                ? message.body.slice(0, 110) + (message.body.length > 110 ? "…" : "")
                : "Open Messages to read your new direct message.",
              targetUrl: `/messages?friend=${encodeURIComponent(currentUser.id)}`,
              metadata: { senderId: currentUser.id, messageId: message.id },
              dedupeKey: `direct-message:${message.id}`,
            });
            serverStore.publishPersistentNotification(notification);
          } catch (notificationError) {
            console.error("[GirlLoop notification persistence]", notificationError);
          }
        }
        return jsonResponse({ message }, 201);
      }
    }

    // ==================== NOTIFICATIONS ====================
    if (method === "GET" && path === "/api/notifications") {
      const cursor = url.searchParams.get("cursor");
      const rawLimit = url.searchParams.get("limit");
      if (isPersistentAuthConfigured() && (cursor !== null || rawLimit !== null)) {
        const parsedLimit = rawLimit === null ? 50 : Number(rawLimit);
        if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 100) {
          throw new AppError(
            400,
            "Notification page size must be between 1 and 100.",
            "INVALID_NOTIFICATION_LIMIT",
          );
        }
        const page = await listPersistentNotificationsPage(currentUser.id, cursor, parsedLimit);
        return jsonResponse(page);
      }
      const notifications = isPersistentAuthConfigured()
        ? await listPersistentNotifications(currentUser.id)
        : serverStore.listNotifications(currentUser);
      return jsonResponse({ notifications });
    }

    if (method === "POST" && path === "/api/notifications/read") {
      const body = await readJson<{ ids?: string[] }>(request);
      if (isPersistentAuthConfigured()) {
        await markPersistentNotificationsRead(currentUser.id, body.ids);
      } else {
        serverStore.markNotificationsRead(currentUser, body.ids);
      }
      return jsonResponse({ ok: true });
    }

    // ==================== REALTIME SSE STREAM ====================
    if (method === "GET" && path === "/api/realtime/stream") {
      const encoder = new TextEncoder();
      let unsubscribe: (() => void) | null = null;
      let pingTimer: ReturnType<typeof setInterval> | null = null;
      let callPollTimer: ReturnType<typeof setInterval> | null = null;
      let disposed = false;
      let polling = false;
      let lastCallSignature: string | null = null;
      let lastSignalId = 0;
      let lastRandomChatEventId = 0;

      const stream = new ReadableStream({
        start(controller) {
          const send = (data: unknown, eventId?: number) => {
            try {
              const idLine =
                eventId !== undefined && Number.isSafeInteger(eventId) && eventId > 0
                  ? "id: " + eventId + "\n"
                  : "";
              controller.enqueue(encoder.encode(idLine + "data: " + JSON.stringify(data) + "\n\n"));
            } catch {
              // ignore
            }
          };

          unsubscribe = serverStore.subscribe(currentUser.id, send);
          pingTimer = setInterval(() => {
            try {
              controller.enqueue(encoder.encode(": keepalive\n\n"));
            } catch {
              // ignore
            }
          }, 15000);

          if (isPersistentAuthConfigured()) {
            const pollPersistentEvents = async () => {
              if (disposed || polling) return;
              polling = true;
              try {
                const latest = await getPersistentLatestFriendCallForUser(currentUser.id);
                if (latest) {
                  const call = latest.call;
                  const signature = [
                    call.id,
                    call.status,
                    call.answeredAt ?? "",
                    call.endedAt ?? "",
                  ].join(":");
                  if (signature !== lastCallSignature) {
                    const [enriched] = await hydratePersistentCallPeers(currentUser, [call]);
                    if (enriched) {
                      const isIncomingCall =
                        call.calleeId === currentUser.id &&
                        (call.status === "calling" || call.status === "ringing") &&
                        (lastCallSignature === null ||
                          !lastCallSignature.startsWith(call.id + ":"));
                      if (isIncomingCall && enriched.peer) {
                        send({ type: "call:incoming", call: enriched, caller: enriched.peer });
                      } else {
                        send({ type: "call:state", call: enriched });
                      }
                    }
                    lastCallSignature = signature;
                  }
                } else {
                  lastCallSignature = null;
                }

                const pendingSignals = await listPersistentFriendCallSignalsAfter(
                  currentUser.id,
                  lastSignalId,
                  100,
                );
                for (const entry of pendingSignals) {
                  if (entry.id <= lastSignalId) continue;
                  send({ type: "call:signal", signal: entry.signal }, entry.id);
                  lastSignalId = entry.id;
                }

                if (isPersistentRandomChatEnabled()) {
                  const randomChatEvents = await listPersistentRandomChatEventsAfter(
                    currentUser.id,
                    lastRandomChatEventId,
                    100,
                  );
                  for (const entry of randomChatEvents) {
                    if (entry.id <= lastRandomChatEventId) continue;
                    send(entry.payload);
                    lastRandomChatEventId = entry.id;
                  }
                }
              } catch (error) {
                console.warn("[realtime] Persistent call event polling failed", {
                  code: error instanceof AppError ? error.code : "UNKNOWN",
                });
              } finally {
                polling = false;
              }
            };

            const initializePersistentStream = async () => {
              const requestedCursor =
                request.headers.get("last-event-id") ?? url.searchParams.get("lastEventId");
              const parsedCursor =
                requestedCursor && /^\d+$/.test(requestedCursor) ? Number(requestedCursor) : null;
              try {
                lastSignalId =
                  parsedCursor !== null && Number.isSafeInteger(parsedCursor)
                    ? parsedCursor
                    : await getPersistentCallSignalCursor(currentUser.id);
              } catch (error) {
                console.warn("[realtime] Call signal cursor could not be loaded", {
                  code: error instanceof AppError ? error.code : "UNKNOWN",
                });
                lastSignalId = 0;
              }

              if (isPersistentRandomChatEnabled()) {
                try {
                  lastRandomChatEventId = await getPersistentRandomChatEventCursor(currentUser.id);
                } catch (error) {
                  console.warn("[realtime] Random Chat event cursor could not be loaded", {
                    code: error instanceof AppError ? error.code : "UNKNOWN",
                  });
                  lastRandomChatEventId = 0;
                }
              }

              if (disposed) return;
              await pollPersistentEvents();
              if (!disposed) {
                callPollTimer = setInterval(() => {
                  void pollPersistentEvents();
                }, 1200);
              }
            };

            void initializePersistentStream();
          }
        },
        cancel() {
          disposed = true;
          if (unsubscribe) unsubscribe();
          if (pingTimer) clearInterval(pingTimer);
          if (callPollTimer) clearInterval(callPollTimer);
        },
      });

      return new Response(stream, {
        status: 200,
        headers: {
          "content-type": "text/event-stream; charset=utf-8",
          "cache-control": "no-cache, no-transform",
          connection: "keep-alive",
        },
      });
    }

    // ==================== WEBRTC ICE & FRIEND CALLING ====================
    if (method === "POST" && path === "/api/calls/ice-config") {
      const settings = serverStore.getCallingSettings();
      return jsonResponse(buildIceConfigForUser(currentUser.id, settings));
    }

    if (method === "GET" && path === "/api/calls/active") {
      if (isPersistentAuthConfigured()) {
        await cleanupPersistentStaleFriendCalls(currentUser.id);
        const call = await getPersistentActiveFriendCallForUser(currentUser.id);
        const [enriched] = call ? await hydratePersistentCallPeers(currentUser, [call]) : [];
        return jsonResponse({ call: enriched ?? null });
      }
      return jsonResponse({ call: serverStore.getActiveCall(currentUser) });
    }

    if (method === "GET" && path === "/api/calls/history") {
      const friendId = url.searchParams.get("friendId") ?? undefined;
      if (isPersistentAuthConfigured()) {
        const calls = await listPersistentFriendCallHistory(currentUser.id, friendId);
        return jsonResponse({
          calls: await hydratePersistentCallPeers(currentUser, calls),
        });
      }
      return jsonResponse({ calls: serverStore.getCallHistory(currentUser, friendId) });
    }

    if (method === "POST" && path === "/api/calls/start") {
      const body = await readJson<{ calleeId?: string; callType?: CallType }>(request);
      const calleeId = typeof body.calleeId === "string" ? body.calleeId.trim() : "";
      if (!calleeId || calleeId.length > 80) {
        throw new AppError(400, "Choose a friend to call.", "INVALID_TARGET");
      }
      if (body.callType !== "audio" && body.callType !== "video") {
        throw new AppError(400, "Call type must be audio or video.", "INVALID_CALL_TYPE");
      }

      if (isPersistentAuthConfigured()) {
        const account = await resolvePersistentAppAccount(calleeId);
        if (!account) throw new AppError(404, "Friend not found.", "USER_NOT_FOUND");

        const bannedIds = await listPersistentlyBannedAppAccountIds([account.app_user_id]);
        if (bannedIds.has(account.app_user_id)) {
          throw new AppError(404, "Friend not found.", "USER_NOT_FOUND");
        }

        const settings = serverStore.getCallingSettings();
        if (body.callType === "audio" && !settings.audioCallingEnabled) {
          throw new AppError(
            403,
            "Audio calling is currently disabled by an admin.",
            "AUDIO_DISABLED",
          );
        }
        if (body.callType === "video" && !settings.videoCallingEnabled) {
          throw new AppError(
            403,
            "Video calling is currently disabled by an admin.",
            "VIDEO_DISABLED",
          );
        }

        const call = await startPersistentFriendCall(
          currentUser.id,
          account.app_user_id,
          body.callType,
          settings.maxRingSeconds,
        );
        const [enriched] = await hydratePersistentCallPeers(currentUser, [call]);
        return jsonResponse({ call: enriched ?? call }, 201);
      }

      const call = serverStore.startCall(currentUser, calleeId, body.callType);
      return jsonResponse({ call }, 201);
    }

    const callActionMatch = path.match(
      /^\/api\/calls\/([^/]+)\/(ringing|accept|decline|end|signal|heartbeat|reconnecting|connected)$/,
    );
    if (method === "POST" && callActionMatch && callActionMatch[1] && callActionMatch[2]) {
      const callId = decodeURIComponent(callActionMatch[1]);
      const action = callActionMatch[2];

      if (isPersistentAuthConfigured()) {
        if (action === "signal") {
          const body = await readJson<{
            signalType?: CallSignalType;
            payload?: Record<string, unknown>;
          }>(request);
          if (!body.signalType) {
            throw new AppError(400, "signalType is required.", "MISSING_SIGNAL_TYPE");
          }
          const payload = body.payload ?? {};
          serverStore.validateFriendCallSignal(body.signalType, payload);
          await createPersistentFriendCallSignal(callId, currentUser.id, body.signalType, payload);
          return jsonResponse({ ok: true });
        }

        let endReason: string | undefined;
        if (action === "end") {
          const body = await readJson<{ reason?: string }>(request).catch(() => ({
            reason: "hangup",
          }));
          endReason = body.reason;
        }
        const call = await transitionPersistentFriendCall(
          currentUser.id,
          callId,
          action as
            "ringing" | "accept" | "decline" | "end" | "heartbeat" | "reconnecting" | "connected",
          endReason,
        );
        const [enriched] = await hydratePersistentCallPeers(currentUser, [call]);
        return jsonResponse({ call: enriched ?? call });
      }

      if (action === "ringing") {
        return jsonResponse({ call: serverStore.markRinging(currentUser, callId) });
      }
      if (action === "accept") {
        return jsonResponse({ call: serverStore.acceptCall(currentUser, callId) });
      }
      if (action === "decline") {
        return jsonResponse({ call: serverStore.declineCall(currentUser, callId) });
      }
      if (action === "end") {
        const body = await readJson<{ reason?: string }>(request).catch(() => ({
          reason: "hangup",
        }));
        return jsonResponse({ call: serverStore.endCall(currentUser, callId, body.reason) });
      }
      if (action === "heartbeat") {
        return jsonResponse({ call: serverStore.heartbeatCall(currentUser, callId) });
      }
      if (action === "reconnecting") {
        return jsonResponse({ call: serverStore.markReconnecting(currentUser, callId) });
      }
      if (action === "connected") {
        return jsonResponse({ call: serverStore.markConnected(currentUser, callId) });
      }
      if (action === "signal") {
        const body = await readJson<{
          signalType?: CallSignalType;
          payload?: Record<string, unknown>;
        }>(request);
        if (!body.signalType) {
          throw new AppError(400, "signalType is required.", "MISSING_SIGNAL_TYPE");
        }
        serverStore.relaySignal(currentUser, callId, body.signalType, body.payload ?? {});
        return jsonResponse({ ok: true });
      }
    }

    // ==================== RANDOM VIDEO CHAT (ADULTS ONLY) ====================
    if (method === "POST" && path === "/api/random-video/join") {
      const body = await readJson<{
        preferredGender?: PreferredMatchGender | string;
        preferredAgeRange?: PreferredAdultAgeRange | string;
      }>(request).catch(() => ({ preferredGender: undefined, preferredAgeRange: undefined }));
      return jsonResponse(
        serverStore.joinRandomVideoQueue(currentUser, undefined, {
          ...(body.preferredGender !== undefined ? { preferredGender: body.preferredGender } : {}),
          ...(body.preferredAgeRange !== undefined
            ? { preferredAgeRange: body.preferredAgeRange }
            : {}),
        }),
      );
    }

    if (method === "POST" && path === "/api/random-video/leave") {
      serverStore.leaveRandomVideoQueue(currentUser);
      return jsonResponse({ ok: true });
    }

    if (method === "POST" && path === "/api/random-video/queue-heartbeat") {
      return jsonResponse(serverStore.heartbeatRandomVideoQueue(currentUser));
    }

    if (method === "POST" && path === "/api/random-video/next") {
      const body = await readJson<{
        sessionId?: string;
        preferredGender?: PreferredMatchGender | string;
        preferredAgeRange?: PreferredAdultAgeRange | string;
      }>(request).catch(() => ({
        sessionId: undefined,
        preferredGender: undefined,
        preferredAgeRange: undefined,
      }));
      return jsonResponse(
        serverStore.nextRandomVideo(currentUser, body.sessionId, {
          ...(body.preferredGender !== undefined ? { preferredGender: body.preferredGender } : {}),
          ...(body.preferredAgeRange !== undefined
            ? { preferredAgeRange: body.preferredAgeRange }
            : {}),
        }),
      );
    }

    const rvActionMatch = path.match(
      /^\/api\/random-video\/([^/]+)\/(end|signal|heartbeat|reconnecting|connected)$/,
    );
    if (method === "POST" && rvActionMatch && rvActionMatch[1] && rvActionMatch[2]) {
      const sessionId = decodeURIComponent(rvActionMatch[1]);
      const action = rvActionMatch[2];

      if (action === "end") {
        const body = await readJson<{ reason?: string }>(request).catch(() => ({
          reason: "hangup",
        }));
        return jsonResponse({
          session: serverStore.endRandomVideoSession(currentUser, sessionId, body.reason),
        });
      }
      if (action === "heartbeat") {
        return jsonResponse({
          session: serverStore.heartbeatRandomVideoSession(currentUser, sessionId),
        });
      }
      if (action === "reconnecting") {
        return jsonResponse({
          session: serverStore.markRandomVideoReconnecting(currentUser, sessionId),
        });
      }
      if (action === "connected") {
        return jsonResponse({
          session: serverStore.markRandomVideoConnected(currentUser, sessionId),
        });
      }
      if (action === "signal") {
        const body = await readJson<{
          signalType?: Exclude<CallSignalType, "ringing">;
          payload?: Record<string, unknown>;
        }>(request);
        if (!body.signalType) {
          throw new AppError(400, "signalType is required.", "MISSING_SIGNAL_TYPE");
        }
        serverStore.relayRandomVideoSignal(
          currentUser,
          sessionId,
          body.signalType,
          body.payload ?? {},
        );
        return jsonResponse({ ok: true });
      }
    }

    // ==================== RANDOM TEXT CHAT (PROVIDER-VERIFIED ADULTS ONLY) ====================
    const randomChatPreferences = () => {
      const preferredGender = currentUser.preferredMatchGender ?? "any";
      const preferredAgeRange = currentUser.preferredMatchAgeRange ?? "any";
      const advancedMatchingEnabled =
        serverStore.isUserPremiumActive(currentUser) &&
        serverStore.getPremiumSettings().features.advancedMatching;
      // Expired/downgraded Premium users keep access to basic matching; stale
      // advanced filters are ignored server-side rather than blocking the queue.
      return advancedMatchingEnabled
        ? { preferredGender, preferredAgeRange }
        : { preferredGender: "any" as const, preferredAgeRange: "any" as const };
    };

    const enforceRandomChatRateLimit = async (
      action: string,
      limit: number,
      windowSeconds: number,
    ) => {
      if (!isPersistentAuthConfigured()) return;
      const result = await consumeApiRateLimit({
        scope: "random-chat-" + action,
        identifier: currentUser.id,
        limit,
        windowSeconds,
      });
      if (!result.allowed) {
        throw new AppError(
          429,
          "Too many Random Chat actions. Please wait before trying again.",
          "RATE_LIMITED",
          { retryAfterSeconds: result.retryAfterSeconds },
        );
      }
    };

    if (method === "GET" && path === "/api/random-chat/active") {
      const session = isPersistentRandomChatEnabled()
        ? await getPersistentActiveRandomChat(currentUser.id)
        : serverStore.getActiveRandomChat(currentUser);
      return jsonResponse({ session });
    }

    if (method === "POST" && path === "/api/random-chat/join") {
      await enforceRandomChatRateLimit("join", 8, 60);
      const prefs = randomChatPreferences();
      const result = isPersistentRandomChatEnabled()
        ? await joinPersistentRandomChat({
            userId: currentUser.id,
            preferredGender: prefs.preferredGender,
            preferredAgeRange: prefs.preferredAgeRange,
          })
        : serverStore.joinRandomChatQueue(currentUser, undefined, prefs);
      return jsonResponse(result);
    }

    if (method === "POST" && path === "/api/random-chat/leave") {
      await enforceRandomChatRateLimit("leave", 12, 60);
      if (isPersistentRandomChatEnabled()) {
        await leavePersistentRandomChatQueue(currentUser.id);
      } else {
        serverStore.leaveRandomChatQueue(currentUser);
      }
      return jsonResponse({ ok: true });
    }

    if (method === "POST" && path === "/api/random-chat/queue-heartbeat") {
      await enforceRandomChatRateLimit("heartbeat", 60, 60);
      const result = isPersistentRandomChatEnabled()
        ? await heartbeatPersistentRandomChat(currentUser.id)
        : serverStore.heartbeatRandomChatQueue(currentUser);
      return jsonResponse(result);
    }

    if (method === "POST" && path === "/api/random-chat/next") {
      await enforceRandomChatRateLimit("skip", 10, 60);
      const body = await readJson<{ sessionId?: string }>(request).catch(() => ({
        sessionId: undefined,
      }));
      const prefs = randomChatPreferences();
      const result = isPersistentRandomChatEnabled()
        ? await nextPersistentRandomChat(currentUser.id, body.sessionId, prefs)
        : serverStore.nextRandomChat(currentUser, body.sessionId, prefs);
      return jsonResponse(result);
    }

    const rcActionMatch = path.match(/^\/api\/random-chat\/([^/]+)\/(message|end)$/);
    if (method === "POST" && rcActionMatch && rcActionMatch[1] && rcActionMatch[2]) {
      const sessionId = decodeURIComponent(rcActionMatch[1]);
      if (rcActionMatch[2] === "message") {
        await enforceRandomChatRateLimit("message", 20, 10);
        const body = await readJson<{ body?: string }>(request);
        const message = isPersistentRandomChatEnabled()
          ? await sendPersistentRandomChatMessage(currentUser.id, sessionId, body.body ?? "")
          : serverStore.sendRandomChatMessage(currentUser, sessionId, body.body ?? "");
        return jsonResponse({ message }, 201);
      }
      const body = await readJson<{ reason?: string }>(request).catch(() => ({ reason: "ended" }));
      if (isPersistentRandomChatEnabled()) {
        await endPersistentRandomChatSession(currentUser.id, sessionId, body.reason);
      } else {
        serverStore.endRandomChatSession(currentUser, sessionId, body.reason);
      }
      return jsonResponse({ ok: true });
    }

    // ==================== WALLET: ADMIN-APPROVED BALANCE CREDITS ====================
    if (method === "GET" && path === "/api/wallet") {
      if (currentUser.isGuest) {
        throw new AppError(401, "Create an account to use the wallet.", "REGISTRATION_REQUIRED");
      }
      if (isStagingTestCreditModeEnabled()) {
        return jsonResponse(
          getStagingTestWalletOverview({
            email: currentUser.email,
            userId: currentUser.id,
            username: currentUser.username,
          }),
        );
      }
      return jsonResponse(await getWalletOverviewData(currentUser.email));
    }

    if (method === "POST" && path === "/api/wallet/credit-requests") {
      if (currentUser.isGuest) {
        throw new AppError(
          401,
          "Create an account before requesting wallet credit.",
          "REGISTRATION_REQUIRED",
        );
      }
      const body = await readJson<{
        amountInr?: number;
        reason?: string;
        utrNumber?: string;
      }>(request);
      const cleanUtr = (body.utrNumber ?? "").trim().toUpperCase().replace(/\s+/g, "");
      if (!/^[A-Z0-9]{10,24}$/.test(cleanUtr)) {
        throw new AppError(
          400,
          "Please enter a valid 10–24 character UTR / UPI transaction reference.",
          "INVALID_UTR",
        );
      }
      if (isStagingTestCreditModeEnabled()) {
        const requestItem = requestStagingTestWalletCredit({
          email: currentUser.email,
          userId: currentUser.id,
          username: currentUser.username,
          amountInr: Number(body.amountInr ?? 0),
          reason: body.reason ?? "",
          utrNumber: cleanUtr,
        });
        return jsonResponse({ request: requestItem }, 201);
      }
      await refreshWebsiteSettingsFromPersistence();
      if (!serverStore.getPublicWebsiteConfig().paymentSummary.upiEnabled) {
        throw new AppError(
          503,
          "Manual UPI payments are not configured. No wallet-credit request can be accepted.",
          "UPI_NOT_CONFIGURED",
        );
      }
      const creditRequest = await requestWalletCredit({
        email: currentUser.email,
        userId: currentUser.id,
        username: currentUser.username,
        amountInr: Number(body.amountInr ?? 0),
        reason: body.reason ?? "",
        utrNumber: cleanUtr,
      });
      return jsonResponse({ request: creditRequest }, 201);
    }

    if (method === "POST" && path === "/api/wallet/topup/order") {
      const body = await readJson<{ amountInr?: number }>(request);
      const res = serverStore.createWalletTopupOrder(currentUser, {
        amountInr: Number(body.amountInr ?? 0),
      });
      return jsonResponse(res, 201);
    }

    if (method === "POST" && path === "/api/wallet/topup/test-confirm") {
      const body = await readJson<{ orderId?: string }>(request);
      return jsonResponse(serverStore.confirmTestGatewayOrder(currentUser, body.orderId ?? ""));
    }

    if (method === "POST" && path === "/api/wallet/topup/upi") {
      const body = await readJson<{
        amountInr?: number;
        utrNumber?: string;
        paymentApp?: string;
      }>(request);
      const res = serverStore.submitWalletUpiTopup(currentUser, {
        amountInr: Number(body.amountInr ?? 0),
        utrNumber: body.utrNumber ?? "",
        ...(body.paymentApp !== undefined ? { paymentApp: body.paymentApp } : {}),
      });
      return jsonResponse(res, 201);
    }

    if (method === "POST" && path === "/api/premium/pay-wallet") {
      const body = await readJson<{ idempotencyKey?: string }>(request).catch(() => ({
        idempotencyKey: undefined,
      }));
      return jsonResponse(serverStore.payPremiumFromWallet(currentUser, body.idempotencyKey));
    }

    // ==================== PREMIUM & USER-CREATED GROUPS ====================
    if (method === "GET" && path === "/api/groups/mine") {
      if (isPersistentAuthConfigured()) {
        const groups = await listPersistentGroups(currentUser);
        return jsonResponse({
          groups: groups.filter((group) => group.myMembershipStatus === "active"),
        });
      }
      return jsonResponse({ groups: serverStore.getUserJoinedGroups(currentUser) });
    }

    if (method === "POST" && path === "/api/groups") {
      const body = await readJson<{
        name?: string;
        description?: string;
        category?: string;
        visibility?: GroupVisibility;
        coverImageUrl?: string | null;
        rules?: string[];
        entryFeeInr?: number;
        idempotencyKey?: string;
      }>(request);
      if (isPersistentAuthConfigured()) {
        if (body.entryFeeInr !== undefined && Number(body.entryFeeInr) !== 0) {
          throw new AppError(
            400,
            "Only an administrator can set a Group entry fee after the Group is created.",
            "ADMIN_CONFIGURED_FEE_REQUIRED",
          );
        }
        const result = await createPersistentGroup({
          user: currentUser,
          name: body.name ?? "",
          description: body.description ?? "",
          category: body.category ?? "Community",
          visibility: body.visibility === "private" ? "private" : "public",
          coverImageUrl: body.coverImageUrl ?? null,
          rules: body.rules ?? [],
        });
        return jsonResponse(result, 201);
      }
      const res = serverStore.createUserGroup(currentUser, {
        name: body.name ?? "",
        description: body.description ?? "",
        category: body.category ?? "Community",
        ...(body.visibility !== undefined ? { visibility: body.visibility } : {}),
        ...(body.coverImageUrl !== undefined ? { coverImageUrl: body.coverImageUrl } : {}),
        ...(body.rules !== undefined ? { rules: body.rules } : {}),
        ...(body.entryFeeInr !== undefined ? { entryFeeInr: body.entryFeeInr } : {}),
        ...(body.idempotencyKey !== undefined ? { idempotencyKey: body.idempotencyKey } : {}),
      });
      return jsonResponse(res, 201);
    }

    const groupDetailMatch = path.match(/^\/api\/groups\/([^/]+)$/);
    if (method === "GET" && groupDetailMatch && groupDetailMatch[1]) {
      const groupId = decodeURIComponent(groupDetailMatch[1]);
      return jsonResponse(
        isPersistentAuthConfigured()
          ? await getPersistentGroupDetail(currentUser, groupId)
          : serverStore.getGroupDetail(currentUser, groupId),
      );
    }

    const groupActionMatch = path.match(
      /^\/api\/groups\/([^/]+)\/(join|leave|messages|report|moderate)$/,
    );
    if (method === "POST" && groupActionMatch && groupActionMatch[1] && groupActionMatch[2]) {
      const groupId = decodeURIComponent(groupActionMatch[1]);
      const action = groupActionMatch[2];
      if (action === "join") {
        const body = await readJson<{ idempotencyKey?: string }>(request).catch(() => ({
          idempotencyKey: undefined,
        }));
        return jsonResponse(
          isPersistentAuthConfigured()
            ? await joinPersistentGroup(currentUser, groupId)
            : serverStore.joinGroup(currentUser, groupId, body.idempotencyKey),
        );
      }
      if (action === "leave") {
        if (isPersistentAuthConfigured()) {
          await leavePersistentGroup(currentUser, groupId);
        } else {
          serverStore.leaveGroup(currentUser, groupId);
        }
        return jsonResponse({ ok: true });
      }
      if (action === "messages") {
        const body = await readJson<{ body?: string }>(request);
        if (isPersistentAuthConfigured()) {
          const message = await sendPersistentGroupMessage(currentUser, groupId, body.body ?? "");
          const detail = await getPersistentGroupDetail(currentUser, groupId);
          serverStore.publishPersistentGroupMessage(
            message,
            detail.members.map((member) => member.userId),
          );
          return jsonResponse({ message }, 201);
        }
        const message = serverStore.sendGroupMessage(currentUser, groupId, body.body ?? "");
        return jsonResponse({ message }, 201);
      }
      if (action === "report") {
        const body = await readJson<{
          messageId?: string | null;
          reason?: string;
          details?: string;
        }>(request);
        const report = isPersistentAuthConfigured()
          ? await reportPersistentGroup(currentUser, groupId, {
              ...(body.messageId !== undefined ? { messageId: body.messageId } : {}),
              reason: body.reason ?? "",
              ...(body.details !== undefined ? { details: body.details } : {}),
            })
          : serverStore.reportGroup(currentUser, groupId, {
              ...(body.messageId !== undefined ? { messageId: body.messageId } : {}),
              reason: body.reason ?? "",
              ...(body.details !== undefined ? { details: body.details } : {}),
            });
        return jsonResponse({ report }, 201);
      }
      if (action === "moderate") {
        const body = await readJson<{
          action?: "approve_member" | "decline_member" | "remove_member" | "delete_message";
          targetUserId?: string;
          messageId?: string;
        }>(request);
        if (!body.action) {
          throw new AppError(400, "Moderation action is required.", "MISSING_ACTION");
        }
        if (isPersistentAuthConfigured()) {
          await moderatePersistentGroup({
            actor: currentUser,
            groupId,
            action: body.action,
            ...(body.targetUserId !== undefined ? { targetUserId: body.targetUserId } : {}),
            ...(body.messageId !== undefined ? { messageId: body.messageId } : {}),
          });
        } else {
          serverStore.ownerModerateGroup(currentUser, groupId, {
            action: body.action,
            ...(body.targetUserId !== undefined ? { targetUserId: body.targetUserId } : {}),
            ...(body.messageId !== undefined ? { messageId: body.messageId } : {}),
          });
        }
        return jsonResponse({ ok: true });
      }
    }

    // ==================== REFERRALS ====================
    if (method === "GET" && path === "/api/referrals") {
      const overview = serverStore.getReferralOverview(currentUser);
      if (!isPersistentAuthConfigured()) return jsonResponse(overview);

      const referrals = await getPersistentReferralRecordsForUser(currentUser.id);
      const rewarded = referrals.filter((referral) => referral.status === "rewarded");
      return jsonResponse({
        ...overview,
        totalReferrals: referrals.length,
        pendingReferrals: referrals.filter((referral) => referral.status === "pending").length,
        rewardedReferrals: rewarded.length,
        totalEarnedInr: rewarded.reduce((total, referral) => total + referral.rewardAmountInr, 0),
        referrals,
      });
    }

    // ==================== ABUSE REPORTS ====================
    if (method === "POST" && path === "/api/reports/call") {
      const body = await readJson<{
        source?: CallReport["source"];
        reportedUserId?: string;
        callId?: string | null;
        callType?: CallReport["callType"];
        reason?: string;
        details?: string;
      }>(request);
      const source = body.source ?? "friend_call";
      if (!["friend_call", "random_video", "profile"].includes(source)) {
        throw new AppError(400, "Invalid report source.", "INVALID_SOURCE");
      }
      if (typeof body.reportedUserId !== "string" || !body.reportedUserId.trim()) {
        throw new AppError(400, "Choose a user to report.", "INVALID_TARGET");
      }
      if (body.reportedUserId.trim() === currentUser.id) {
        throw new AppError(400, "You cannot report yourself.", "INVALID_TARGET");
      }
      if (
        typeof body.reason !== "string" ||
        !body.reason.trim() ||
        body.reason.trim().length > 120
      ) {
        throw new AppError(400, "Please provide a short report reason.", "INVALID_REASON");
      }
      if (body.details !== undefined && typeof body.details !== "string") {
        throw new AppError(400, "Report details must be text.", "INVALID_DETAILS");
      }
      if (typeof body.details === "string" && body.details.trim().length > 1000) {
        throw new AppError(
          400,
          "Report details must be 1000 characters or fewer.",
          "INVALID_DETAILS",
        );
      }
      if (
        body.callId !== undefined &&
        body.callId !== null &&
        (typeof body.callId !== "string" || body.callId.length > 120)
      ) {
        throw new AppError(400, "Invalid call reference.", "INVALID_CALL_REFERENCE");
      }
      if (
        body.callType !== undefined &&
        body.callType !== null &&
        !["audio", "video", "random_video"].includes(body.callType)
      ) {
        throw new AppError(400, "Invalid call type.", "INVALID_CALL_TYPE");
      }
      const reportInput = {
        source,
        reportedUserId: body.reportedUserId.trim(),
        callId: body.callId ?? null,
        callType: body.callType ?? null,
        reason: body.reason.trim(),
        details: (body.details ?? "").trim(),
      };
      const report = isPersistentAuthConfigured()
        ? await createPersistentUserReport(currentUser, reportInput)
        : serverStore.submitCallReport(currentUser, reportInput);
      return jsonResponse({ report }, 201);
    }

    // ==================== ADMIN CONTROLS ====================
    if (method === "POST" && path === "/api/admin/claim") {
      const body = await readJson<{ passcode?: string }>(request).catch(() => ({
        passcode: undefined,
      }));
      const updated = serverStore.claimAdmin(currentUser, body.passcode);
      return jsonResponse({ user: updated });
    }

    if (method === "POST" && path === "/api/admin/claim-super-admin") {
      const body = await readJson<{ confirmSecret?: string }>(request).catch(() => ({
        confirmSecret: undefined,
      }));
      const updated = serverStore.claimSuperAdmin(currentUser, body.confirmSecret);
      return jsonResponse({ user: updated });
    }

    if (method === "GET" && path === "/api/admin/overview") {
      if (isPersistentAuthConfigured()) {
        serverStore.requireSupport(currentUser);
        const accounts = await listPersistentAppAccountsForAdmin();
        for (const account of accounts) {
          serverStore.hydratePersistentAccount(account.profile_data, account.password_hash);
        }
      }
      const overview = serverStore.getAdminOverview(currentUser);
      const canReviewGroups =
        currentUser.role === "super_admin" ||
        currentUser.role === "admin" ||
        currentUser.role === "moderator";
      const groupData = isPersistentAuthConfigured()
        ? {
            groups: await listPersistentGroups(
              currentUser,
              currentUser.role === "super_admin" || currentUser.role === "admin",
            ),
            groupReports: canReviewGroups ? await listPersistentGroupReports() : [],
            reports: canReviewGroups ? await listPersistentUserReports() : [],
          }
        : {};
      const canSeeFinance = currentUser.role === "super_admin" || currentUser.role === "admin";
      const emptyWalletData = {
        wallets: [],
        walletTransactions: [],
        walletCreditRequests: [],
      };
      const persistentWalletData =
        (canSeeFinance && !isStagingTestCreditModeEnabled() ? await listAdminWalletData() : null) ??
        emptyWalletData;
      const stagingWalletData =
        canSeeFinance && isStagingTestCreditModeEnabled()
          ? listStagingTestWalletAdminData()
          : emptyWalletData;
      const walletData = {
        wallets: [...persistentWalletData.wallets, ...stagingWalletData.wallets],
        walletTransactions: [
          ...persistentWalletData.walletTransactions,
          ...stagingWalletData.walletTransactions,
        ],
        walletCreditRequests: [
          ...persistentWalletData.walletCreditRequests,
          ...stagingWalletData.walletCreditRequests,
        ],
      };
      const durablePremiumRequests = isStagingTesterModeEnabled()
        ? []
        : isPersistentAuthConfigured() && canSeeFinance
          ? await listPersistentPremiumPaymentRequests()
          : overview.premiumRequests;
      const durableReferrals =
        isPersistentAuthConfigured() && canSeeFinance
          ? await listPersistentReferralRecordsForAdmin()
          : overview.referrals;
      const approvedPremiumRequests = durablePremiumRequests.filter(
        (item) => item.status === "approved",
      );
      const premiumStats = {
        ...overview.premiumStats,
        pendingPaymentRequests: durablePremiumRequests.filter((item) => item.status === "pending")
          .length,
        approvedPaymentRequests: approvedPremiumRequests.length,
        totalRevenueInr: approvedPremiumRequests.reduce((sum, item) => sum + item.amountInr, 0),
      };
      return jsonResponse({
        ...overview,
        premiumRequests: durablePremiumRequests,
        referrals: durableReferrals,
        premiumStats,
        ...groupData,
        ...walletData,
        envStatus: getSafeCallingEnvStatus(serverStore.getCallingSettings()),
      });
    }

    if (method === "PATCH" && path === "/api/admin/calling-settings") {
      const body = await readJson<{
        audioCallingEnabled?: boolean;
        videoCallingEnabled?: boolean;
        randomVideoEnabled?: boolean;
        providerMode?: CallingProviderMode;
        stunUrls?: string[];
        turnUrls?: string[];
        maxRingSeconds?: number;
      }>(request);
      const settings = serverStore.updateCallingSettings(currentUser, body);
      return jsonResponse({ callingSettings: settings });
    }

    if (method === "PATCH" && path === "/api/admin/moderation-settings") {
      const body = await readJson<Partial<ModerationSettings>>(request);
      const moderationSettings = serverStore.updateModerationSettings(currentUser, body);
      return jsonResponse({ moderationSettings });
    }

    if (method === "POST" && path === "/api/admin/sessions/terminate") {
      const body = await readJson<{ kind?: "call" | "random_video"; sessionId?: string }>(request);
      serverStore.adminTerminateSession(
        currentUser,
        body.kind === "random_video" ? "random_video" : "call",
        body.sessionId ?? "",
      );
      return jsonResponse({ ok: true });
    }

    const adminRoleMatch = path.match(/^\/api\/admin\/roles\/([^/]+)$/);
    if (method === "PATCH" && adminRoleMatch && adminRoleMatch[1]) {
      const targetId = decodeURIComponent(adminRoleMatch[1]);
      const body = await readJson<{ role?: UserRole; confirmSecret?: string }>(request);
      if (!body.role) {
        throw new AppError(400, "Role is required.", "MISSING_ROLE");
      }
      await hydratePersistentAccountIfMissing(targetId);
      const user = serverStore.adminAssignRole(
        currentUser,
        targetId,
        body.role,
        body.confirmSecret,
      );
      persistenceUserIds.add(targetId);
      return jsonResponse({ user });
    }

    const adminUserAuditMatch = path.match(/^\/api\/admin\/users\/([^/]+)\/audit$/);
    if (method === "GET" && adminUserAuditMatch && adminUserAuditMatch[1]) {
      serverStore.requireModerator(currentUser);
      const targetId = decodeURIComponent(adminUserAuditMatch[1]);
      const logs = serverStore.auditLogs.filter((l) => l.targetId === targetId);
      return jsonResponse({ logs });
    }

    const adminUserMatch = path.match(/^\/api\/admin\/users\/([^/]+)$/);
    if (method === "PATCH" && adminUserMatch && adminUserMatch[1]) {
      const targetId = decodeURIComponent(adminUserMatch[1]);
      const body = await readJson<{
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
      }>(request);
      if (body.ageGroup !== undefined) {
        throw new AppError(
          403,
          "Age-group changes require verified age assurance and cannot be changed by manual moderation.",
          "AGE_ASSURANCE_REQUIRED",
        );
      }
      await hydratePersistentAccountIfMissing(targetId);
      const targetBefore = serverStore.users.get(targetId);
      if (!targetBefore) throw new AppError(404, "User not found.", "USER_NOT_FOUND");
      const shouldPersistBan =
        body.isBanned !== undefined ||
        body.accountStatus === "banned" ||
        (body.accountStatus === "active" && targetBefore.accountStatus === "banned");
      if (targetBefore.isGuest && (body.accountStatus === "banned" || body.isBanned === true)) {
        throw new AppError(
          400,
          "Permanent bans require a registered account. Use a temporary restriction for guests.",
          "REGISTERED_ACCOUNT_REQUIRED",
        );
      }
      const previousStatus = targetBefore.accountStatus;
      const previousReason = targetBefore.moderationReason;
      const user = serverStore.updateUserRestriction(currentUser, targetId, body);
      persistenceUserIds.add(targetId);

      if (shouldPersistBan && !targetBefore.isGuest) {
        try {
          await setPersistentAccountBan({
            email: targetBefore.email,
            userId: targetBefore.id,
            username: targetBefore.username,
            isBanned: user.accountStatus === "banned" || user.isBanned,
            reason: body.moderationReason ?? previousReason ?? "",
            adminEmail: currentUser.email,
          });
        } catch (error) {
          serverStore.updateUserRestriction(currentUser, targetId, {
            accountStatus: previousStatus,
            moderationReason: previousReason,
          });
          throw error;
        }
      }
      return jsonResponse({ user });
    }

    const adminReportMatch = path.match(/^\/api\/admin\/reports\/([^/]+)$/);
    if (method === "PATCH" && adminReportMatch && adminReportMatch[1]) {
      const reportId = decodeURIComponent(adminReportMatch[1]);
      const body = await readJson<{
        status?: CallReportStatus;
        adminNotes?: string;
        restrictCalls?: boolean;
        restrictRandomVideo?: boolean;
        banUser?: boolean;
      }>(request);
      for (const flag of [body.restrictCalls, body.restrictRandomVideo, body.banUser]) {
        if (flag !== undefined && typeof flag !== "boolean") {
          throw new AppError(400, "Moderation actions must be true or false.", "INVALID_ACTION");
        }
      }
      if (body.adminNotes !== undefined && typeof body.adminNotes !== "string") {
        throw new AppError(400, "Moderator notes must be text.", "INVALID_ADMIN_NOTES");
      }
      const reviewInput = {
        admin: currentUser,
        reportId,
        status: body.status ?? "reviewed",
        ...(body.adminNotes !== undefined ? { adminNotes: body.adminNotes } : {}),
        ...(body.restrictCalls !== undefined ? { restrictCalls: body.restrictCalls } : {}),
        ...(body.restrictRandomVideo !== undefined
          ? { restrictRandomVideo: body.restrictRandomVideo }
          : {}),
        ...(body.banUser !== undefined ? { banUser: body.banUser } : {}),
      };
      const report = isPersistentAuthConfigured()
        ? await reviewPersistentUserReport(reviewInput)
        : serverStore.reviewCallReport(currentUser, reportId, {
            status: reviewInput.status,
            ...(reviewInput.adminNotes !== undefined ? { adminNotes: reviewInput.adminNotes } : {}),
            ...(reviewInput.restrictCalls !== undefined
              ? { restrictCalls: reviewInput.restrictCalls }
              : {}),
            ...(reviewInput.restrictRandomVideo !== undefined
              ? { restrictRandomVideo: reviewInput.restrictRandomVideo }
              : {}),
            ...(reviewInput.banUser !== undefined ? { banUser: reviewInput.banUser } : {}),
          });
      return jsonResponse({ report });
    }

    const adminAgeReqMatch = path.match(/^\/api\/admin\/age-requests\/([^/]+)$/);
    if (method === "PATCH" && adminAgeReqMatch && adminAgeReqMatch[1]) {
      const reqId = decodeURIComponent(adminAgeReqMatch[1]);
      const body = await readJson<{ status?: "approved" | "rejected"; adminNotes?: string }>(
        request,
      );
      const requestItem = serverStore.reviewAgeSupportRequest(currentUser, reqId, {
        status: body.status === "approved" ? "approved" : "rejected",
        ...(body.adminNotes !== undefined ? { adminNotes: body.adminNotes } : {}),
      });
      return jsonResponse({ request: requestItem });
    }

    if (method === "PATCH" && path === "/api/admin/premium-settings") {
      const body = await readJson<{
        priceInr?: number;
        durationDays?: number;
        upiId?: string;
        payeeName?: string;
        qrImageUrl?: string | null;
        premiumEnabled?: boolean;
        features?: Partial<PremiumFeatureFlags>;
      }>(request);
      const premiumSettings = serverStore.updatePremiumSettings(currentUser, body);
      return jsonResponse({ premiumSettings });
    }

    const adminPremReqMatch = path.match(/^\/api\/admin\/premium-requests\/([^/]+)$/);
    if (method === "PATCH" && adminPremReqMatch && adminPremReqMatch[1]) {
      const reqId = decodeURIComponent(adminPremReqMatch[1]);
      const body = await readJson<{
        status?: "approved" | "rejected";
        adminNotes?: string;
        extendDays?: number;
        paymentVerified?: boolean;
      }>(request);
      if (body.status !== "approved" && body.status !== "rejected") {
        throw new AppError(400, "Choose an approval or rejection status.", "INVALID_REVIEW_STATUS");
      }
      if (body.status === "approved" && body.paymentVerified !== true) {
        throw new AppError(
          400,
          "Independently verify the payment in the receiving account before approving this request.",
          "PAYMENT_VERIFICATION_REQUIRED",
        );
      }
      if (isStagingTesterModeEnabled()) {
        throw new AppError(
          403,
          "Paid Premium payment review is disabled in staging tester mode. Use the admin test-entitlement control instead.",
          "STAGING_PREMIUM_PAYMENT_DISABLED",
        );
      }
      if (isPersistentAuthConfigured()) {
        serverStore.requireAdmin(currentUser);
        const result = await reviewPersistentPremiumPaymentRequest({
          requestId: reqId,
          status: body.status === "approved" ? "approved" : "rejected",
          ...(body.adminNotes !== undefined ? { adminNotes: body.adminNotes } : {}),
          extendDays: body.extendDays ?? serverStore.getPremiumSettings().durationDays,
          adminEmail: currentUser.email,
          paymentVerified: body.paymentVerified === true,
        });
        return jsonResponse(result);
      }
      const result = serverStore.reviewPremiumPaymentRequest(currentUser, reqId, {
        status: body.status,
        ...(body.adminNotes !== undefined ? { adminNotes: body.adminNotes } : {}),
        ...(body.extendDays !== undefined ? { extendDays: body.extendDays } : {}),
      });
      return jsonResponse(result);
    }

    const adminUserPremMatch = path.match(/^\/api\/admin\/users\/([^/]+)\/premium$/);
    if (method === "POST" && adminUserPremMatch && adminUserPremMatch[1]) {
      const targetId = decodeURIComponent(adminUserPremMatch[1]);
      const body = await readJson<{
        action?: "activate" | "extend" | "revoke";
        days?: number;
      }>(request);
      const premiumAction = body.action ?? "activate";
      if (!["activate", "extend", "revoke"].includes(premiumAction)) {
        throw new AppError(400, "Invalid Premium action.", "INVALID_ACTION");
      }
      await hydratePersistentAccountIfMissing(targetId);
      const target = serverStore.users.get(targetId);
      if (isStagingTesterModeEnabled()) {
        if (!target || !isStagingTesterEmail(target.email)) {
          throw new AppError(
            403,
            "Staging Premium test access can only be granted to allowlisted tester accounts.",
            "STAGING_PREMIUM_TESTER_ONLY",
          );
        }
        const user = serverStore.adminManageStagingTestPremium(currentUser, targetId, {
          action: premiumAction,
          ...(body.days !== undefined ? { days: body.days } : {}),
        });
        if (isPersistentAuthConfigured()) persistenceUserIds.add(targetId);
        return jsonResponse({ user, stagingTestEntitlement: true });
      }
      const user = serverStore.adminManageUserPremium(currentUser, targetId, {
        action: premiumAction,
        ...(body.days !== undefined ? { days: body.days } : {}),
      });
      if (isPersistentAuthConfigured()) persistenceUserIds.add(targetId);
      return jsonResponse({ user });
    }

    const adminSupportMatch = path.match(/^\/api\/admin\/premium-support\/([^/]+)$/);
    if (method === "PATCH" && adminSupportMatch && adminSupportMatch[1]) {
      const ticketId = decodeURIComponent(adminSupportMatch[1]);
      const body = await readJson<{
        status?: "open" | "in_progress" | "resolved";
        adminReply?: string;
      }>(request);
      const ticket = serverStore.replyPremiumSupportTicket(currentUser, ticketId, {
        status:
          body.status === "resolved"
            ? "resolved"
            : body.status === "in_progress"
              ? "in_progress"
              : "open",
        ...(body.adminReply !== undefined ? { adminReply: body.adminReply } : {}),
      });
      return jsonResponse({ ticket });
    }

    // ==================== ADMIN WALLET, GROUPS, REFERRALS, ADS & DOWNLOAD ====================
    const adminWalletTxActionMatch = path.match(
      /^\/api\/admin\/wallet\/transactions\/([^/]+)\/(review|refund)$/,
    );
    if (
      method === "POST" &&
      adminWalletTxActionMatch &&
      adminWalletTxActionMatch[1] &&
      adminWalletTxActionMatch[2]
    ) {
      const txId = decodeURIComponent(adminWalletTxActionMatch[1]);
      if (adminWalletTxActionMatch[2] === "review") {
        const body = await readJson<{ status?: "approved" | "rejected"; adminNotes?: string }>(
          request,
        );
        return jsonResponse(
          serverStore.adminReviewWalletTopup(currentUser, txId, {
            status: body.status === "approved" ? "approved" : "rejected",
            ...(body.adminNotes !== undefined ? { adminNotes: body.adminNotes } : {}),
          }),
        );
      }
      const body = await readJson<{ reason?: string }>(request).catch(() => ({
        reason: "Admin refund",
      }));
      return jsonResponse(serverStore.adminRefundWalletTransaction(currentUser, txId, body.reason));
    }

    if (method === "POST" && path === "/api/admin/wallet/adjust") {
      serverStore.requireAdmin(currentUser);
      if (isStagingTestCreditModeEnabled()) {
        throw new AppError(
          403,
          "Cash wallet adjustments are disabled in staging test-credit mode.",
          "STAGING_TEST_WALLET_ISOLATED",
        );
      }
      const body = await readJson<{
        userId?: string;
        kind?: "credit" | "debit";
        amountInr?: number;
        reason?: string;
        idempotencyKey?: string;
      }>(request);
      await hydratePersistentAccountIfMissing(body.userId ?? "");
      const target = serverStore.users.get(body.userId ?? "");
      if (target?.isGuest) {
        throw new AppError(404, "Registered user not found.", "USER_NOT_FOUND");
      }
      const savedWalletTarget = await findWalletAccountByAppUserId(body.userId ?? "");
      const targetEmail = savedWalletTarget?.email ?? target?.email;
      const targetUserId = savedWalletTarget?.userId ?? target?.id;
      const targetUsername = savedWalletTarget?.username ?? target?.username;
      if (!targetEmail || !targetUserId || !targetUsername) {
        throw new AppError(404, "Registered wallet account not found.", "USER_NOT_FOUND");
      }
      const result = await adjustWalletBalance({
        email: targetEmail,
        userId: targetUserId,
        username: targetUsername,
        kind: body.kind === "debit" ? "debit" : "credit",
        amountInr: Number(body.amountInr ?? 0),
        reason: body.reason ?? "",
        idempotencyKey: body.idempotencyKey ?? crypto.randomUUID(),
        adminEmail: currentUser.email,
      });
      return jsonResponse(result);
    }

    const creditReviewMatch = path.match(
      /^\/api\/admin\/wallet\/credit-requests\/([^/]+)\/review$/,
    );
    if (method === "POST" && creditReviewMatch && creditReviewMatch[1]) {
      serverStore.requireAdmin(currentUser);
      const body = await readJson<{
        status?: "approved" | "rejected";
        adminNote?: string;
        paymentVerified?: boolean;
      }>(request);
      if (body.status !== "approved" && body.status !== "rejected") {
        throw new AppError(400, "Choose an approval or rejection status.", "INVALID_REVIEW_STATUS");
      }
      const requestId = decodeURIComponent(creditReviewMatch[1]);
      if (isStagingTestWalletRequestId(requestId)) {
        if (!isStagingTestCreditModeEnabled()) {
          throw new AppError(404, "Staging test credit request not found.", "NOT_FOUND");
        }
        return jsonResponse(
          reviewStagingTestWalletCreditRequest({
            requestId,
            approve: body.status === "approved",
            ...(body.adminNote !== undefined ? { adminNote: body.adminNote } : {}),
            adminEmail: currentUser.email,
          }),
        );
      }
      if (isStagingTestCreditModeEnabled()) {
        throw new AppError(
          403,
          "Only isolated staging test-credit requests can be reviewed in this mode.",
          "STAGING_TEST_WALLET_ISOLATED",
        );
      }
      if (body.status === "approved" && body.paymentVerified !== true) {
        throw new AppError(
          400,
          "Independently verify the payment in the receiving account before approving this request.",
          "PAYMENT_VERIFICATION_REQUIRED",
        );
      }
      const result = await reviewWalletCreditRequest({
        requestId,
        approve: body.status === "approved",
        ...(body.adminNote !== undefined ? { adminNote: body.adminNote } : {}),
        adminEmail: currentUser.email,
        paymentVerified: body.paymentVerified === true,
      });
      return jsonResponse(result);
    }

    const adminGroupMatch = path.match(/^\/api\/admin\/groups\/([^/]+)$/);
    if (method === "PATCH" && adminGroupMatch && adminGroupMatch[1]) {
      const groupId = decodeURIComponent(adminGroupMatch[1]);
      const body = await readJson<{
        entryFeeInr?: number;
        isEnabled?: boolean;
        status?: GroupStatus;
      }>(request);
      const group = isPersistentAuthConfigured()
        ? await adminUpdatePersistentGroup({ admin: currentUser, groupId, ...body })
        : serverStore.adminUpdateGroup(currentUser, groupId, body);
      return jsonResponse({ group });
    }

    const adminGroupReportMatch = path.match(/^\/api\/admin\/group-reports\/([^/]+)$/);
    if (method === "PATCH" && adminGroupReportMatch && adminGroupReportMatch[1]) {
      const reportId = decodeURIComponent(adminGroupReportMatch[1]);
      const body = await readJson<{
        status?: CallReportStatus;
        adminNotes?: string;
        suspendGroup?: boolean;
      }>(request);
      const reviewInput = {
        status: body.status ?? "reviewed",
        ...(body.adminNotes !== undefined ? { adminNotes: body.adminNotes } : {}),
        ...(body.suspendGroup !== undefined ? { suspendGroup: body.suspendGroup } : {}),
      };
      const report = isPersistentAuthConfigured()
        ? await reviewPersistentGroupReport({ admin: currentUser, reportId, ...reviewInput })
        : serverStore.adminReviewGroupReport(currentUser, reportId, reviewInput);
      return jsonResponse({ report });
    }

    const adminReferralReverseMatch = path.match(/^\/api\/admin\/referrals\/([^/]+)\/reverse$/);
    if (method === "POST" && adminReferralReverseMatch && adminReferralReverseMatch[1]) {
      const referralId = decodeURIComponent(adminReferralReverseMatch[1]);
      const body = await readJson<{ reason?: string }>(request).catch(() => ({
        reason: "Reversed by administrator",
      }));
      if (isPersistentAuthConfigured()) {
        serverStore.requireAdmin(currentUser);
        const result = await reversePersistentReferralReward({
          referralId,
          reason: body.reason ?? "Reversed by administrator",
          adminEmail: currentUser.email,
        });
        return jsonResponse(result);
      }
      return jsonResponse({
        referral: serverStore.adminReverseReferralReward(
          currentUser,
          referralId,
          body.reason ?? "Reversed by administrator",
        ),
      });
    }

    if (method === "PATCH" && path === "/api/admin/ads/settings") {
      const body = await readJson<{ adsEnabled?: boolean; providerMode?: AdProviderMode }>(request);
      return jsonResponse({ adConfig: serverStore.adminUpdateAdSettings(currentUser, body) });
    }

    if (method === "POST" && path === "/api/admin/ads/placements") {
      const body = await readJson<{
        id?: string;
        slot?: AdSlotLocation;
        title?: string;
        description?: string;
        ctaLabel?: string;
        targetUrl?: string;
        imageUrl?: string | null;
        providerPlacementId?: string | null;
        audience?: "all_safe" | "adult_only";
        isEnabled?: boolean;
      }>(request);
      return jsonResponse(
        {
          placement: serverStore.adminSaveAdPlacement(currentUser, {
            ...(body.id !== undefined ? { id: body.id } : {}),
            slot: body.slot ?? "homepage_banner",
            title: body.title ?? "",
            description: body.description ?? "",
            ...(body.ctaLabel !== undefined ? { ctaLabel: body.ctaLabel } : {}),
            targetUrl: body.targetUrl ?? "",
            ...(body.imageUrl !== undefined ? { imageUrl: body.imageUrl } : {}),
            ...(body.providerPlacementId !== undefined
              ? { providerPlacementId: body.providerPlacementId }
              : {}),
            ...(body.audience !== undefined ? { audience: body.audience } : {}),
            ...(body.isEnabled !== undefined ? { isEnabled: body.isEnabled } : {}),
          }),
        },
        201,
      );
    }

    const adminAdDeleteMatch = path.match(/^\/api\/admin\/ads\/placements\/([^/]+)$/);
    if (method === "DELETE" && adminAdDeleteMatch && adminAdDeleteMatch[1]) {
      const adId = decodeURIComponent(adminAdDeleteMatch[1]);
      serverStore.adminDeleteAdPlacement(currentUser, adId);
      return jsonResponse({ ok: true });
    }

    if (method === "PATCH" && path === "/api/admin/download-settings") {
      const body = await readJson<{
        version?: string;
        releaseNotes?: string;
        installInstructions?: string;
        announcement?: string;
        downloadUrl?: string | null;
        isPublished?: boolean;
      }>(request);
      const expectedVersion = serverStore.settingsVersions.download_maintenance;
      const previousValue = serverStore.getWebsiteSettingsSectionSnapshot("download_maintenance");
      const appDownloadSettings = serverStore.adminUpdateDownloadSettings(currentUser, body);
      const value = serverStore.getWebsiteSettingsSectionSnapshot("download_maintenance");
      await persistWebsiteSettingsSection({
        section: "download_maintenance",
        expectedVersion,
        previousValue,
        value,
        currentUser,
        note: "Updated Android app download release settings.",
      });
      return jsonResponse({ appDownloadSettings });
    }

    if (method === "GET" && path === "/api/admin/website-settings") {
      return jsonResponse({ websiteConfig: serverStore.getAdminWebsiteConfig(currentUser) });
    }

    const adminSettingsRestoreMatch = path.match(
      /^\/api\/admin\/website-settings\/restore\/([^/]+)$/,
    );
    if (method === "POST" && adminSettingsRestoreMatch && adminSettingsRestoreMatch[1]) {
      const historyId = decodeURIComponent(adminSettingsRestoreMatch[1]);
      const body = await readJson<{ confirmSecret?: string }>(request).catch(() => ({
        confirmSecret: undefined,
      }));
      const historyEntry = serverStore.settingsHistory.find((entry) => entry.id === historyId);
      if (!historyEntry) {
        throw new AppError(404, "Settings version not found.", "HISTORY_NOT_FOUND");
      }
      const section = historyEntry.section;
      const expectedVersion = serverStore.settingsVersions[section];
      const previousValue = serverStore.getWebsiteSettingsSectionSnapshot(section);
      const websiteConfig = serverStore.adminRestoreWebsiteSettingsVersion(
        currentUser,
        historyId,
        body.confirmSecret,
      );
      const value = serverStore.getWebsiteSettingsSectionSnapshot(section);
      await persistWebsiteSettingsSection({
        section,
        expectedVersion,
        previousValue,
        value,
        currentUser,
        note: `Restored settings version ${historyEntry.version}`,
      });
      return jsonResponse({ websiteConfig });
    }

    const adminSettingsSectionMatch = path.match(/^\/api\/admin\/website-settings\/([^/]+)$/);
    if (method === "PATCH" && adminSettingsSectionMatch && adminSettingsSectionMatch[1]) {
      const section = decodeURIComponent(adminSettingsSectionMatch[1]) as WebsiteSettingsSection;
      const validSections = new Set<WebsiteSettingsSection>([
        "branding",
        "chat_experience",
        "payments_bank",
        "referral_config",
        "group_config",
        "download_maintenance",
        "content_pages",
        "notification_config",
      ]);
      if (!validSections.has(section)) {
        throw new AppError(400, "Unknown website settings section.", "INVALID_SECTION");
      }
      const body = await readJson<{
        patch?: Record<string, unknown>;
        note?: string;
        confirmSecret?: string;
        [key: string]: unknown;
      }>(request);
      const { patch: explicitPatch, note, confirmSecret, ...rest } = body;
      const payloadPatch =
        explicitPatch && typeof explicitPatch === "object" ? explicitPatch : rest;
      const isPaymentDraft = section === "payments_bank";
      const patchToApply = isPaymentDraft ? safePaymentBankDraft(payloadPatch) : payloadPatch;
      const expectedVersion = serverStore.settingsVersions[section];
      const previousSnapshot = serverStore.getWebsiteSettingsSectionSnapshot(section);
      const previousValue = isPaymentDraft
        ? safePaymentBankDraft(previousSnapshot)
        : previousSnapshot;
      const changeNote = typeof note === "string" ? note : "";
      const websiteConfig = serverStore.adminUpdateWebsiteSettingsSection(
        currentUser,
        section,
        patchToApply,
        changeNote,
        typeof confirmSecret === "string" ? confirmSecret : undefined,
      );
      const currentSnapshot = serverStore.getWebsiteSettingsSectionSnapshot(section);
      const value = isPaymentDraft ? safePaymentBankDraft(currentSnapshot) : currentSnapshot;
      await persistWebsiteSettingsSection({
        section,
        expectedVersion,
        previousValue,
        value,
        currentUser,
        note: changeNote,
      });
      return jsonResponse({ websiteConfig });
    }

    if (method === "POST" && path === "/api/admin/announcements") {
      if (isPersistentAuthConfigured()) {
        throw new AppError(
          503,
          "Admin announcements are temporarily disabled until durable, retryable delivery is available.",
          "ANNOUNCEMENT_PERSISTENCE_REQUIRED",
        );
      }

      const body = await readJson<{
        title?: string;
        body?: string;
        targetUrl?: string;
        audience?: "all" | "adult" | "teen" | "premium";
      }>(request);
      return jsonResponse(
        serverStore.adminBroadcastAnnouncement(currentUser, {
          title: body.title ?? "",
          body: body.body ?? "",
          ...(body.targetUrl !== undefined ? { targetUrl: body.targetUrl } : {}),
          ...(body.audience !== undefined ? { audience: body.audience } : {}),
        }),
        201,
      );
    }

    return jsonResponse({ error: "API route not found." }, 404);
  } catch (error) {
    if (error instanceof AppError) {
      return jsonResponse(
        { error: error.message, code: error.code, ...(error.extra ?? {}) },
        error.status,
      );
    }
    console.error("[GirlLoop API Error]", error);
    return jsonResponse({ error: "Internal server error." }, 500);
  } finally {
    if (isPersistentAuthConfigured()) {
      for (const userId of persistenceUserIds) {
        const snapshot = serverStore.getPersistentAccountSnapshot(userId);
        if (snapshot) await persistPersistentAppAccount(snapshot);
      }
    }
  }
}
