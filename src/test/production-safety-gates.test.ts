import { describe, expect, it } from "vitest";
import { handleApiRequest } from "@/server/api-router";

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
    "/api/premium/pay-wallet",
    "/api/admin/wallet/adjust",
    "/api/admin/wallet/transactions/tx_1/review",
    "/api/admin/wallet/transactions/tx_1/refund",
    "/api/admin/premium-requests/req_1",
    "/api/admin/users/user_1/premium",
  ])("does not accept money changes through the unfinished ledger: %s", async (path) => {
    const response = await handleApiRequest(
      new Request(`https://girlloop.example${path}`, { method: "POST" }),
    );

    expect(response?.status).toBe(503);
    await expect(response?.json()).resolves.toMatchObject({
      code: "PAYMENTS_NOT_READY",
    });
  });
});
