import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { Breadcrumbs } from "@/components/storefront/page-header";
import { getPage } from "@/server/catalog/queries";
import { openGraphFor } from "@/server/seo/metadata";

export async function generateMetadata({ params }: PageProps<"/pages/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const page = await getPage(slug);
  if (!page) return {};
  return {
    title: page.seoTitle ?? page.title,
    description: page.seoDescription ?? undefined,
    alternates: { canonical: `/pages/${page.slug}` },
    openGraph: await openGraphFor({
      type: "article",
      title: page.seoTitle ?? page.title,
      description: page.seoDescription,
      url: `/pages/${page.slug}`,
    }),
  };
}

async function ContentPage({ params }: PageProps<"/pages/[slug]">) {
  const { slug } = await params;
  const page = await getPage(slug);
  if (!page) notFound();
  return (
    <article>
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: page.title }]} />
      <h1 className="mt-4 mb-8 text-3xl font-semibold tracking-tight sm:text-4xl">{page.title}</h1>
      <div
        className="prose max-w-none prose-brand"
        // Sanitized when saved (src/lib/content/markdown.ts → sanitizeRichText).
        dangerouslySetInnerHTML={{ __html: page.contentHtml }}
      />
    </article>
  );
}

export default function Page(props: PageProps<"/pages/[slug]">) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-muted" />}>
        <ContentPage {...props} />
      </Suspense>
    </div>
  );
}
