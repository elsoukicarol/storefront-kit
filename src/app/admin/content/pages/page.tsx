import { FileTextIcon, PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AdminPageHeader, EmptyState, Panel, ToneBadge } from "@/components/admin/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { listPages } from "@/server/admin/content/service";
import { requirePermission } from "@/server/auth/session";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Pages" };

async function Pages() {
  await requirePermission("content.manage", "/admin/content/pages");
  const [pages, brand] = await Promise.all([listPages(), getBrand()]);
  const date = new Intl.DateTimeFormat(brand.currency.locale, { dateStyle: "medium" });
  return (
    <Panel>
      {pages.length === 0 ? (
        <EmptyState
          icon={<FileTextIcon />}
          title="No pages yet"
          description="Pages hold things like your story, FAQ, shipping and returns policies."
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b">
                <th className="px-3 py-2 font-medium">Page</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="hidden px-3 py-2 font-medium sm:table-cell">Updated</th>
              </tr>
            </thead>
            <tbody>
              {pages.map((p) => (
                <tr key={p.id} className="border-b last:border-0 hover:bg-muted/50">
                  <td className="px-3 py-2">
                    <Link
                      href={`/admin/content/pages/${p.id}`}
                      className="font-medium hover:underline"
                    >
                      {p.title}
                    </Link>
                    <div className="font-mono text-xs text-muted-foreground">/pages/{p.slug}</div>
                  </td>
                  <td className="px-3 py-2">
                    <ToneBadge tone={p.isPublished ? "success" : "muted"}>
                      {p.isPublished ? "Published" : "Hidden"}
                    </ToneBadge>
                  </td>
                  <td className="hidden px-3 py-2 text-muted-foreground sm:table-cell">
                    {date.format(p.updatedAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

export default function PagesPage() {
  return (
    <>
      <AdminPageHeader
        title="Pages"
        description="Your story, FAQ and policies. Link to them from Navigation."
        actions={
          <Button asChild>
            <Link href="/admin/content/pages/new">
              <PlusIcon /> Add page
            </Link>
          </Button>
        }
      />
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Pages />
      </Suspense>
    </>
  );
}
