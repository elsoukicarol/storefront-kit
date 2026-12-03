import { expect, test } from "@playwright/test";

import { signIn, visible, withDb } from "./helpers";

/**
 * Admin → Settings → Currencies. Changes the store-wide currency list, so it runs in
 * one project and removes the currency it adds.
 */

const removeCad = () =>
  withDb(async (db) => {
    await db.query(`DELETE FROM "Currency" WHERE code = 'CAD'`);
    await db.query(`DELETE FROM "AuditLog" WHERE "entityId" = 'CAD'`);
  });

test.beforeEach(removeCad);
test.afterEach(removeCad);

test("add a currency, see it in the store, hide it, reorder and remove it", async ({
  page,
  browser,
}, info) => {
  test.skip(info.project.name !== "chromium", "Changes store-wide settings; run in one project.");
  test.setTimeout(90_000);
  await signIn(page, "admin@example.com");
  await page.goto("/admin/settings");
  await visible(page.getByRole("link", { name: /Currencies/ })).click();
  await expect(
    visible(page.getByRole("heading", { name: "Currencies", exact: true })),
  ).toBeVisible();
  await expect(page.getByText("US Dollar (USD)")).toBeVisible();

  // Add CAD with a live preview of what a $24.00 product will cost.
  await page.getByRole("button", { name: "Add currency" }).click();
  const dialog = page.getByRole("dialog", { name: "Add a currency" });
  await dialog.getByLabel("Currency").selectOption("CAD");
  await dialog.getByLabel(/Exchange rate/).fill("1,37");
  await dialog.getByRole("button", { name: "Save currency" }).click();
  await expect(dialog.getByText(/Enter a number like 0.92/)).toBeVisible();
  await dialog.getByLabel(/Exchange rate/).fill("1.37");
  await expect(dialog.getByLabel("Rounding")).toHaveValue("x.99");
  await expect(dialog).toContainText("A $24.00 product will cost CA$32.99.");
  await dialog.getByRole("button", { name: "Save currency" }).click();
  await expect(dialog).toBeHidden();
  const row = page.getByRole("listitem").filter({ hasText: "Canadian Dollar (CAD)" });
  await expect(row).toContainText("1 USD = 1.37 CAD");
  await expect(row).toContainText("$24.00 → CA$32.99");

  // The base currency and duplicates are refused.
  await page.getByRole("button", { name: "Add currency" }).click();
  await expect(dialog.getByLabel("Currency").locator("option[value=CAD]")).toHaveCount(0);
  await expect(dialog.getByLabel("Currency").locator("option[value=USD]")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Cancel" }).click();

  // Shoppers can pick it.
  const shopperContext = await browser.newContext();
  const shopper = await shopperContext.newPage();
  await shopper.goto("/products/stoneware-mug");
  const price = shopper.getByRole("main").getByTestId("price-amount").first();
  await expect(price).toHaveText("$24.00");
  await shopper.getByRole("combobox", { name: "Currency" }).selectOption("CAD");
  await expect(price).toHaveText("CA$32.99");

  // Hidden: no longer offered, and the shopper's choice falls back to USD.
  await row.getByRole("button", { name: "Edit CAD" }).click();
  const edit = page.getByRole("dialog", { name: /Edit Canadian Dollar/ });
  await edit.getByLabel("Show it to shoppers").uncheck();
  await edit.getByRole("button", { name: "Save currency" }).click();
  await expect(row.getByText("Hidden")).toBeVisible();
  await shopper.reload();
  await expect(price).toHaveText("$24.00");
  await expect(
    shopper.getByRole("combobox", { name: "Currency" }).locator("option[value=CAD]"),
  ).toHaveCount(0);
  await shopperContext.close();

  // Reorder: CAD was added last; move it up one place.
  const order = () =>
    withDb(async (db) => {
      const { rows } = await db.query(`SELECT code FROM "Currency" ORDER BY position, code`);
      return rows.map((r) => r.code as string);
    });
  const before = await order();
  expect(before.at(-1)).toBe("CAD");
  await row.getByRole("button", { name: "Move CAD up" }).click();
  await expect.poll(order).toEqual([...before.slice(0, -2), "CAD", before.at(-2)]);

  // Remove.
  await row.getByRole("button", { name: "Remove CAD" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove currency" }).click();
  await expect(page.getByText("Canadian Dollar (CAD)")).toHaveCount(0);

  const audits = await withDb(async (db) => {
    const { rows } = await db.query(
      `SELECT action FROM "AuditLog" WHERE "entityId" = 'CAD' ORDER BY "createdAt"`,
    );
    return rows.map((r) => r.action as string);
  });
  expect(audits).toEqual([
    "settings.currency.create",
    "settings.currency.update",
    "settings.currency.move",
    "settings.currency.delete",
  ]);
});

test("staff can't manage currencies", async ({ page }) => {
  await signIn(page, "staff@example.com");
  await page.goto("/admin/settings/currencies");
  await expect(visible(page.getByRole("heading", { name: /don.t have access/ }))).toBeVisible();
});
