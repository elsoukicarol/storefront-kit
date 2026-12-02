import { z } from "zod";

/**
 * Validation for the content admin (pages, banners, navigation). Pure, so the
 * editors and the server share the same rules.
 */

export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters.`)
    .transform((v) => (v === "" ? null : v))
    .nullable();

/**
 * Links in menus and banners: a path on this store ("/collections/sale"), a
 * full http(s) URL, or mailto:/tel:. No "javascript:" and no protocol-relative
 * "//host" that would look internal.
 */
export function isSafeHref(href: string): boolean {
  if (/^\/(?!\/)/.test(href)) return !/\s/.test(href);
  if (/^mailto:[^\s]+$/i.test(href) || /^tel:[+\d\s().-]+$/i.test(href)) return true;
  try {
    const url = new URL(href);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export const hrefSchema = z
  .string()
  .trim()
  .min(1, "Enter a link.")
  .max(500, "That link is too long.")
  .refine(isSafeHref, "Use a path like /collections/sale, or a full https:// address.");

// ───────────────────────── Pages ─────────────────────────

export const pageInputSchema = z.object({
  id: z.string().min(1).max(64).nullable(),
  title: z
    .string()
    .trim()
    .min(1, "Give the page a title.")
    .max(120, "Keep it under 120 characters."),
  slug: z
    .string()
    .trim()
    .min(1, "Enter a URL handle.")
    .max(80, "Keep it under 80 characters.")
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and dashes."),
  contentHtml: z.string().max(200_000, "The page is too long."),
  seoTitle: optionalText(70),
  seoDescription: optionalText(160),
  isPublished: z.boolean(),
});
export type PageInput = z.input<typeof pageInputSchema>;
export type ValidPageInput = z.output<typeof pageInputSchema>;

// ───────────────────────── Banners ─────────────────────────

export const BANNER_PLACEMENTS = ["hero", "promo"] as const;
export type BannerPlacement = (typeof BANNER_PLACEMENTS)[number];
export const BANNER_PLACEMENT_LABEL: Record<BannerPlacement, string> = {
  hero: "Home page hero",
  promo: "Promo strip",
};

const imageUrlSchema = z
  .string()
  .trim()
  .max(1000)
  .refine((v) => v === "" || /^\/(?!\/)/.test(v) || /^https:\/\//.test(v), "Use an uploaded image.")
  .transform((v) => (v === "" ? null : v))
  .nullable();

export const bannerInputSchema = z
  .object({
    id: z.string().min(1).max(64).nullable(),
    placement: z.enum(BANNER_PLACEMENTS),
    title: z.string().trim().min(1, "Give the banner a headline.").max(120),
    subtitle: optionalText(300),
    ctaLabel: optionalText(40),
    ctaHref: z
      .string()
      .trim()
      .max(500)
      .transform((v) => (v === "" ? null : v))
      .nullable()
      .refine((v) => v === null || isSafeHref(v), "Use a path like /collections/sale."),
    imageUrl: imageUrlSchema,
    mobileImageUrl: imageUrlSchema,
    isActive: z.boolean(),
    startsAt: z.iso.datetime().nullable(),
    endsAt: z.iso.datetime().nullable(),
  })
  .superRefine((b, ctx) => {
    if (b.ctaLabel && !b.ctaHref) {
      ctx.addIssue({ code: "custom", path: ["ctaHref"], message: "Add where the button goes." });
    }
    if (b.ctaHref && !b.ctaLabel) {
      ctx.addIssue({ code: "custom", path: ["ctaLabel"], message: "Add the button text." });
    }
    if (b.startsAt && b.endsAt && new Date(b.endsAt) <= new Date(b.startsAt)) {
      ctx.addIssue({ code: "custom", path: ["endsAt"], message: "End after it starts." });
    }
  });
export type BannerInput = z.input<typeof bannerInputSchema>;
export type ValidBannerInput = z.output<typeof bannerInputSchema>;

export type BannerStatus = "live" | "scheduled" | "ended" | "off";
export const BANNER_STATUS_LABEL: Record<BannerStatus, string> = {
  live: "Live",
  scheduled: "Scheduled",
  ended: "Ended",
  off: "Off",
};
export const BANNER_STATUS_TONE = {
  live: "success",
  scheduled: "default",
  ended: "muted",
  off: "muted",
} as const satisfies Record<BannerStatus, string>;

/** Same rules as the storefront's `getActiveBanners`. */
export function bannerStatus(
  b: { isActive: boolean; startsAt: Date | null; endsAt: Date | null },
  now: Date,
): BannerStatus {
  if (!b.isActive) return "off";
  if (b.endsAt && b.endsAt <= now) return "ended";
  if (b.startsAt && b.startsAt > now) return "scheduled";
  return "live";
}

// ───────────────────────── Navigation ─────────────────────────

export const MENU_LOCATIONS = ["HEADER", "FOOTER"] as const;
export type MenuLocation = (typeof MENU_LOCATIONS)[number];
export const MENU_LOCATION_LABEL: Record<MenuLocation, string> = {
  HEADER: "Header",
  FOOTER: "Footer",
};
export const MAX_MENU_ITEMS = 60;

const menuLinkSchema = z.object({
  label: z.string().trim().min(1, "Enter a label.").max(40, "Keep labels under 40 characters."),
  href: hrefSchema,
});

/**
 * Two levels: header items with an optional dropdown, or footer columns with
 * their links. A footer column's own link is unused, so it may be "#".
 */
export const menuInputSchema = z
  .object({
    location: z.enum(MENU_LOCATIONS),
    items: z
      .array(
        z.object({
          label: menuLinkSchema.shape.label,
          href: z.string().trim().max(500),
          children: z.array(menuLinkSchema).max(30),
        }),
      )
      .max(20),
  })
  .superRefine((menu, ctx) => {
    const count = menu.items.reduce((n, i) => n + 1 + i.children.length, 0);
    if (count > MAX_MENU_ITEMS) {
      ctx.addIssue({
        code: "custom",
        path: ["items"],
        message: `Use at most ${MAX_MENU_ITEMS} links.`,
      });
    }
    menu.items.forEach((item, i) => {
      const needsHref = menu.location === "HEADER" || item.children.length === 0;
      if (needsHref && !isSafeHref(item.href)) {
        ctx.addIssue({
          code: "custom",
          path: ["items", i, "href"],
          message: "Use a path like /collections/sale, or a full https:// address.",
        });
      }
    });
  });
export type MenuInput = z.input<typeof menuInputSchema>;
export type ValidMenuInput = z.output<typeof menuInputSchema>;
