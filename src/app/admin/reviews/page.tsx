import { MessageSquareTextIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { cn } from "cn";

import { AdminPageHeader, EmptyState, Panel, TablePagination } from "@/components/admin/page";
import { ReviewTable } from "@/components/admin/reviews/review-table";
import { TableToolbar } from "@/components/admin/table-toolbar";
import { Skeleton } from "@/components/ui/skeleton";
import { parseTableParams, tableHref } from "@/lib/admin/table-params";
import { REVIEW_STATUS_LABEL, REVIEW_STATUSES } from "@/lib/reviews/reviews";
import {
  listReviews,
  REVIEW_FILTERS,
  REVIEW_SORTS,
  reviewCounts,
} from "@/server/admin/reviews/queries";
import { requirePermission } from "@/server/auth/session";
import { db } from "@/server/db";
import { getBrand } from "@/server/settings/brand";

export const metadata: Metadata = { title: "Reviews" };

const PATH = "/admin/reviews";

async function Reviews({ searchParams }: PageProps<"/admin/reviews">) {
  await requirePermission("reviews.moderate", PATH);
  const params = parseTableParams(await searchParams, {
    sorts: REVIEW_SORTS,
    defaultSort: "date",
    filters: REVIEW_FILTERS,
  });
  const [{ rows, total }, counts, brand, product] = await Promise.all([
    listReviews(params),
    reviewCounts(),
    getBrand(),
    params.filters.product
      ? db.product.findUnique({ where: { id: params.filters.product }, select: { title: true } })
      : null,
  ]);
  const date = new Intl.DateTimeFormat(brand.currency.locale, { dateStyle: "medium" });
  const quick = [
    { label: "All", status: undefined },
    { label: `Pending (${counts.pending})`, status: "PENDING" },
    { label: `Published (${counts.approved})`, status: "APPROVED" },
    { label: `Hidden (${counts.hidden})`, status: "HIDDEN" },
  ];

  return (
    <>
      {!brand.features.reviews && (
        <p className="mb-3 rounded-md border px-3 py-2 text-sm">
          Reviews are turned off for the storefront (<code>features.reviews</code> in the brand
          config), so customers can&apos;t see or write them.
        </p>
      )}
      <nav aria-label="Quick filters" className="mb-3 flex flex-wrap gap-2">
        {quick.map((q) => {
          const current = (params.filters.status ?? undefined) === q.status;
          return (
            <Link
              key={q.label}
              href={tableHref(PATH, params, { page: 1, filters: { status: q.status } })}
              aria-current={current ? "page" : undefined}
              className={cn(
                "rounded-full border px-3 py-1 text-sm hover:bg-muted",
                current && "border-primary bg-primary/10 text-primary-text",
              )}
            >
              {q.label}
            </Link>
          );
        })}
      </nav>
      <Panel>
        <TableToolbar
          placeholder="Search reviews, products or customers"
          filters={[
            {
              name: "status",
              label: "Status",
              options: REVIEW_STATUSES.map((s) => ({ value: s, label: REVIEW_STATUS_LABEL[s] })),
            },
            {
              name: "rating",
              label: "Rating",
              options: ["5", "4", "3", "2", "1"].map((n) => ({ value: n, label: `${n} stars` })),
            },
          ]}
        />
        {product && (
          <p className="flex items-center gap-2 border-b px-3 py-2 text-sm">
            Reviews of <strong>{product.title}</strong>
            <Link
              href={tableHref(PATH, params, { page: 1, filters: { product: undefined } })}
              className="text-muted-foreground underline"
            >
              Show all products
            </Link>
          </p>
        )}
        {rows.length === 0 ? (
          total === 0 && !params.q && Object.keys(params.filters).length === 0 ? (
            <EmptyState
              icon={<MessageSquareTextIcon />}
              title="No reviews yet"
              description="Reviews customers write on product pages wait here for your approval."
            />
          ) : (
            <EmptyState title="No reviews match" description="Try a different search or filter." />
          )
        ) : (
          <ReviewTable
            key={rows.map((r) => r.id).join()}
            rows={rows.map((r) => ({
              id: r.id,
              rating: r.rating,
              title: r.title,
              body: r.body,
              authorName: r.authorName,
              status: r.status,
              isVerifiedPurchase: r.isVerifiedPurchase,
              reply: r.reply,
              date: date.format(r.createdAt),
              product: r.product,
              customer: r.user,
            }))}
          />
        )}
        <TablePagination path={PATH} params={params} total={total} />
      </Panel>
    </>
  );
}

export default function ReviewsPage(props: PageProps<"/admin/reviews">) {
  return (
    <>
      <AdminPageHeader
        title="Reviews"
        description="New reviews wait here until you publish them."
      />
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Reviews {...props} />
      </Suspense>
    </>
  );
}
