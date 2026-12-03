import type { Metadata } from "next";
import { Suspense } from "react";

import { FreshForm } from "@/components/admin/fresh-form";
import { ProductEditor } from "@/components/admin/products/editor/product-editor";
import { Skeleton } from "@/components/ui/skeleton";
import { can } from "@/lib/permissions/permissions";
import { getCategoryOptions, getManualCollections } from "@/server/admin/products/queries";
import { requirePermission } from "@/server/auth/session";
import { env } from "@/server/env";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Add product" };

async function NewProduct() {
  const user = await requirePermission("products.write", "/admin/products/new");
  const [categories, collections, brand] = await Promise.all([
    getCategoryOptions(),
    getManualCollections(),
    getBrand(),
  ]);
  return (
    <FreshForm>
      <ProductEditor
        initial={{
          id: null,
          title: "",
          slug: "",
          descriptionHtml: "",
          status: "DRAFT",
          publishAt: null,
          categoryId: null,
          collectionIds: [],
          tags: [],
          seoTitle: "",
          seoDescription: "",
          lowStockThreshold: 5,
          allowBackorder: false,
          options: [],
          variants: [
            {
              optionValues: {},
              sku: "",
              barcode: "",
              priceCents: 0,
              compareAtPriceCents: null,
              costCents: null,
              weightGrams: null,
              stock: 0,
              imageMediaId: null,
            },
          ],
          images: [],
        }}
        categories={categories}
        collections={collections}
        currency={brand.currency.base}
        siteUrl={env().NEXT_PUBLIC_SITE_URL}
        can={{ delete: can(user.role, "products.delete") }}
      />
    </FreshForm>
  );
}

export default function NewProductPage() {
  return (
    <Suspense fallback={<Skeleton className="h-[40rem] w-full" />}>
      <NewProduct />
    </Suspense>
  );
}
