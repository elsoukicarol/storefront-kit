import "server-only";

import { generateJSON } from "@tiptap/html/server";
import StarterKit from "@tiptap/starter-kit";

import { Prisma } from "@/generated/prisma/client";
import { diffFields } from "@/lib/audit/diff";
import { buildCategoryTree, flattenTree } from "@/lib/catalog/categories";
import type {
  BannerPlacement,
  ValidBannerInput,
  ValidMenuInput,
  ValidPageInput,
} from "@/lib/content/admin";
import { sanitizeRichText } from "@/lib/content/markdown";
import { UserFacingError } from "@/server/admin/action";
import { audit } from "@/server/audit/log";
import type { CurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";

// ───────────────────────── Pages ─────────────────────────

export function listPages() {
  return db.page.findMany({
    orderBy: { title: "asc" },
    select: { id: true, slug: true, title: true, isPublished: true, updatedAt: true },
  });
}

export function getAdminPage(id: string) {
  return db.page.findUnique({
    where: { id },
    select: {
      id: true,
      slug: true,
      title: true,
      contentHtml: true,
      seoTitle: true,
      seoDescription: true,
      isPublished: true,
      updatedAt: true,
    },
  });
}

/** Returns the saved page's id and the slugs whose cache must be dropped. */
export async function savePage(input: ValidPageInput, actor: CurrentUser) {
  const contentHtml = sanitizeRichText(input.contentHtml);
  const data = {
    title: input.title,
    slug: input.slug,
    contentHtml,
    content: generateJSON(contentHtml || "<p></p>", [StarterKit]) as Prisma.InputJsonValue,
    seoTitle: input.seoTitle,
    seoDescription: input.seoDescription,
    isPublished: input.isPublished,
  };
  try {
    return await db.$transaction(async (tx) => {
      const before = input.id ? await tx.page.findUnique({ where: { id: input.id } }) : null;
      if (input.id && !before) throw new UserFacingError("That page no longer exists.");
      const saved = before
        ? await tx.page.update({ where: { id: before.id }, data })
        : await tx.page.create({ data });
      const diff = before
        ? diffFields({ ...before, content: null }, { ...data, content: null }, [
            "title",
            "slug",
            "contentHtml",
            "seoTitle",
            "seoDescription",
            "isPublished",
          ])
        : null;
      await audit(
        actor,
        {
          action: before ? "page.update" : "page.create",
          entityType: "page",
          entityId: saved.id,
          summary: before
            ? `Updated page ${saved.title}${diff ? ` (${Object.keys(diff).join(", ")})` : ""}`
            : `Created page ${saved.title}`,
          diff,
        },
        tx,
      );
      return {
        id: saved.id,
        slugs: [...new Set([before?.slug, saved.slug].filter(Boolean))] as string[],
      };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new UserFacingError("That URL handle is taken.", {
        slug: "Another page uses this handle.",
      });
    }
    throw error;
  }
}

export async function deletePage(id: string, actor: CurrentUser) {
  return db.$transaction(async (tx) => {
    const page = await tx.page.findUnique({ where: { id }, select: { title: true, slug: true } });
    if (!page) throw new UserFacingError("That page no longer exists.");
    await tx.page.delete({ where: { id } });
    await audit(
      actor,
      {
        action: "page.delete",
        entityType: "page",
        entityId: id,
        summary: `Deleted page ${page.title}`,
      },
      tx,
    );
    return page.slug;
  });
}

// ───────────────────────── Banners ─────────────────────────

export function listBanners() {
  return db.banner.findMany({ orderBy: [{ placement: "asc" }, { position: "asc" }] });
}

export function getBanner(id: string) {
  return db.banner.findUnique({ where: { id } });
}

const BANNER_FIELDS = [
  "placement",
  "title",
  "subtitle",
  "ctaLabel",
  "ctaHref",
  "imageUrl",
  "mobileImageUrl",
  "isActive",
  "startsAt",
  "endsAt",
] as const;

export async function saveBanner(input: ValidBannerInput, actor: CurrentUser) {
  const data = {
    placement: input.placement,
    title: input.title,
    subtitle: input.subtitle,
    ctaLabel: input.ctaLabel,
    ctaHref: input.ctaHref,
    imageUrl: input.imageUrl,
    mobileImageUrl: input.mobileImageUrl,
    isActive: input.isActive,
    startsAt: input.startsAt ? new Date(input.startsAt) : null,
    endsAt: input.endsAt ? new Date(input.endsAt) : null,
  };
  return db.$transaction(async (tx) => {
    const before = input.id ? await tx.banner.findUnique({ where: { id: input.id } }) : null;
    if (input.id && !before) throw new UserFacingError("That banner no longer exists.");
    let saved;
    if (before) {
      // Moving to another placement puts it last there.
      const position =
        before.placement === data.placement
          ? before.position
          : await nextPosition(tx, data.placement);
      saved = await tx.banner.update({ where: { id: before.id }, data: { ...data, position } });
    } else {
      saved = await tx.banner.create({
        data: { ...data, position: await nextPosition(tx, data.placement) },
      });
    }
    const diff = before ? diffFields(before, data, BANNER_FIELDS) : null;
    await audit(
      actor,
      {
        action: before ? "banner.update" : "banner.create",
        entityType: "banner",
        entityId: saved.id,
        summary: before
          ? `Updated banner ${saved.title}${diff ? ` (${Object.keys(diff).join(", ")})` : ""}`
          : `Created banner ${saved.title}`,
        diff,
      },
      tx,
    );
    return saved.id;
  });
}

async function nextPosition(tx: Prisma.TransactionClient, placement: BannerPlacement) {
  const last = await tx.banner.aggregate({ where: { placement }, _max: { position: true } });
  return (last._max.position ?? -1) + 1;
}

/** Swap a banner with its neighbour in the same placement. */
export async function moveBanner(id: string, direction: "up" | "down", actor: CurrentUser) {
  await db.$transaction(async (tx) => {
    const banner = await tx.banner.findUnique({ where: { id } });
    if (!banner) throw new UserFacingError("That banner no longer exists.");
    const siblings = await tx.banner.findMany({
      where: { placement: banner.placement },
      orderBy: [{ position: "asc" }, { id: "asc" }],
      select: { id: true },
    });
    const ids = siblings.map((s) => s.id);
    const from = ids.indexOf(id);
    const to = direction === "up" ? from - 1 : from + 1;
    if (to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to]!, ids[from]!];
    for (const [position, bid] of ids.entries()) {
      await tx.banner.update({ where: { id: bid }, data: { position } });
    }
    await audit(
      actor,
      {
        action: "banner.reorder",
        entityType: "banner",
        entityId: id,
        summary: `Moved banner ${banner.title} ${direction}`,
      },
      tx,
    );
  });
}

export async function deleteBanner(id: string, actor: CurrentUser) {
  await db.$transaction(async (tx) => {
    const banner = await tx.banner.findUnique({ where: { id }, select: { title: true } });
    if (!banner) throw new UserFacingError("That banner no longer exists.");
    await tx.banner.delete({ where: { id } });
    await audit(
      actor,
      {
        action: "banner.delete",
        entityType: "banner",
        entityId: id,
        summary: `Deleted banner ${banner.title}`,
      },
      tx,
    );
  });
}

// ───────────────────────── Navigation ─────────────────────────

export async function getAdminMenu(location: ValidMenuInput["location"]) {
  const items = await db.menuItem.findMany({
    where: { location },
    orderBy: [{ position: "asc" }, { label: "asc" }],
    select: { id: true, label: true, href: true, parentId: true },
  });
  return items
    .filter((i) => i.parentId === null)
    .map((i) => ({
      label: i.label,
      href: i.href,
      children: items
        .filter((c) => c.parentId === i.id)
        .map((c) => ({ label: c.label, href: c.href })),
    }));
}

/** Replace a whole menu: small, and simpler to reason about than item-level edits. */
export async function saveMenu(input: ValidMenuInput, actor: CurrentUser) {
  await db.$transaction(async (tx) => {
    const before = await tx.menuItem.count({ where: { location: input.location } });
    await tx.menuItem.deleteMany({ where: { location: input.location } });
    for (const [position, item] of input.items.entries()) {
      const parent = await tx.menuItem.create({
        data: {
          location: input.location,
          label: item.label,
          href: item.href || "#",
          position,
        },
        select: { id: true },
      });
      if (item.children.length) {
        await tx.menuItem.createMany({
          data: item.children.map((c, i) => ({
            location: input.location,
            label: c.label,
            href: c.href,
            parentId: parent.id,
            position: i,
          })),
        });
      }
    }
    const after = input.items.reduce((n, i) => n + 1 + i.children.length, 0);
    await audit(
      actor,
      {
        action: "menu.update",
        entityType: "menu",
        entityId: input.location,
        summary: `Updated the ${input.location.toLowerCase()} menu (${before} → ${after} links)`,
      },
      tx,
    );
  });
}

/** Places a menu can link to, offered as suggestions in the link fields. */
export async function menuLinkSuggestions() {
  const [pages, collections, categories] = await Promise.all([
    db.page.findMany({ orderBy: { title: "asc" }, select: { slug: true, title: true } }),
    db.collection.findMany({
      orderBy: { title: "asc" },
      take: 200,
      select: { slug: true, title: true },
    }),
    db.category.findMany({
      select: { id: true, name: true, slug: true, parentId: true, position: true },
    }),
  ]);
  return [
    { href: "/", label: "Home" },
    { href: "/search", label: "All products" },
    ...flattenTree(buildCategoryTree(categories)).map((c) => ({
      href: `/categories/${c.path.join("/")}`,
      label: `Category: ${c.name}`,
    })),
    ...collections.map((c) => ({
      href: `/collections/${c.slug}`,
      label: `Collection: ${c.title}`,
    })),
    ...pages.map((p) => ({ href: `/pages/${p.slug}`, label: `Page: ${p.title}` })),
  ];
}
