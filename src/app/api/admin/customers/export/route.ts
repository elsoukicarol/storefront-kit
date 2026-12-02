import { parseTableParams } from "@/lib/admin/table-params";
import { CUSTOMER_EXPORT_AUDIENCES, customersCsv } from "@/lib/customers/csv";
import {
  CUSTOMER_FILTERS,
  CUSTOMER_SORTS,
  exportCustomers,
} from "@/server/admin/customers/queries";
import { guardAdminRequest } from "@/server/admin/http";
import { audit } from "@/server/audit/log";
import { getBrand } from "@/server/settings/brand";

/**
 * Customers as CSV, with the table's search and filters. `audience=marketing`
 * (the default) is the mailing list: only active customers who agreed to
 * marketing. `audience=all` is the full record, stating each one's consent.
 */
export async function GET(request: Request) {
  const guard = await guardAdminRequest(request, "customers.export");
  if ("response" in guard) return guard.response;
  const url = new URL(request.url);
  const params = parseTableParams(Object.fromEntries(url.searchParams), {
    sorts: CUSTOMER_SORTS,
    defaultSort: "joined",
    filters: CUSTOMER_FILTERS,
  });
  const audience =
    CUSTOMER_EXPORT_AUDIENCES.find((a) => a === url.searchParams.get("audience")) ?? "marketing";
  const [rows, brand] = await Promise.all([exportCustomers(params), getBrand()]);
  const csv = customersCsv(rows, audience, brand.currency.base);
  // Personal data left the system: record who took it.
  await audit(guard.user, {
    action: "customer.export",
    entityType: "customer",
    summary: `Exported customers (${audience === "marketing" ? "marketing list" : "all, with consent"})`,
  });
  const date = new Date().toISOString().slice(0, 10);
  return new Response(`﻿${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="customers-${audience}-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
