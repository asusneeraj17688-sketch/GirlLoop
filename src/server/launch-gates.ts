/**
 * Production launch remains closed until a real age-assurance integration and
 * independent teen-safety/privacy reviews have been completed.
 *
 * These are deliberately code-level blockers, not environment-variable switches:
 * a deployment operator cannot turn a self-declared age into verified age.
 */
export const PRODUCTION_LAUNCH_BLOCKERS = [
  "AGE_ASSURANCE_PROVIDER_NOT_INTEGRATED",
  "TEEN_SAFETY_REVIEW_NOT_SIGNED_OFF",
  "PRIVACY_AND_JURISDICTION_REVIEW_NOT_SIGNED_OFF",
] as const;

const SAFE_DURING_LAUNCH_HOLD = new Set([
  "GET /api/health",
  "GET /api/ready",
  "GET /api/site-config",
  "GET /api/download",
  "GET /api/auth/me",
  "POST /api/auth/logout",
  "POST /api/auth/logout-all",
  "POST /api/reports/call",
  "POST /api/admin/bootstrap",
  // Existing friend-only social features. Their database RPCs enforce
  // same-age relationships, accepted requests, account status, and blocks.
  "GET /api/friends",
  "GET /api/friends/search",
  "POST /api/friends/request",
  "POST /api/friends/respond",
  "POST /api/friends/cancel",
  "POST /api/friends/remove",
  "POST /api/friends/block",
  "POST /api/friends/unblock",
  "GET /api/realtime/stream",
  "GET /api/premium/overview",
  "POST /api/premium/requests",
]);

export function getProductionLaunchBlockers(): string[] {
  return [...PRODUCTION_LAUNCH_BLOCKERS];
}

export function isProductionLaunchHeld(): boolean {
  return process.env["NODE_ENV"] === "production" && PRODUCTION_LAUNCH_BLOCKERS.length > 0;
}

export function isSafeDuringProductionLaunchHold(method: string, path: string): boolean {
  const normalizedMethod = method.toUpperCase();
  if (SAFE_DURING_LAUNCH_HOLD.has(`${normalizedMethod} ${path}`)) return true;

  // A single friend conversation is available only through the authenticated
  // API router. Its persistent query/RPC checks require an accepted same-age
  // friendship and deny blocked or banned accounts.
  if (
    (normalizedMethod === "GET" || normalizedMethod === "POST") &&
    /^\/api\/messages\/[^/]+$/.test(path)
  ) {
    return true;
  }

  // Admin APIs remain reachable during the public launch hold only so a
  // previously authenticated administrator can manage launch operations.
  // The API router enforces an administrator role before dispatching them.
  return (
    path.startsWith("/api/admin/") &&
    path !== "/api/admin/claim" &&
    path !== "/api/admin/claim-super-admin"
  );
}

[executed on device: Neeraj-PC (219657e7-5196-4486-98c9-ee60c1241523)]