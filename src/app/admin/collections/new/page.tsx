import type { Metadata } from "next";
import { Suspense } from "react";

import { FreshForm } from "@/components/admin/fresh-form";
import { CollectionEditor } from "@/components/admin/catalog/collection-editor";
import { AdminPageHeader } from "@/components/admin/page";
import { Skeleton } from "@/components/ui/skeleton";
import { listCategories } from "@/server/admin/catalog/categories";
import { requirePermission } from "@/server/auth/session";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Add collection" };

async function NewCollection() {
  await requirePermission("catalog.manage", "/admin/collections/new");
  const [categories, brand] = await Promise.all([listCategories(), getBrand()]);
  return (
    <FreshForm>
      <CollectionEditor
        currency={brand.currency.base}
        categories={categories.map((c) => ({ slug: c.slug, name: c.name, depth: c.depth }))}
        initial={{
          id: null,
          title: "",
          slug: "",
          description: "",
          imageUrl: null,
          seoTitle: "",
          seoDescription: "",
          isPublished: true,
          showOnHome: false,
          type: "MANUAL",
          sortOrder: "MANUAL",
          products: [],
          rules: { match: "all", conditions: [{ field: "tag", op: "equals", value: "" }] },
        }}
      />
    </FreshForm>
  );
}

export default function NewCollectionPage() {
  return (
    <>
      <AdminPageHeader
        title="Add collection"
        back={{ href: "/admin/collections", label: "Collections" }}
      />
      <Suspense fallback={<Skeleton className="h-[40rem] w-full" />}>
        <NewCollection />
      </Suspense>
    </>
  );
}
