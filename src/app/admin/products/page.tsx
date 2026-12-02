import { DownloadIcon, PackageIcon, PlusIcon, UploadIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import {
  AdminPageHeader,
  EmptyState,
  Panel,
  SortHeader,
  TablePagination,
} from "@/components/admin/page";
import { ProductTable } from "@/components/admin/products/product-table";
import { TableToolbar } from "@/components/admin/table-toolbar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { parseTableParams } from "@/lib/admin/table-params";
import { can } from "@/lib/permissions/permissions";
import { visibilityLabel } from "@/lib/products/editor";
import {
  getCategoryOptions,
  getManualCollections,
  getProductCounts,
  listProducts,
  PRODUCT_FILTERS,
  PRODUCT_SORTS,
} from "@/server/admin/products/queries";
import { requirePermission } from "@/server/auth/session";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Products" };

const PATH = "/admin/products";

async function Products({ searchParams }: PageProps<"/admin/products">) {
  const user = await requirePermission("products.read", PATH);
  const raw = await searchParams;
  const params = parseTableParams(raw, {
    sorts: PRODUCT_SORTS,
    defaultSort: "updated",
    filters: PRODUCT_FILTERS,
  });
  const [{ rows, total }, counts, categories, collections, brand] = await Promise.all([
    listProducts(params),
    getProductCounts(),
    getCategoryOptions(),
    getManualCollections(),
    getBrand(),
  ]);
  const canWrite = can(user.role, "products.write");
  const dateFormat = new Intl.DateTimeFormat(brand.currency.locale, { dateStyle: "medium" });
  const now = new Date();

  const actions = (
    <>
      {can(user.role, "products.export") && (
        <Button asChild variant="outline">
          <a
            href={`/api/admin/products/export?${new URLSearchParams(Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === "string")).toString()}`}
            download
          >
            <DownloadIcon /> Export
          </a>
        </Button>
      )}
      {can(user.role, "products.import") && (
        <Button asChild variant="outline">
          <Link href="/admin/products/import">
            <UploadIcon /> Import
          </Link>
        </Button>
      )}
      {canWrite && (
        <Button asChild>
          <Link href="/admin/products/new">
            <PlusIcon /> Add product
          </Link>
        </Button>
      )}
    </>
  );

  if (counts.all === 0) {
    return (
      <>
        <AdminPageHeader title="Products" actions={actions} />
        <Panel>
          <EmptyState
            icon={<PackageIcon />}
            title="Add your first product"
            description="Products are what you sell. Add one by hand, or import a spreadsheet of products."
            action={
              canWrite && (
                <Button asChild>
                  <Link href="/admin/products/new">
                    <PlusIcon /> Add product
                  </Link>
                </Button>
              )
            }
          />
        </Panel>
      </>
    );
  }

  return (
    <>
      <AdminPageHeader
        title="Products"
        description={`${counts.active} active · ${counts.draft} draft · ${counts.archived} archived`}
        actions={actions}
      />
      <Panel>
        <TableToolbar
          placeholder="Search by title, tag or SKU"
          filters={[
            {
              name: "status",
              label: "Status",
              options: [
                { value: "ACTIVE", label: "Active" },
                { value: "SCHEDULED", label: "Scheduled" },
                { value: "DRAFT", label: "Draft" },
                { value: "ARCHIVED", label: "Archived" },
              ],
            },
            {
              name: "stock",
              label: "Stock",
              options: [
                { value: "low", label: "Low stock" },
                { value: "out", label: "Out of stock" },
              ],
            },
            {
              name: "category",
              label: "Category",
              options: [
                { value: "none", label: "No category" },
                ...categories.map((c) => ({
                  value: c.id,
                  label: `${"— ".repeat(c.depth)}${c.label}`,
                })),
              ],
            },
          ]}
        />
        {rows.length === 0 ? (
          <EmptyState
            title="No products match"
            description="Try a different search or clear the filters."
          />
        ) : (
          <ProductTable
            rows={rows.map((r) => ({
              id: r.id,
              title: r.title,
              status: visibilityLabel(r.status, r.publishAt, now),
              imageUrl: r.imageUrl,
              category: r.category,
              variantCount: r.variantCount,
              totalStock: r.totalStock,
              lowStock: r.lowStock,
              priceMinCents: r.priceMinCents,
              priceMaxCents: r.priceMaxCents,
              unitsSold: r.unitsSold,
              updated: dateFormat.format(r.updatedAt),
            }))}
            money={{ currency: brand.currency.base, locale: brand.currency.locale }}
            collections={collections}
            can={{
              write: canWrite,
              delete: can(user.role, "products.delete"),
              adjust: can(user.role, "inventory.adjust"),
            }}
            header={{
              title: <SortHeader label="Product" sort="title" path={PATH} params={params} />,
              price: <SortHeader label="Price" sort="price" path={PATH} params={params} />,
              sold: <SortHeader label="Sold" sort="sold" path={PATH} params={params} />,
              updated: <SortHeader label="Updated" sort="updated" path={PATH} params={params} />,
            }}
          />
        )}
        <TablePagination path={PATH} params={params} total={total} />
      </Panel>
    </>
  );
}

export default function ProductsPage(props: PageProps<"/admin/products">) {
  return (
    <Suspense fallback={<Skeleton className="h-[32rem] w-full" />}>
      <Products {...props} />
    </Suspense>
  );
}
