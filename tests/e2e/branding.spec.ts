import { expect, test } from "@playwright/test";

import brandConfig from "../../brand.config";

// Phase 1 smoke test: the storefront renders the configured brand.
// (Phase 7 adds the full "owner changes logo and colors in admin" flow.)
test("home page renders the configured brand", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByTestId("store-name")).toHaveText(brandConfig.name);
  await expect(page).toHaveTitle(brandConfig.seo.defaultTitle);

  const primary = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue("--primary").trim(),
  );
  expect(primary).toBe(brandConfig.colors.primary.toLowerCase());

  await expect(
    page.getByRole("img", { name: brandConfig.logo.alt ?? brandConfig.name }).first(),
  ).toBeVisible();
});
