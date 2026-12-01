import type { CategoryRow, CategoryTreeNode } from "@/lib/catalog/categories";
import type { SortOption } from "@/lib/catalog/listing-params";
import type { ManualPrice } from "@/lib/money/money";

/** Serializable shapes returned by cached catalog queries (no Prisma objects). */

export type ImageData = { url: string; alt: string; width: number | null; height: number | null };

export type PricedVariant = {
  priceCents: number;
  compareAtPriceCents: number | null;
  prices: ManualPrice[];
  stock: number;
};

export type ProductCardData = {
  id: string;
  slug: string;
  title: string;
  image: ImageData | null;
  hoverImage: ImageData | null;
  variants: PricedVariant[];
  allowBackorder: boolean;
  ratingAvg: number | null;
  ratingCount: number;
  createdAt: Date;
};

export type CategoryRecord = CategoryRow & {
  description: string | null;
  imageUrl: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
};

/** A category with its URL `path` (slugs from the root) and children. */
export type CategoryNode = CategoryTreeNode<CategoryRecord>;

export type FacetValue = { value: string; label: string; count: number };
export type Facets = {
  attributes: { name: string; key: string; values: FacetValue[] }[];
  priceBase: { min: number; max: number } | null;
};

export type ListingScope =
  | { type: "all" }
  | { type: "category"; categoryId: string }
  | { type: "collection"; collectionId: string }
  | { type: "search"; q: string };

export type ListingQuery = {
  scope: ListingScope;
  /** Narrow a category/collection listing with a search term. */
  q?: string;
  sort: SortOption;
  page: number;
  /** Price bounds converted to base-currency cents by the caller. */
  priceBaseMin?: number;
  priceBaseMax?: number;
  attributes: Record<string, string[]>;
};

export type ListingResult = {
  items: ProductCardData[];
  total: number;
  page: number;
  pageCount: number;
};
