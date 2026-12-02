import { toCsv } from "@/lib/csv/csv";
import { parseRange, rangeBounds } from "@/lib/analytics/range";
import { minorUnits, toMajorUnits } from "@/lib/money/money";
import { dailySalesReport } from "@/server/admin/analytics";
import { guardAdminRequest } from "@/server/admin/http";
import { getBrand } from "@/server/settings/brand";

/** Daily sales for the dashboard's range, in the base currency (UTC days). */
export async function GET(request: Request) {
  const guard = await guardAdminRequest(request, "reports.export");
  if ("response" in guard) return guard.response;
  const range = parseRange(new URL(request.url).searchParams.get("range"));
  const bounds = rangeBounds(range, new Date());
  const [rows, brand] = await Promise.all([dailySalesReport(bounds.start, bounds.end), getBrand()]);
  const currency = brand.currency.base;
  const amount = (cents: number) =>
    toMajorUnits(Math.round(cents), currency).toFixed(minorUnits(currency));
  const csv = toCsv(
    [
      "date",
      "orders",
      `gross_sales_${currency}`,
      `refunds_${currency}`,
      `net_sales_${currency}`,
      "visitors",
    ],
    rows.map((r) => [
      r.day.toISOString().slice(0, 10),
      String(r.orders),
      amount(r.gross),
      amount(r.refunded),
      amount(r.gross - r.refunded),
      String(r.visitors),
    ]),
  );
  return new Response(`﻿${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="sales-${range}-${bounds.end.toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
