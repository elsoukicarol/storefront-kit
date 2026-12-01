import { generateJSON } from "@tiptap/html/server";
import StarterKit from "@tiptap/starter-kit";

import type { Prisma, PrismaClient } from "../../src/generated/prisma/client";
import { markdownToSafeHtml } from "../../src/lib/content/markdown";
import { CATEGORIES, COLLECTIONS, PRODUCTS, type CategorySeed } from "./catalog-data";
import { COLOR_HEX, detailSvg, productSvg, writeDemoImage } from "./images";
import type { Random } from "./random";

export type SeededVariant = {
  id: string;
  productId: string;
  productTitle: string;
  title: string;
  sku: string;
  priceCents: number;
  costCents: number;
  categoryId: string;
  categoryName: string;
  imageUrl: string;
  popularity: number;
  visible: boolean;
};

function cartesian(options: { name: string; values: string[] }[]): Record<string, string>[] {
  return options.reduce<Record<string, string>[]>(
    (combos, option) =>
      combos.flatMap((combo) => option.values.map((value) => ({ ...combo, [option.name]: value }))),
    [{}],
  );
}

function skuCode(text: string): string {
  return text
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "")
    .slice(0, 4);
}

async function seedCategories(db: PrismaClient) {
  const ids = new Map<string, { id: string; name: string }>();
  const insert = async (seeds: CategorySeed[], parentId: string | null) => {
    for (const [position, seed] of seeds.entries()) {
      const row = await db.category.create({
        data: {
          slug: seed.slug,
          name: seed.name,
          description: seed.description,
          parentId,
          position,
          seoDescription: seed.description,
        },
      });
      ids.set(seed.slug, { id: row.id, name: row.name });
      if (seed.children) await insert(seed.children, row.id);
    }
  };
  await insert(CATEGORIES, null);
  return ids;
}

export async function seedCatalog(db: PrismaClient, rnd: Random) {
  const categories = await seedCategories(db);
  const variants: SeededVariant[] = [];
  const productIds = new Map<string, string>();
  const now = Date.now();

  for (const [index, seed] of PRODUCTS.entries()) {
    const category = categories.get(seed.category)!;
    const combos = cartesian(seed.options);
    const descriptionHtml = markdownToSafeHtml(seed.description);
    const status = seed.status ?? "ACTIVE";

    // Images: one main shot per color (or one for single-color products) + one detail shot.
    const colorValues = seed.options.find((o) => o.name === "Color")?.values ?? [
      seed.color ?? "Sand",
    ];
    const imageUrls = colorValues.map((color) =>
      writeDemoImage(
        `demo/products/${seed.slug}-${skuCode(color).toLowerCase()}.svg`,
        productSvg(seed.kind, COLOR_HEX[color] ?? COLOR_HEX[seed.color ?? "Sand"]!),
      ),
    );
    const detailUrl = writeDemoImage(
      `demo/products/${seed.slug}-detail.svg`,
      detailSvg(seed.kind, COLOR_HEX[colorValues[0]!] ?? COLOR_HEX[seed.color ?? "Sand"]!),
    );

    const prices = combos.map((combo) =>
      Object.values(combo).reduce((sum, value) => sum + (seed.surcharge?.[value] ?? 0), seed.price),
    );
    const product = await db.product.create({
      data: {
        slug: seed.slug,
        title: seed.title,
        description: (await generateJSON(descriptionHtml, [StarterKit])) as Prisma.InputJsonValue,
        descriptionHtml,
        status,
        publishAt: seed.publishInDays ? new Date(now + seed.publishInDays * 86_400_000) : null,
        categoryId: category.id,
        tags: seed.tags,
        seoDescription: seed.description.split("\n")[0]!.slice(0, 160),
        allowBackorder: seed.allowBackorder ?? false,
        lowStockThreshold: 5,
        priceMinCents: Math.min(...prices),
        priceMaxCents: Math.max(...prices),
        // Spread creation dates so "newest" sorting is meaningful; "new" items are recent.
        createdAt: new Date(
          now - (seed.tags.includes("new") ? rnd.int(2, 20) : rnd.int(40, 300)) * 86_400_000,
        ),
        options: {
          create: seed.options.map((option, position) => ({
            name: option.name,
            position,
            values: { create: option.values.map((value, i) => ({ value, position: i })) },
          })),
        },
      },
      include: { options: { include: { values: true } } },
    });
    productIds.set(seed.slug, product.id);

    const media = await Promise.all(
      [...imageUrls, detailUrl].map((url, i) =>
        db.mediaAsset.create({
          data: {
            storageKey: url.slice(1),
            url,
            mimeType: "image/svg+xml",
            sizeBytes: 2048,
            width: 800,
            height: 800,
            productImages: {
              create: {
                productId: product.id,
                position: i,
                alt:
                  i < colorValues.length
                    ? colorValues.length > 1
                      ? `${seed.title} in ${colorValues[i]}`
                      : seed.title
                    : `${seed.title}, detail`,
              },
            },
          },
          include: { productImages: true },
        }),
      ),
    );
    const imageIdByColor = new Map(
      colorValues.map((color, i) => [color, media[i]!.productImages[0]!.id]),
    );

    for (const [position, combo] of combos.entries()) {
      const title = Object.values(combo).join(" / ") || "Default";
      const productCode =
        seed.slug
          .split("-")
          .map((w) => w[0]!.toUpperCase())
          .join("") + String(index + 1).padStart(2, "0");
      const sku = [productCode, ...Object.values(combo).map(skuCode)].join("-");
      const priceCents = prices[position]!;
      const soldOut = seed.soldOut?.includes(title) ?? false;
      const stock = soldOut
        ? 0
        : rnd.weighted([
            [rnd.int(1, 4), 2],
            [rnd.int(8, 40), 10],
            [rnd.int(40, 120), 3],
          ] as const);
      const costCents = Math.round(priceCents * (0.32 + rnd.next() * 0.14));
      const optionValueIds = Object.entries(combo).map(
        ([name, value]) =>
          product.options.find((o) => o.name === name)!.values.find((v) => v.value === value)!.id,
      );

      const variant = await db.productVariant.create({
        data: {
          productId: product.id,
          title,
          sku,
          // "2xx" prefixes are reserved for in-store numbering, so these never clash with real GTINs.
          barcode: `200${String(index).padStart(4, "0")}${String(position).padStart(5, "0")}`,
          priceCents,
          compareAtPriceCents: seed.compareAt ? seed.compareAt + (priceCents - seed.price) : null,
          costCents,
          weightGrams: seed.weight,
          stock,
          position,
          isDefault: combos.length === 1 && seed.options.length === 0,
          imageId: imageIdByColor.get(combo.Color ?? colorValues[0]!) ?? null,
          optionValues: { create: optionValueIds.map((optionValueId) => ({ optionValueId })) },
          movements: {
            create: { delta: stock, stockAfter: stock, reason: "INITIAL", note: "Seed data" },
          },
        },
      });

      variants.push({
        id: variant.id,
        productId: product.id,
        productTitle: seed.title,
        title,
        sku,
        priceCents,
        costCents,
        categoryId: category.id,
        categoryName: category.name,
        imageUrl: imageUrls[colorValues.indexOf(combo.Color ?? colorValues[0]!)] ?? imageUrls[0]!,
        popularity: seed.popularity ?? 1,
        visible: status === "ACTIVE" && !seed.publishInDays,
      });
    }
  }

  for (const seed of COLLECTIONS) {
    await db.collection.create({
      data: {
        slug: seed.slug,
        title: seed.title,
        description: seed.description,
        seoDescription: seed.description,
        homePosition: seed.homePosition ?? null,
        type: seed.type,
        sortOrder: seed.type === "MANUAL" ? "MANUAL" : "BEST_SELLING",
        rules: seed.type === "AUTOMATIC" ? (seed.rules as Prisma.InputJsonValue) : undefined,
        products:
          seed.type === "MANUAL"
            ? {
                create: seed.products.map((slug, position) => ({
                  productId: productIds.get(slug)!,
                  position,
                })),
              }
            : undefined,
      },
    });
  }

  return { variants, productIds, categories };
}
