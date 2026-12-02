/**
 * Admin rules for discounts: what a valid discount looks like, its status at a
 * given moment and a one-line summary. The checkout engine that applies them
 * lives in src/lib/checkout/discounts.ts.
 */
import { z } from "zod";

import { normalizeCode, type DiscountType } from "@/lib/checkout/discounts";
import { formatMoney } from "@/lib/money/money";
import { formatPercent } from "@/lib/settings/commerce";

export const DISCOUNT_TYPES = [
  "PERCENTAGE",
  "FIXED_AMOUNT",
  "FREE_SHIPPING",
  "BUY_X_GET_Y",
] as const satisfies readonly DiscountType[];

export const DISCOUNT_TYPE_LABEL: Record<DiscountType, string> = {
  PERCENTAGE: "Percentage off",
  FIXED_AMOUNT: "Fixed amount off",
  FREE_SHIPPING: "Free shipping",
  BUY_X_GET_Y: "Buy X, get Y",
};

export const DISCOUNT_TARGETS = ["ALL", "PRODUCTS", "COLLECTIONS"] as const;

/** Letters, digits, dashes and underscores; 3–32 characters, stored uppercase. */
export const DISCOUNT_CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{2,31}$/;

const optionalCount = (label: string) =>
  z
    .number({ error: `Enter a whole number for ${label}.` })
    .int(`Enter a whole number for ${label}.`)
    .min(1, `${label[0]!.toUpperCase()}${label.slice(1)} must be at least 1.`)
    .max(1_000_000)
    .nullable();

export const discountInputSchema = z
  .object({
    id: z.string().min(1).max(64).nullable(),
    title: z
      .string()
      .trim()
      .min(1, "Give the discount a name.")
      .max(120, "Keep the name under 120 characters."),
    method: z.enum(["CODE", "AUTOMATIC"]),
    code: z
      .string()
      .max(64)
      .transform((c) => normalizeCode(c))
      .nullable(),
    type: z.enum(DISCOUNT_TYPES),
    /** PERCENTAGE: basis points. FIXED_AMOUNT: base-currency cents. Otherwise null. */
    value: z.number().int().nullable(),
    target: z.enum(DISCOUNT_TARGETS),
    productIds: z.array(z.string().min(1).max(64)).max(500),
    collectionIds: z.array(z.string().min(1).max(64)).max(200),
    minSubtotalCents: z
      .number()
      .int()
      .min(1, "Enter a minimum above zero, or leave it empty.")
      .max(100_000_000)
      .nullable(),
    usageLimit: optionalCount("the total usage limit"),
    perCustomerLimit: optionalCount("the per-customer limit"),
    buyQuantity: optionalCount("the buy quantity"),
    getQuantity: optionalCount("the get quantity"),
    getDiscountBps: z.number().int().nullable(),
    combinesWithOthers: z.boolean(),
    startsAt: z.coerce.date({ error: "Choose a start date." }),
    endsAt: z.coerce.date({ error: "Choose a valid end date." }).nullable(),
    isActive: z.boolean(),
  })
  .superRefine((d, ctx) => {
    const issue = (path: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message });

    if (d.method === "CODE") {
      if (!d.code) issue("code", "Enter the code customers type at checkout.");
      else if (!DISCOUNT_CODE_PATTERN.test(d.code)) {
        issue("code", "Use 3–32 letters, numbers, dashes or underscores.");
      }
    }
    if (d.type === "PERCENTAGE" && (d.value === null || d.value < 1 || d.value > 10_000)) {
      issue("value", "Enter a percentage between 0.01 and 100.");
    }
    if (d.type === "FIXED_AMOUNT" && (d.value === null || d.value < 1)) {
      issue("value", "Enter an amount above zero.");
    }
    if (d.type === "BUY_X_GET_Y") {
      if (d.buyQuantity === null) issue("buyQuantity", "How many items must they buy?");
      if (d.getQuantity === null) issue("getQuantity", "How many items do they get?");
      if (d.getDiscountBps === null || d.getDiscountBps < 1 || d.getDiscountBps > 10_000) {
        issue("getDiscountBps", "Enter a discount between 0.01% and 100% (100% = free).");
      }
    }
    if (d.target === "PRODUCTS" && d.productIds.length === 0) {
      issue("productIds", "Choose at least one product.");
    }
    if (d.target === "COLLECTIONS" && d.collectionIds.length === 0) {
      issue("collectionIds", "Choose at least one collection.");
    }
    if (d.endsAt && d.endsAt <= d.startsAt) issue("endsAt", "The end must be after the start.");
    if (d.usageLimit !== null && d.perCustomerLimit !== null && d.perCustomerLimit > d.usageLimit) {
      issue("perCustomerLimit", "This can't be more than the total usage limit.");
    }
  })
  .transform((d) => ({
    ...d,
    // Store only what the type and method use, so stale fields can't sneak back in.
    code: d.method === "CODE" ? d.code : null,
    value: d.type === "PERCENTAGE" || d.type === "FIXED_AMOUNT" ? d.value : null,
    buyQuantity: d.type === "BUY_X_GET_Y" ? d.buyQuantity : null,
    getQuantity: d.type === "BUY_X_GET_Y" ? d.getQuantity : null,
    getDiscountBps: d.type === "BUY_X_GET_Y" ? d.getDiscountBps : null,
    productIds: d.target === "PRODUCTS" ? [...new Set(d.productIds)] : [],
    collectionIds: d.target === "COLLECTIONS" ? [...new Set(d.collectionIds)] : [],
  }));
export type DiscountInput = z.input<typeof discountInputSchema>;
export type ValidDiscountInput = z.output<typeof discountInputSchema>;

// ───────────────────────── Status ─────────────────────────

export const DISCOUNT_STATUSES = ["active", "scheduled", "expired", "used-up", "off"] as const;
export type DiscountStatus = (typeof DISCOUNT_STATUSES)[number];

export const DISCOUNT_STATUS_LABEL: Record<DiscountStatus, string> = {
  active: "Active",
  scheduled: "Scheduled",
  expired: "Expired",
  "used-up": "Used up",
  off: "Off",
};

export const DISCOUNT_STATUS_TONE: Record<
  DiscountStatus,
  "success" | "default" | "muted" | "warning"
> = {
  active: "success",
  scheduled: "default",
  expired: "muted",
  "used-up": "warning",
  off: "muted",
};

export function discountStatus(
  d: {
    isActive: boolean;
    startsAt: Date;
    endsAt: Date | null;
    usageLimit: number | null;
    usageCount: number;
  },
  now: Date,
): DiscountStatus {
  if (!d.isActive) return "off";
  if (d.endsAt && d.endsAt <= now) return "expired";
  if (d.usageLimit !== null && d.usageCount >= d.usageLimit) return "used-up";
  if (d.startsAt > now) return "scheduled";
  return "active";
}

// ───────────────────────── Summary ─────────────────────────

export function describeDiscount(
  d: {
    type: DiscountType;
    value: number | null;
    target: (typeof DISCOUNT_TARGETS)[number];
    minSubtotalCents: number | null;
    buyQuantity: number | null;
    getQuantity: number | null;
    getDiscountBps: number | null;
    productCount?: number;
    collectionCount?: number;
  },
  money: { currency: string; locale: string },
): string {
  const fmt = (cents: number) => formatMoney(cents, money.currency, money.locale);
  const on =
    d.target === "PRODUCTS"
      ? ` on ${d.productCount ?? "selected"} product${d.productCount === 1 ? "" : "s"}`
      : d.target === "COLLECTIONS"
        ? ` on ${d.collectionCount ?? "selected"} collection${d.collectionCount === 1 ? "" : "s"}`
        : "";
  let text: string;
  switch (d.type) {
    case "PERCENTAGE":
      text = `${formatPercent(d.value ?? 0)} off${on || " the order"}`;
      break;
    case "FIXED_AMOUNT":
      text = `${fmt(d.value ?? 0)} off${on || " the order"}`;
      break;
    case "FREE_SHIPPING":
      text = "Free shipping";
      break;
    case "BUY_X_GET_Y": {
      const reward =
        (d.getDiscountBps ?? 10_000) >= 10_000
          ? "free"
          : `${formatPercent(d.getDiscountBps ?? 0)} off`;
      text = `Buy ${d.buyQuantity ?? 1}, get ${d.getQuantity ?? 1} ${reward}${on}`;
      break;
    }
  }
  if (d.minSubtotalCents !== null) text += ` · orders over ${fmt(d.minSubtotalCents)}`;
  return text;
}

// ───────────────────────── Codes ─────────────────────────

/** No 0/O or 1/I/L, so a code read aloud or printed can't be mistyped. */
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** A random code like "SPRING-7KQ4MX". `random` returns integers in [0, n). */
export function generateDiscountCode(
  prefix = "",
  random: (n: number) => number = (n) => {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0]! % n;
  },
): string {
  const body = Array.from({ length: 6 }, () => CODE_ALPHABET[random(CODE_ALPHABET.length)]).join(
    "",
  );
  const clean = normalizeCode(prefix)
    .replace(/[^A-Z0-9_-]/g, "")
    .slice(0, 20);
  return clean ? `${clean}-${body}` : body;
}

// ───────────────────────── Date inputs ─────────────────────────

/** A Date as the value of an <input type="datetime-local"> in the browser's time zone. */
export function toDateTimeLocal(date: Date | string | null): string {
  if (!date) return "";
  const d = new Date(date);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
