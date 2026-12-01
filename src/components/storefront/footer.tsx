import Link from "next/link";

import { BrandLogo } from "@/components/brand/brand-logo";
import type { BrandConfig } from "@/lib/brand/schema";
import { getMenu } from "@/server/catalog/queries";

import { NewsletterForm } from "./newsletter-form";

const SOCIAL_LABELS: Record<keyof BrandConfig["social"], string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  x: "X",
  tiktok: "TikTok",
  youtube: "YouTube",
  pinterest: "Pinterest",
  linkedin: "LinkedIn",
};

export async function Footer({ brand }: { brand: BrandConfig }) {
  const columns = await getMenu("FOOTER");
  const social = (
    Object.entries(brand.social) as [keyof BrandConfig["social"], string | undefined][]
  ).filter((entry): entry is [keyof BrandConfig["social"], string] => Boolean(entry[1]));

  return (
    <footer className="mt-24 bg-foreground text-background">
      <div className="mx-auto grid max-w-7xl gap-12 px-4 py-16 sm:px-6 lg:grid-cols-[1.4fr_2fr]">
        <div className="space-y-6">
          <BrandLogo brand={brand} variant="inverse" className="h-8 w-auto" />
          <p className="max-w-sm text-sm opacity-80">{brand.tagline}</p>
          <div className="space-y-2">
            <h2 className="font-sans text-sm font-semibold">Join our newsletter</h2>
            <p className="text-sm opacity-80">
              New arrivals and the occasional sale. No spam, unsubscribe any time.
            </p>
            <NewsletterForm id="footer-newsletter" />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-8 sm:grid-cols-4">
          {columns.map((column) => (
            <nav key={column.id} aria-label={column.label}>
              <h2 className="mb-3 font-sans text-sm font-semibold">{column.label}</h2>
              <ul className="space-y-2 text-sm">
                {column.children.map((link) => (
                  <li key={link.id}>
                    <Link href={link.href} className="opacity-80 hover:underline hover:opacity-100">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
          <div>
            <h2 className="mb-3 font-sans text-sm font-semibold">Contact</h2>
            <address className="space-y-2 text-sm not-italic opacity-80">
              <a href={`mailto:${brand.contact.email}`} className="block hover:underline">
                {brand.contact.email}
              </a>
              {brand.contact.phone && (
                <a
                  href={`tel:${brand.contact.phone.replace(/[^+\d]/g, "")}`}
                  className="block hover:underline"
                >
                  {brand.contact.phone}
                </a>
              )}
              {brand.contact.address && <p>{brand.contact.address}</p>}
            </address>
            {social.length > 0 && (
              <ul className="mt-4 flex flex-wrap gap-3 text-sm">
                {social.map(([network, url]) => (
                  <li key={network}>
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="opacity-80 hover:underline hover:opacity-100"
                    >
                      {SOCIAL_LABELS[network]}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
      <div className="border-t border-background/15">
        <p className="mx-auto max-w-7xl px-4 py-6 text-xs opacity-70 sm:px-6">© {brand.name}</p>
      </div>
    </footer>
  );
}
