import type { Metadata } from "next";
import { Suspense } from "react";

import { FreshForm } from "@/components/admin/fresh-form";
import { CategoryEditor } from "@/components/admin/catalog/category-editor";
import { AdminPageHeader } from "@/components/admin/page";
import { Skeleton } from "@/components/ui/skeleton";
import { listCategories } from "@/server/admin/catalog/categories";
import { requirePermission } from "@/server/auth/session";

export const metadata: Metadata = { title: "Add category" };

async function NewCategory({ searchParams }: PageProps<"/admin/categories/new">) {
  await requirePermission("catalog.manage", "/admin/categories/new");
  const [rows, { parent }] = await Promise.all([listCategories(), searchParams]);
  const parentId = typeof parent === "string" && rows.some((r) => r.id === parent) ? parent : null;
  return (
    <FreshForm>
      <CategoryEditor
        key={parentId ?? "top"}
        parents={rows.map((r) => ({ id: r.id, name: r.name, depth: r.depth }))}
        storePath={null}
        productCount={0}
        childCount={0}
        initial={{
          id: null,
          name: "",
          slug: "",
          parentId,
          description: "",
          imageUrl: null,
          seoTitle: "",
          seoDescription: "",
        }}
      />
    </FreshForm>
  );
}

export default function NewCategoryPage(props: PageProps<"/admin/categories/new">) {
  return (
    <>
      <AdminPageHeader
        title="Add category"
        back={{ href: "/admin/categories", label: "Categories" }}
      />
      <Suspense fallback={<Skeleton className="h-[40rem] w-full" />}>
        <NewCategory {...props} />
      </Suspense>
    </>
  );
}
