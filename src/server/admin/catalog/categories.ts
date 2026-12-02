import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { diffFields } from "@/lib/audit/diff";
import { isValidParent, renameCategoryInRules, type ValidCategoryInput } from "@/lib/catalog/admin";
import { buildCategoryTree, flattenTree } from "@/lib/catalog/categories";
import { parseCollectionRules } from "@/lib/catalog/collection-rules";
import { UserFacingError } from "@/server/admin/action";
import { audit } from "@/server/audit/log";
import type { CurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";

type Tx = Prisma.TransactionClient;

/** Every category as a tree, flattened in display order, with depth and product counts. */
export async function listCategories() {
  const rows = await db.category.findMany({
    select: {
      id: true,
      name: true,
      slug: true,
      parentId: true,
      position: true,
      imageUrl: true,
      _count: { select: { products: true } },
    },
  });
  return flattenTree(buildCategoryTree(rows)).map((n) => ({
    id: n.id,
    name: n.name,
    slug: n.slug,
    parentId: n.parentId,
    imageUrl: n.imageUrl,
    path: n.path,
    depth: n.path.length - 1,
    productCount: n._count.products,
  }));
}
export type AdminCategoryRow = Awaited<ReturnType<typeof listCategories>>[number];

export function getAdminCategory(id: string) {
  return db.category.findUnique({
    where: { id },
    include: { _count: { select: { products: true, children: true } } },
  });
}

async function nextPosition(tx: Tx, parentId: string | null) {
  const last = await tx.category.aggregate({ where: { parentId }, _max: { position: true } });
  return (last._max.position ?? -1) + 1;
}

/** Point automatic collections that use `from` at `to` (a slug rename). */
async function renameInCollections(tx: Tx, from: string, to: string) {
  const collections = await tx.collection.findMany({
    where: { type: "AUTOMATIC" },
    select: { id: true, rules: true },
  });
  let updated = 0;
  for (const c of collections) {
    const rules = parseCollectionRules(c.rules);
    const next = rules ? renameCategoryInRules(rules, from, to) : null;
    if (next) {
      await tx.collection.update({ where: { id: c.id }, data: { rules: next } });
      updated++;
    }
  }
  return updated;
}

export async function saveCategory(input: ValidCategoryInput, actor: CurrentUser) {
  try {
    return await db.$transaction(async (tx) => {
      const all = await tx.category.findMany({ select: { id: true, parentId: true } });
      if (!isValidParent(all, input.id, input.parentId)) {
        throw new UserFacingError("Choose another parent.", {
          parentId: "A category can't sit inside itself or one of its subcategories.",
        });
      }
      const before = input.id ? await tx.category.findUnique({ where: { id: input.id } }) : null;
      if (input.id && !before) throw new UserFacingError("That category no longer exists.");

      const data = {
        name: input.name,
        slug: input.slug,
        parentId: input.parentId,
        description: input.description,
        imageUrl: input.imageUrl,
        seoTitle: input.seoTitle,
        seoDescription: input.seoDescription,
      };
      const moved = !before || before.parentId !== input.parentId;
      const saved = before
        ? await tx.category.update({
            where: { id: before.id },
            data: {
              ...data,
              ...(moved ? { position: await nextPosition(tx, input.parentId) } : {}),
            },
          })
        : await tx.category.create({
            data: { ...data, position: await nextPosition(tx, input.parentId) },
          });
      const renamedRules =
        before && before.slug !== saved.slug
          ? await renameInCollections(tx, before.slug, saved.slug)
          : 0;

      const diff = before
        ? diffFields(before, data, [
            "name",
            "slug",
            "parentId",
            "description",
            "imageUrl",
            "seoTitle",
            "seoDescription",
          ])
        : null;
      await audit(
        actor,
        {
          action: before ? "category.update" : "category.create",
          entityType: "category",
          entityId: saved.id,
          summary: before
            ? `Updated category ${saved.name}${diff ? ` (${Object.keys(diff).join(", ")})` : ""}`
            : `Created category ${saved.name}`,
          diff,
        },
        tx,
      );
      return { id: saved.id, renamedRules };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new UserFacingError("That URL handle is taken.", {
        slug: "Another category uses this handle.",
      });
    }
    throw error;
  }
}

/** Swap with the neighbour under the same parent. */
export async function moveCategory(id: string, direction: "up" | "down", actor: CurrentUser) {
  await db.$transaction(async (tx) => {
    const category = await tx.category.findUnique({ where: { id } });
    if (!category) throw new UserFacingError("That category no longer exists.");
    const siblings = await tx.category.findMany({
      where: { parentId: category.parentId },
      orderBy: [{ position: "asc" }, { name: "asc" }],
      select: { id: true },
    });
    const ids = siblings.map((s) => s.id);
    const from = ids.indexOf(id);
    const to = direction === "up" ? from - 1 : from + 1;
    if (to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to]!, ids[from]!];
    for (const [position, sid] of ids.entries()) {
      await tx.category.update({ where: { id: sid }, data: { position } });
    }
    await audit(
      actor,
      {
        action: "category.reorder",
        entityType: "category",
        entityId: id,
        summary: `Moved category ${category.name} ${direction}`,
      },
      tx,
    );
  });
}

/**
 * Subcategories move up to the deleted category's parent; its products keep
 * their other details and simply have no category (the FK is SET NULL).
 */
export async function deleteCategory(id: string, actor: CurrentUser) {
  return db.$transaction(async (tx) => {
    const category = await tx.category.findUnique({
      where: { id },
      include: { _count: { select: { products: true, children: true } } },
    });
    if (!category) throw new UserFacingError("That category no longer exists.");
    const automatic = await tx.collection.findMany({
      where: { type: "AUTOMATIC" },
      select: { title: true, rules: true },
    });
    const usedBy = automatic.filter((c) =>
      parseCollectionRules(c.rules)?.conditions.some(
        (r) => r.field === "category" && r.value === category.slug,
      ),
    );
    if (usedBy.length > 0) {
      throw new UserFacingError(
        `Used by ${usedBy.map((c) => `“${c.title}”`).join(", ")}. Change those collection rules first.`,
      );
    }
    let position = await nextPosition(tx, category.parentId);
    const children = await tx.category.findMany({
      where: { parentId: id },
      orderBy: { position: "asc" },
      select: { id: true },
    });
    for (const child of children) {
      await tx.category.update({
        where: { id: child.id },
        data: { parentId: category.parentId, position: position++ },
      });
    }
    await tx.category.delete({ where: { id } });
    await audit(
      actor,
      {
        action: "category.delete",
        entityType: "category",
        entityId: id,
        summary: `Deleted category ${category.name} (${category._count.products} products uncategorized, ${category._count.children} subcategories moved up)`,
      },
      tx,
    );
  });
}
