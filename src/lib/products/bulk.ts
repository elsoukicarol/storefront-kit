/** Bulk price changes from the product table. */
export type PriceChange =
  | { mode: "percent"; value: number } // +10 = 10% more, -15 = 15% off
  | { mode: "amount"; value: number } // add/subtract minor units
  | { mode: "set"; value: number }; // exact price in minor units

export function applyPriceChange(cents: number, change: PriceChange): number {
  const next =
    change.mode === "percent"
      ? Math.round((cents * (100 + change.value)) / 100)
      : change.mode === "amount"
        ? cents + change.value
        : change.value;
  return Math.max(0, Math.round(next));
}

export function validatePriceChange(change: PriceChange): string | null {
  if (!Number.isFinite(change.value)) return "Enter a number.";
  if (change.mode === "percent" && (change.value <= -100 || change.value > 1000)) {
    return "Use a percentage between -99 and 1000.";
  }
  if (change.mode === "set" && change.value < 0) return "The price can't be negative.";
  if (change.mode !== "percent" && !Number.isInteger(change.value)) return "Enter a valid amount.";
  return null;
}

/** Compare-at prices that would no longer be above the new price are cleared. */
export function keepCompareAt(compareAtCents: number | null, newPriceCents: number): number | null {
  return compareAtCents !== null && compareAtCents > newPriceCents ? compareAtCents : null;
}
