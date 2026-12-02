import { parseTableParams } from "@/lib/admin/table-params";
import { guardAdminRequest } from "@/server/admin/http";
import { exportProductsCsv } from "@/server/admin/products/csv";
import { PRODUCT_FILTERS, PRODUCT_SORTS, productWhere } from "@/server/admin/products/queries";
import { getBrand } from "@/server/settings/brand";

/** Products as CSV, honoring the same search and filters as the product table. */
export async function GET(request: Request) {
  const guard = await guardAdminRequest(request, "products.export");
  if ("response" in guard) return guard.response;
  const url = new URL(request.url);
  const params = parseTableParams(Object.fromEntries(url.searchParams), {
    sorts: PRODUCT_SORTS,
    defaultSort: "updated",
    filters: PRODUCT_FILTERS,
  });
  const brand = await getBrand();
  const csv = await exportProductsCsv(await productWhere(params), brand.currency.base);
  const date = new Date().toISOString().slice(0, 10);
  return new Response(`﻿${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="products-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
