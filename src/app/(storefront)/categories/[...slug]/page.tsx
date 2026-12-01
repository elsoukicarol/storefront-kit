import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { ProductListing } from "@/components/storefront/catalog/product-listing";
import { PageHeader } from "@/components/storefront/page-header";
import { ancestorsOf, findByPath } from "@/lib/catalog/categories";
import { getCategoryTree } from "@/server/catalog/queries";
import { getBrand } from "@/server/settings/brand";

async function loadCategory(path: string[]) {
  const tree = await getCategoryTree();
  const category = findByPath(tree, path);
  return category ? { category, ancestors: ancestorsOf(tree, category.id) } : null;
}

export async function generateMetadata({
  params,
}: PageProps<"/categories/[...slug]">): Promise<Metadata> {
  const { slug } = await params;
  const found = await loadCategory(slug);
  if (!found) return {};
  const { category } = found;
  return {
    title: category.seoTitle ?? category.name,
    description: category.seoDescription ?? category.description ?? undefined,
    alternates: { canonical: `/categories/${category.path.join("/")}` },
  };
}

async function CategoryContent({ params, searchParams }: PageProps<"/categories/[...slug]">) {
  const [{ slug }, brand] = await Promise.all([params, getBrand()]);
  const found = await loadCategory(slug);
  if (!found) notFound();
  const { category, ancestors } = found;
  const basePath = `/categories/${category.path.join("/")}`;
  return (
    <>
      <PageHeader
        title={category.name}
        description={category.description}
        crumbs={ancestors.map((a) => ({
          label: a.name,
          href: a.id === category.id ? undefined : `/categories/${a.path.join("/")}`,
        }))}
      />
      {category.children.length > 0 && (
        <nav aria-label="Subcategories" className="-mt-4 mb-8">
          <ul className="flex flex-wrap gap-2">
            {category.children.map((child) => (
              <li key={child.id}>
                <Link
                  href={`/categories/${child.path.join("/")}`}
                  className="rounded-full border border-border px-4 py-1.5 text-sm hover:bg-muted"
                >
                  {child.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <ProductListing
        scope={{ type: "category", categoryId: category.id }}
        basePath={basePath}
        searchParams={searchParams as Promise<Record<string, string | string[] | undefined>>}
        showRating={brand.features.reviews}
      />
    </>
  );
}

export default function CategoryPage(props: PageProps<"/categories/[...slug]">) {
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <Suspense fallback={<div className="mb-10 h-24 animate-pulse rounded-xl bg-muted" />}>
        <CategoryContent {...props} />
      </Suspense>
    </div>
  );
}
