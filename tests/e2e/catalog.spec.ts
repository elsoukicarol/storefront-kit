import { expect, test } from "@playwright/test";

import { visible } from "./helpers";

// Runs against the seeded demo catalog (npm run db:seed).

test.describe("catalog", () => {
  test("home page shows featured collections and best sellers", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Gift Guide", exact: true })).toBeVisible();
    const bestSellers = page.getByRole("region", { name: "Best sellers" });
    await expect(bestSellers.getByRole("article")).toHaveCount(8);
  });

  test("category page filters by attribute and keeps state in the URL", async ({ page }) => {
    await page.goto("/categories/apparel");
    const count = page.getByRole("status").filter({ hasText: /products?$/ });
    const before = Number((await count.textContent())?.match(/\d+/)?.[0]);

    // On small screens the filters live in a sheet behind a "Filters" button.
    const openFilters = page.getByRole("button", { name: /^Filters/ });
    if (await openFilters.isVisible()) await openFilters.click();
    await page.getByRole("checkbox", { name: /^Sage/ }).locator("visible=true").first().click();
    await expect(page).toHaveURL(/f\.color=sage/);
    await expect(page.getByRole("list", { name: "Active filters" })).toContainText("sage");
    const after = Number((await count.textContent())?.match(/\d+/)?.[0]);
    expect(after).toBeGreaterThan(0);
    expect(after).toBeLessThan(before);
  });

  test("sorting by price orders products ascending", async ({ page }) => {
    await page.goto("/collections/all?sort=price-asc");
    // The grid streams in after the shell; wait for it before reading prices.
    await expect(page.getByRole("article").getByTestId("price-amount").first()).toBeVisible();
    const prices = await page.getByRole("article").getByTestId("price-amount").allTextContents();
    const values = prices
      .map((p) => Number(p.replace(/[^\d.]/g, "")))
      .filter((n) => !Number.isNaN(n) && n > 0);
    expect(values.length).toBeGreaterThan(3);
    expect(values).toEqual([...values].sort((a, b) => a - b));
  });

  test("search finds products by prefix and tolerates typos", async ({ page }) => {
    await page.goto("/search?q=mu");
    await expect(page.getByRole("heading", { name: "Stoneware Mug" })).toBeVisible();
    await page.goto("/search?q=stonware");
    await expect(page.getByRole("heading", { name: "Stoneware Mug" })).toBeVisible();
  });

  test("product page switches variants, image and URL", async ({ page }) => {
    await page.goto("/products/organic-cotton-tee");
    await expect(page.getByRole("heading", { level: 1, name: "Organic Cotton Tee" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "breadcrumb" })).toContainText("Tops");

    await page.getByRole("radio", { name: "Sage" }).click();
    await expect(page.getByRole("radio", { name: "Sage" })).toBeChecked();
    await expect(page.getByText(/SKU .*-SAGE/)).toBeVisible();
    await expect(page).toHaveURL(/variant=/);
    await expect(page.getByRole("img", { name: /in Sage/ }).first()).toBeVisible();
  });

  test("sold-out variants are announced", async ({ page }) => {
    await page.goto("/products/stoneware-mug");
    await page.getByRole("radio", { name: /Charcoal/ }).click();
    await expect(page.locator("p").getByText("Sold out", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sold out" })).toBeDisabled();
  });

  test("draft, scheduled and archived products are not reachable", async ({ page }) => {
    for (const slug of ["prototype-carafe", "holiday-candle", "original-tote"]) {
      await page.goto(`/products/${slug}`);
      await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    }
  });

  test("content pages render seeded markdown with brand placeholders filled", async ({ page }) => {
    await page.goto("/pages/about");
    await expect(page.getByRole("heading", { level: 1, name: "About us" })).toBeVisible();
    await expect(page.getByRole("main")).not.toContainText("{{");
  });

  test("currency switcher converts prices", async ({ page }) => {
    await page.goto("/products/stoneware-mug");
    // The product's own price (related products below can cost the same).
    const price = page.getByRole("main").getByTestId("price-amount").first();
    await expect(price).toHaveText("$24.00");
    // Phones keep the picker in the menu.
    const menu = page.getByRole("button", { name: "Open menu" });
    const picker = visible(page.getByRole("combobox", { name: "Currency" }));
    if (await menu.isVisible()) {
      // A click before the page has hydrated does nothing, so retry until the menu opens.
      await expect(async () => {
        // Only click while it's closed: a second click would close it again.
        if (!(await picker.isVisible())) await menu.click();
        await expect(picker).toBeVisible({ timeout: 2_000 });
      }).toPass();
    }
    await picker.selectOption("EUR");
    if (await menu.isVisible()) await page.keyboard.press("Escape");
    await expect(price).toHaveText("€22.99");
    await page.context().clearCookies();
  });

  test("newsletter signup confirms without revealing existing subscribers", async ({ page }) => {
    await page.goto("/pages/faq");
    const form = page.getByRole("contentinfo");
    await form.getByLabel("Email address").fill(`e2e-${Date.now()}@example.com`);
    await form.getByRole("button", { name: "Subscribe" }).click();
    await expect(form.getByRole("status")).toHaveText("Thanks! You're on the list.");
  });
});
