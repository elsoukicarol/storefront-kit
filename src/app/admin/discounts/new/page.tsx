import type { Metadata } from "next";
import { Suspense } from "react";

import { FreshForm } from "@/components/admin/fresh-form";
import { DiscountEditor } from "@/components/admin/marketing/discount-editor";
import { AdminPageHeader } from "@/components/admin/page";
import { Skeleton } from "@/components/ui/skeleton";
import { discountCollectionOptions } from "@/server/admin/marketing/discounts";
import { requirePermission } from "@/server/auth/session";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Create discount" };

async function NewDiscount() {
  await requirePermission("marketing.manage", "/admin/discounts/new");
  const [brand, collections] = await Promise.all([getBrand(), discountCollectionOptions()]);
  return (
    <FreshForm>
      <DiscountEditor
        currency={brand.currency.base}
        locale={brand.currency.locale}
        collections={collections}
        initial={{
          id: null,
          title: "",
          method: "CODE",
          code: "",
          type: "PERCENTAGE",
          value: null,
          target: "ALL",
          products: [],
          collectionIds: [],
          minSubtotalCents: null,
          usageLimit: null,
          perCustomerLimit: null,
          buyQuantity: null,
          getQuantity: null,
          getDiscountBps: null,
          combinesWithOthers: false,
          startsAt: new Date().toISOString(),
          endsAt: null,
          isActive: true,
        }}
      />
    </FreshForm>
  );
}

export default function NewDiscountPage() {
  return (
    <>
      <AdminPageHeader
        title="Create discount"
        back={{ href: "/admin/discounts", label: "Discounts" }}
      />
      <Suspense fallback={<Skeleton className="h-[40rem] w-full" />}>
        <NewDiscount />
      </Suspense>
    </>
  );
}
