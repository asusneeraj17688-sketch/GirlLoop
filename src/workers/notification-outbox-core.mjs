export function createNotificationOutboxProcessor(supabase, logger = console) {
  async function retry(job, code) {
    const { data, error } = await supabase.rpc("gl_notification_outbox_retry", {
      p_outbox_id: job.id,
      p_lease_token: job.lease_token,
      p_error_code: code,
    });
    if (error) throw new Error(`Retry RPC failed: ${error.code ?? "DATABASE_ERROR"}`);
    if (data !== true) {
      logger.warn("[notification-worker] Retry skipped; lease is no longer current.");
    }
  }

  async function acknowledge(job) {
    const { data, error } = await supabase.rpc("gl_notification_outbox_ack", {
      p_outbox_id: job.id,
      p_lease_token: job.lease_token,
    });
    if (error) {
      throw new Error(`Acknowledgement RPC failed: ${error.code ?? "DATABASE_ERROR"}`);
    }
    if (data !== true) {
      logger.warn("[notification-worker] Acknowledgement skipped; lease is no longer current.");
    }
  }

  async function processJob(job) {
    const notificationId = job.payload?.notificationId;
    if (
      typeof notificationId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(notificationId)
    ) {
      await retry(job, "INVALID_NOTIFICATION_REFERENCE");
      return;
    }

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

  async function runBatch(batchSize, leaseSeconds) {
    const { data, error } = await supabase.rpc("gl_notification_outbox_claim", {
      p_batch_size: batchSize,
      p_lease_seconds: leaseSeconds,
    });
    if (error) {
      throw new Error(`Outbox claim RPC failed: ${error.code ?? "DATABASE_ERROR"}`);
    }

    const jobs = data ?? [];
    for (const job of jobs) {
      try {
        await processJob(job);
      } catch (error) {
        logger.error(
          "[notification-worker] Job processing error:",
          error instanceof Error ? error.message : "UNKNOWN",
        );
        try {
          await retry(job, "WORKER_PROCESSING_ERROR");
        } catch (retryError) {
          logger.error(
            "[notification-worker] Retry operation failed:",
            retryError instanceof Error ? retryError.message : "UNKNOWN",
          );
        }
      }
    }
    if (jobs.length > 0) {
      logger.info(`[notification-worker] Reconciled ${jobs.length} durable notification job(s).`);
    }
    return jobs.length;
  }

  return { processJob, runBatch };
}
