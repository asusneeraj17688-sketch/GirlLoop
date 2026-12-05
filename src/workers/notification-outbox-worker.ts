import { createClient } from "@supabase/supabase-js";

type OutboxJob = {
  id: string;
  recipient_user_id: string;
  payload: Record<string, unknown>;
  attempts: number;
  lease_token: string;
};

const supabaseUrl = process.env["SUPABASE_URL"];
const serviceRoleKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
const pollIntervalMs = Number(process.env["NOTIFICATION_WORKER_POLL_MS"] ?? 3000);
const batchSize = Number(process.env["NOTIFICATION_WORKER_BATCH_SIZE"] ?? 25);
const leaseSeconds = Number(process.env["NOTIFICATION_WORKER_LEASE_SECONDS"] ?? 300);

if (!supabaseUrl?.startsWith("https://") || !serviceRoleKey) {
  throw new Error("Notification worker requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
}
if (!Number.isInteger(pollIntervalMs) || pollIntervalMs < 500 || pollIntervalMs > 30000) {
  throw new Error("NOTIFICATION_WORKER_POLL_MS must be an integer from 500 to 30000.");
}
if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 100) {
  throw new Error("NOTIFICATION_WORKER_BATCH_SIZE must be an integer from 1 to 100.");
}
if (!Number.isInteger(leaseSeconds) || leaseSeconds < 30 || leaseSeconds > 900) {
  throw new Error("NOTIFICATION_WORKER_LEASE_SECONDS must be an integer from 30 to 900.");
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
});

let stopping = false;
let active = false;

process.on("SIGTERM", () => {
  stopping = true;
  console.info("[notification-worker] SIGTERM received; draining current batch.");
});
process.on("SIGINT", () => {
  stopping = true;
  console.info("[notification-worker] SIGINT received; draining current batch.");
});

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function retry(job: OutboxJob, code: string): Promise<void> {
  const { data, error } = await supabase.rpc("gl_notification_outbox_retry", {
    p_outbox_id: job.id,
    p_lease_token: job.lease_token,
    p_error_code: code,
  });
  if (error) throw new Error(`Retry RPC failed: ${error.code ?? "DATABASE_ERROR"}`);
  if (data !== true) console.warn("[notification-worker] Retry skipped; lease is no longer current.");
}

async function acknowledge(job: OutboxJob): Promise<void> {
  const { data, error } = await supabase.rpc("gl_notification_outbox_ack", {
    p_outbox_id: job.id,
    p_lease_token: job.lease_token,
  });
  if (error) throw new Error(`Acknowledgement RPC failed: ${error.code ?? "DATABASE_ERROR"}`);
  if (data !== true) console.warn("[notification-worker] Acknowledgement skipped; lease is no longer current.");
}

async function processJob(job: OutboxJob): Promise<void> {
  const notificationId = job.payload["notificationId"];
  if (typeof notificationId !== "string" || !/^[0-9a-f-]{36}$/i.test(notificationId)) {
    await retry(job, "INVALID_NOTIFICATION_REFERENCE");
    return;
  }

  // The notification and outbox row are committed in one database transaction.
  // Confirm that durable recipient-scoped record exists before acknowledging.
  const { data, error } = await supabase
    .from("girlloop_notifications")
    .select("id")
    .eq("id", notificationId)
    .eq("recipient_user_id", job.recipient_user_id)
    .maybeSingle();

  if (error) {
    await retry(job, "NOTIFICATION_LOOKUP_FAILED");
    return;
  }
  if (!data) {
    await retry(job, "NOTIFICATION_RECORD_MISSING");
    return;
  }

  await acknowledge(job);
}

async function runBatch(): Promise<void> {
  const { data, error } = await supabase.rpc("gl_notification_outbox_claim", {
    p_batch_size: batchSize,
    p_lease_seconds: leaseSeconds,
  });
  if (error) throw new Error(`Outbox claim RPC failed: ${error.code ?? "DATABASE_ERROR"}`);

  const jobs = (data ?? []) as OutboxJob[];
  for (const job of jobs) {
    try {
      await processJob(job);
    } catch (error) {
      console.error("[notification-worker] Job processing error:", error instanceof Error ? error.message : "UNKNOWN");
      try {
        await retry(job, "WORKER_PROCESSING_ERROR");
      } catch (retryError) {
        console.error("[notification-worker] Retry operation failed:", retryError instanceof Error ? retryError.message : "UNKNOWN");
      }
    }
  }
  if (jobs.length > 0) {
    console.info(`[notification-worker] Reconciled ${jobs.length} durable notification job(s).`);
  }
}

console.info("[notification-worker] Started; durable in-app notification reconciliation only.");
while (!stopping) {
  if (!active) {
    active = true;
    try {
      await runBatch();
    } catch (error) {
      console.error("[notification-worker] Poll cycle failed:", error instanceof Error ? error.message : "UNKNOWN");
    } finally {
      active = false;
    }
  }
  if (!stopping) await delay(pollIntervalMs);
}
console.info("[notification-worker] Shutdown complete.");
