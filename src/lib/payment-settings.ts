export const MIN_RECHARGE_AMOUNT_INR = 100;
export const MAX_RECHARGE_AMOUNT_INR = 50_000;
export const MAX_RECHARGE_PRESETS = 6;

/**
 * Parses the Admin's comma-separated quick-recharge amounts.
 * Returns null for malformed input; an empty list intentionally disables presets.
 */
export function parseQuickTopupAmounts(
  input: string,
  minimumAmountInr = MIN_RECHARGE_AMOUNT_INR,
): number[] | null {
  const raw = input.trim();
  if (!raw) return [];

  const tokens = raw.split(",").map((token) => token.trim());
  if (tokens.length > MAX_RECHARGE_PRESETS || tokens.some((token) => !/^\d+$/.test(token))) {
    return null;
  }

  const amounts = tokens.map(Number);
  if (
    amounts.some(
      (amount) =>
        !Number.isSafeInteger(amount) ||
        amount < Math.max(MIN_RECHARGE_AMOUNT_INR, minimumAmountInr) ||
        amount > MAX_RECHARGE_AMOUNT_INR,
    ) ||
    new Set(amounts).size !== amounts.length
  ) {
    return null;
  }

  return amounts;
}
