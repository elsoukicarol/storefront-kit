import { expect, test, type Page } from "@playwright/test";

import {
  createTestProduct,
  setClientIp,
  signIn,
  signUp,
  TINY_PNG,
  uniqueId,
  uniqueUser,
  visible,
  withDb,
} from "./helpers";

/**
 * The four critical journeys from the spec, each run end to end in one test. Other
 * files cover the same features in more detail; these make sure the whole path holds
 * together. Payments use the built-in test provider (no Stripe keys in CI); the
 * Stripe flow itself is covered by the webhook unit tests.
 */

const cleanup = { productIds: [] as string[], emails: [] as string[] };

test.afterEach(async () => {
  const { productIds, emails } = cleanup;
  await withDb(async (db) => {
    await db.query(`DELETE FROM "Order" WHERE email = ANY($1)`, [emails]);
    await db.query(`DELETE FROM "User" WHERE email = ANY($1)`, [emails]);
    await db.query(`DELETE FROM "Product" WHERE id = ANY($1)`, [productIds]);
  });
  cleanup.productIds = [];
  cleanup.emails = [];
});

async function fillAddress(page: Page) {
  const field = (label: string) => visible(page.getByLabel(label, { exact: true }));
  await field("Country").first().selectOption("US");
  await field("First name").fill("Pat");
  await field("Last name").fill("Tester");
  await field("Address").fill("1 Market St");
  await field("City").fill("San Francisco");
  await field("State").selectOption("US-CA");
  await field("Postal code").fill("94105");
}

async function payWithTestCard(page: Page) {
  await expect(visible(page.getByRole("radio", { name: /Standard/ }))).toBeChecked();
  await visible(page.getByRole("button", { name: "Continue to payment" })).click();
  await expect(page).toHaveURL(/\/checkout\/test-payment\//);
  await page.getByRole("button", { name: /^Pay / }).click();
  await expect(page.getByRole("heading", { name: "Thank you for your order!" })).toBeVisible();
}

const stockOf = (productId: string) =>
  withDb(async (db) => {
    const { rows } = await db.query(
      `SELECT title, stock FROM "ProductVariant" WHERE "productId" = $1 ORDER BY title`,
      [productId],
    );
    return Object.fromEntries(rows.map((r) => [r.title, r.stock])) as Record<string, number>;
  });

test("customer: browse, add to cart, apply a coupon, check out, see the order in the account", async ({
  page,
}) => {
  const id = uniqueId();
  const product = await createTestProduct({ title: `Trail Mug ${id}`, stock: 5 });
  cleanup.productIds.push(product.productId);
  const user = uniqueUser("journey");
  cleanup.emails.push(user.email);

  await signUp(page, user);
  await expect(page).toHaveURL(/\/account/);

  // Browse: from the home page to search results to the product.
  await page.goto("/");
  await page.goto(`/search?q=${id}`);
  await visible(page.getByRole("link", { name: new RegExp(`Trail Mug ${id}`) }))
    .first()
    .click();
  await expect(page).toHaveURL(new RegExp(`/products/${product.slug}$`));

  await visible(page.getByRole("button", { name: "Add to cart" })).click();
  await expect(visible(page.getByRole("dialog", { name: "Your cart" }))).toBeVisible();
  await page.keyboard.press("Escape");

  await page.goto("/checkout");
  await expect(visible(page.getByText(`Signed in as ${user.email}`))).toBeVisible();
  await fillAddress(page);
  await visible(page.getByLabel("Discount code")).fill("welcome10");
  await visible(page.getByRole("button", { name: "Apply" })).click();
  await expect(visible(page.getByText("Discount (WELCOME10)"))).toBeVisible();
  await payWithTestCard(page);

  const order = await withDb(async (db) => {
    const { rows } = await db.query(
      `SELECT number, status, "discountCents" FROM "Order" WHERE email = $1`,
      [user.email],
    );
    return rows[0] as { number: number; status: string; discountCents: number };
  });
  expect(order.status).toBe("PAID");
  expect(order.discountCents).toBe(150); // 10% of $15.00

  await page.goto("/account/orders");
  await visible(page.getByRole("link", { name: new RegExp(`#${order.number}`) }))
    .first()
    .click();
  await expect(page).toHaveURL(new RegExp(`/account/orders/${order.number}$`));
  await expect(visible(page.getByText(`Trail Mug ${id}`)).first()).toBeVisible();
});

test("admin: create a product, see it in the store, fulfil an order with tracking, refund it, stock comes back", async ({
  page,
  browser,
}, info) => {
  test.skip(info.project.name !== "chromium", "Long admin journey; run in one project.");
  test.setTimeout(120_000);
  const id = uniqueId();
  const title = `Field Tee ${id}`;
  const email = `journey-${id}@example.com`;
  cleanup.emails.push(email);

  // Create a product with two variants and an image.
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
  const productId = page.url().split("/").pop()!;
  cleanup.productIds.push(productId);
  const slug = await withDb(async (db) => {
    const { rows } = await db.query(`SELECT slug FROM "Product" WHERE id = $1`, [productId]);
    return rows[0].slug as string;
  });

  // It's in the store, and a shopper buys a size M.
  const shopperContext = await browser.newContext();
  const shopper = await shopperContext.newPage();
  await setClientIp(shopper, uniqueUser().ip);
  await shopper.goto(`/products/${slug}`);
  await expect(visible(shopper.getByRole("heading", { level: 1, name: title }))).toBeVisible();
  await expect(
    visible(shopper.getByRole("img", { name: "Field tee, front" })).first(),
  ).toBeVisible();
  await visible(shopper.getByRole("radio", { name: "M" })).check();
  await visible(shopper.getByRole("button", { name: "Add to cart" })).click();
  await expect(visible(shopper.getByRole("dialog", { name: "Your cart" }))).toBeVisible();
  await shopper.goto("/checkout");
  await visible(shopper.getByLabel("Email", { exact: true })).fill(email);
  await fillAddress(shopper);
  await payWithTestCard(shopper);
  await shopperContext.close();
  expect(await stockOf(productId)).toEqual({ M: 5, S: 4 });

  const order = await withDb(async (db) => {
    const { rows } = await db.query(`SELECT number FROM "Order" WHERE email = $1`, [email]);
    return rows[0] as { number: number };
  });

  // Fulfil with tracking.
  await page.goto(`/admin/orders/${order.number}`);
  await visible(page.getByRole("button", { name: "Start processing" })).click();
  await expect(visible(page.getByText("Processing", { exact: true }))).toBeVisible();
  await visible(page.getByRole("button", { name: "Add tracking & ship" })).click();
  const ship = visible(page.getByRole("dialog", { name: "Ship this order" }));
  await ship.getByLabel("Carrier").selectOption("ups");
  await ship.getByLabel("Tracking number").fill("1Z999AA10123456784");
  await ship.getByRole("button", { name: "Mark as shipped" }).click();
  await expect(ship).toBeHidden();
  await expect(visible(page.getByText("1Z999AA10123456784").first())).toBeVisible();

  // Refund everything and put it back in stock.
  await visible(page.getByRole("button", { name: "Refund", exact: true })).click();
  const refund = visible(page.getByRole("dialog", { name: "Refund" }));
  await refund.getByRole("button", { name: "Select everything" }).click();
  await expect(refund.getByLabel("Put the selected items back in stock")).toBeChecked();
  await refund.getByRole("button", { name: /^Refund \$/ }).click();
  await expect(refund).toBeHidden();
  await expect(visible(page.getByText("Refunded", { exact: true }).first())).toBeVisible();
  expect(await stockOf(productId)).toEqual({ M: 6, S: 4 });
});

test("owner: change the logo and colors in settings, and the store shows the new brand", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "chromium", "Changes store-wide settings; run in one project.");
  const tagline = `Made slowly ${uniqueId()}`;
  await signIn(page, "owner@example.com");
  await page.goto("/admin/settings/brand");
  try {
    await page.getByLabel("Tagline").fill(tagline);
    const preview = page.getByRole("region", { name: "Live preview" });
    await expect(preview).toContainText(tagline);

    // A new logo.
    await page
      .getByLabel("Logo", { exact: true })
      .setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: TINY_PNG });
    await expect(page.getByRole("button", { name: "Replace logo", exact: true })).toBeVisible();

    // New colors, with a live preview.
    await page.getByLabel("Primary", { exact: true }).fill("#0e7490");
    await page.getByLabel("Accent", { exact: true }).fill("#7a3cb8");
    await expect
      .poll(() => preview.evaluate((el) => getComputedStyle(el).getPropertyValue("--primary")))
      .toBe("#0e7490");

    // Unreadable text gets a warning (but can still be saved).
    await page.getByLabel("Text", { exact: true }).fill("#f0f0f0");
    await expect(page.getByText("Some text may be hard to read")).toBeVisible();
    await page.getByLabel("Text", { exact: true }).fill("#1c1b19");

    // Bad input is caught before saving.
    await page.getByLabel("Instagram").fill("not a url");
    await page.getByRole("button", { name: "Save brand" }).click();
    await expect(page.getByText(/Invalid URL|valid URL/i).first()).toBeVisible();
    await page.getByLabel("Instagram").fill("");
    await page.getByRole("button", { name: "Save brand" }).click();
    await expect(page.getByText("Brand saved.").first()).toBeVisible();

    const logoUrl = await withDb(async (db) => {
      const { rows } = await db.query(
        `SELECT "brandOverrides"->'logo'->>'default' AS url FROM "StoreSettings" LIMIT 1`,
      );
      return rows[0].url as string;
    });
    expect(logoUrl).toBeTruthy();

    await page.goto("/");
    const theme = await page.evaluate(() => {
      const style = getComputedStyle(document.documentElement);
      return {
        primary: style.getPropertyValue("--primary").trim(),
        accent: style.getPropertyValue("--accent").trim(),
      };
    });
    expect(theme).toEqual({ primary: "#0e7490", accent: "#7a3cb8" });
    const headerLogo = visible(page.getByRole("banner").getByRole("img").first());
    await expect(headerLogo).toHaveAttribute("src", new RegExp(encodeURIComponent(logoUrl)));
    await expect(page.getByRole("contentinfo")).toContainText(tagline);
  } finally {
    await page.goto("/admin/settings/brand");
    // Wait for the editor before asking whether there's anything to reset.
    await expect(page.getByRole("button", { name: "Save brand" })).toBeVisible();
    const reset = page.getByRole("button", { name: "Reset to defaults" });
    if (await reset.isVisible()) {
      await reset.click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Reset brand" }).click();
      await expect(page.getByText("Brand reset to the defaults.")).toBeVisible();
    }
  }
});

test("staff: cannot open settings or staff management", async ({ page }) => {
  await signIn(page, "staff@example.com");
  await expect(page).toHaveURL(/\/admin$/);
  await expect(visible(page.getByRole("heading", { name: "Dashboard" }))).toBeVisible();
  // The admin menu (a sheet on small screens) has no way in.
  const openMenu = page.getByRole("button", { name: "Open admin menu" });
  const nav = visible(page.getByRole("navigation", { name: "Admin" }));
  if (await openMenu.isVisible()) {
    // A click before the page has hydrated does nothing, so retry until the menu opens.
    await expect(async () => {
      // Only click while it's closed: a second click would close it again.
      if (!(await nav.isVisible())) await openMenu.click();
      await expect(nav).toBeVisible({ timeout: 2_000 });
    }).toPass();
  }
  await expect(nav.getByRole("link", { name: "Orders", exact: true })).toBeVisible();
  await expect(nav.locator('a[href^="/admin/settings"], a[href^="/admin/staff"]')).toHaveCount(0);
  if (await openMenu.isVisible()) await page.keyboard.press("Escape");

  for (const path of [
    "/admin/settings",
    "/admin/settings/brand",
    "/admin/settings/payments",
    "/admin/staff",
  ]) {
    await page.goto(path);
    await expect(visible(page.getByRole("heading", { name: /don.t have access/ }))).toBeVisible();
  }
});
