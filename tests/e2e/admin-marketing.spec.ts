import { expect, test, type Page } from "@playwright/test";

import {
  createTestProduct,
  setClientIp,
  signIn,
  signUp,
  uniqueId,
  uniqueUser,
  visible,
  withDb,
} from "./helpers";

/**
 * Admin, Phase 5c (part 1): discounts, review moderation and abandoned-checkout
 * recovery. Each test uses its own product, codes and emails, and removes them.
 */

const cleanup = {
  productIds: [] as string[],
  emails: [] as string[],
  codes: [] as string[],
};

test.afterEach(async () => {
  const { productIds, emails, codes } = cleanup;
  await withDb(async (db) => {
    await db.query(`DELETE FROM "Order" WHERE email = ANY($1)`, [emails]);
    await db.query(`DELETE FROM "Cart" WHERE email = ANY($1)`, [emails]);
    await db.query(`DELETE FROM "User" WHERE email = ANY($1)`, [emails]);
    await db.query(`DELETE FROM "Discount" WHERE code = ANY($1)`, [codes]);
    await db.query(`DELETE FROM "Product" WHERE id = ANY($1)`, [productIds]);
  });
  cleanup.productIds = [];
  cleanup.emails = [];
  cleanup.codes = [];
});

async function testProduct(stock = 10) {
  const title = `Marketing Test ${uniqueId()}`;
  const product = await createTestProduct({ title, stock });
  cleanup.productIds.push(product.productId);
  return { ...product, title };
}

async function randomIp(page: Page) {
  await setClientIp(
    page,
    `10.7.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`,
  );
}

/** Add one unit to the cart and fill in the checkout up to payment. */
async function startCheckout(page: Page, slug: string, email: string) {
  await randomIp(page);
  await page.goto(`/products/${slug}`);
  await visible(page.getByRole("button", { name: "Add to cart" })).click();
  await expect(visible(page.getByRole("dialog", { name: "Your cart" }))).toBeVisible();
  await page.goto("/checkout");
  const field = (label: string) => visible(page.getByLabel(label, { exact: true }));
  await field("Email").fill(email);
  await field("Country").first().selectOption("US");
  await field("First name").fill("Pat");
  await field("Last name").fill("Buyer");
  await field("Address").fill("1 Market St");
  await field("City").fill("San Francisco");
  await field("State").selectOption("US-CA");
  await field("Postal code").fill("94105");
  await expect(visible(page.getByRole("radio", { name: /Standard/ }))).toBeChecked();
}

async function pay(page: Page) {
  await visible(page.getByRole("button", { name: "Continue to payment" })).click();
  await page.getByRole("button", { name: /^Pay / }).click();
  await expect(page.getByRole("heading", { name: "Thank you for your order!" })).toBeVisible();
}

test.describe("discounts", () => {
  test("create a product code, use it at checkout, then turn it off", async ({ page, browser }) => {
    test.slow(); // full admin flow plus storefront checkouts
    const product = await testProduct();
    const code = `E2E${uniqueId()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")}`.slice(0, 20);
    cleanup.codes.push(code);

    await signIn(page, "admin@example.com");
    await page.goto("/admin/discounts/new");
    const field = (label: string) => visible(page.getByLabel(label, { exact: true }));
    await field("Code").fill(code.toLowerCase());
    await field("Internal name").fill("E2E ten percent");
    await field("Percentage off").fill("10");
    await field("Products").selectOption("PRODUCTS");
    await visible(page.getByPlaceholder("Search products by title or SKU")).fill(product.title);
    await visible(page.getByRole("option", { name: new RegExp(product.title) })).click();
    await expect(
      visible(page.getByRole("list", { name: "Chosen products" })).getByText(product.title),
    ).toBeVisible();
    await expect(visible(page.getByText("10% off on 1 product"))).toBeVisible();
    await visible(page.getByRole("button", { name: "Create discount" })).click();
    await expect(page).toHaveURL(/\/admin\/discounts\/[\w-]+$/);
    await expect(visible(page.getByRole("heading", { name: code }))).toBeVisible();

    await page.goto(`/admin/discounts?q=${code}`);
    const row = visible(page.getByRole("row", { name: new RegExp(code) }));
    await expect(row.getByText("Active", { exact: true })).toBeVisible();

    // A shopper uses it.
    const email = `disc-${uniqueId()}@example.com`;
    cleanup.emails.push(email);
    const shopper = await browser.newContext();
    const shop = await shopper.newPage();
    await startCheckout(shop, product.slug, email);
    await visible(shop.getByLabel("Discount code")).fill(code);
    await visible(shop.getByRole("button", { name: "Apply" })).click();
    await expect(visible(shop.getByRole("button", { name: `Remove code ${code}` }))).toBeVisible();
    await pay(shop);
    await shopper.close();
    await expect
      .poll(() =>
        withDb(async (db) => {
          const { rows } = await db.query(
            `SELECT d."usageCount" FROM "Discount" d WHERE d.code = $1`,
            [code],
          );
          return rows[0]?.usageCount;
        }),
      )
      .toBe(1);

    // Turn it off: the code stops working.
    await row.getByRole("link", { name: code }).click();
    await visible(page.getByRole("checkbox", { name: /Turned on/ })).uncheck();
    await visible(page.getByRole("button", { name: "Save discount" })).click();
    await expect(visible(page.getByText("Off", { exact: true }).first())).toBeVisible();
    const performance = visible(page.getByRole("region", { name: "Performance" }));
    await expect(performance.getByRole("list", { name: "Recent orders" })).toBeVisible();

    const later = await browser.newContext();
    const shop2 = await later.newPage();
    const email2 = `disc2-${uniqueId()}@example.com`;
    cleanup.emails.push(email2);
    await startCheckout(shop2, product.slug, email2);
    await visible(shop2.getByLabel("Discount code")).fill(code);
    await visible(shop2.getByRole("button", { name: "Apply" })).click();
    await expect(
      visible(shop2.getByRole("alert")).filter({ hasText: /isn.t active|isn.t valid/ }),
    ).toBeVisible();
    await later.close();
  });

  test("validates the form and shows scheduled discounts", async ({ page }) => {
    const code = `SOON${uniqueId()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")}`.slice(0, 20);
    cleanup.codes.push(code);
    await signIn(page, "admin@example.com");
    await page.goto("/admin/discounts/new");
    const field = (label: string) => visible(page.getByLabel(label, { exact: true }));
    await visible(page.getByRole("button", { name: "Create discount" })).click();
    await expect(visible(page.getByText("Enter a percentage like 15 or 12.5."))).toBeVisible();

    await field("Code").fill(code);
    await field("Internal name").fill("Starts next month");
    await field("Type").selectOption("FREE_SHIPPING");
    const next = new Date(Date.now() + 30 * 86_400_000);
    const local = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-${String(next.getDate()).padStart(2, "0")}T09:00`;
    await field("Starts").fill(local);
    await visible(page.getByRole("button", { name: "Create discount" })).click();
    await expect(page).toHaveURL(/\/admin\/discounts\/[\w-]+$/);
    await expect(visible(page.getByText("Scheduled", { exact: true }))).toBeVisible();

    // The same code can't be used twice.
    await page.goto("/admin/discounts/new");
    await field("Code").fill(code);
    await field("Internal name").fill("Duplicate");
    await field("Percentage off").fill("5");
    await visible(page.getByRole("button", { name: "Create discount" })).click();
    await expect(visible(page.getByText(/already uses this code/))).toBeVisible();
  });
});

test.describe("reviews", () => {
  test("a customer reviews a product; the admin publishes, replies and hides it", async ({
    page,
    browser,
  }) => {
    test.slow(); // full admin flow plus storefront checkouts
    const product = await testProduct();
    const customer = uniqueUser("reviewer");
    cleanup.emails.push(customer.email);
    const body = `Soft fabric and a great fit ${uniqueId()}`;

    const ctx = await browser.newContext();
    const shop = await ctx.newPage();
    await signUp(shop, customer);
    await expect(shop).not.toHaveURL(/sign-up/);
    await shop.goto(`/products/${product.slug}`);
    await visible(shop.getByRole("button", { name: "Write a review" })).click();
    const form = visible(shop.getByRole("form", { name: "Write a review" }));
    await form.getByRole("radio", { name: "4 stars" }).check({ force: true });
    await form.getByLabel("Title (optional)").fill("Love it");
    await form.getByLabel("Your review", { exact: true }).fill(body);
    await form.getByRole("button", { name: "Submit review" }).click();
    await expect(visible(shop.getByText(/appear once the store has approved it/))).toBeVisible();
    // Not public yet.
    await shop.reload();
    await expect(visible(shop.getByText(body))).toHaveCount(0);
    await expect(visible(shop.getByText("Your review is waiting for approval."))).toBeVisible();

    await signIn(page, "admin@example.com");
    await page.goto(`/admin/reviews?status=PENDING&q=${encodeURIComponent(product.title)}`);
    const review = visible(page.getByRole("article", { name: /Review by/ })).filter({
      hasText: body,
    });
    await expect(review.getByText("Pending", { exact: true })).toBeVisible();
    await review.getByRole("button", { name: "Publish" }).click();
    await expect(visible(page.getByText("1 review published."))).toBeVisible();

    await page.goto(`/admin/reviews?q=${encodeURIComponent(product.title)}`);
    await review.getByRole("button", { name: "Reply" }).click();
    const dialog = visible(page.getByRole("dialog", { name: /Reply to/ }));
    await dialog.getByLabel("Reply").fill("Thank you for the kind words!");
    await dialog.getByRole("button", { name: "Save reply" }).click();
    await expect(dialog).toBeHidden();

    const anon = await browser.newContext();
    const visitor = await anon.newPage();
    await visitor.goto(`/products/${product.slug}`);
    await expect(visible(visitor.getByText(body))).toBeVisible();
    await expect(visible(visitor.getByText("Thank you for the kind words!"))).toBeVisible();
    await expect(visible(visitor.getByText(/Based on 1 review/))).toBeVisible();
    await expect(visible(visitor.getByRole("link", { name: "Sign in" }).last())).toBeVisible();
    const rating = await withDb(async (db) => {
      const { rows } = await db.query(
        `SELECT "ratingAvg", "ratingCount" FROM "Product" WHERE id = $1`,
        [product.productId],
      );
      return rows[0];
    });
    expect(rating).toMatchObject({ ratingAvg: 4, ratingCount: 1 });

    // Hide it again.
    await review.getByRole("button", { name: "Hide" }).click();
    await expect(visible(page.getByText("1 review hidden."))).toBeVisible();
    await visitor.reload();
    await expect(visible(visitor.getByText(body))).toHaveCount(0);
    await expect(visible(visitor.getByText("No reviews yet."))).toBeVisible();
    await anon.close();
    await ctx.close();
  });
});

test.describe("abandoned checkouts", () => {
  test("a cart reload during the restore doesn't wipe the restored cart", async ({ browser }) => {
    const product = await testProduct();
    const email = `restore-${uniqueId()}@example.com`;
    cleanup.emails.push(email);
    const first = await browser.newContext();
    await startCheckout(await first.newPage(), product.slug, email);
    const token = `e2e-restore-${uniqueId()}-${uniqueId()}-${uniqueId()}`;
    await expect
      .poll(() =>
        withDb(async (db) => {
          const { rowCount } = await db.query(
            `UPDATE "Cart" SET "recoveryToken" = $1 WHERE email = $2 AND "userId" IS NULL AND "checkoutStartedAt" IS NOT NULL`,
            [token, email],
          );
          return rowCount;
        }),
      )
      .toBe(1);
    await first.close();

    // While the restore is on its way, something asks the cart to reload (in real life:
    // the header's sign-in state arriving late). That reload read the still-empty cart,
    // and its answer used to wipe the restored one.
    const second = await browser.newContext();
    const back = await second.newPage();
    await randomIp(back);
    let reloaded = false;
    await back.route("**/cart/recover/**", async (route) => {
      if (route.request().method() === "POST" && route.request().postData()?.includes(token)) {
        reloaded = true;
        await back.evaluate(() => window.dispatchEvent(new Event("cart:refresh")));
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
      await route.continue();
    });
    await back.goto(`/cart/recover/${token}`);
    await expect(back).toHaveURL(/\/checkout$/);
    expect(reloaded).toBe(true);
    await expect(visible(back.getByText(product.title).first())).toBeVisible();
    await back.reload();
    await expect(visible(back.getByText(product.title).first())).toBeVisible();
    await second.close();
  });

  test("a guest leaves checkout, gets a reminder, restores the cart and orders", async ({
    page,
    browser,
  }) => {
    test.slow(); // full admin flow plus storefront checkouts
    const product = await testProduct();
    const email = `abandon-${uniqueId()}@example.com`;
    cleanup.emails.push(email);

    const first = await browser.newContext();
    const shop = await first.newPage();
    await startCheckout(shop, product.slug, email);
    let cartId: string | null = null;
    await expect
      .poll(async () => {
        cartId = await withDb(async (db) => {
          const { rows } = await db.query(
            `SELECT id FROM "Cart" WHERE email = $1 AND "userId" IS NULL AND "checkoutStartedAt" IS NOT NULL`,
            [email],
          );
          return (rows[0]?.id as string | undefined) ?? null;
        });
        return cartId;
      })
      .not.toBeNull();
    await first.close(); // the shopper leaves

    // Two hours pass.
    await withDb((db) =>
      db.query(`UPDATE "Cart" SET "updatedAt" = now() - interval '2 hours' WHERE id = $1`, [
        cartId,
      ]),
    );

    await signIn(page, "admin@example.com");
    await page.goto(`/admin/abandoned-checkouts?q=${encodeURIComponent(email)}`);
    const row = visible(page.getByRole("row", { name: new RegExp(email) }));
    await expect(row).toContainText(`1 × ${product.title}`); // the cart column is hidden on phones
    await row.getByRole("button", { name: `Send reminder to ${email}` }).click();
    await expect(visible(page.getByText(`Reminder sent to ${email}.`))).toBeVisible();
    await expect(row.getByText("Reminder sent", { exact: true })).toBeVisible();

    const token = await withDb(async (db) => {
      const { rows } = await db.query(
        `SELECT "recoveryToken", "abandonedEmailSentAt" FROM "Cart" WHERE id = $1`,
        [cartId],
      );
      expect(rows[0].abandonedEmailSentAt).not.toBeNull();
      return rows[0].recoveryToken as string;
    });
    expect(token).toMatch(/^[\w-]{30,}$/);

    // A new browser (the email link) gets the cart back and orders.
    const second = await browser.newContext();
    const back = await second.newPage();
    await randomIp(back);
    await back.goto(`/cart/recover/${token}`);
    await expect(back).toHaveURL(/\/checkout$/);
    await expect(visible(back.getByText(product.title).first())).toBeVisible();
    const field = (label: string) => visible(back.getByLabel(label, { exact: true }));
    await field("Email").fill(email);
    await field("Country").first().selectOption("US");
    await field("First name").fill("Pat");
    await field("Last name").fill("Buyer");
    await field("Address").fill("1 Market St");
    await field("City").fill("San Francisco");
    await field("State").selectOption("US-CA");
    await field("Postal code").fill("94105");
    await expect(visible(back.getByRole("radio", { name: /Standard/ }))).toBeChecked();
    await pay(back);
    await second.close();

    await expect
      .poll(() =>
        withDb(async (db) => {
          const { rows } = await db.query(`SELECT "recoveredOrderId" FROM "Cart" WHERE id = $1`, [
            cartId,
          ]);
          return rows[0]?.recoveredOrderId ?? null;
        }),
      )
      .not.toBeNull();
    await page.goto(`/admin/abandoned-checkouts?status=recovered&q=${encodeURIComponent(email)}`);
    await expect(
      visible(page.getByRole("row", { name: new RegExp(email) })).getByText("Recovered"),
    ).toBeVisible();

    // An old link no longer restores anything.
    const third = await browser.newContext();
    const stale = await third.newPage();
    await stale.goto(`/cart/recover/not-a-real-token-1234567890`);
    await expect(
      visible(stale.getByRole("heading", { name: "This link has expired" })),
    ).toBeVisible();
    await third.close();
  });

  test("reminder settings are validated and saved", async ({ page }) => {
    await signIn(page, "admin@example.com");
    await page.goto("/admin/abandoned-checkouts");
    const before = await withDb(async (db) => {
      const { rows } = await db.query(
        `SELECT "abandonedCartEmailEnabled" AS enabled, "abandonedCartDelayHours" AS hours FROM "StoreSettings" WHERE id = 1`,
      );
      return rows[0] as { enabled: boolean; hours: number };
    });
    try {
      const delay = visible(page.getByLabel("Send after (hours)"));
      await delay.fill("200");
      await visible(page.getByRole("button", { name: "Save", exact: true })).click();
      await expect(visible(page.getByText(/within 72 hours/))).toBeVisible();
      await delay.fill("6");
      await visible(page.getByRole("checkbox", { name: /Email shoppers who leave/ })).check();
      await visible(page.getByRole("button", { name: "Save", exact: true })).click();
      await expect(visible(page.getByText("Reminders turned on."))).toBeVisible();
      const after = await withDb(async (db) => {
        const { rows } = await db.query(
          `SELECT "abandonedCartEmailEnabled" AS enabled, "abandonedCartDelayHours" AS hours FROM "StoreSettings" WHERE id = 1`,
        );
        return rows[0];
      });
      expect(after).toEqual({ enabled: true, hours: 6 });
    } finally {
      await withDb((db) =>
        db.query(
          `UPDATE "StoreSettings" SET "abandonedCartEmailEnabled" = $1, "abandonedCartDelayHours" = $2 WHERE id = 1`,
          [before.enabled, before.hours],
        ),
      );
    }
  });
});

test("staff moderate reviews but can't manage marketing", async ({ page }) => {
  await signIn(page, "staff@example.com");
  await page.goto("/admin/reviews");
  await expect(visible(page.getByRole("heading", { name: "Reviews", level: 1 }))).toBeVisible();
  await expect(page.getByRole("link", { name: "Discounts" })).toHaveCount(0);
  await page.goto("/admin/discounts");
  await expect(visible(page.getByRole("heading", { name: /don.t have access/ }))).toBeVisible();
  await page.goto("/admin/abandoned-checkouts");
  await expect(visible(page.getByRole("heading", { name: /don.t have access/ }))).toBeVisible();
});
