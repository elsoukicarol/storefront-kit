/**
 * Discount rules. Pure: the server loads the discounts (and how often a code was
 * used) and these functions decide what applies and how much it's worth.
 *
 * Stacking (docs/ARCHITECTURE.md): at most one code plus the best automatic
 * discount, and only when both are marked combinable; otherwise the bigger one
 * wins. Free shipping always combines.
 */
import { convertFromBase, formatMoney, type CurrencyContext } from "@/lib/money/money";

import { allocate } from "./allocate";

export type DiscountType = "PERCENTAGE" | "FIXED_AMOUNT" | "FREE_SHIPPING" | "BUY_X_GET_Y";

export type DiscountData = {
  id: string;
  title: string;
  method: "CODE" | "AUTOMATIC";
  code: string | null;
  type: DiscountType;
  /** PERCENTAGE: basis points. FIXED_AMOUNT: base-currency cents. */
  value: number | null;
  target: "ALL" | "PRODUCTS" | "COLLECTIONS";
  productIds: readonly string[];
  collectionIds: readonly string[];
  /** Base currency, compared with the cart subtotal before discounts. */
  minSubtotalCents: number | null;
  usageLimit: number | null;
  usageCount: number;
  perCustomerLimit: number | null;
  buyQuantity: number | null;
  getQuantity: number | null;
  getDiscountBps: number | null;
  combinesWithOthers: boolean;
  startsAt: Date;
  endsAt: Date | null;
  isActive: boolean;
};

export type DiscountLine = {
  productId: string;
  /** Every collection the product is in (manual and rule-based). */
  collectionIds: readonly string[];
  quantity: number;
  /** Order currency, before discounts. */
  amountCents: number;
};

export type AppliedDiscount = {
  discount: DiscountData;
  /** Order currency. Zero for free shipping (its value is the shipping saved). */
  amountCents: number;
  /** Share of `amountCents` per cart line, same order as the lines. */
  perLine: number[];
  freeShipping: boolean;
};

/** Normalize what a shopper types: "  welcome10 " → "WELCOME10". */
export function normalizeCode(code: string): string {
  return code.trim().toUpperCase();
}

/**
 * Why a discount can't be used right now (dates, limits), or null if it can.
 * `customerUses` is how many orders this email has already used it on.
 */
export function unavailableReason(
  discount: DiscountData,
  { now, customerUses }: { now: Date; customerUses: number },
): string | null {
  if (!discount.isActive || discount.startsAt > now) return "This code isn't active yet.";
  if (discount.endsAt && discount.endsAt <= now) return "This code has expired.";
  if (discount.usageLimit !== null && discount.usageCount >= discount.usageLimit) {
    return "This code has reached its usage limit.";
  }
  if (discount.perCustomerLimit !== null && customerUses >= discount.perCustomerLimit) {
    return "You've already used this code.";
  }
  return null;
}

function appliesToLine(discount: DiscountData, line: DiscountLine): boolean {
  switch (discount.target) {
    case "ALL":
      return true;
    case "PRODUCTS":
      return discount.productIds.includes(line.productId);
    case "COLLECTIONS":
      return line.collectionIds.some((id) => discount.collectionIds.includes(id));
  }
}

type Evaluation = { ok: true; applied: AppliedDiscount } | { ok: false; reason: string };

/**
 * What one discount is worth against `remaining` (each line's amount after any
 * discount already applied). Lines and remaining amounts are in the order currency.
 */
export function evaluateDiscount(
  discount: DiscountData,
  lines: readonly DiscountLine[],
  remaining: readonly number[],
  ctx: CurrencyContext,
  subtotalBaseCents: number,
): Evaluation {
  if (discount.minSubtotalCents !== null && subtotalBaseCents < discount.minSubtotalCents) {
    const min = convertFromBase(discount.minSubtotalCents, { ...ctx, rounding: "none" });
    return {
      ok: false,
      reason: `Spend ${formatMoney(min, ctx.code, ctx.locale)} or more to use this code.`,
    };
  }
  const eligible = lines.map((line) => appliesToLine(discount, line));
  if (!eligible.some(Boolean)) {
    return { ok: false, reason: "This code doesn't apply to the items in your cart." };
  }
  const weights = remaining.map((amount, i) => (eligible[i] ? amount : 0));
  const eligibleTotal = weights.reduce((a, b) => a + b, 0);
  const done = (perLine: number[], freeShipping = false): Evaluation => ({
    ok: true,
    applied: {
      discount,
      amountCents: perLine.reduce((a, b) => a + b, 0),
      perLine,
      freeShipping,
    },
  });

  switch (discount.type) {
    case "FREE_SHIPPING":
      return done(
        lines.map(() => 0),
        true,
      );
    case "PERCENTAGE": {
      const bps = Math.min(Math.max(discount.value ?? 0, 0), 10_000);
      return done(allocate(Math.round((eligibleTotal * bps) / 10_000), weights));
    }
    case "FIXED_AMOUNT": {
      const value = convertFromBase(Math.max(discount.value ?? 0, 0), {
        ...ctx,
        rounding: "none",
      });
      return done(allocate(Math.min(value, eligibleTotal), weights));
    }
    case "BUY_X_GET_Y":
      return evaluateBuyXGetY(discount, lines, remaining, eligible);
  }
}

/**
 * Buy X, get Y: for every X + Y eligible units in the cart, the Y cheapest are
 * discounted by `getDiscountBps` (10000 = free). Counting cheapest-first across
 * the whole set means the shop never gives away the expensive item.
 */
function evaluateBuyXGetY(
  discount: DiscountData,
  lines: readonly DiscountLine[],
  remaining: readonly number[],
  eligible: readonly boolean[],
): Evaluation {
  const buy = Math.max(discount.buyQuantity ?? 0, 1);
  const get = Math.max(discount.getQuantity ?? 0, 1);
  const bps = Math.min(Math.max(discount.getDiscountBps ?? 10_000, 0), 10_000);

  const units: { line: number; value: number }[] = [];
  lines.forEach((line, i) => {
    if (!eligible[i] || line.quantity <= 0) return;
    const unitValue = Math.floor(remaining[i]! / line.quantity);
    for (let n = 0; n < line.quantity; n++) units.push({ line: i, value: unitValue });
  });

  const sets = Math.floor(units.length / (buy + get));
  if (sets === 0) {
    return {
      ok: false,
      reason: `Add ${buy + get - units.length} more eligible item${buy + get - units.length === 1 ? "" : "s"} to use this code.`,
    };
  }
  units.sort((a, b) => a.value - b.value);
  const perLine = lines.map(() => 0);
  for (const unit of units.slice(0, sets * get)) {
    perLine[unit.line]! += Math.round((unit.value * bps) / 10_000);
  }
  const amountCents = perLine.reduce((a, b) => a + b, 0);
  return {
    ok: true,
    applied: { discount, amountCents, perLine, freeShipping: false },
  };
}

export type DiscountSelection = {
  applied: AppliedDiscount[];
  /** Whether the shopper's code ended up in `applied`. */
  codeApplied: boolean;
  /** Why the code wasn't applied (shown next to the code field). */
  codeMessage: string | null;
};

/**
 * Decide which discounts apply. `code` and `automatic` must already have passed
 * `unavailableReason` (that needs DB counts, so the server does it).
 */
export function selectDiscounts({
  lines,
  code,
  automatic,
  ctx,
  subtotalBaseCents,
}: {
  lines: readonly DiscountLine[];
  code: DiscountData | null;
  automatic: readonly DiscountData[];
  ctx: CurrencyContext;
  subtotalBaseCents: number;
}): DiscountSelection {
  const gross = lines.map((l) => l.amountCents);
  const evaluate = (d: DiscountData, remaining: readonly number[]) =>
    evaluateDiscount(d, lines, remaining, ctx, subtotalBaseCents);

  // Best money-off automatic discount, plus the first automatic free shipping.
  let bestAuto: AppliedDiscount | null = null;
  let autoShipping: AppliedDiscount | null = null;
  for (const d of automatic) {
    const result = evaluate(d, gross);
    if (!result.ok) continue;
    if (result.applied.freeShipping) autoShipping ??= result.applied;
    else if (!bestAuto || result.applied.amountCents > bestAuto.amountCents) {
      bestAuto = result.applied;
    }
  }

  const applied: AppliedDiscount[] = [];
  let codeApplied = false;
  let codeMessage: string | null = null;

  const codeResult = code ? evaluate(code, gross) : null;
  if (codeResult && !codeResult.ok) codeMessage = codeResult.reason;

  if (codeResult?.ok) {
    const codeDiscount = codeResult.applied;
    if (codeDiscount.freeShipping || !bestAuto) {
      if (bestAuto) applied.push(bestAuto);
      applied.push(codeDiscount);
      codeApplied = true;
    } else if (codeDiscount.discount.combinesWithOthers && bestAuto.discount.combinesWithOthers) {
      // Both apply: the automatic one first, then the code on what's left.
      applied.push(bestAuto);
      const remaining = gross.map((g, i) => g - bestAuto.perLine[i]!);
      const second = evaluate(codeDiscount.discount, remaining);
      if (second.ok) {
        applied.push(second.applied);
        codeApplied = true;
      }
    } else if (codeDiscount.amountCents >= bestAuto.amountCents) {
      applied.push(codeDiscount);
      codeApplied = true;
    } else {
      applied.push(bestAuto);
      codeMessage = `Your cart already gets a better discount (${bestAuto.discount.title}), so this code wasn't applied.`;
    }
  } else if (bestAuto) {
    applied.push(bestAuto);
  }

  if (autoShipping && !applied.some((a) => a.freeShipping)) applied.push(autoShipping);
  return { applied, codeApplied, codeMessage };
}
