import { expect, test } from "@playwright/test";

import { signIn, visible } from "./helpers";

test.describe("roles", () => {
  test("signed-out visitors are sent to sign-in", async ({ page }) => {
    await page.goto("/admin/settings");
    await expect(page).toHaveURL(/\/sign-in\?callbackUrl=%2Fadmin%2Fsettings/);
  });

  test("customers can't open the admin", async ({ page }) => {
    await signIn(page, "customer@example.com");
    await page.goto("/admin");
    await expect(visible(page.getByRole("heading", { name: /don.t have access/ }))).toBeVisible();
  });

  test("staff can open the admin but not settings or staff management", async ({ page }) => {
    await signIn(page, "staff@example.com");
    await expect(page).toHaveURL(/\/admin$/);
    await expect(visible(page.getByRole("heading", { name: "Dashboard" }))).toBeVisible();
    for (const path of ["/admin/settings", "/admin/staff"]) {
      await page.goto(path);
      await expect(visible(page.getByRole("heading", { name: /don.t have access/ }))).toBeVisible();
    }
  });

  test("admins manage settings but not staff; owners can do both", async ({ page, browser }) => {
    await signIn(page, "admin@example.com");
    await page.goto("/admin/settings");
    await expect(visible(page.getByRole("heading", { name: "Settings" }))).toBeVisible();
    await page.goto("/admin/staff");
    await expect(visible(page.getByRole("heading", { name: /don.t have access/ }))).toBeVisible();

    const ownerContext = await browser.newContext();
    const owner = await ownerContext.newPage();
    await signIn(owner, "owner@example.com");
    await owner.goto("/admin/staff");
    await expect(visible(owner.getByRole("heading", { name: "Staff" }))).toBeVisible();
    await ownerContext.close();
  });
});
