import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { signIn, visible } from "./helpers";

/**
 * Phase 6: automated accessibility checks (WCAG 2.2 A and AA) with axe.
 * axe finds about a third of real issues; keyboard and screen-reader checks are in
 * docs/ARCHITECTURE.md under "Accessibility".
 */

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];

async function expectNoViolations(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  // Next keeps recently visited routes mounted but hidden; axe skips hidden content.
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const summary = violations.map((v) => ({
    rule: v.id,
    impact: v.impact,
    help: v.help,
    nodes: v.nodes.slice(0, 5).map((n) => `${n.target.join(" ")} :: ${n.failureSummary}`),
  }));
  expect.soft(summary, `${path} has accessibility violations`).toEqual([]);
}

const STOREFRONT = [
  "/",
  "/collections/all",
  "/categories/apparel",
  "/products/organic-cotton-tee",
  "/search?q=mug",
  "/search",
  "/pages/about",
  "/cart",
  "/sign-in",
  "/sign-up",
  "/forgot-password",
  "/this-page-does-not-exist",
];

for (const path of STOREFRONT) {
  test(`storefront ${path} has no detectable a11y violations`, async ({ page }) => {
    await expectNoViolations(page, path);
  });
}

test("cart and checkout with an item have no detectable a11y violations", async ({ page }) => {
  await page.goto("/products/stoneware-mug");
  await visible(page.getByRole("button", { name: /add to cart/i })).click();
  await expect(visible(page.getByRole("link", { name: /cart/i })).first()).toBeVisible();
  await expectNoViolations(page, "/cart");
  await expectNoViolations(page, "/checkout");
});

const ACCOUNT = ["/account", "/account/orders", "/account/profile", "/account/addresses"];

test("account pages have no detectable a11y violations", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, "customer@example.com");
  for (const path of ACCOUNT) await expectNoViolations(page, path);
});

const ADMIN = [
  "/admin",
  "/admin/orders",
  "/admin/orders/new",
  "/admin/products",
  "/admin/products/new",
  "/admin/products/import",
  "/admin/categories",
  "/admin/collections",
  "/admin/collections/new",
  "/admin/customers",
  "/admin/discounts",
  "/admin/discounts/new",
  "/admin/abandoned-checkouts",
  "/admin/reviews",
  "/admin/content/pages",
  "/admin/content/navigation",
  "/admin/content/emails",
  "/admin/settings",
  "/admin/settings/brand",
  "/admin/settings/shipping",
  "/admin/settings/taxes",
  "/admin/settings/currencies",
  "/admin/settings/payments",
  "/admin/staff",
  "/admin/audit",
];

test("admin pages have no detectable a11y violations", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page, "owner@example.com");
  for (const path of ADMIN) await expectNoViolations(page, path);
});

test.describe("keyboard", () => {
  // Phones have no Tab key; the desktop run covers these.
  test.skip(({ isMobile }) => isMobile, "keyboard only");

  test("the storefront skip link is the first stop and moves focus to the content", async ({
    page,
  }) => {
    await page.goto("/");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to content" });
    await expect(skip).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("main#main")).toBeFocused();
  });

  test("the admin has a skip link too", async ({ page }) => {
    await signIn(page, "admin@example.com");
    await page.goto("/admin/orders");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("main#main")).toBeFocused();
  });

  test("product options are one Tab stop and change with the arrow keys", async ({ page }) => {
    await page.goto("/products/organic-cotton-tee");
    const white = page.getByRole("radio", { name: "White" });
    await expect(white).toBeChecked();
    await white.focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("radio", { name: "Black" })).toBeChecked();
    await expect(page).toHaveURL(/variant=/);
    // Tab leaves the group instead of visiting every color.
    await page.keyboard.press("Tab");
    await expect(page.getByRole("radio", { name: "Sage" })).not.toBeFocused();
  });
});
