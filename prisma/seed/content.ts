import { readFileSync } from "node:fs";
import { join } from "node:path";

import { generateJSON } from "@tiptap/html/server";
import StarterKit from "@tiptap/starter-kit";

import type { Prisma, PrismaClient } from "../../src/generated/prisma/client";
import type { BrandConfig } from "../../src/lib/brand/schema";
import {
  fillPlaceholders,
  markdownToSafeHtml,
  parseFrontmatter,
} from "../../src/lib/content/markdown";
import { COLOR_HEX, heroSvg, writeDemoImage } from "./images";

const CONTENT_DIR = join(import.meta.dirname, "..", "..", "content");
const PAGES = ["about", "faq", "shipping", "returns", "privacy", "terms"] as const;

function readContent(name: string, brand: BrandConfig) {
  const raw = readFileSync(join(CONTENT_DIR, `${name}.md`), "utf8");
  const vars = { store: { name: brand.name, tagline: brand.tagline }, contact: brand.contact };
  const { data, body } = parseFrontmatter(raw);
  return {
    data: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, fillPlaceholders(v, vars)])),
    body: fillPlaceholders(body, vars),
  };
}

export async function seedContent(db: PrismaClient, brand: BrandConfig) {
  for (const slug of PAGES) {
    const { data, body } = readContent(slug, brand);
    const contentHtml = markdownToSafeHtml(body);
    await db.page.create({
      data: {
        slug,
        title: data.title ?? slug,
        content: (await generateJSON(contentHtml, [StarterKit])) as Prisma.InputJsonValue,
        contentHtml,
        seoTitle: data.seo_title ?? null,
        seoDescription: data.seo_description ?? null,
      },
    });
  }

  // Hero slides from content/home.md (hero_1_*, hero_2_*, …).
  const { data: home } = readContent("home", brand);
  const heroImage = writeDemoImage(
    "demo/banners/hero.svg",
    heroSvg([
      COLOR_HEX.Sage!,
      COLOR_HEX.Terracotta!,
      COLOR_HEX.Natural!,
      COLOR_HEX.Fig!,
      COLOR_HEX.Ink!,
      COLOR_HEX.Forest!,
    ]),
  );
  for (let i = 1; home[`hero_${i}_title`]; i++) {
    await db.banner.create({
      data: {
        placement: "hero",
        position: i - 1,
        title: home[`hero_${i}_title`]!,
        subtitle: home[`hero_${i}_subtitle`] ?? null,
        ctaLabel: home[`hero_${i}_cta_label`] ?? null,
        ctaHref: home[`hero_${i}_cta_href`] ?? null,
        imageUrl: i === 1 ? heroImage : null,
      },
    });
  }

  // Navigation menus.
  const header = [
    {
      label: "Shop",
      href: "/collections/all",
      children: [
        { label: "Home", href: "/categories/home" },
        { label: "Apparel", href: "/categories/apparel" },
        { label: "Stationery", href: "/categories/stationery" },
        { label: "Travel", href: "/categories/travel" },
      ],
    },
    { label: "New Arrivals", href: "/collections/new-arrivals" },
    { label: "Gift Guide", href: "/collections/gift-guide" },
    { label: "Sale", href: "/collections/sale" },
    { label: "About", href: "/pages/about" },
  ];
  const footer = [
    {
      label: "Shop",
      href: "/collections/all",
      children: [
        { label: "All products", href: "/collections/all" },
        { label: "New arrivals", href: "/collections/new-arrivals" },
        { label: "Gift guide", href: "/collections/gift-guide" },
        { label: "Sale", href: "/collections/sale" },
      ],
    },
    {
      label: "Help",
      href: "/pages/faq",
      children: [
        { label: "FAQ", href: "/pages/faq" },
        { label: "Shipping", href: "/pages/shipping" },
        { label: "Returns", href: "/pages/returns" },
      ],
    },
    {
      label: "Company",
      href: "/pages/about",
      children: [
        { label: "About us", href: "/pages/about" },
        { label: "Privacy policy", href: "/pages/privacy" },
        { label: "Terms of service", href: "/pages/terms" },
      ],
    },
  ];
  for (const [location, items] of [
    ["HEADER", header],
    ["FOOTER", footer],
  ] as const) {
    for (const [position, item] of items.entries()) {
      await db.menuItem.create({
        data: {
          location,
          label: item.label,
          href: item.href,
          position,
          children: item.children
            ? { create: item.children.map((child, i) => ({ ...child, location, position: i })) }
            : undefined,
        },
      });
    }
  }
}
