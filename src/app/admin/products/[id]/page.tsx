import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { ProductEditor } from "@/components/admin/products/editor/product-editor";
import { Skeleton } from "@/components/ui/skeleton";
import { can } from "@/lib/permissions/permissions";
import { auditFor } from "@/server/admin/audit-queries";
import {
  getCategoryOptions,
  getManualCollections,
  getProductForEditor,
} from "@/server/admin/products/queries";
import { requirePermission } from "@/server/auth/session";
import { env } from "@/server/env";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Edit product" };

async function EditProduct({ params }: PageProps<"/admin/products/[id]">) {
  const { id } = await params;
  const user = await requirePermission("products.read", `/admin/products/${id}`);
  const [product, categories, collections, brand] = await Promise.all([
    getProductForEditor(id),
    getCategoryOptions(),
    getManualCollections(),
    getBrand(),
  ]);
  if (!product) notFound();
  const activity = can(user.role, "audit.view") ? await auditFor("product", product.id, 8) : [];
  const dateTime = new Intl.DateTimeFormat(brand.currency.locale, {
    dateStyle: "medium",
    timeStyle: "short",
  });

  const aside = (
    <section className="grid gap-3 rounded-lg border bg-background p-4 text-sm">
      <h2 className="font-medium">Summary</h2>
      <dl className="grid grid-cols-2 gap-y-1 text-muted-foreground">
        <dt>Units sold</dt>
        <dd className="text-right text-foreground tabular-nums">
          {product.unitsSold.toLocaleString()}
        </dd>
        <dt>Created</dt>
        <dd className="text-right">{dateTime.format(new Date(product.createdAt))}</dd>
        <dt>Last saved</dt>
        <dd className="text-right">{dateTime.format(new Date(product.updatedAt))}</dd>
      </dl>
      {activity.length > 0 && (
        <>
          <h3 className="pt-2 font-medium">Recent changes</h3>
          <ol className="grid gap-2">
            {activity.map((a) => (
              <li key={a.id}>
                <p>{a.summary}</p>
                <p className="text-xs text-muted-foreground">
                  {a.actorEmail} · {dateTime.format(a.createdAt)}
                </p>
              </li>
            ))}
          </ol>
          <Link
            href={`/admin/audit?q=${product.id}`}
            className="text-xs underline underline-offset-2"
          >
            Full history
          </Link>
        </>
      )}
    </section>
  );

  if (!can(user.role, "products.write")) {
    // Read-only roles don't exist today, but if one is added it shouldn't see a broken editor.
    return <p>You can view products but not edit them.</p>;
  }

  return (
    <ProductEditor
      // Remount with fresh data after each save (new variant ids, current stock).
      key={product.updatedAt}
      initial={{ ...product, publishAt: product.publishAt }}
      categories={categories}
      collections={collections}
      currency={brand.currency.base}
      siteUrl={env().NEXT_PUBLIC_SITE_URL}
      can={{ delete: can(user.role, "products.delete") }}
      aside={aside}
    />
  );
}

export default function EditProductPage(props: PageProps<"/admin/products/[id]">) {
  return (
    <Suspense fallback={<Skeleton className="h-[40rem] w-full" />}>
      <EditProduct {...props} />
    </Suspense>
  );
}
