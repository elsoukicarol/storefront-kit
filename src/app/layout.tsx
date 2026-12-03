import type { Metadata } from "next";

import { brandToCssVariables, cssVariablesToCss } from "@/lib/brand/theme";
import { defaultOgImage } from "@/server/seo/metadata";
import { getBrand } from "@/server/settings/brand";

import { fontVariableClassNames } from "./fonts";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const brand = await getBrand();
  return {
    metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
    title: { template: brand.seo.titleTemplate, default: brand.seo.defaultTitle },
    description: brand.seo.description,
    applicationName: brand.name,
    icons: { icon: brand.favicon },
    openGraph: {
      siteName: brand.name,
      type: "website",
      images: [defaultOgImage(brand)],
    },
    twitter: {
      card: "summary_large_image",
      ...(brand.seo.twitterHandle ? { site: brand.seo.twitterHandle } : {}),
    },
  };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const brand = await getBrand();
  const themeCss = cssVariablesToCss(brandToCssVariables(brand));

  return (
    <html lang={brand.currency.locale} className={`${fontVariableClassNames} h-full antialiased`}>
      <head>
        {/* Brand theme: generated from validated config, see src/lib/brand/theme.ts */}
        <style id="brand-theme" dangerouslySetInnerHTML={{ __html: themeCss }} />
      </head>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
