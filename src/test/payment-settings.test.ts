import { describe, expect, it } from "vitest";
import { parseQuickTopupAmounts } from "@/lib/payment-settings";

describe("quick recharge preset parsing", () => {
  it("parses comma-separated whole-number presets in their configured order", () => {
    expect(parseQuickTopupAmounts("100, 200, 500, 1000")).toEqual([100, 200, 500, 1000]);
  });

  it("allows an empty list to disable quick-recharge presets", () => {
    expect(parseQuickTopupAmounts("   ")).toEqual([]);
  });

  it("respects the configured minimum amount", () => {
    expect(parseQuickTopupAmounts("100, 200", 200)).toBeNull();
    expect(parseQuickTopupAmounts("200, 500", 200)).toEqual([200, 500]);
  });

  it.each([
    "100, 100",
    "100, nope",
    "100,,200",
    "99",
    "50001",
    "1.50",
    "100,200,300,400,500,600,700",
  ])("rejects invalid preset input %s", (input) => {
    expect(parseQuickTopupAmounts(input)).toBeNull();
  });
});
