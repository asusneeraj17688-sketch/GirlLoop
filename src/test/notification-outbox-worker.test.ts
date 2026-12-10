import { describe, expect, it, vi } from "vitest";
// @ts-expect-error The worker core is a native Node ESM module.
import { createNotificationOutboxProcessor } from "../workers/notification-outbox-core.mjs";

const job = {
  id: "outbox-1",
  lease_token: "lease-1",
  recipient_user_id: "recipient-1",
  payload: { notificationId: "11111111-1111-4111-8111-111111111111" },
};

type FakeDatabaseError = { code: string };
type FakeRpcResult = { data: unknown; error: FakeDatabaseError | null };
type FakeLookupResult = { data: { id: string } | null; error: FakeDatabaseError | null };
type FakeClaimResult = { data: unknown[] | null; error: FakeDatabaseError | null };

function makeSupabase(
  options: {
    lookup?: FakeLookupResult;
    claim?: FakeClaimResult;
    rpcResults?: Record<string, FakeRpcResult>;
  } = {},
) {
  const lookup: FakeLookupResult = options.lookup ?? {
    data: { id: job.payload.notificationId },
    error: null,
  };
  const claim: FakeClaimResult = options.claim ?? { data: [], error: null };
  const rpcResults = options.rpcResults ?? {};
  const rpc = vi.fn(async (name: string): Promise<FakeRpcResult> => {
    if (name === "gl_notification_outbox_claim") return claim;
    return rpcResults[name] ?? { data: true, error: null };
  });
  const maybeSingle = vi.fn(async (): Promise<FakeLookupResult> => lookup);
  const eq = vi.fn((_column: string, _value: string) => ({ eq, maybeSingle }));
  const select = vi.fn((_columns: string) => ({ eq }));
  const from = vi.fn((_table: string) => ({ select }));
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
