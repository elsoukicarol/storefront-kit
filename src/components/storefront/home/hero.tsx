import Image from "next/image";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import type { getActiveBanners } from "@/server/catalog/queries";

type Banner = Awaited<ReturnType<typeof getActiveBanners>>[number];

/**
 * Hero slides as a horizontally scrolling, snap-aligned list: no carousel
 * JavaScript, swipeable on touch, keyboard-scrollable, and every slide is
 * reachable by screen readers.
 */
export function Hero({ banners }: { banners: Banner[] }) {
  if (banners.length === 0) return null;
  return (
    <section aria-label="Featured" className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
      <ul className="flex snap-x snap-mandatory [scrollbar-width:thin] gap-4 overflow-x-auto pb-2">
        {banners.map((banner, i) => (
          <li
            key={banner.id}
            className="relative flex min-h-[26rem] w-full shrink-0 snap-center items-end overflow-hidden rounded-2xl bg-secondary text-secondary-foreground sm:min-h-[30rem]"
          >
            {banner.imageUrl && (
              <Image
                src={banner.imageUrl}
                alt=""
                fill
                loading={i === 0 ? "eager" : undefined}
                fetchPriority={i === 0 ? "high" : undefined}
                sizes="(min-width: 1280px) 1232px, 100vw"
                unoptimized={banner.imageUrl.endsWith(".svg")}
                className="object-cover object-right"
              />
            )}
            {banner.imageUrl && (
              // Keeps the copy readable over any image the owner uploads.
              <div
                className="absolute inset-0 bg-gradient-to-r from-secondary via-secondary/85 to-transparent"
                aria-hidden
              />
            )}
            <div className="relative max-w-xl p-8 sm:p-12">
              {i === 0 ? (
                <h1 className="text-4xl leading-tight font-semibold tracking-tight sm:text-5xl">
                  {banner.title}
                </h1>
              ) : (
                <h2 className="text-4xl leading-tight font-semibold tracking-tight sm:text-5xl">
                  {banner.title}
                </h2>
              )}
              {banner.subtitle && <p className="mt-4 text-lg opacity-90">{banner.subtitle}</p>}
              {banner.ctaLabel && banner.ctaHref && (
                <Button asChild size="lg" className="mt-8">
                  <Link href={banner.ctaHref}>{banner.ctaLabel}</Link>
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
