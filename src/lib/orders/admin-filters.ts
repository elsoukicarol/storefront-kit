/**
 * Order list filters from the URL. Pure: turns loose text into typed bounds,
 * ignoring anything malformed so a hand-edited URL never errors.
 */
import { parseMoney } from "@/lib/products/csv";

export const ORDER_SORTS = ["number", "date", "total"] as const;
export const ORDER_FILTERS = {
  status: ["DRAFT", "PENDING", "PAID", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED", "open"],
  payment: ["UNPAID", "AWAITING", "PAID", "PARTIALLY_REFUNDED", "REFUNDED", "FAILED"],
  from: "any",
  to: "any",
  min: "any",
  max: "any",
  customer: "any",
} as const;
export type OrderFilterName = keyof typeof ORDER_FILTERS;

/** "#1042", "1042" or "SF-1042" → order number 1042; anything else is an email search. */
export function parseOrderQuery(
  q: string,
  prefix: string,
): { number: number | null; email: string | null } {
  const text = q.trim();
  if (!text) return { number: null, email: null };
  const withoutPrefix = prefix && text.startsWith(prefix) ? text.slice(prefix.length) : text;
  const digits = withoutPrefix.replace(/^#/, "");
  if (/^\d{1,9}$/.test(digits)) return { number: Number(digits), email: null };
  return { number: null, email: text.toLowerCase() };
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A "YYYY-MM-DD" day as a UTC date, or null. */
export function parseDay(value: string | undefined): Date | null {
  const match = value ? DAY.exec(value) : null;
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.toISOString().startsWith(value!) ? date : null;
}

/** Inclusive day range → { gte, lt } (the "to" day counts in full). */
export function dayRange(from: string | undefined, to: string | undefined) {
  const start = parseDay(from);
  const end = parseDay(to);
  return {
    gte: start ?? undefined,
    lt: end ? new Date(end.getTime() + 86_400_000) : undefined,
  };
}

/** Total bounds typed in major units ("50", "99.90") → cents. */
export function totalRange(min: string | undefined, max: string | undefined, currency: string) {
  const lo = min ? parseMoney(min, currency) : null;
  const hi = max ? parseMoney(max, currency) : null;
  return { gte: lo ?? undefined, lte: hi ?? undefined };
}
