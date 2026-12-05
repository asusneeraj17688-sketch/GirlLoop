import { createHmac } from "node:crypto";
import { AppError } from "./store";
import { getSupabaseAdminClient } from "./supabase-admin";

export type ApiRateLimitResult = {
  allowed: boolean;
  retryAfterSeconds: number;
};

export async function consumeApiRateLimit(input: {
  scope: string;
  identifier: string;
  limit: number;
  windowSeconds: number;
}): Promise<ApiRateLimitResult> {
  const hashSecret = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!hashSecret) {
    throw new AppError(
      503,
      "This action is temporarily unavailable. Please try again shortly.",
      "RATE_LIMIT_SERVICE_UNAVAILABLE",
    );
  }
  const bucketHash = createHmac("sha256", hashSecret)
    .update(`girlloop-rate-v1:${input.scope}:${input.identifier}`, "utf8")
    .digest("hex");
  const { data, error } = await getSupabaseAdminClient().rpc("gl_api_rate_limit_consume", {
    p_bucket_hash: bucketHash,
    p_limit: input.limit,
    p_window_seconds: input.windowSeconds,
  });
  if (error) {
    console.error("[GirlLoop rate limit] Shared limiter unavailable", error);
    throw new AppError(
      503,
      "This action is temporarily unavailable. Please try again shortly.",
      "RATE_LIMIT_SERVICE_UNAVAILABLE",
    );
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row.allowed !== "boolean") {
    throw new AppError(
      503,
      "This action is temporarily unavailable. Please try again shortly.",
      "RATE_LIMIT_SERVICE_UNAVAILABLE",
    );
  }
  return {
    allowed: row.allowed,
    retryAfterSeconds:
      typeof row.retry_after_seconds === "number"
        ? Math.max(1, Math.ceil(row.retry_after_seconds))
        : input.windowSeconds,
  };
}
