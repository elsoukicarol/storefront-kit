import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { CollectionEditor } from "@/components/admin/catalog/collection-editor";
import { AdminPageHeader } from "@/components/admin/page";
import { Skeleton } from "@/components/ui/skeleton";
import { listCategories } from "@/server/admin/catalog/categories";
import { getAdminCollection } from "@/server/admin/catalog/collections";
import { requirePermission } from "@/server/auth/session";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Collection" };

async function EditCollection({ params }: PageProps<"/admin/collections/[id]">) {
  const { id } = await params;
  await requirePermission("catalog.manage", `/admin/collections/${id}`);
  const [collection, categories, brand] = await Promise.all([
    getAdminCollection(id),
    listCategories(),
    getBrand(),
  ]);
  if (!collection) notFound();
  return (
    <>
      <AdminPageHeader
        title={collection.title}
        back={{ href: "/admin/collections", label: "Collections" }}
      />
      <CollectionEditor
        key={JSON.stringify([
          collection.slug,
          collection.type,
          collection.products.map((p) => p.id),
          collection.homePosition,
        ])}
        currency={brand.currency.base}
        categories={categories.map((c) => ({ slug: c.slug, name: c.name, depth: c.depth }))}
        initial={{
          id: collection.id,
          title: collection.title,
          slug: collection.slug,
          description: collection.description ?? "",
          imageUrl: collection.imageUrl,
          seoTitle: collection.seoTitle ?? "",
          seoDescription: collection.seoDescription ?? "",
          isPublished: collection.isPublished,
          showOnHome: collection.homePosition !== null,
          type: collection.type,
          sortOrder: collection.sortOrder,
          products: collection.products,
          rules: collection.rules ?? {
            match: "all",
            conditions: [{ field: "tag", op: "equals", value: "" }],
          },
        }}
      />
    </>
  );
}

export default function CollectionPage(props: PageProps<"/admin/collections/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-[40rem] w-full" />}>
      <EditCollection {...props} />
    </Suspense>
  );
}
