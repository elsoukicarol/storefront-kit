import "server-only";

import { generateJSON } from "@tiptap/html/server";
import StarterKit from "@tiptap/starter-kit";

import { Prisma } from "@/generated/prisma/client";
import { toCsv } from "@/lib/csv/csv";
import { sanitizeRichText } from "@/lib/content/markdown";
import {
  formatMoneyCell,
  parseProductCsv,
  PRODUCT_CSV_COLUMNS,
  type CsvRowError,
  type ImportProduct,
} from "@/lib/products/csv";
import { variantTitle } from "@/lib/products/variants";
import { audit } from "@/server/audit/log";
import type { CurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";

import { applyStockAdjustment } from "../inventory/stock";

type Tx = Prisma.TransactionClient;

// ───────────────────────── Export ─────────────────────────

export async function exportProductsCsv(
  where: Prisma.ProductWhereInput,
  currency: string,
): Promise<string> {
  const products = await db.product.findMany({
    where,
    orderBy: [{ title: "asc" }, { id: "asc" }],
    include: {
      category: { select: { slug: true } },
      options: { orderBy: { position: "asc" }, select: { name: true } },
      images: {
        orderBy: { position: "asc" },
        take: 1,
        select: { media: { select: { url: true } } },
      },
      variants: {
        orderBy: { position: "asc" },
        include: {
          optionValues: {
            include: { optionValue: { include: { option: { select: { name: true } } } } },
          },
          image: { select: { media: { select: { url: true } } } },
        },
      },
    },
  });
  const rows: unknown[][] = [];
  for (const p of products) {
    p.variants.forEach((v, i) => {
      const values = new Map(
        v.optionValues.map((ov) => [ov.optionValue.option.name, ov.optionValue.value]),
      );
      const first = i === 0;
      const option = (n: number) => [
        first ? (p.options[n]?.name ?? "") : "",
        p.options[n] ? (values.get(p.options[n].name) ?? "") : "",
      ];
      rows.push([
        p.slug,
        first ? p.title : "",
        first ? (p.descriptionHtml ?? "") : "",
        first ? p.status.toLowerCase() : "",
        first ? (p.category?.slug ?? "") : "",
        first ? p.tags.join(", ") : "",
        first ? (p.seoTitle ?? "") : "",
        first ? (p.seoDescription ?? "") : "",
        first ? p.lowStockThreshold : "",
        first ? p.allowBackorder : "",
        ...option(0),
        ...option(1),
        ...option(2),
        v.sku ?? "",
        v.barcode ?? "",
        formatMoneyCell(v.priceCents, currency),
        formatMoneyCell(v.compareAtPriceCents, currency),
        formatMoneyCell(v.costCents, currency),
        v.weightGrams ?? "",
        v.stock,
        v.image?.media.url ?? (first ? (p.images[0]?.media.url ?? "") : ""),
      ]);
    });
  }
  return toCsv(PRODUCT_CSV_COLUMNS, rows);
}

// ───────────────────────── Import ─────────────────────────

export type ImportSummary = {
  rowCount: number;
  productsCreated: number;
  productsUpdated: number;
  variantsCreated: number;
  variantsUpdated: number;
  errors: CsvRowError[];
  committed: boolean;
};

type ExistingProduct = Prisma.ProductGetPayload<{
  include: {
    options: { include: { values: true } };
    variants: {
      include: { optionValues: { include: { optionValue: { include: { option: true } } } } };
    };
  };
}>;

function comboKey(names: readonly string[], values: Record<string, string>): string {
  return names.map((n) => (values[n] ?? "").toLowerCase()).join("\u0001");
}

type Plan = {
  product: ImportProduct;
  existing: ExistingProduct | null;
  /** Per CSV variant: the existing variant it updates, or null to create. */
  matches: (ExistingProduct["variants"][number] | null)[];
  optionNames: string[];
};

/** Check the parsed file against the database. Nothing is written. */
async function planImport(products: ImportProduct[], errors: CsvRowError[]) {
  const handles = products.map((p) => p.handle);
  const existing = await db.product.findMany({
    where: { slug: { in: handles } },
    include: {
      options: { orderBy: { position: "asc" }, include: { values: true } },
      variants: {
        include: { optionValues: { include: { optionValue: { include: { option: true } } } } },
      },
    },
  });
  const bySlug = new Map(existing.map((p) => [p.slug, p]));

  const categorySlugs = [
    ...new Set(products.map((p) => p.categorySlug).filter((s): s is string => Boolean(s))),
  ];
  const categories = await db.category.findMany({
    where: { slug: { in: categorySlugs } },
    select: { id: true, slug: true },
  });
  const categoryIds = new Map(categories.map((c) => [c.slug, c.id]));

  const skus = products
    .flatMap((p) => p.variants.map((v) => v.sku))
    .filter((s): s is string => Boolean(s));
  const skuOwners = await db.productVariant.findMany({
    where: { sku: { in: skus, mode: "insensitive" } },
    select: { id: true, sku: true, product: { select: { slug: true, title: true } } },
  });
  const skuOwner = new Map(skuOwners.map((v) => [v.sku!.toLowerCase(), v]));

  const plans: Plan[] = [];
  for (const product of products) {
    const current = bySlug.get(product.handle) ?? null;
    if (!current && !product.title) {
      errors.push({
        line: product.line,
        column: "title",
        message: `New product ${product.handle} needs a title.`,
      });
    }
    if (product.categorySlug && !categoryIds.has(product.categorySlug)) {
      errors.push({
        line: product.line,
        column: "category",
        message: `There is no category with the handle ${product.categorySlug}.`,
      });
    }

    let optionNames = product.optionNames;
    if (current) {
      const currentNames = current.options.map((o) => o.name);
      const same =
        currentNames.length === optionNames.length &&
        currentNames.every((n, i) => n.toLowerCase() === optionNames[i]!.toLowerCase());
      if (!same) {
        errors.push({
          line: product.line,
          column: "option1_name",
          message: currentNames.length
            ? `${current.title} has the options ${currentNames.join(", ")}; use the same names in the same order.`
            : `${current.title} has no options; leave the option columns empty, or add options in the editor first.`,
        });
      }
      optionNames = currentNames;
    }

    const byCombo = new Map(
      (current?.variants ?? []).map((v) => [
        comboKey(
          optionNames,
          Object.fromEntries(
            v.optionValues.map((ov) => [ov.optionValue.option.name, ov.optionValue.value]),
          ),
        ),
        v,
      ]),
    );
    const bySku = new Map(
      (current?.variants ?? []).filter((v) => v.sku).map((v) => [v.sku!.toLowerCase(), v]),
    );

    const matches = product.variants.map((v) => {
      const values = Object.fromEntries(
        product.optionNames.map((n, i) => [optionNames[i] ?? n, v.optionValues[n] ?? ""]),
      );
      v.optionValues = values;
      if (v.sku) {
        const owner = skuOwner.get(v.sku.toLowerCase());
        if (owner && owner.product.slug !== product.handle) {
          errors.push({
            line: v.line,
            column: "sku",
            message: `SKU ${v.sku} already belongs to ${owner.product.title}.`,
          });
        }
      }
      return (
        (v.sku ? bySku.get(v.sku.toLowerCase()) : undefined) ??
        byCombo.get(comboKey(optionNames, values)) ??
        null
      );
    });
    plans.push({ product, existing: current, matches, optionNames });
  }
  return { plans, categoryIds };
}

async function writeProduct(
  tx: Tx,
  plan: Plan,
  categoryIds: Map<string, string>,
  actor: CurrentUser,
) {
  const { product, existing, matches, optionNames } = plan;
  const html =
    product.descriptionHtml !== undefined ? sanitizeRichText(product.descriptionHtml) : undefined;
  const fields = {
    ...(product.title !== undefined && { title: product.title }),
    ...(html !== undefined && {
      descriptionHtml: html || null,
      description: html
        ? (generateJSON(html, [StarterKit]) as Prisma.InputJsonValue)
        : Prisma.DbNull,
    }),
    ...(product.status !== undefined && { status: product.status }),
    ...(product.categorySlug !== undefined && {
      categoryId: product.categorySlug ? categoryIds.get(product.categorySlug)! : null,
    }),
    ...(product.tags !== undefined && { tags: product.tags }),
    ...(product.seoTitle !== undefined && { seoTitle: product.seoTitle }),
    ...(product.seoDescription !== undefined && { seoDescription: product.seoDescription }),
    ...(product.lowStockThreshold !== undefined && {
      lowStockThreshold: product.lowStockThreshold,
    }),
    ...(product.allowBackorder !== undefined && { allowBackorder: product.allowBackorder }),
  };
  const productId = existing
    ? (await tx.product.update({ where: { id: existing.id }, data: fields })).id
    : (
        await tx.product.create({
          data: {
            title: product.title!,
            slug: product.handle,
            status: product.status ?? "DRAFT",
            ...fields,
          },
        })
      ).id;

  // Option values: reuse existing, add new ones at the end.
  const valueIds = new Map<string, string>();
  for (const [position, name] of optionNames.entries()) {
    const option =
      existing?.options.find((o) => o.name === name) ??
      (await tx.productOption.create({
        data: { productId, name, position },
        include: { values: true },
      }));
    let next = option.values.reduce((max, v) => Math.max(max, v.position), -1) + 1;
    for (const v of option.values) valueIds.set(`${name}\u0000${v.value.toLowerCase()}`, v.id);
    for (const variant of product.variants) {
      const value = variant.optionValues[name]!;
      const key = `${name}\u0000${value.toLowerCase()}`;
      if (valueIds.has(key)) continue;
      const created = await tx.productOptionValue.create({
        data: { optionId: option.id, value, position: next++ },
      });
      valueIds.set(key, created.id);
    }
  }

  let position = existing ? existing.variants.length : 0;
  const options = optionNames.map((name) => ({ name, values: [] }));
  for (const [i, v] of product.variants.entries()) {
    const match = matches[i];
    const data = {
      sku: v.sku,
      barcode: v.barcode,
      priceCents: v.priceCents,
      compareAtPriceCents: v.compareAtPriceCents,
      costCents: v.costCents,
      weightGrams: v.weightGrams,
    };
    if (match) {
      await tx.productVariant.update({ where: { id: match.id }, data });
      if (v.stock !== undefined && v.stock !== match.stock) {
        await applyStockAdjustment(
          tx,
          match.id,
          { mode: "set", quantity: v.stock, reason: "CORRECTION" },
          { actorId: actor.id, reason: "IMPORT", note: "CSV import" },
        );
      }
    } else {
      const stock = v.stock ?? 0;
      const created = await tx.productVariant.create({
        data: {
          ...data,
          productId,
          stock,
          title: variantTitle(options, v.optionValues),
          position: position++,
          isDefault: optionNames.length === 0,
          optionValues: {
            create: optionNames.map((name) => ({
              optionValueId: valueIds.get(`${name}\u0000${v.optionValues[name]!.toLowerCase()}`)!,
            })),
          },
        },
      });
      if (stock > 0) {
        await tx.inventoryMovement.create({
          data: {
            variantId: created.id,
            delta: stock,
            stockAfter: stock,
            reason: "IMPORT",
            note: "CSV import",
            actorId: actor.id,
          },
        });
      }
    }
  }

  const prices = await tx.productVariant.aggregate({
    where: { productId },
    _min: { priceCents: true },
    _max: { priceCents: true },
  });
  await tx.product.update({
    where: { id: productId },
    data: {
      priceMinCents: prices._min.priceCents ?? 0,
      priceMaxCents: prices._max.priceCents ?? 0,
    },
  });
}

/**
 * Validate a product CSV and, unless `dryRun`, import it. All or nothing: if
 * any row has an error, nothing is written and every error is reported.
 */
export async function importProductsCsv(
  text: string,
  options: { currency: string; dryRun: boolean; actor: CurrentUser },
): Promise<ImportSummary> {
  const parsed = parseProductCsv(text, options.currency);
  const errors = [...parsed.errors];
  const { plans, categoryIds } = parsed.products.length
    ? await planImport(parsed.products, errors)
    : { plans: [], categoryIds: new Map<string, string>() };

  const summary: ImportSummary = {
    rowCount: parsed.rowCount,
    productsCreated: plans.filter((p) => !p.existing).length,
    productsUpdated: plans.filter((p) => p.existing).length,
    variantsCreated: plans.reduce((n, p) => n + p.matches.filter((m) => !m).length, 0),
    variantsUpdated: plans.reduce((n, p) => n + p.matches.filter(Boolean).length, 0),
    errors: errors.sort((a, b) => a.line - b.line),
    committed: false,
  };
  if (options.dryRun || errors.length > 0) return summary;

  await db.$transaction(
    async (tx) => {
      // SKUs move freely between variants of one product: clear them first.
      const touched = plans.flatMap((p) => p.matches.filter(Boolean).map((m) => m!.id));
      if (touched.length)
        await tx.productVariant.updateMany({ where: { id: { in: touched } }, data: { sku: null } });
      for (const plan of plans) await writeProduct(tx, plan, categoryIds, options.actor);
      await audit(
        options.actor,
        {
          action: "product.import",
          entityType: "product",
          summary: `Imported products from CSV: ${summary.productsCreated} created, ${summary.productsUpdated} updated (${summary.rowCount} rows)`,
        },
        tx,
      );
    },
    { timeout: 120_000, maxWait: 10_000 },
  );
  return { ...summary, committed: true };
}
