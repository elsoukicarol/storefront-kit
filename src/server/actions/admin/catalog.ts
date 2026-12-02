"use server";

import { refresh, updateTag } from "next/cache";
import { z } from "zod";

import { categoryInputSchema, collectionInputSchema } from "@/lib/catalog/admin";
import { collectionRulesSchema } from "@/lib/catalog/collection-rules";
import { issuesByPath } from "@/lib/products/editor";
import { UserFacingError, withPermission, type ActionResult } from "@/server/admin/action";
import { deleteCategory, moveCategory, saveCategory } from "@/server/admin/catalog/categories";
import {
  deleteCollection,
  previewCollectionRules,
  saveCollection,
  searchCollectionProducts,
  setHomeCollectionOrder,
} from "@/server/admin/catalog/collections";
import { CATALOG_TAG } from "@/server/catalog/queries";

const idSchema = z.string().min(1).max(64);

function parse<T>(schema: z.ZodType<T, unknown>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new UserFacingError("Some fields need attention.", issuesByPath(parsed.error));
  }
  return parsed.data;
}

/** Categories and collections feed every catalog page, menu and filter. */
function invalidate() {
  updateTag(CATALOG_TAG);
}

export async function saveCategoryAction(
  input: unknown,
): Promise<ActionResult<{ id: string; renamedRules: number }>> {
  return withPermission("catalog.manage", async (user) => {
    const result = await saveCategory(parse(categoryInputSchema, input), user);
    invalidate();
    refresh();
    return result;
  });
}

export async function moveCategoryAction(id: string, direction: string): Promise<ActionResult> {
  return withPermission("catalog.manage", async (user) => {
    await moveCategory(parse(idSchema, id), parse(z.enum(["up", "down"]), direction), user);
    invalidate();
    refresh();
  });
}

export async function deleteCategoryAction(id: string): Promise<ActionResult> {
  return withPermission("catalog.manage", async (user) => {
    await deleteCategory(parse(idSchema, id), user);
    invalidate();
  });
}

export async function saveCollectionAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return withPermission("catalog.manage", async (user) => {
    const { id } = await saveCollection(parse(collectionInputSchema, input), user);
    invalidate();
    refresh();
    return { id };
  });
}

export async function deleteCollectionAction(id: string): Promise<ActionResult> {
  return withPermission("catalog.manage", async (user) => {
    await deleteCollection(parse(idSchema, id), user);
    invalidate();
  });
}

export async function previewCollectionRulesAction(
  rules: unknown,
): Promise<ActionResult<Awaited<ReturnType<typeof previewCollectionRules>>>> {
  return withPermission("catalog.manage", async () =>
    previewCollectionRules(parse(collectionRulesSchema, rules)),
  );
}

export async function searchCollectionProductsAction(q: string) {
  return withPermission("catalog.manage", async () => {
    const rows = await searchCollectionProducts(parse(z.string().max(100), q));
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      status: r.status,
      imageUrl: r.images[0]?.media.url ?? null,
    }));
  });
}

export async function setHomeCollectionOrderAction(ids: string[]): Promise<ActionResult> {
  return withPermission("catalog.manage", async (user) => {
    await setHomeCollectionOrder(parse(z.array(idSchema).max(50), ids), user);
    invalidate();
    refresh();
  });
}
