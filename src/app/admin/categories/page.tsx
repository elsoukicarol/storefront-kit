import { FolderTreeIcon, PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { MoveButtons } from "@/components/admin/move-buttons";
import { AdminPageHeader, EmptyState, Panel } from "@/components/admin/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { moveCategoryAction } from "@/server/actions/admin/catalog";
import { listCategories } from "@/server/admin/catalog/categories";
import { requirePermission } from "@/server/auth/session";

export const metadata: Metadata = { title: "Categories" };

async function Categories() {
  await requirePermission("catalog.manage", "/admin/categories");
  const rows = await listCategories();
  if (rows.length === 0) {
    return (
      <Panel>
        <EmptyState
          icon={<FolderTreeIcon />}
          title="No categories yet"
          description="Categories organise your catalog for browsing and filters. Each product sits in one."
        />
      </Panel>
    );
  }
  return (
    <Panel>
      <ul aria-label="Categories" className="divide-y text-sm">
        {rows.map((c) => {
          const siblings = rows.filter((r) => r.parentId === c.parentId);
          const index = siblings.findIndex((s) => s.id === c.id);
          return (
            <li key={c.id} className="flex items-center gap-3 py-2 pr-4">
              <div className="min-w-0 flex-1" style={{ paddingLeft: `${1 + c.depth * 1.5}rem` }}>
                <Link href={`/admin/categories/${c.id}`} className="font-medium hover:underline">
                  {c.name}
                </Link>
                <div className="truncate font-mono text-xs text-muted-foreground">
                  /categories/{c.path.join("/")}
                </div>
              </div>
              <span className="shrink-0 text-muted-foreground tabular-nums">
                {c.productCount} product{c.productCount === 1 ? "" : "s"}
              </span>
              <MoveButtons
                action={moveCategoryAction}
                id={c.id}
                title={c.name}
                first={index === 0}
                last={index === siblings.length - 1}
              />
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

export default function CategoriesPage() {
  return (
    <>
      <AdminPageHeader
        title="Categories"
        description="Nested categories for browsing and filters. The order here is the order in menus and on the home page."
        actions={
          <Button asChild>
            <Link href="/admin/categories/new">
              <PlusIcon /> Add category
            </Link>
          </Button>
        }
      />
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Categories />
      </Suspense>
    </>
  );
}
