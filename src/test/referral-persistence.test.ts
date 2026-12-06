import { beforeAll, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

let createPersistentReferralClaim: (typeof import("@/server/supabase-admin"))["createPersistentReferralClaim"];
let getPersistentReferralRecordsForUser: (typeof import("@/server/supabase-admin"))["getPersistentReferralRecordsForUser"];
let listPersistentReferralRecordsForAdmin: (typeof import("@/server/supabase-admin"))["listPersistentReferralRecordsForAdmin"];
let qualifyPersistentReferralReward: (typeof import("@/server/supabase-admin"))["qualifyPersistentReferralReward"];
let reversePersistentReferralReward: (typeof import("@/server/supabase-admin"))["reversePersistentReferralReward"];

beforeAll(async () => {
  const actual =
    await vi.importActual<typeof import("@/server/supabase-admin")>("@/server/supabase-admin");
  createPersistentReferralClaim = actual.createPersistentReferralClaim;
  getPersistentReferralRecordsForUser = actual.getPersistentReferralRecordsForUser;
  listPersistentReferralRecordsForAdmin = actual.listPersistentReferralRecordsForAdmin;
  qualifyPersistentReferralReward = actual.qualifyPersistentReferralReward;
  reversePersistentReferralReward = actual.reversePersistentReferralReward;
});

const referralRow = {
  id: "11111111-1111-4111-8111-111111111111",
  referrer_user_id: "22222222-2222-4222-8222-222222222222",
  referrer_email: "referrer@example.test",
  referrer_username: "Referrer",
  referred_user_id: "33333333-3333-4333-8333-333333333333",
  referred_email: "referred@example.test",
  referred_username: "Referred",
  referral_code: "REF12345",
  status: "rewarded",
  reward_amount_inr: "20",
  qualifying_payment_ref: "44444444-4444-4444-8444-444444444444",
  reward_ledger_id: "55555555-5555-4555-8555-555555555555",
  reversal_ledger_id: null,
  amount_clawed_back_inr: "0",
  reversed_reason: null,
  created_at: "2026-12-06T10:00:00.000Z",
  rewarded_at: "2026-12-06T11:00:00.000Z",
  reversed_at: null,
  updated_at: "2026-12-06T11:00:00.000Z",
};

function makeSupabaseClient(input: {
  rpcData?: unknown;
  rpcError?: { code?: string; message?: string } | null;
  rows?: Array<Record<string, unknown>>;
  queryError?: { code?: string; message?: string } | null;
}) {
  const calls: Array<{ kind: string; name: string; args?: Record<string, unknown> }> = [];
  const builder = {
    select(columns: string) {
      calls.push({ kind: "select", name: columns });
      return this;
    },
    eq(column: string, value: unknown) {
      calls.push({ kind: "eq", name: column, args: { value: String(value) } });
      return this;
    },
    order(column: string, options?: Record<string, unknown>) {
      calls.push({ kind: "order", name: column, args: options });
      return this;
    },
    limit(count: number) {
      calls.push({ kind: "limit", name: String(count) });
      return this;
    },
    then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
      return Promise.resolve({
        data: input.rows ?? [],
        error: input.queryError ?? null,
      }).then(resolve, reject);
    },
  };
  const client = {
    from(table: string) {
      calls.push({ kind: "from", name: table });
      return builder;
    },
    rpc: async (name: string, args: Record<string, unknown>) => {
      calls.push({ kind: "rpc", name, args });
      return {
        data: input.rpcData ?? null,
        error: input.rpcError ?? null,
      };
    },
  };
  return { client: client as unknown as SupabaseClient, calls };
}

describe("durable referral persistence", () => {
  it("creates claims through the server-only RPC and normalizes referral codes", async () => {
    const fake = makeSupabaseClient({ rpcData: referralRow });
    const result = await createPersistentReferralClaim(
      {
        referredUserId: referralRow.referred_user_id,
        referralCode: "  ref12345 ",
      },
      fake.client,
    );

    expect(result).toMatchObject({
      id: referralRow.id,
      referrerUserId: referralRow.referrer_user_id,
      referredUserId: referralRow.referred_user_id,
      referralCode: "REF12345",
      status: "rewarded",
      rewardAmountInr: 20,
    });
    expect(fake.calls).toContainEqual({
      kind: "rpc",
      name: "gl_referral_create_claim",
      args: {
        p_referred_user_id: referralRow.referred_user_id,
        p_referral_code: "REF12345",
      },
    });
  });

  it("returns null when the referral code is invalid, disabled, or not eligible", async () => {
    const fake = makeSupabaseClient({ rpcData: null });
    const result = await createPersistentReferralClaim(
      { referredUserId: referralRow.referred_user_id, referralCode: "NO-SUCH-CODE" },
      fake.client,
    );

    expect(result).toBeNull();
    expect(fake.calls[0]).toMatchObject({
      kind: "rpc",
      name: "gl_referral_create_claim",
    });
  });

  it("lists only the signed-in user's referral records and maps the history", async () => {
    const fake = makeSupabaseClient({ rows: [referralRow] });
    const result = await getPersistentReferralRecordsForUser(
      referralRow.referrer_user_id,
      fake.client,
    );

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      id: referralRow.id,
      referrerUserId: referralRow.referrer_user_id,
      referredUserId: referralRow.referred_user_id,
      rewardAmountInr: 20,
      qualifyingPaymentRef: referralRow.qualifying_payment_ref,
      rewardedAt: referralRow.rewarded_at,
    });
    expect(fake.calls).toContainEqual({
      kind: "eq",
      name: "referrer_user_id",
      args: { value: referralRow.referrer_user_id },
    });
  });

  it("lists persistent referral records for the finance-admin overview", async () => {
    const fake = makeSupabaseClient({ rows: [referralRow] });
    const result = await listPersistentReferralRecordsForAdmin(fake.client);

    expect(result).toHaveLength(1);
    expect(result[0]?.status).toBe("rewarded");
    expect(fake.calls.some((call) => call.kind === "eq")).toBe(false);
    expect(fake.calls).toContainEqual({
      kind: "from",
      name: "girlloop_referrals",
    });
  });

  it("maps the atomic purchase-qualified reward result and wallet ledger entry", async () => {
    const walletLedger = {
      id: referralRow.reward_ledger_id,
      user_email: referralRow.referrer_email,
      app_user_id: referralRow.referrer_user_id,
      username: referralRow.referrer_username,
      kind: "credit",
      source: "referral_reward",
      amount_inr: "20",
      balance_after_inr: "120",
      reason: "Verified Premium referral reward",
      actor_email: "system@girlloop.internal",
      created_at: "2026-12-06T11:00:00.000Z",
    };
    const fake = makeSupabaseClient({
      rpcData: {
        referral: referralRow,
        ledger: walletLedger,
        balanceInr: 120,
        deduplicated: false,
      },
    });

    const result = await qualifyPersistentReferralReward(
      {
        referredUserId: referralRow.referred_user_id,
        qualifyingPaymentRef: referralRow.qualifying_payment_ref!,
      },
      fake.client,
    );

    expect(result).toMatchObject({
      referral: { id: referralRow.id, status: "rewarded" },
      balanceInr: 120,
      deduplicated: false,
      transaction: {
        id: referralRow.reward_ledger_id,
        userId: referralRow.referrer_user_id,
        purpose: "referral_reward",
        amountInr: 20,
        status: "succeeded",
      },
    });
    expect(fake.calls[0]).toMatchObject({
      kind: "rpc",
      name: "gl_referral_reward",
      args: {
        p_referred_user_id: referralRow.referred_user_id,
        p_qualifying_payment_ref: referralRow.qualifying_payment_ref,
      },
    });
  });

  it("maps reversal results including the actual amount clawed back", async () => {
    const reversedRow = {
      ...referralRow,
      status: "reversed",
      reversal_ledger_id: "66666666-6666-4666-8666-666666666666",
      amount_clawed_back_inr: "8",
      reversed_reason: "Verified fraud report",
      reversed_at: "2026-12-06T12:00:00.000Z",
    };
    const fake = makeSupabaseClient({
      rpcData: {
        referral: reversedRow,
        balanceInr: 0,
        amountClawedBackInr: 8,
        deduplicated: false,
      },
    });

    const result = await reversePersistentReferralReward(
      {
        referralId: referralRow.id,
        reason: "Verified fraud report",
        adminEmail: "finance-admin@example.test",
      },
      fake.client,
    );

    expect(result).toMatchObject({
      referral: {
        id: referralRow.id,
        status: "reversed",
        amountClawedBackInr: 8,
      },
      balanceInr: 0,
      amountClawedBackInr: 8,
      deduplicated: false,
    });
    expect(fake.calls[0]).toMatchObject({
      kind: "rpc",
      name: "gl_referral_reverse",
      args: {
        p_referral_id: referralRow.id,
        p_reason: "Verified fraud report",
        p_admin_email: "finance-admin@example.test",
      },
    });
  });

  it("maps invalid reversal reasons and database errors to safe application errors", async () => {
    const invalidReasonClient = makeSupabaseClient({});
    await expect(
      reversePersistentReferralReward(
        {
          referralId: referralRow.id,
          reason: "  ",
          adminEmail: "finance-admin@example.test",
        },
        invalidReasonClient.client,
      ),
    ).rejects.toMatchObject({ status: 400, code: "INVALID_REASON" });
    expect(invalidReasonClient.calls).toHaveLength(0);

    const failedClient = makeSupabaseClient({
      rpcError: { code: "55000", message: "Referral is not eligible." },
    });
    await expect(
      qualifyPersistentReferralReward(
        {
          referredUserId: referralRow.referred_user_id,
          qualifyingPaymentRef: referralRow.qualifying_payment_ref!,
        },
        failedClient.client,
      ),
    ).rejects.toMatchObject({ status: 409, code: "ALREADY_REVIEWED" });
  });
});
