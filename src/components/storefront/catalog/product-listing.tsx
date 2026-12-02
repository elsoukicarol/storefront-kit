import { Suspense } from "react";

import {
  effectiveSort,
  hasActiveFilters,
  parseListingParams,
  type RawSearchParams,
} from "@/lib/catalog/listing-params";
import { convertToBase, toMinorUnits } from "@/lib/money/money";
import { getFacets, listProducts } from "@/server/catalog/queries";
import type { ListingScope } from "@/server/catalog/types";
import { getRequestCurrency } from "@/server/currency";

import { ProductGrid, ProductGridSkeleton } from "../product-card";
import { ActiveFilters, Filters } from "./filters";
import { FiltersSheet } from "./filters-sheet";
import { PaginationNav } from "./pagination-nav";
import { SortSelect } from "./sort-select";

type ProductListingProps = {
  scope: ListingScope;
  basePath: string;
  searchParams: Promise<RawSearchParams>;
  showRating: boolean;
};

async function ListingContent({ scope, basePath, searchParams, showRating }: ProductListingProps) {
  const [raw, ctx] = await Promise.all([searchParams, getRequestCurrency()]);
  const params = parseListingParams(raw);
  const sort = effectiveSort({ ...params, q: scope.type === "search" ? scope.q : undefined });
  // Price filters are typed in the shopper's currency; the catalog stores base prices.
  const toBase = (major?: number) =>
    major === undefined ? undefined : convertToBase(toMinorUnits(major, ctx.code), ctx);

  const [result, facets] = await Promise.all([
    listProducts({
      scope,
      sort,
      page: params.page,
      priceBaseMin: toBase(params.min),
      priceBaseMax: toBase(params.max),
      attributes: params.attributes,
    }),
    getFacets(scope),
  ]);
  const activeCount =
    Object.values(params.attributes).reduce((n, v) => n + v.length, 0) +
    (params.min !== undefined || params.max !== undefined ? 1 : 0);
  const filterProps = { facets, params, basePath, ctx };

  return (
    <div className="grid gap-10 lg:grid-cols-[14rem_1fr]">
      <aside aria-label="Filters" className="hidden lg:block">
        <Filters {...filterProps} idPrefix="desktop" />
      </aside>
      <div>
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <FiltersSheet activeCount={activeCount}>
              <Filters {...filterProps} idPrefix="mobile" />
            </FiltersSheet>
            <p className="text-sm text-muted-foreground" role="status">
              {result.total} {result.total === 1 ? "product" : "products"}
            </p>
          </div>
          <SortSelect
            params={params}
            current={sort}
            basePath={basePath}
            allowRelevance={scope.type === "search"}
          />
        </div>
        <div className="mb-6">
          <ActiveFilters params={params} basePath={basePath} ctx={ctx} />
        </div>
        {result.items.length > 0 ? (
          <ProductGrid
            products={result.items}
            ctx={ctx}
            showRating={showRating}
            priorityCount={4}
          />
        ) : (
          <div className="rounded-xl bg-muted px-6 py-16 text-center">
            <p className="font-medium">No products found</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {hasActiveFilters(params)
                ? "Try removing some filters."
                : "Check back soon, or browse our other collections."}
            </p>
          </div>
        )}
        <PaginationNav
          params={params}
          page={result.page}
          pageCount={result.pageCount}
          basePath={basePath}
        />
      </div>
    </div>
  );
}

/** Filterable, sortable, paginated product grid driven by the URL. */
export function ProductListing(props: ProductListingProps) {
  return (
    <Suspense fallback={<ProductGridSkeleton count={12} />}>
      <ListingContent {...props} />
    </Suspense>
  );
}
