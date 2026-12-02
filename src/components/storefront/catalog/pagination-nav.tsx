import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import Link from "next/link";

import { cn } from "cn";

import {
  serializeListingParams,
  withParams,
  type ListingParams,
} from "@/lib/catalog/listing-params";
import { paginationLinks } from "@/lib/catalog/pagination";

export function PaginationNav({
  params,
  page,
  pageCount,
  basePath,
}: {
  params: ListingParams;
  page: number;
  pageCount: number;
  basePath: string;
}) {
  if (pageCount <= 1) return null;
  const href = (p: number) =>
    `${basePath}${serializeListingParams(withParams(params, { page: p }))}`;
  const item = "inline-flex size-10 items-center justify-center rounded-md text-sm hover:bg-muted";
  return (
    <nav aria-label="Pagination" className="mt-12 flex justify-center">
      <ul className="flex items-center gap-1">
        <li>
          {page > 1 ? (
            <Link href={href(page - 1)} className={item} aria-label="Previous page">
              <ChevronLeftIcon className="size-4" />
            </Link>
          ) : (
            <span className={cn(item, "opacity-40")} aria-hidden>
              <ChevronLeftIcon className="size-4" />
            </span>
          )}
        </li>
        {paginationLinks(page, pageCount).map((link) =>
          link.type === "gap" ? (
            <li key={link.key} className="px-1" aria-hidden>
              …
            </li>
          ) : (
            <li key={link.page}>
              <Link
                href={href(link.page)}
                aria-current={link.current ? "page" : undefined}
                className={cn(
                  item,
                  link.current && "bg-primary text-primary-foreground hover:bg-primary",
                )}
              >
                <span className="sr-only">Page </span>
                {link.page}
              </Link>
            </li>
          ),
        )}
        <li>
          {page < pageCount ? (
            <Link href={href(page + 1)} className={item} aria-label="Next page">
              <ChevronRightIcon className="size-4" />
            </Link>
          ) : (
            <span className={cn(item, "opacity-40")} aria-hidden>
              <ChevronRightIcon className="size-4" />
            </span>
          )}
        </li>
      </ul>
    </nav>
  );
}
