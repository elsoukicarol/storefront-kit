import { DEFAULT_RANGE, parseRange, rangeBounds, rangeSlug } from "@/lib/analytics/range";
import { toCsv } from "@/lib/csv/csv";
import { minorUnits, toMajorUnits } from "@/lib/money/money";
import { can } from "@/lib/permissions/permissions";
import {
  dailySalesReport,
  salesByCategory,
  topCustomers,
  topProducts,
} from "@/server/admin/analytics";
import { guardAdminRequest } from "@/server/admin/http";
import { getBrand } from "@/server/settings/brand";

const REPORTS = ["sales", "products", "categories", "customers"] as const;
type Report = (typeof REPORTS)[number];

/**
 * Every dashboard report as CSV, for the dashboard's range (`?range=…`, or
 * `range=custom&from=…&to=…`). Amounts are in the base currency; days are UTC.
 */
export async function GET(request: Request, ctx: RouteContext<"/api/admin/reports/[report]">) {
  const guard = await guardAdminRequest(request, "reports.export");
  if ("response" in guard) return guard.response;
  const { report } = (await ctx.params) as { report: Report };
  if (!REPORTS.includes(report)) {
    return Response.json({ error: "Unknown report." }, { status: 404 });
  }
  // A list of named customers is a customer export too.
  if (report === "customers" && !can(guard.user.role, "customers.export")) {
    return Response.json({ error: "You can't export customer data." }, { status: 403 });
  }

  const params = Object.fromEntries(new URL(request.url).searchParams);
  const range = parseRange(params) ?? DEFAULT_RANGE;
  const bounds = rangeBounds(range, new Date());
  const brand = await getBrand();
  const currency = brand.currency.base;
  const amount = (cents: number) =>
    toMajorUnits(Math.round(cents), currency).toFixed(minorUnits(currency));
  const money = (name: string) => `${name}_${currency}`;

  let csv: string;
  switch (report) {
    case "sales": {
      const rows = await dailySalesReport(bounds.start, bounds.end);
      csv = toCsv(
        ["date", "orders", money("gross_sales"), money("refunds"), money("net_sales"), "visitors"],
        rows.map((r) => [
          r.day.toISOString().slice(0, 10),
          String(r.orders),
          amount(r.gross),
          amount(r.refunded),
          amount(r.gross - r.refunded),
          String(r.visitors),
        ]),
      );
      break;
    }
    case "products": {
      const rows = await topProducts(bounds, null);
      csv = toCsv(
        ["product_id", "product", "units_sold", money("sales")],
        rows.map((r) => [r.productId ?? "", r.title, String(r.units), amount(r.salesCents)]),
      );
      break;
    }
    case "categories": {
      const rows = await salesByCategory(bounds);
      csv = toCsv(
        ["category_id", "category", "units_sold", money("sales")],
        rows.map((r) => [
          r.categoryId ?? "",
          r.name ?? "No category",
          String(r.units),
          amount(r.salesCents),
        ]),
      );
      break;
    }
    case "customers": {
      const rows = await topCustomers(bounds, null);
      csv = toCsv(
        ["customer_id", "name", "email", "orders", money("spent")],
        rows.map((r) => [
          r.userId ?? "",
          r.name ?? "",
          r.email,
          String(r.orders),
          amount(r.spentCents),
        ]),
      );
      break;
    }
  }

  return new Response(`﻿${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${report}-${rangeSlug(range)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
