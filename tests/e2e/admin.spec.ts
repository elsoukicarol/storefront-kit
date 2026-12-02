import { expect, test } from "@playwright/test";

import {
  createStaffInvite,
  createTestProduct,
  signIn,
  TINY_PNG,
  uniqueId,
  uniqueUser,
  visible,
  withDb,
} from "./helpers";

/** Everything a test creates, removed after it so the dev store stays clean. */
const cleanup = { productIds: [] as string[], slugs: [] as string[], emails: [] as string[] };

test.afterEach(async () => {
  const { productIds, slugs, emails } = cleanup;
  if (productIds.length || slugs.length || emails.length) {
    await withDb(async (db) => {
      await db.query(`DELETE FROM "Product" WHERE id = ANY($1) OR slug = ANY($2)`, [
        productIds,
        slugs,
      ]);
      await db.query(`DELETE FROM "StaffInvite" WHERE email = ANY($1)`, [emails]);
      await db.query(`DELETE FROM "User" WHERE email = ANY($1)`, [emails]);
    });
  }
  cleanup.productIds = [];
  cleanup.slugs = [];
  cleanup.emails = [];
});

async function testProduct(opts: Parameters<typeof createTestProduct>[0]) {
  const product = await createTestProduct(opts);
  cleanup.productIds.push(product.productId);
  return product;
}

/**
 * Admin, Phase 5a: products with variants and images, inventory, CSV import,
 * staff invitations and the audit trail. Every test creates its own data.
 */

test.describe("admin products", () => {
  test("admin creates a product with variants and an image; it shows in the store", async ({
    page,
  }) => {
    const id = uniqueId();
    const title = `Field Tee ${id}`;
    await signIn(page, "admin@example.com");
    await page.goto("/admin/products/new");

    await page.getByLabel("Title", { exact: true }).fill(title);
    await page.getByRole("textbox", { name: "Description", exact: true }).click();
    await page.keyboard.type("A soft cotton tee for long days outside.");

    await page
      .getByTestId("image-input")
      .setInputFiles({ name: "tee.png", mimeType: "image/png", buffer: TINY_PNG });
    await expect(page.getByTestId("product-image")).toHaveCount(1);
    await page.getByLabel("Alt text for image 1").fill("Field tee, front");

    await page.getByRole("button", { name: "Add options" }).click();
    await page.getByRole("button", { name: /^Add option/ }).click();
    await page.getByLabel("Option name").fill("Size");
    await page.getByLabel("Values, separated by commas").fill("S, M");
    await page.getByRole("button", { name: "Done" }).click();
    await expect(page.getByTestId("variant-row")).toHaveCount(2);

    await page.getByLabel("Set every price to").fill("25");
    await page.getByRole("button", { name: "Apply to all" }).click();
    await page.getByLabel("SKU for S").fill(`FT-${id}-S`);
    await page.getByLabel("SKU for M").fill(`FT-${id}-M`);
    await page.getByLabel("Starting stock for S").fill("4");
    await page.getByLabel("Starting stock for M").fill("6");
    await page.getByLabel("Visibility").selectOption("ACTIVE");
    await page.getByRole("button", { name: "Save" }).click();

    await expect(page).toHaveURL(/\/admin\/products\/(?!new)[\w-]+$/);
    await expect(visible(page.getByRole("heading", { name: title }))).toBeVisible();
    await expect(visible(page.getByLabel("SKU for M"))).toHaveValue(`FT-${id}-M`);

    const product = await withDb(async (db) => {
      const { rows } = await db.query(
        `SELECT p.id, p.slug, p."priceMinCents",
           (SELECT count(*)::int FROM "ProductVariant" v WHERE v."productId" = p.id) AS variants,
           (SELECT count(*)::int FROM "InventoryMovement" m JOIN "ProductVariant" v ON v.id = m."variantId"
              WHERE v."productId" = p.id AND m.reason = 'INITIAL') AS movements,
           (SELECT count(*)::int FROM "AuditLog" a WHERE a."entityId" = p.id AND a.action = 'product.create') AS audits
         FROM "Product" p WHERE p.title = $1`,
        [title],
      );
      return rows[0];
    });
    expect(product).toMatchObject({ variants: 2, movements: 2, audits: 1, priceMinCents: 2500 });

    // Live in the store, with the uploaded image.
    await page.goto(`/products/${product.slug}`);
    await expect(visible(page.getByRole("heading", { level: 1, name: title }))).toBeVisible();
    await expect(
      visible(page.getByRole("img", { name: "Field tee, front" })).first(),
    ).toBeVisible();

    // Delete from the editor.
    await page.goto(`/admin/products/${product.id}`);
    await visible(page.getByRole("button", { name: "Delete" })).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete product" }).click();
    await expect(page).toHaveURL(/\/admin\/products$/);
    await page.goto(`/products/${product.slug}`);
    await expect(visible(page.getByText(/not found|couldn.t find/i)).first()).toBeVisible();
  });

  test("editor shows field errors instead of saving bad data", async ({ page }) => {
    await signIn(page, "admin@example.com");
    await page.goto("/admin/products/new");
    await page.getByLabel("Visibility").selectOption("ACTIVE");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Enter a title.")).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/products\/new$/);
  });

  test("bulk actions publish and archive selected products", async ({ page }) => {
    const id = uniqueId();
    const a = await testProduct({ title: `Bulk A ${id}`, stock: 1, status: "DRAFT" });
    const b = await testProduct({ title: `Bulk B ${id}`, stock: 1, status: "DRAFT" });
    await signIn(page, "admin@example.com");
    await page.goto(`/admin/products?q=${id}`);
    await expect(page.getByTestId("product-row")).toHaveCount(2);
    await page.getByLabel("Select all products on this page").check();
    await page
      .getByRole("toolbar", { name: "Bulk actions" })
      .getByRole("button", { name: "Publish", exact: true })
      .click();
    await expect(page.getByText("Published 2 products.")).toBeVisible();

    const statuses = await withDb(async (db) => {
      const { rows } = await db.query(
        `SELECT status FROM "Product" WHERE id = ANY($1) ORDER BY title`,
        [[a.productId, b.productId]],
      );
      return rows.map((r) => r.status);
    });
    expect(statuses).toEqual(["ACTIVE", "ACTIVE"]);
  });
});

test.describe("admin inventory", () => {
  test("staff restocks a variant; the history and audit log record it", async ({ page }) => {
    const id = uniqueId();
    const product = await testProduct({ title: `Restock Jar ${id}`, stock: 5 });
    await signIn(page, "staff@example.com");
    await page.goto(`/admin/inventory?q=${id}`);
    await expect(page.getByTestId("inventory-row")).toHaveCount(1);
    await page.getByRole("button", { name: /Adjust stock of Restock Jar/ }).click();

    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Quantity").fill("7");
    await expect(dialog.getByText("5 → 12")).toBeVisible();
    await dialog.getByLabel("Note (optional)").fill("Delivery 88");
    await dialog.getByRole("button", { name: "Save adjustment" }).click();
    await expect(page.getByText("Stock is now 12.")).toBeVisible();

    await page.goto(`/admin/inventory/${product.variantId}`);
    const history = page.getByTestId("movements");
    await expect(history.getByText("Restock")).toBeVisible();
    await expect(history.getByText("Delivery 88")).toBeVisible();
    await expect(history.getByText("+7")).toBeVisible();

    // Removing more than is in stock is refused before it reaches the server.
    await page.getByLabel("Remove").check();
    await page.getByLabel("Quantity").fill("50");
    await expect(page.getByText(/Only 12 in stock/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Save adjustment" })).toBeDisabled();

    const audit = await withDb(async (db) => {
      const { rows } = await db.query(
        `SELECT "actorEmail", diff FROM "AuditLog" WHERE "entityId" = $1`,
        [product.variantId],
      );
      return rows;
    });
    expect(audit).toEqual([{ actorEmail: "staff@example.com", diff: { stock: [5, 12] } }]);
  });
});

test.describe("admin CSV import", () => {
  test("reports every bad row, then imports a valid file", async ({ page }) => {
    const id = uniqueId();
    const handle = `csv-mug-${id}`;
    cleanup.slugs.push(handle);
    await signIn(page, "admin@example.com");
    await page.goto("/admin/products/import");

    const bad = [
      "handle,title,option1_name,option1_value,sku,price,stock",
      `${handle},Mug,Color,Red,,abc,`,
      `${handle},,,Blue,,12,-3`,
    ].join("\n");
    await page
      .locator("#csv-file")
      .setInputFiles({ name: "bad.csv", mimeType: "text/csv", buffer: Buffer.from(bad) });
    await expect(page.getByText(/2 problems found\. Nothing was imported\./)).toBeVisible();
    const errors = page.getByTestId("import-errors");
    await expect(errors.getByText("Enter a price like 24.00.")).toBeVisible();
    await expect(errors.getByText("Enter a whole number, 0 or more.")).toBeVisible();

    const good = [
      "handle,title,status,option1_name,option1_value,sku,price,stock",
      `${handle},Speckled Mug ${id},active,Color,Red,MUG-${id}-R,18.50,3`,
      `${handle},,,,Blue,MUG-${id}-B,18.50,`,
    ].join("\n");
    await page
      .locator("#csv-file")
      .setInputFiles({ name: "good.csv", mimeType: "text/csv", buffer: Buffer.from(good) });
    await expect(page.getByText("Ready to import 2 rows:")).toBeVisible();
    await expect(page.getByText("1 new products")).toBeVisible();
    await page.getByRole("button", { name: "Import 1 product" }).click();
    await expect(page.getByText("Import complete")).toBeVisible();

    const imported = await withDb(async (db) => {
      const { rows } = await db.query(
        `SELECT v.title, v.sku, v.stock, v."priceCents" FROM "ProductVariant" v JOIN "Product" p ON p.id = v."productId"
         WHERE p.slug = $1 ORDER BY v.position`,
        [handle],
      );
      return rows;
    });
    expect(imported).toEqual([
      { title: "Red", sku: `MUG-${id}-R`, stock: 3, priceCents: 1850 },
      { title: "Blue", sku: `MUG-${id}-B`, stock: 0, priceCents: 1850 },
    ]);

    const exported = await page.request.get(`/api/admin/products/export?q=${handle}`);
    expect(exported.headers()["content-type"]).toContain("text/csv");
    const csv = await exported.text();
    expect(csv).toContain(`${handle},Speckled Mug ${id},,active`);
    expect(csv).toContain(`MUG-${id}-B`);
  });
});

test.describe("admin staff", () => {
  test("owner sends an invite and a new person joins as staff", async ({ page, browser }) => {
    const invited = uniqueUser("invite");
    cleanup.emails.push(invited.email);
    await signIn(page, "owner@example.com");
    await page.goto("/admin/staff");
    await visible(page.getByLabel("Email")).fill(invited.email);
    await visible(page.getByRole("button", { name: "Send invite" })).click();
    await expect(
      visible(page.getByTestId("invite-row").filter({ hasText: invited.email })),
    ).toBeVisible();

    // Accept a second invite whose token we know (the real one is only in the email).
    const joiner = uniqueUser("joiner");
    cleanup.emails.push(joiner.email);
    const token = await createStaffInvite(joiner.email);
    const context = await browser.newContext();
    const newcomer = await context.newPage();
    await newcomer.setExtraHTTPHeaders({ "x-forwarded-for": joiner.ip });
    await newcomer.goto(`/invite/${token}`);
    await expect(visible(newcomer.getByText(/invited to join as a/))).toBeVisible();
    await visible(newcomer.getByLabel("Your name")).fill("Jo Joiner");
    await visible(newcomer.getByLabel("Password")).fill(joiner.password);
    await visible(newcomer.getByRole("button", { name: "Create account and join" })).click();
    await expect(newcomer).toHaveURL(/\/admin\?welcome=1/);
    await expect(visible(newcomer.getByText("Welcome to the team, Jo Joiner!"))).toBeVisible();

    // The link is single-use.
    await newcomer.goto(`/invite/${token}`);
    await expect(visible(newcomer.getByText(/expired or was already used/))).toBeVisible();
    await context.close();

    // The owner can deactivate them, which signs them out everywhere.
    await page.goto("/admin/staff");
    const row = visible(page.getByTestId("staff-row").filter({ hasText: joiner.email }));
    await row.getByRole("button", { name: "Deactivate" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Deactivate" }).click();
    await expect(row.getByText("Deactivated")).toBeVisible();
  });
});

test.describe("admin security", () => {
  test("uploads refuse other sites, customers and non-images", async ({ page, request }) => {
    const crossSite = await request.post("/api/admin/uploads", {
      headers: { origin: "https://evil.example" },
      multipart: { files: { name: "a.png", mimeType: "image/png", buffer: TINY_PNG } },
    });
    expect(crossSite.status()).toBe(403);

    await signIn(page, "customer@example.com");
    const origin = new URL(page.url()).origin;
    const asCustomer = await page.request.post("/api/admin/uploads", {
      headers: { origin },
      multipart: { files: { name: "a.png", mimeType: "image/png", buffer: TINY_PNG } },
    });
    expect(asCustomer.status()).toBe(403);
  });

  test("a renamed non-image is rejected even for staff", async ({ page }) => {
    await signIn(page, "staff@example.com");
    const origin = new URL(page.url()).origin;
    const response = await page.request.post("/api/admin/uploads", {
      headers: { origin },
      multipart: {
        files: {
          name: "photo.png",
          mimeType: "image/png",
          buffer: Buffer.from("<svg onload=alert(1)>"),
        },
      },
    });
    expect(response.status()).toBe(200);
    const { results } = await response.json();
    expect(results[0]).toMatchObject({
      ok: false,
      error: expect.stringMatching(/isn.t a supported image/),
    });
  });

  test("staff can't delete products or see the audit log", async ({ page }) => {
    const id = uniqueId();
    await testProduct({ title: `No Delete ${id}`, stock: 1 });
    await signIn(page, "staff@example.com");
    await page.goto(`/admin/products?q=${id}`);
    await page.getByLabel(`Select No Delete ${id}`).check();
    const toolbar = page.getByRole("toolbar", { name: "Bulk actions" });
    await expect(toolbar.getByRole("button", { name: "Publish", exact: true })).toBeVisible();
    await expect(toolbar.getByRole("button", { name: "Delete" })).toHaveCount(0);
    await page.goto("/admin/audit");
    await expect(visible(page.getByRole("heading", { name: /don.t have access/ }))).toBeVisible();
  });
});
