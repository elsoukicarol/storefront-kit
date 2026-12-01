import { expect, test } from "@playwright/test";

import brandConfig from "../../brand.config";

// The storefront renders the configured brand (Phase 7 adds the full
// "owner changes logo and colors in admin" flow).
test("storefront uses the configured brand", async ({ page }) => {
  await page.goto("/");

  await expect(page).toHaveTitle(brandConfig.seo.defaultTitle);
  const primary = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue("--primary").trim(),
  );
  expect(primary).toBe(brandConfig.colors.primary.toLowerCase());
  await expect(page.getByRole("link", { name: `${brandConfig.name} home` })).toBeVisible();
  await expect(page.getByRole("contentinfo")).toContainText(brandConfig.contact.email);
});
