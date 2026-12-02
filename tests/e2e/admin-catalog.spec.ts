import { expect, test, type Page, type TestInfo } from "@playwright/test";

import { createTestProduct, signIn, uniqueId, visible, withDb } from "./helpers";

/**
 * Admin, Phase 5d: categories and collections. These change the catalog every
 * shopper sees, so they run in one project and remove what they create.
 */

function desktopOnly(info: TestInfo) {
  test.skip(info.project.name !== "chromium", "Changes the shared catalog; run in one project.");
}

async function save(page: Page, name: string | RegExp, toast: string | RegExp) {
  await page.getByRole("button", { name }).click();
  await expect(page.getByText(toast).first()).toBeVisible();
}

async function removeCategories(slugs: string[]) {
  await withDb((db) => db.query(`DELETE FROM "Category" WHERE slug = ANY($1)`, [slugs]));
}

async function removeCollections(slugs: string[]) {
  await withDb((db) => db.query(`DELETE FROM "Collection" WHERE slug = ANY($1)`, [slugs]));
}

async function removeProducts(ids: string[]) {
  await withDb(async (db) => {
    await db.query(`DELETE FROM "ProductVariant" WHERE "productId" = ANY($1)`, [ids]);
    await db.query(`DELETE FROM "Product" WHERE id = ANY($1)`, [ids]);
  });
}

test.describe("categories", () => {
  test("creates a nested category shoppers can browse", async ({ page }, info) => {
    desktopOnly(info);
    const id = uniqueId();
    const parent = { name: `Outdoor ${id}`, slug: `outdoor-${id}` };
    const child = { name: `Tents ${id}`, slug: `tents-${id}` };
    try {
      await signIn(page, "admin@example.com");
      await page.goto("/admin/categories/new");
      await visible(page.getByLabel("Name", { exact: true })).fill(parent.name);
      await expect(visible(page.getByLabel("URL handle"))).toHaveValue(parent.slug);
      await page.getByLabel("Description (optional)").fill("Everything for outside.");
      await save(page, "Create category", "Category created.");
      await expect(page).toHaveURL(/\/admin\/categories\/(?!new)[^/]+$/);

      await page.getByRole("link", { name: "Add subcategory" }).click();
      // A fresh form, not the category just created (Next keeps visited routes' state).
      await expect(visible(page.getByLabel("Name", { exact: true }))).toHaveValue("");
      await visible(page.getByLabel("Name", { exact: true })).fill(child.name);
      await expect(visible(page.getByLabel("Parent category"))).toHaveValue(/.+/);
      await save(page, "Create category", "Category created.");
      await expect(page).toHaveURL(/\/admin\/categories\/(?!new)[^/]+$/);

      // The tree lists the child under its parent.
      await page.goto("/admin/categories");
      await expect(page.getByRole("link", { name: child.name })).toBeVisible();

      // A category can't be moved under its own subcategory.
      await page.getByRole("link", { name: parent.name, exact: true }).click();
      const parentOptions = visible(page.getByLabel("Parent category")).locator("option");
      await expect(parentOptions.filter({ hasText: child.name })).toHaveCount(0);

      await page.goto(`/categories/${parent.slug}`);
      await expect(page.getByRole("heading", { level: 1, name: parent.name })).toBeVisible();
      await page
        .getByRole("navigation", { name: "Subcategories" })
        .getByRole("link", { name: child.name })
        .click();
      await expect(page).toHaveURL(new RegExp(`/categories/${parent.slug}/${child.slug}$`));
      await expect(page.getByRole("heading", { level: 1, name: child.name })).toBeVisible();
    } finally {
      await removeCategories([child.slug, parent.slug]);
    }
  });

  test("won't delete a category an automatic collection uses", async ({ page }, info) => {
    desktopOnly(info);
    const id = uniqueId();
    const category = { id: `e2e_cat_${id}`, slug: `rule-cat-${id}`, name: `Rule cat ${id}` };
    const collection = { id: `e2e_col_${id}`, slug: `rule-col-${id}`, title: `Rule col ${id}` };
    try {
      await withDb(async (db) => {
        await db.query(`INSERT INTO "Category" (id, name, slug) VALUES ($1, $2, $3)`, [
          category.id,
          category.name,
          category.slug,
        ]);
        await db.query(
          `INSERT INTO "Collection" (id, title, slug, type, "sortOrder", rules)
           VALUES ($1, $2, $3, 'AUTOMATIC', 'NEWEST', $4)`,
          [
            collection.id,
            collection.title,
            collection.slug,
            JSON.stringify({
              match: "all",
              conditions: [{ field: "category", op: "equals", value: category.slug }],
            }),
          ],
        );
      });
      await signIn(page, "admin@example.com");
      await page.goto(`/admin/categories/${category.id}`);
      await page.getByRole("button", { name: "Delete" }).click();
      await page.getByRole("button", { name: "Delete category" }).click();
      await expect(page.getByText(`Used by “${collection.title}”`).first()).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`/admin/categories/${category.id}$`));
    } finally {
      await removeCollections([collection.slug]);
      await removeCategories([category.slug]);
    }
  });
});

test.describe("collections", () => {
  test("builds a manual collection, orders it and features it on the home page", async ({
    page,
  }, info) => {
    desktopOnly(info);
    test.slow();
    const id = uniqueId();
    const first = await createTestProduct({ title: `Lantern ${id}`, stock: 5 });
    const second = await createTestProduct({ title: `Hammock ${id}`, stock: 5 });
    const collection = { title: `Camp kit ${id}`, slug: `camp-kit-${id}` };
    try {
      await signIn(page, "admin@example.com");
      await page.goto("/admin/collections/new");
      await visible(page.getByLabel("Name", { exact: true })).fill(collection.title);
      await expect(visible(page.getByLabel("URL handle"))).toHaveValue(collection.slug);

      const picker = page.getByPlaceholder("Search products by title or SKU");
      for (const p of [`Lantern ${id}`, `Hammock ${id}`]) {
        await picker.fill(p);
        await page.getByRole("option", { name: new RegExp(p) }).click();
      }
      const list = page.getByRole("list", { name: "Products in this collection" });
      await expect(list.getByRole("listitem")).toHaveCount(2);
      // Put the hammock first.
      await page.getByRole("button", { name: `Move Hammock ${id} up` }).click();
      await expect(list.getByRole("listitem").first()).toContainText(`Hammock ${id}`);

      await page.getByLabel("Feature on the home page").check();
      await save(page, "Create collection", "Collection created.");
      await expect(page).toHaveURL(/\/admin\/collections\/(?!new)[^/]+$/);

      // The store shows them in that order.
      await page.goto(`/collections/${collection.slug}`);
      const cards = page
        .getByRole("main")
        .getByRole("link", { name: new RegExp(`(Lantern|Hammock) ${id}`) });
      await expect(cards.first()).toContainText(`Hammock ${id}`);

      // And it's on the home page, and in the home page order panel.
      await page.goto("/");
      await expect(page.getByRole("heading", { name: collection.title })).toBeVisible();
      await page.goto("/admin/collections");
      await expect(
        page.getByRole("list", { name: "Home page collections" }).getByText(collection.title),
      ).toBeVisible();
    } finally {
      await removeCollections([collection.slug]);
      await removeProducts([first.productId, second.productId]);
    }
  });

  test("previews and saves an automatic collection", async ({ page }, info) => {
    desktopOnly(info);
    const id = uniqueId();
    const tag = `e2e-tag-${id}`;
    const product = await createTestProduct({ title: `Tagged ${id}`, stock: 3 });
    const collection = { title: `Tagged picks ${id}`, slug: `tagged-picks-${id}` };
    try {
      await withDb((db) =>
        db.query(`UPDATE "Product" SET tags = ARRAY[$1] WHERE id = $2`, [tag, product.productId]),
      );
      await signIn(page, "admin@example.com");
      await page.goto("/admin/collections/new");
      await visible(page.getByLabel("Name", { exact: true })).fill(collection.title);
      await page.getByLabel("Automatically").check();
      await page.getByLabel("Condition 1: tag").fill(tag);
      const preview = page.getByRole("status").filter({ hasText: "match" });
      await expect(preview).toContainText("1 product match");
      await expect(preview).toContainText(`Tagged ${id}`);

      await save(page, "Create collection", "Collection created.");
      await page.goto(`/collections/${collection.slug}`);
      await expect(page.getByRole("main").getByText(`Tagged ${id}`).first()).toBeVisible();
    } finally {
      await removeCollections([collection.slug]);
      await removeProducts([product.productId]);
    }
  });
});
