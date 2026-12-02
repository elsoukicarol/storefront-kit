import Link from "next/link";

import { Button } from "@/components/ui/button";
import type { getActiveBanners } from "@/server/catalog/queries";

type Banner = Awaited<ReturnType<typeof getActiveBanners>>[number];

/** A short highlighted message (a sale, free shipping) between home page sections. */
export function PromoBanner({ banner }: { banner: Banner }) {
  return (
    <section aria-label="Promotion" className="mx-auto max-w-7xl px-4 pt-20 sm:px-6">
      <div className="flex flex-wrap items-center gap-6 rounded-2xl bg-primary p-8 text-primary-foreground sm:p-10">
        <div className="min-w-0 flex-1">
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{banner.title}</h2>
          {banner.subtitle && <p className="mt-2 opacity-90">{banner.subtitle}</p>}
        </div>
        {banner.ctaLabel && banner.ctaHref && (
          <Button asChild size="lg" variant="secondary">
            <Link href={banner.ctaHref}>{banner.ctaLabel}</Link>
          </Button>
        )}
      </div>
    </section>
  );
}
