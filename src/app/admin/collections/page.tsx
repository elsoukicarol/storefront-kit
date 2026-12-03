import { LayersIcon, PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { HomeCollections } from "@/components/admin/catalog/home-collections";
import { AdminPageHeader, EmptyState, Panel, ToneBadge } from "@/components/admin/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { listCollections, listHomeCollections } from "@/server/admin/catalog/collections";
import { requirePermission } from "@/server/auth/session";

export const metadata: Metadata = { title: "Collections" };

async function Collections() {
  await requirePermission("catalog.manage", "/admin/collections");
  const [rows, home] = await Promise.all([listCollections(), listHomeCollections()]);
  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <Panel>
        {rows.length === 0 ? (
          <EmptyState
            icon={<LayersIcon />}
            title="No collections yet"
            description="Group products for a season, a sale or a theme, by hand or with rules."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="px-3 py-2 font-medium">Collection</th>
                  <th className="hidden px-3 py-2 font-medium sm:table-cell">Type</th>
                  <th className="px-3 py-2 text-right font-medium">Products</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id} className="border-b last:border-0 hover:bg-muted/50">
                    <td className="px-3 py-2">
                      <Link
                        href={`/admin/collections/${c.id}`}
                        className="font-medium hover:underline"
                      >
                        {c.title}
                      </Link>
                      <div className="font-mono text-xs text-muted-foreground">
                        /collections/{c.slug}
                      </div>
                    </td>
                    <td className="hidden px-3 py-2 text-muted-foreground sm:table-cell">
                      {c.type === "AUTOMATIC" ? "Automatic" : "Manual"}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {c.counts.visible}
                      {c.counts.total !== c.counts.visible && (
                        <span className="text-muted-foreground"> of {c.counts.total}</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <span className="flex flex-wrap gap-1">
                        <ToneBadge tone={c.isPublished ? "success" : "muted"}>
                          {c.isPublished ? "Published" : "Hidden"}
                        </ToneBadge>
                        {c.homePosition !== null && <ToneBadge tone="default">Home page</ToneBadge>}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <HomeCollections key={home.map((h) => h.id).join()} initial={home} />
    </div>
  );
}

export default function CollectionsPage() {
  return (
    <>
      <AdminPageHeader
        title="Collections"
        description="Groups of products for the home page, menus and discounts. Product counts are what shoppers can see."
        actions={
          <Button asChild>
            <Link href="/admin/collections/new">
              <PlusIcon /> Add collection
            </Link>
          </Button>
        }
      />
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Collections />
      </Suspense>
    </>
  );
}
