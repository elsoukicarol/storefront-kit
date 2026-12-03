/**
 * Catalog listing state lives in the URL so filtered pages are shareable,
 * bookmarkable and crawlable:
 *
 *   /collections/all?sort=price-asc&page=2&min=10&max=50&f.color=red,blue&f.size=m
 *
 * `min`/`max` are in the shopper's display currency (major units).
 */

export const SORT_OPTIONS = [
  { value: "featured", label: "Featured" },
  { value: "best-selling", label: "Best selling" },
  { value: "newest", label: "Newest" },
  { value: "price-asc", label: "Price: low to high" },
  { value: "price-desc", label: "Price: high to low" },
  { value: "relevance", label: "Relevance" },
] as const;

export type SortOption = (typeof SORT_OPTIONS)[number]["value"];

export const PAGE_SIZE = 12;
const ATTRIBUTE_PREFIX = "f.";
const MAX_QUERY_LENGTH = 100;

export type ListingParams = {
  q?: string;
  sort?: SortOption;
  page: number;
  min?: number;
  max?: number;
  /** Lowercased option name → lowercased selected values, e.g. { color: ["red", "blue"] }. */
  attributes: Record<string, string[]>;
};

export type RawSearchParams = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

// Plain checks rather than zod: the listing controls import this file in the browser.
const parseSort = (value: string | undefined): SortOption | undefined =>
  SORT_OPTIONS.find((o) => o.value === value)?.value;
const parseNumber = (value: string | undefined, min: number, max: number, int = false) => {
  if (value === undefined || value.trim() === "") return undefined;
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max || (int && !Number.isInteger(n))) return undefined;
  return n;
};

/** Parse untrusted search params. Invalid values are dropped, never thrown. */
export function parseListingParams(raw: RawSearchParams): ListingParams {
  const q = first(raw.q)?.trim().slice(0, MAX_QUERY_LENGTH) || undefined;
  const sort = parseSort(first(raw.sort));
  const page = parseNumber(first(raw.page), 1, 1000, true);
  const minValue = parseNumber(first(raw.min), 0, 1_000_000);
  const maxValue = parseNumber(first(raw.max), 0, 1_000_000);

  const attributes: Record<string, string[]> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!key.startsWith(ATTRIBUTE_PREFIX)) continue;
    const name = key.slice(ATTRIBUTE_PREFIX.length).trim().toLowerCase();
    const values = (Array.isArray(value) ? value : [value ?? ""])
      .flatMap((v) => v.split(","))
      .map((v) => v.trim().toLowerCase())
      .filter((v) => v.length > 0 && v.length <= 60);
    if (name && name.length <= 60 && values.length > 0) {
      attributes[name] = [...new Set(values)].slice(0, 20);
    }
  }

  const swapped = minValue !== undefined && maxValue !== undefined && minValue > maxValue;

  return {
    q,
    sort,
    page: page ?? 1,
    min: swapped ? maxValue : minValue,
    max: swapped ? minValue : maxValue,
    attributes,
  };
}

/** Default sort: relevance when searching, featured otherwise. */
export function effectiveSort(params: ListingParams): SortOption {
  if (params.sort === "relevance" && !params.q) return "featured";
  return params.sort ?? (params.q ? "relevance" : "featured");
}

/** Serialize back to a query string (stable key order, defaults omitted). */
export function serializeListingParams(params: ListingParams): string {
  const search = new URLSearchParams();
  if (params.q) search.set("q", params.q);
  if (params.sort) search.set("sort", params.sort);
  if (params.min !== undefined) search.set("min", String(params.min));
  if (params.max !== undefined) search.set("max", String(params.max));
  for (const name of Object.keys(params.attributes).sort()) {
    const values = params.attributes[name];
    if (values && values.length > 0) search.set(`${ATTRIBUTE_PREFIX}${name}`, values.join(","));
  }
  if (params.page > 1) search.set("page", String(params.page));
  const query = search.toString();
  return query ? `?${query}` : "";
}

/** Toggle one attribute value; any filter change resets to page 1. */
export function toggleAttribute(params: ListingParams, name: string, value: string): ListingParams {
  const key = name.toLowerCase();
  const v = value.toLowerCase();
  const current = params.attributes[key] ?? [];
  const next = current.includes(v) ? current.filter((x) => x !== v) : [...current, v];
  const attributes = { ...params.attributes, [key]: next };
  if (next.length === 0) delete attributes[key];
  return { ...params, attributes, page: 1 };
}

export function withParams(params: ListingParams, patch: Partial<ListingParams>): ListingParams {
  const filterChanged = Object.keys(patch).some((k) => k !== "page");
  return { ...params, ...patch, page: patch.page ?? (filterChanged ? 1 : params.page) };
}

export function hasActiveFilters(params: ListingParams): boolean {
  return (
    params.min !== undefined ||
    params.max !== undefined ||
    Object.keys(params.attributes).length > 0
  );
}

/**
 * Search-engine handling for a listing page: each page of the plain listing is
 * its own canonical URL (so products on page 2+ are still discovered), while
 * filtered or re-sorted views duplicate it and are kept out of the index.
 */
export function listingSeo(
  basePath: string,
  raw: RawSearchParams,
): { canonical: string; index: boolean } {
  const params = parseListingParams(raw);
  const filtered =
    params.q !== undefined ||
    params.sort !== undefined ||
    params.min !== undefined ||
    params.max !== undefined ||
    Object.keys(params.attributes).length > 0;
  return {
    canonical: params.page > 1 ? `${basePath}?page=${params.page}` : basePath,
    index: !filtered,
  };
}
