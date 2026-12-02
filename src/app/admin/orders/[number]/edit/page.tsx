import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";

import { AdminPageHeader } from "@/components/admin/page";
import { DraftEditor } from "@/components/admin/orders/draft-editor";
import { Skeleton } from "@/components/ui/skeleton";
import { countryOptions } from "@/lib/account/countries";
import { formatOrderNumber } from "@/lib/orders/format";
import { requirePermission } from "@/server/auth/session";
import { db } from "@/server/db";
import { getOrderNumberPrefix, parseOrderAddress } from "@/server/orders/queries";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Edit draft" };

async function EditDraft({ params }: PageProps<"/admin/orders/[number]/edit">) {
  const { number: raw } = await params;
  await requirePermission("orders.create", `/admin/orders/${raw}/edit`);
  const number = Number(raw);
  if (!Number.isSafeInteger(number)) notFound();
  const order = await db.order.findUnique({
    where: { number },
    include: {
      customer: { select: { name: true, email: true } },
      discounts: { select: { title: true, amountCents: true } },
      items: {
        orderBy: { id: "asc" },
        include: {
          variant: {
            select: {
              stock: true,
              priceCents: true,
              product: { select: { allowBackorder: true } },
            },
          },
        },
      },
    },
  });
  if (!order) notFound();
  if (order.status !== "DRAFT") redirect(`/admin/orders/${number}`);
  const [brand, prefix] = await Promise.all([getBrand(), getOrderNumberPrefix()]);
  const locale = brand.currency.locale;
  const address = parseOrderAddress(order.shippingAddress);
  const discount = order.discounts[0];

  return (
    <>
      <AdminPageHeader
        title={`Edit draft ${formatOrderNumber(order.number, prefix)}`}
        back={{ href: `/admin/orders/${order.number}`, label: "Back to draft" }}
      />
      <DraftEditor
        currency={brand.currency.base}
        locale={locale}
        countries={countryOptions(locale)}
        initial={{
          orderId: order.id,
          customerId: order.userId,
          customerLabel: order.customer ? (order.customer.name ?? order.customer.email) : null,
          email: order.email,
          lines: order.items
            .filter((i) => i.variantId && i.variant)
            .map((i) => ({
              variantId: i.variantId!,
              quantity: i.quantity,
              title: i.productTitle,
              variantTitle: i.variantTitle,
              sku: i.sku,
              // Re-saving prices the draft at today's prices.
              priceCents: i.variant!.priceCents,
              stock: i.variant!.stock,
              allowBackorder: i.variant!.product.allowBackorder,
              imageUrl: i.imageUrl,
            })),
          address: {
            firstName: address?.firstName ?? "",
            lastName: address?.lastName ?? "",
            company: address?.company ?? "",
            line1: address?.line1 ?? "",
            line2: address?.line2 ?? "",
            city: address?.city ?? "",
            region: address?.region ?? "",
            postalCode: address?.postalCode ?? "",
            country: address?.country ?? "",
            phone: address?.phone ?? "",
          },
          shipping: order.shippingRateId
            ? { kind: "rate", rateId: order.shippingRateId }
            : order.shippingMethodName
              ? { kind: "custom", name: order.shippingMethodName, amountCents: order.shippingCents }
              : { kind: "none" },
          discountCents: discount?.amountCents ?? 0,
          discountReason: discount && discount.title !== "Manual discount" ? discount.title : "",
          customerNote: order.customerNote ?? "",
        }}
      />
    </>
  );
}

export default function EditDraftPage(props: PageProps<"/admin/orders/[number]/edit">) {
  return (
    <Suspense fallback={<Skeleton className="h-[32rem] w-full" />}>
      <EditDraft {...props} />
    </Suspense>
  );
}
