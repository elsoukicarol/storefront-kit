import { PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { CategoryEditor } from "@/components/admin/catalog/category-editor";
import { AdminPageHeader } from "@/components/admin/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { descendantIds } from "@/lib/catalog/admin";
import { getAdminCategory, listCategories } from "@/server/admin/catalog/categories";
import { requirePermission } from "@/server/auth/session";

export const metadata: Metadata = { title: "Category" };

async function EditCategory({ params }: PageProps<"/admin/categories/[id]">) {
  const { id } = await params;
  await requirePermission("catalog.manage", `/admin/categories/${id}`);
  const [category, rows] = await Promise.all([getAdminCategory(id), listCategories()]);
  if (!category) notFound();
  const excluded = descendantIds(rows, id);
  const row = rows.find((r) => r.id === id);
  return (
    <>
      <AdminPageHeader
        title={category.name}
        back={{ href: "/admin/categories", label: "Categories" }}
        actions={
          <Button asChild variant="outline">
            <Link href={`/admin/categories/new?parent=${id}`}>
              <PlusIcon /> Add subcategory
            </Link>
          </Button>
        }
      />
      <CategoryEditor
        key={`${category.id}-${category.slug}-${category.parentId}-${category.name}`}
        parents={rows
          .filter((r) => !excluded.has(r.id))
          .map((r) => ({ id: r.id, name: r.name, depth: r.depth }))}
        storePath={row ? `/categories/${row.path.join("/")}` : null}
        productCount={category._count.products}
        childCount={category._count.children}
        initial={{
          id: category.id,
          name: category.name,
          slug: category.slug,
          parentId: category.parentId,
          description: category.description ?? "",
          imageUrl: category.imageUrl,
          seoTitle: category.seoTitle ?? "",
          seoDescription: category.seoDescription ?? "",
        }}
      />
    </>
  );
}

export default function CategoryPage(props: PageProps<"/admin/categories/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-[40rem] w-full" />}>
      <EditCategory {...props} />
    </Suspense>
  );
}
