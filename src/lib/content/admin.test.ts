import { describe, expect, it } from "vitest";

import {
  bannerInputSchema,
  bannerStatus,
  isSafeHref,
  menuInputSchema,
  pageInputSchema,
  slugify,
} from "./admin";

describe("isSafeHref", () => {
  it.each([
    ["/collections/sale", true],
    ["https://instagram.com/store", true],
    ["mailto:hello@example.com", true],
    ["tel:+1 555 0100", true],
    ["//evil.example", false],
    ["javascript:alert(1)", false],
    ["collections/sale", false],
    ["/with space", false],
  ])("%s → %s", (href, ok) => expect(isSafeHref(href)).toBe(ok));
});

describe("slugify", () => {
  it("makes a URL handle from a title", () => {
    expect(slugify("Shipping & Returns")).toBe("shipping-returns");
    expect(slugify("  Café Über ")).toBe("cafe-uber");
  });
});

describe("pageInputSchema", () => {
  const page = {
    id: null,
    title: "FAQ",
    slug: "faq",
    contentHtml: "<p>Hi</p>",
    seoTitle: "",
    seoDescription: "",
    isPublished: true,
  };
  it("turns blank SEO fields into null", () => {
    const parsed = pageInputSchema.parse(page);
    expect(parsed.seoTitle).toBeNull();
  });
  it("rejects handles with spaces or capitals", () => {
    expect(pageInputSchema.safeParse({ ...page, slug: "My Page" }).success).toBe(false);
  });
});

describe("bannerInputSchema", () => {
  const banner = {
    id: null,
    placement: "hero",
    title: "Sale",
    subtitle: "",
    ctaLabel: "Shop",
    ctaHref: "/collections/sale",
    imageUrl: "",
    mobileImageUrl: "",
    isActive: true,
    startsAt: null,
    endsAt: null,
  };
  it("needs both button text and link, or neither", () => {
    const r = bannerInputSchema.safeParse({ ...banner, ctaHref: "" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(["ctaHref"]);
    expect(bannerInputSchema.safeParse({ ...banner, ctaLabel: "", ctaHref: "" }).success).toBe(
      true,
    );
  });
  it("must end after it starts", () => {
    const r = bannerInputSchema.safeParse({
      ...banner,
      startsAt: "2026-12-10T00:00:00.000Z",
      endsAt: "2026-12-01T00:00:00.000Z",
    });
    expect(r.error?.issues[0]?.path).toEqual(["endsAt"]);
  });
});

describe("bannerStatus", () => {
  const now = new Date("2026-12-02T12:00:00Z");
  it("matches the storefront's rules", () => {
    expect(bannerStatus({ isActive: false, startsAt: null, endsAt: null }, now)).toBe("off");
    expect(bannerStatus({ isActive: true, startsAt: null, endsAt: null }, now)).toBe("live");
    expect(
      bannerStatus({ isActive: true, startsAt: new Date("2026-12-05Z"), endsAt: null }, now),
    ).toBe("scheduled");
    expect(
      bannerStatus({ isActive: true, startsAt: null, endsAt: new Date("2026-12-01Z") }, now),
    ).toBe("ended");
  });
});

describe("menuInputSchema", () => {
  it("requires a link on header items but not on footer columns with links", () => {
    const column = { label: "Help", href: "", children: [{ label: "FAQ", href: "/pages/faq" }] };
    expect(menuInputSchema.safeParse({ location: "FOOTER", items: [column] }).success).toBe(true);
    const r = menuInputSchema.safeParse({ location: "HEADER", items: [column] });
    expect(r.error?.issues[0]?.path).toEqual(["items", 0, "href"]);
  });
  it("rejects unsafe child links", () => {
    const r = menuInputSchema.safeParse({
      location: "FOOTER",
      items: [{ label: "x", href: "", children: [{ label: "y", href: "javascript:void(0)" }] }],
    });
    expect(r.success).toBe(false);
  });
});
