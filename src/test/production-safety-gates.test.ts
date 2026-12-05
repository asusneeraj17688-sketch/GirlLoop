import { describe, expect, it, vi } from "vitest";

import { handleApiRequest } from "@/server/api-router";
import { serverStore } from "@/server/store";

vi.mock("@/server/supabase-admin", () => ({
  assertAccountNotBanned: vi.fn(async () => undefined),
  adjustWalletBalance: vi.fn(),
  findWalletAccountByAppUserId: vi.fn(),
  getWalletOverviewData: vi.fn(),
  listAdminWalletData: vi.fn(),
  requestWalletCredit: vi.fn(),
  reviewWalletCreditRequest: vi.fn(),
  setPersistentAccountBan: vi.fn(),
}));

describe("production safety gates", () => {
  it.each([
    "/api/random-chat/active",
    "/api/random-chat/join",
    "/api/random-chat/next",
    "/api/random-video/availability",
    "/api/random-video/join",
  ])("rejects stranger connection endpoint %s", async (path) => {
    const response = await handleApiRequest(
      new Request(`https://girlloop.example${path}`, { method: "POST" }),
    );

    expect(response?.status).toBe(410);
    await expect(response?.json()).resolves.toMatchObject({
      code: "SAFE_MODE_DISABLED",
    });
  });

  it.each([
    "/api/payments/webhook",
    "/api/wallet/topup/order",
    "/api/wallet/topup/test-confirm",
    "/api/wallet/topup/upi",
    "/api/premium/requests",
  ])("rejects removed checkout endpoint %s", async (path) => {
    const response = await handleApiRequest(
      new Request(`https://girlloop.example${path}`, { method: "POST" }),
    );

    expect(response?.status).toBe(410);
    await expect(response?.json()).resolves.toMatchObject({
      code: "PAYMENT_GATEWAY_REMOVED",
    });
  });

  it.each([
    "/api/premium/pay-wallet",
    "/api/admin/wallet/transactions/tx_1/review",
    "/api/admin/wallet/transactions/tx_1/refund",
    "/api/admin/premium-requests/req_1",
    "/api/admin/users/user_1/premium",
  ])("keeps unfinished paid feature mutation disabled: %s", async (path) => {
    const account = serverStore.signup({
      email: `paid_gate_${path.replace(/[^a-z0-9]/gi, "_")}@example.com`,
      password: "TestPassword123!",
      username: "PaidGate",
      gender: "female",
      age: 24,
    });

    const response = await handleApiRequest(
      new Request(`https://girlloop.example${path}`, {
        method: "POST",
        headers: { authorization: `Bearer ${account.token}` },
      }),
    );

    expect(response?.status).toBe(503);
    await expect(response?.json()).resolves.toMatchObject({
      code: "PAYMENTS_NOT_READY",
    });
  });

  it("requires administrator authorization for a manual wallet adjustment", async () => {
    const account = serverStore.signup({
      email: "regular_wallet_user@example.com",
      password: "TestPassword123!",
      username: "RegularWalletUser",
      gender: "female",
      age: 24,
    });

    const response = await handleApiRequest(
      new Request("https://girlloop.example/api/admin/wallet/adjust", {
        method: "POST",
        headers: { authorization: `Bearer ${account.token}` },
        body: JSON.stringify({
          userId: account.user.id,
          kind: "credit",
          amountInr: 10,
          reason: "Test request",
        }),
      }),
    );

    expect(response?.status).toBe(403);
  });
});
