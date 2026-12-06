import { createClient } from "@supabase/supabase-js";
import { createNotificationOutboxProcessor } from "./notification-outbox-core.mjs";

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
const processor = createNotificationOutboxProcessor(supabase);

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

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

console.info("[notification-worker] Started; durable in-app notification reconciliation only.");
while (!stopping) {
  if (!active) {
    active = true;
    try {
      await processor.runBatch(batchSize, leaseSeconds);
    } catch (error) {
      console.error(
        "[notification-worker] Poll cycle failed:",
        error instanceof Error ? error.message : "UNKNOWN",
      );
    } finally {
      active = false;
    }
  }
  if (!stopping) await delay(pollIntervalMs);
}
console.info("[notification-worker] Shutdown complete.");
