import { BoxesIcon, ImageIcon } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";

import { AdjustStockDialog } from "@/components/admin/inventory/adjust-stock";
import {
  AdminPageHeader,
  EmptyState,
  Panel,
  SortHeader,
  StockBadge,
  TablePagination,
} from "@/components/admin/page";
import { TableToolbar } from "@/components/admin/table-toolbar";
import { Skeleton } from "@/components/ui/skeleton";
import { parseTableParams } from "@/lib/admin/table-params";
import { can } from "@/lib/permissions/permissions";
import {
  INVENTORY_FILTERS,
  INVENTORY_SORTS,
  inventorySummary,
  listInventory,
} from "@/server/admin/inventory/queries";
import { requirePermission } from "@/server/auth/session";

export const metadata: Metadata = { title: "Inventory" };

const PATH = "/admin/inventory";

async function Inventory({ searchParams }: PageProps<"/admin/inventory">) {
  const user = await requirePermission("products.read", PATH);
  const params = parseTableParams(await searchParams, {
    sorts: INVENTORY_SORTS,
    defaultSort: "stock",
    defaultDir: "asc",
    filters: INVENTORY_FILTERS,
  });
  const [{ rows, total }, summary] = await Promise.all([listInventory(params), inventorySummary()]);
  const canAdjust = can(user.role, "inventory.adjust");

  return (
    <>
      <AdminPageHeader
        title="Inventory"
        description={
          <>
            <Link
              href={`${PATH}?level=out&sort=product&dir=asc`}
              className="underline-offset-2 hover:underline"
            >
              {summary.out} out of stock
            </Link>{" "}
            ·{" "}
            <Link
              href={`${PATH}?level=low&sort=stock&dir=asc`}
              className="underline-offset-2 hover:underline"
            >
              {summary.low} running low
            </Link>
          </>
        }
      />
      <Panel>
        <TableToolbar
          placeholder="Search by product, variant or SKU"
          filters={[
            {
              name: "level",
              label: "Stock",
              options: [
                { value: "out", label: "Out of stock" },
                { value: "low", label: "Low stock" },
                { value: "in", label: "In stock" },
              ],
            },
          ]}
        />
        {rows.length === 0 ? (
          <EmptyState
            icon={<BoxesIcon />}
            title="Nothing here"
            description="No variants match. Archived products aren't listed."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="px-3 py-2 font-medium">
                    <SortHeader label="Product" sort="product" path={PATH} params={params} />
                  </th>
                  <th className="px-3 py-2 font-medium">
                    <SortHeader label="SKU" sort="sku" path={PATH} params={params} />
                  </th>
                  <th className="px-3 py-2 font-medium">
                    <SortHeader label="Available" sort="stock" path={PATH} params={params} />
                  </th>
                  <th className="px-3 py-2 font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const title = r.isDefault
                    ? r.productTitle
                    : `${r.productTitle} · ${r.variantTitle}`;
                  return (
                    <tr
                      key={r.variantId}
                      className="border-b last:border-0 hover:bg-muted/40"
                      data-testid="inventory-row"
                    >
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-3">
                          <span className="relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded border bg-muted">
                            {r.imageUrl ? (
                              <Image
                                src={r.imageUrl}
                                alt=""
                                fill
                                sizes="40px"
                                className="object-cover"
                                unoptimized={r.imageUrl.endsWith(".svg")}
                              />
                            ) : (
                              <ImageIcon className="size-4 text-muted-foreground" aria-hidden />
                            )}
                          </span>
                          <div>
                            <Link
                              href={`/admin/products/${r.productId}`}
                              className="font-medium hover:underline"
                            >
                              {r.productTitle}
                            </Link>
                            {!r.isDefault && (
                              <p className="text-muted-foreground">{r.variantTitle}</p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2 font-mono text-xs">{r.sku ?? "—"}</td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <StockBadge
                          stock={r.stock}
                          threshold={r.lowStockThreshold}
                          backorder={r.allowBackorder}
                        />
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex justify-end gap-2">
                          {canAdjust && (
                            <AdjustStockDialog
                              variantId={r.variantId}
                              stock={r.stock}
                              title={title}
                            />
                          )}
                          <Link
                            href={`${PATH}/${r.variantId}`}
                            className="self-center text-xs text-muted-foreground underline underline-offset-2"
                          >
                            History
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <TablePagination path={PATH} params={params} total={total} />
      </Panel>
    </>
  );
}

export default function InventoryPage(props: PageProps<"/admin/inventory">) {
  return (
    <Suspense fallback={<Skeleton className="h-[32rem] w-full" />}>
      <Inventory {...props} />
    </Suspense>
  );
}
