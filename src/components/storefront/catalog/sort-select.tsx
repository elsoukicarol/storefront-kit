"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  SORT_OPTIONS,
  serializeListingParams,
  withParams,
  type ListingParams,
  type SortOption,
} from "@/lib/catalog/listing-params";

export function SortSelect({
  params,
  current,
  basePath,
  allowRelevance,
}: {
  params: ListingParams;
  current: SortOption;
  basePath: string;
  allowRelevance: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const options = SORT_OPTIONS.filter((o) => allowRelevance || o.value !== "relevance");
  return (
    <div className="flex items-center gap-2">
      <label htmlFor="sort" className="text-sm whitespace-nowrap text-muted-foreground">
        Sort by
      </label>
      <NativeSelect
        id="sort"
        size="sm"
        className="w-48"
        value={current}
        disabled={pending}
        onChange={(e) => {
          const sort = e.target.value as SortOption;
          startTransition(() =>
            router.push(`${basePath}${serializeListingParams(withParams(params, { sort }))}`, {
              scroll: false,
            }),
          );
        }}
      >
        {options.map((o) => (
          <NativeSelectOption key={o.value} value={o.value}>
            {o.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );
}
