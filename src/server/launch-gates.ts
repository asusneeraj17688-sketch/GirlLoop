/**
 * Production launch remains closed until age assurance, independent safety/privacy
 * review, and the documented backend/operations release gates are complete.
 *
 * These blockers are deliberately code-level, not environment-variable switches.
 * A deployment operator cannot make a self-declared age count as verified age,
 * or make missing persistence/operations work disappear by changing configuration.
 */
export const PRODUCTION_LAUNCH_BLOCKERS = [
  "AGE_ASSURANCE_PROVIDER_NOT_INTEGRATED",
  "TEEN_SAFETY_REVIEW_NOT_SIGNED_OFF",
  "PRIVACY_AND_JURISDICTION_REVIEW_NOT_SIGNED_OFF",
  "CORE_BACKEND_PERSISTENCE_AUDIT_NOT_COMPLETE",
  "ACCOUNT_RECOVERY_NOT_COMPLETE",
  "BACKUP_RESTORE_AND_ROLLBACK_NOT_VERIFIED",
  "MONITORING_AND_INCIDENT_RESPONSE_NOT_VERIFIED",
  "MULTI_INSTANCE_AND_CLIENT_QA_NOT_VERIFIED",
  "PRODUCTION_HOST_NOT_CONFIGURED",
] as const;

const SAFE_DURING_LAUNCH_HOLD = new Set([
  "GET /api/health",
  "GET /api/ready",
  "GET /api/site-config",
  "GET /api/download",
  "GET /api/auth/me",
  "POST /api/auth/logout",
  "POST /api/auth/logout-all",
  "POST /api/admin/bootstrap",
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

  // Admin APIs remain reachable during the public launch hold only so a
  // previously authenticated administrator can manage launch operations.
  // The API router enforces an administrator role before dispatching them.
  return (
    path.startsWith("/api/admin/") &&
    path !== "/api/admin/claim" &&
    path !== "/api/admin/claim-super-admin"
  );
}
