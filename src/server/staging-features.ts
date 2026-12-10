export const STAGING_RENDER_SERVICE_ID = "srv-dca1vh6k1f9s738gec9g";

export function isDedicatedStagingService(): boolean {
  return process.env["RENDER_SERVICE_ID"] === STAGING_RENDER_SERVICE_ID;
}

const STAGING_RESTRICTED_PREVIEW_METHODS = new Set(["GET /api/staging/preview-access"]);

const STAGING_FRIEND_ROUTE_METHODS = new Set([
  "GET /api/friends",
  "GET /api/friends/search",
  "POST /api/friends/request",
  "POST /api/friends/respond",
  "POST /api/friends/cancel",
  "POST /api/friends/remove",
  "POST /api/friends/block",
  "POST /api/friends/unblock",
  "GET /api/realtime/stream",
]);

function normalizedEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function isStagingTesterModeEnabled(): boolean {
  return (
    isDedicatedStagingService() &&
    process.env["NODE_ENV"] === "production" &&
    process.env["STAGING_LOGIN_ENABLED"] === "true" &&
    process.env["STAGING_TESTER_FEATURES_ENABLED"] === "true"
  );
}

export function isStagingTestCreditModeEnabled(): boolean {
  return isStagingTesterModeEnabled() && process.env["STAGING_TEST_CREDITS_ENABLED"] === "true";
}

/**
 * A separate, read-only UI preview for authenticated staging testers. It is
 * deliberately independent of age verification and never grants member APIs.
 */
export function isStagingRestrictedPreviewEnabled(): boolean {
  return (
    isStagingTesterModeEnabled() && process.env["STAGING_RESTRICTED_PREVIEW_ENABLED"] === "true"
  );
}

export function isStagingTesterEmail(email: string): boolean {
  if (!isStagingTesterModeEnabled()) return false;
  const normalized = normalizedEmail(email);
  if (!normalized) return false;
  return (process.env["STAGING_LOGIN_EMAILS"] ?? "")
    .split(",")
    .map((entry) => normalizedEmail(entry))
    .filter(Boolean)
    .includes(normalized);
}

export function isStagingMemberFeatureRoute(method: string, path: string): boolean {
  if (!isStagingTesterModeEnabled()) return false;
  const normalizedMethod = method.toUpperCase();

  if (STAGING_RESTRICTED_PREVIEW_METHODS.has(`${normalizedMethod} ${path}`)) return true;
  if (STAGING_FRIEND_ROUTE_METHODS.has(`${normalizedMethod} ${path}`)) return true;

  if (
    (normalizedMethod === "GET" || normalizedMethod === "POST") &&
    /^\/api\/messages\/[^/]+$/.test(path)
  ) {
    return true;
  }

  if (
    (normalizedMethod === "GET" &&
      (path === "/api/calls/active" || path === "/api/calls/history")) ||
    (normalizedMethod === "POST" &&
      (path === "/api/calls/ice-config" ||
        path === "/api/calls/start" ||
        /^\/api\/calls\/[^/]+\/(ringing|accept|decline|end|signal|heartbeat|reconnecting|connected)$/.test(
          path,
        )))
  ) {
    return true;
  }

  if (normalizedMethod === "GET" && path === "/api/premium/overview") return true;

  return (
    isStagingTestCreditModeEnabled() &&
    ((normalizedMethod === "GET" && path === "/api/wallet") ||
      (normalizedMethod === "POST" && path === "/api/wallet/credit-requests"))
  );
}

[executed on device: Neeraj-PC (219657e7-5196-4486-98c9-ee60c1241523)]