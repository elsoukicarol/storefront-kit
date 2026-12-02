"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
      <Select
        value={current}
        disabled={pending}
        onValueChange={(value) =>
          startTransition(() =>
            router.push(
              `${basePath}${serializeListingParams(withParams(params, { sort: value as SortOption }))}`,
              {
                scroll: false,
              },
            ),
          )
        }
      >
        <SelectTrigger id="sort" size="sm" className="w-48">
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="end">
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
