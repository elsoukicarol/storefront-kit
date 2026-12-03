import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { AdjustStockForm } from "@/components/admin/inventory/adjust-stock";
import { AdminPageHeader, EmptyState, Panel, StockBadge } from "@/components/admin/page";
import { Skeleton } from "@/components/ui/skeleton";
import { can } from "@/lib/permissions/permissions";
import { getVariantHistory } from "@/server/admin/inventory/queries";
import { requirePermission } from "@/server/auth/session";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Inventory history" };

const REASON_LABEL: Record<string, string> = {
  INITIAL: "Starting stock",
  IMPORT: "CSV import",
  RESTOCK: "Restock",
  DAMAGED: "Damaged / lost",
  CORRECTION: "Count correction",
  ORDER_PLACED: "Order placed",
  CHECKOUT_EXPIRED: "Checkout expired",
  ORDER_CANCELLED: "Order cancelled",
  REFUND_RESTOCK: "Refund restock",
};

async function History({ params }: PageProps<"/admin/inventory/[variantId]">) {
  const { variantId } = await params;
  const user = await requirePermission("products.read", `/admin/inventory/${variantId}`);
  const [data, brand] = await Promise.all([getVariantHistory(variantId), getBrand()]);
  if (!data) notFound();
  const { variant, movements } = data;
  const title = variant.isDefault
    ? variant.product.title
    : `${variant.product.title} · ${variant.title}`;
  const dateTime = new Intl.DateTimeFormat(brand.currency.locale, {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <>
      <AdminPageHeader
        title={title}
        description={
          <>
            {variant.sku ? `SKU ${variant.sku} · ` : ""}
            <Link
              href={`/admin/products/${variant.product.id}`}
              className="underline underline-offset-2"
            >
              Edit product
            </Link>
          </>
        }
        back={{ href: "/admin/inventory", label: "Inventory" }}
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <Panel title="History" description="Every change to this variant's stock, newest first.">
          {movements.length === 0 ? (
            <EmptyState title="No changes yet" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm" data-testid="movements">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th className="px-3 py-2 font-medium">When</th>
                    <th className="px-3 py-2 font-medium">Reason</th>
                    <th className="px-3 py-2 text-right font-medium">Change</th>
                    <th className="px-3 py-2 text-right font-medium">Stock after</th>
                    <th className="px-3 py-2 font-medium">By</th>
                  </tr>
                </thead>
                <tbody>
                  {movements.map((m) => (
                    <tr key={m.id} className="border-b last:border-0">
                      <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">
                        {dateTime.format(m.createdAt)}
                      </td>
                      <td className="px-3 py-2">
                        {REASON_LABEL[m.reason] ?? m.reason}
                        {m.orderNumber !== null && (
                          <span className="text-muted-foreground"> · order #{m.orderNumber}</span>
                        )}
                        {m.note && <p className="text-xs text-muted-foreground">{m.note}</p>}
                      </td>
                      <td
                        className={`px-3 py-2 text-right tabular-nums ${m.delta < 0 ? "text-destructive" : "text-primary-text"}`}
                      >
                        {m.delta > 0 ? "+" : ""}
                        {m.delta}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{m.stockAfter}</td>
                      <td className="px-3 py-2 text-muted-foreground">
                        {m.actor ?? (m.orderId ? "Customer" : "System")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
        <div className="grid content-start gap-6">
          <Panel title="Available">
            <div className="flex items-center justify-between p-4 text-2xl font-semibold">
              <StockBadge
                stock={variant.stock}
                threshold={variant.product.lowStockThreshold}
                backorder={variant.product.allowBackorder}
              />
              <span className="text-xs font-normal text-muted-foreground">
                Alert at {variant.product.lowStockThreshold}
              </span>
            </div>
          </Panel>
          {can(user.role, "inventory.adjust") && (
            <Panel title="Adjust stock">
              <div className="p-4">
                <AdjustStockForm variantId={variant.id} stock={variant.stock} />
              </div>
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}

export default function VariantHistoryPage(props: PageProps<"/admin/inventory/[variantId]">) {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <History {...props} />
    </Suspense>
  );
}
