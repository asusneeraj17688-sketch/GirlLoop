import { describe, expect, it, vi } from "vitest";
// @ts-expect-error The worker core is a native Node ESM module.
import { createNotificationOutboxProcessor } from "../workers/notification-outbox-core.mjs";

const job = {
  id: "outbox-1",
  lease_token: "lease-1",
  recipient_user_id: "recipient-1",
  payload: { notificationId: "11111111-1111-4111-8111-111111111111" },
};

function makeSupabase({
  lookup = { data: { id: job.payload.notificationId }, error: null },
  claim = { data: [], error: null },
  rpcResults = {},
} = {}) {
  const rpc = vi.fn(async (name: string) => rpcResults[name] ?? { data: true, error: null });
  const maybeSingle = vi.fn(async () => lookup);
  const eq = vi.fn(() => ({ eq, maybeSingle }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));
  rpc.mockImplementation(async (name: string) => {
    if (name === "gl_notification_outbox_claim") return claim;
    return rpcResults[name] ?? { data: true, error: null };
  });
  return { supabase: { rpc, from }, rpc, from, select, eq, maybeSingle };
}

const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

describe("notification outbox processor", () => {
  it("acknowledges only after a recipient-scoped notification lookup succeeds", async () => {
    const fake = makeSupabase();
    const processor = createNotificationOutboxProcessor(fake.supabase, logger);

    await processor.processJob(job);

    expect(fake.from).toHaveBeenCalledWith("girlloop_notifications");
    expect(fake.eq).toHaveBeenNthCalledWith(1, "id", job.payload.notificationId);
    expect(fake.eq).toHaveBeenNthCalledWith(2, "recipient_user_id", job.recipient_user_id);
    expect(fake.rpc).toHaveBeenCalledWith("gl_notification_outbox_ack", {
      p_outbox_id: job.id,
      p_lease_token: job.lease_token,
    });
    expect(fake.rpc).not.toHaveBeenCalledWith("gl_notification_outbox_retry", expect.anything());
  });

  it("rejects malformed notification IDs without querying notification records", async () => {
    const fake = makeSupabase();
    const processor = createNotificationOutboxProcessor(fake.supabase, logger);

    await processor.processJob({ ...job, payload: { notificationId: "not-a-uuid" } });

    expect(fake.from).not.toHaveBeenCalled();
    expect(fake.rpc).toHaveBeenCalledWith("gl_notification_outbox_retry", {
      p_outbox_id: job.id,
      p_lease_token: job.lease_token,
      p_error_code: "INVALID_NOTIFICATION_REFERENCE",
    });
  });

  it("retries when the recipient-scoped notification lookup fails", async () => {
    const fake = makeSupabase({ lookup: { data: null, error: { code: "DB_DOWN" } } });
    const processor = createNotificationOutboxProcessor(fake.supabase, logger);

    await processor.processJob(job);

    expect(fake.rpc).toHaveBeenCalledWith("gl_notification_outbox_retry", {
      p_outbox_id: job.id,
      p_lease_token: job.lease_token,
      p_error_code: "NOTIFICATION_LOOKUP_FAILED",
    });
  });

  it("retries when the referenced notification does not exist for the recipient", async () => {
    const fake = makeSupabase({ lookup: { data: null, error: null } });
    const processor = createNotificationOutboxProcessor(fake.supabase, logger);

    await processor.processJob(job);

    expect(fake.rpc).toHaveBeenCalledWith("gl_notification_outbox_retry", {
      p_outbox_id: job.id,
      p_lease_token: job.lease_token,
      p_error_code: "NOTIFICATION_RECORD_MISSING",
    });
  });

  it("does not treat a stale lease acknowledgement as success", async () => {
    const fake = makeSupabase({
      rpcResults: { gl_notification_outbox_ack: { data: false, error: null } },
    });
    const processor = createNotificationOutboxProcessor(fake.supabase, logger);

    await processor.processJob(job);

    expect(logger.warn).toHaveBeenCalledWith(
      "[notification-worker] Acknowledgement skipped; lease is no longer current.",
    );
  });

  it("surfaces claim RPC failures so the polling loop can report them", async () => {
    const fake = makeSupabase({ claim: { data: null, error: { code: "DB_DOWN" } } });
    const processor = createNotificationOutboxProcessor(fake.supabase, logger);

    await expect(processor.runBatch(25, 300)).rejects.toThrow("Outbox claim RPC failed: DB_DOWN");
  });
});
