/**
 * Customer export. Two audiences: "marketing" is the mailing list (only people
 * who agreed to marketing, and only active accounts); "all" is a full record
 * for bookkeeping that states each person's consent so it can't be misused
 * as a mailing list by accident.
 */
import { toCsv } from "@/lib/csv/csv";
import { formatMoneyCell } from "@/lib/products/csv";

export const CUSTOMER_EXPORT_AUDIENCES = ["marketing", "all"] as const;
export type CustomerExportAudience = (typeof CUSTOMER_EXPORT_AUDIENCES)[number];

export type CustomerExportRow = {
  email: string;
  name: string | null;
  phone: string | null;
  isActive: boolean;
  marketingConsent: boolean;
  marketingConsentAt: Date | null;
  tags: readonly string[];
  orderCount: number;
  /** Base currency, net of refunds. */
  totalSpentCents: number;
  lastOrderAt: Date | null;
  createdAt: Date;
};

const day = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : "");

export function includeInExport(row: CustomerExportRow, audience: CustomerExportAudience) {
  return audience === "all" || (row.marketingConsent && row.isActive);
}

export function customersCsv(
  rows: readonly CustomerExportRow[],
  audience: CustomerExportAudience,
  currency: string,
): string {
  const included = rows.filter((row) => includeInExport(row, audience));
  if (audience === "marketing") {
    return toCsv(
      ["email", "name", "consented_at"],
      included.map((r) => [r.email, r.name ?? "", day(r.marketingConsentAt)]),
    );
  }
  return toCsv(
    [
      "email",
      "name",
      "phone",
      "status",
      "marketing_consent",
      "consented_at",
      "tags",
      "orders",
      "total_spent",
      "last_order",
      "customer_since",
    ],
    included.map((r) => [
      r.email,
      r.name ?? "",
      r.phone ?? "",
      r.isActive ? "active" : "disabled",
      r.marketingConsent ? "yes" : "no",
      day(r.marketingConsentAt),
      r.tags.join(", "),
      r.orderCount,
      formatMoneyCell(r.totalSpentCents, currency),
      day(r.lastOrderAt),
      day(r.createdAt),
    ]),
  );
}

/** "vip, Wholesale,  vip" → ["vip", "wholesale"]: lowercase, unique, sorted. */
export function normalizeTags(input: readonly string[]): string[] {
  const tags = new Set<string>();
  for (const raw of input) {
    const tag = raw.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 40);
    if (tag) tags.add(tag);
  }
  return [...tags].sort().slice(0, 30);
}
