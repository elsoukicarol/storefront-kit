import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { DiscountEditor } from "@/components/admin/marketing/discount-editor";
import { AdminPageHeader, Panel, ToneBadge } from "@/components/admin/page";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DISCOUNT_STATUS_LABEL,
  DISCOUNT_STATUS_TONE,
  discountStatus,
} from "@/lib/marketing/discounts";
import { formatMoney } from "@/lib/money/money";
import { formatOrderNumber } from "@/lib/orders/format";
import { discountCollectionOptions, getDiscount } from "@/server/admin/marketing/discounts";
import { requirePermission } from "@/server/auth/session";
import { getOrderNumberPrefix } from "@/server/orders/queries";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Discount" };

async function EditDiscount({ params }: PageProps<"/admin/discounts/[id]">) {
  const { id } = await params;
  await requirePermission("marketing.manage", `/admin/discounts/${id}`);
  const [discount, brand, collections, prefix] = await Promise.all([
    getDiscount(id),
    getBrand(),
    discountCollectionOptions(),
    getOrderNumberPrefix(),
  ]);
  if (!discount) notFound();
  const locale = brand.currency.locale;
  const base = brand.currency.base;
  const status = discountStatus(discount, new Date());
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });

  return (
    <>
      <AdminPageHeader
        title={discount.code ?? discount.title}
        description={
          <span className="flex items-center gap-2">
            <ToneBadge tone={DISCOUNT_STATUS_TONE[status]}>
              {DISCOUNT_STATUS_LABEL[status]}
            </ToneBadge>
            {discount.method === "AUTOMATIC" ? "Automatic discount" : discount.title}
          </span>
        }
        back={{ href: "/admin/discounts", label: "Discounts" }}
      />
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <DiscountEditor
          key={discount.updatedAt.toISOString()}
          currency={base}
          locale={locale}
          collections={collections}
          initial={{
            id: discount.id,
            title: discount.title,
            method: discount.method,
            code: discount.code ?? "",
            type: discount.type,
            value: discount.value,
            target: discount.target,
            products: discount.products.map((p) => ({ id: p.product.id, title: p.product.title })),
            collectionIds: discount.collections.map((c) => c.collection.id),
            minSubtotalCents: discount.minSubtotalCents,
            usageLimit: discount.usageLimit,
            perCustomerLimit: discount.perCustomerLimit,
            buyQuantity: discount.buyQuantity,
            getQuantity: discount.getQuantity,
            getDiscountBps: discount.getDiscountBps,
            combinesWithOthers: discount.combinesWithOthers,
            startsAt: discount.startsAt.toISOString(),
            endsAt: discount.endsAt?.toISOString() ?? null,
            isActive: discount.isActive,
          }}
        />
        <Panel title="Performance">
          <dl className="grid grid-cols-2 gap-4 p-4 text-sm">
            <div>
              <dt className="text-muted-foreground">Orders</dt>
              <dd className="text-2xl font-semibold tabular-nums">{discount.sales.orders}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Discounted</dt>
              <dd className="text-2xl font-semibold tabular-nums">
                {formatMoney(discount.sales.discountedCents, base, locale)}
              </dd>
            </div>
          </dl>
          {discount.recent.length > 0 && (
            <ul aria-label="Recent orders" className="divide-y border-t text-sm">
              {discount.recent.map((r) => (
                <li key={r.order.number} className="flex items-center gap-2 px-4 py-2">
                  <Link
                    href={`/admin/orders/${r.order.number}`}
                    className="font-medium hover:underline"
                  >
                    {formatOrderNumber(r.order.number, prefix)}
                  </Link>
                  <span className="text-xs text-muted-foreground">
                    {date.format(r.order.createdAt)}
                  </span>
                  <span className="ml-auto tabular-nums">
                    −{formatMoney(r.amountCents, r.order.currency, locale)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}

export default function DiscountPage(props: PageProps<"/admin/discounts/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-[40rem] w-full" />}>
      <EditDiscount {...props} />
    </Suspense>
  );
}
