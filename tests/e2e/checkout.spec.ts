import { expect, test, type Page } from "@playwright/test";

import { setClientIp, signUp, uniqueUser, visible, withDb } from "./helpers";

/**
 * Checkout with the built-in test payment provider (no Stripe keys needed).
 * Each test uses its own product, so parallel runs never fight over stock.
 */

async function addToCart(page: Page, slug: string) {
  await page.goto(`/products/${slug}`);
  await visible(page.getByRole("button", { name: "Add to cart" })).click();
  await expect(visible(page.getByRole("dialog", { name: "Your cart" }))).toBeVisible();
  await page.keyboard.press("Escape");
}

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

async function orderByEmail(email: string) {
  return withDb(async (db) => {
    const { rows } = await db.query(
      `SELECT id, number, status, "paymentStatus", "totalCents", "discountCents", "taxCents"
       FROM "Order" WHERE email = $1 ORDER BY "createdAt" DESC LIMIT 1`,
      [email],
    );
    return rows[0] as
      | {
          id: string;
          number: number;
          status: string;
          paymentStatus: string;
          totalCents: number;
          discountCents: number;
          taxCents: number;
        }
      | undefined;
  });
}

async function movements(orderId: string) {
  return withDb(async (db) => {
    const { rows } = await db.query(
      `SELECT reason, delta FROM "InventoryMovement" WHERE "orderId" = $1 ORDER BY "createdAt"`,
      [orderId],
    );
    return rows as { reason: string; delta: number }[];
  });
}

/** Seeded products these tests buy; every run uses some up. */
const PURCHASED = ["enamel-camp-mug", "greeting-card-set", "packing-cubes", "brass-pen"];

test.describe("checkout", () => {
  // Only ever raises stock, so tests running alongside aren't affected.
  test.beforeAll(async () => {
    await withDb((db) =>
      db.query(
        `UPDATE "ProductVariant" SET stock = 50
         WHERE stock < 50 AND "productId" IN (SELECT id FROM "Product" WHERE slug = ANY($1))`,
        [PURCHASED],
      ),
    );
  });

  test("guest pays with a discount code and gets a confirmed order", async ({ page }) => {
    const user = uniqueUser("checkout");
    await setClientIp(page, user.ip);
    await addToCart(page, "enamel-camp-mug");

    await page.goto("/checkout");
    await visible(page.getByLabel("Email", { exact: true })).fill(user.email);
    await fillAddress(page);
    await expect(visible(page.getByRole("radio", { name: /Standard/ }))).toBeChecked();

    // Tax for California appears once the state is known.
    await expect(visible(page.getByText(/California sales tax/))).toBeVisible();
    const totalBefore = await visible(page.getByTestId("checkout-total")).first().textContent();

    await visible(page.getByLabel("Discount code")).fill("welcome10");
    await visible(page.getByRole("button", { name: "Apply" })).click();
    await expect(visible(page.getByText("Discount (WELCOME10)"))).toBeVisible();
    await expect(visible(page.getByTestId("checkout-total")).first()).not.toHaveText(totalBefore!);

    await visible(page.getByRole("button", { name: "Continue to payment" })).click();
    await expect(page).toHaveURL(/\/checkout\/test-payment\//);
    await page.getByRole("button", { name: /^Pay / }).click();

    await expect(page).toHaveURL(/\/order\/[\w-]+\?from=checkout/);
    await expect(page.getByRole("heading", { name: "Thank you for your order!" })).toBeVisible();
    await expect(page.getByText(user.email, { exact: true })).toBeVisible();
    // Bought items leave the cart.
    await expect(page.getByTestId("cart-count")).toHaveCount(0);

    const order = await orderByEmail(user.email);
    expect(order).toMatchObject({ status: "PAID", paymentStatus: "PAID" });
    expect(order!.discountCents).toBeGreaterThan(0);
    expect(order!.taxCents).toBeGreaterThan(0);
    expect(await movements(order!.id)).toEqual([{ reason: "ORDER_PLACED", delta: -1 }]);
  });

  test("cancelling on the payment page releases the stock and keeps the cart", async ({ page }) => {
    const user = uniqueUser("cancel");
    await setClientIp(page, user.ip);
    await addToCart(page, "packing-cubes");

    await page.goto("/checkout");
    await visible(page.getByLabel("Email", { exact: true })).fill(user.email);
    await fillAddress(page);
    await expect(visible(page.getByRole("radio", { name: /Standard/ }))).toBeChecked();
    await visible(page.getByRole("button", { name: "Continue to payment" })).click();
    await expect(page).toHaveURL(/\/checkout\/test-payment\//);

    // A declined card shows an error and lets the shopper try again.
    await page.getByRole("button", { name: "Simulate a declined card" }).click();
    await expect(page.getByText(/card was declined/)).toBeVisible();

    await page.getByRole("button", { name: "Cancel and return to the store" }).click();
    await expect(page).toHaveURL(/\/checkout$/);
    await expect(visible(page.getByText(/Payment cancelled/))).toBeVisible();
    await expect(visible(page.getByTestId("checkout-line"))).toHaveCount(1);

    const order = await orderByEmail(user.email);
    expect(order).toMatchObject({ status: "CANCELLED", paymentStatus: "UNPAID" });
    expect(await movements(order!.id)).toEqual([
      { reason: "ORDER_PLACED", delta: -1 },
      { reason: "ORDER_CANCELLED", delta: 1 },
    ]);
  });

  test("signed-in customer's order shows up in their account", async ({ page }) => {
    const user = uniqueUser("account-order");
    await signUp(page, user);
    await expect(page).toHaveURL(/\/account/);
    await addToCart(page, "greeting-card-set");

    await page.goto("/checkout");
    await expect(visible(page.getByText(`Signed in as ${user.email}`))).toBeVisible();
    await fillAddress(page);
    await expect(visible(page.getByLabel("Save this address to my account"))).toBeChecked();
    await expect(visible(page.getByRole("radio", { name: /Standard/ }))).toBeChecked();
    await visible(page.getByRole("button", { name: "Continue to payment" })).click();
    await page.getByRole("button", { name: /^Pay / }).click();
    await expect(page.getByRole("heading", { name: "Thank you for your order!" })).toBeVisible();

    const order = await orderByEmail(user.email);
    await visible(page.getByRole("link", { name: "View in your account" })).click();
    await expect(page).toHaveURL(new RegExp(`/account/orders/${order!.number}$`));
    await expect(page.getByText("Greeting Card Set").first()).toBeVisible();

    await page.goto("/account/addresses");
    await expect(visible(page.getByText("1 Market St")).first()).toBeVisible();
  });

  test("an item that sells out during checkout stops the order", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "chromium", "Changes shared stock; run in one project.");
    const user = uniqueUser("soldout");
    await setClientIp(page, user.ip);
    await addToCart(page, "desk-organizer");

    await page.goto("/checkout");
    await visible(page.getByLabel("Email", { exact: true })).fill(user.email);
    await fillAddress(page);
    await expect(visible(page.getByRole("radio", { name: /Standard/ }))).toBeChecked();

    const setStock = (stock: number) =>
      withDb((db) =>
        db.query(
          `UPDATE "ProductVariant" SET stock = $1
           WHERE "productId" = (SELECT id FROM "Product" WHERE slug = 'desk-organizer')`,
          [stock],
        ),
      );
    const original = await withDb(async (db) => {
      const { rows } = await db.query(
        `SELECT v.stock FROM "ProductVariant" v JOIN "Product" p ON p.id = v."productId"
         WHERE p.slug = 'desk-organizer'`,
      );
      return rows[0].stock as number;
    });
    // Let the summary settle first, so the stock changes between quote and order.
    const pay = visible(page.getByRole("button", { name: "Continue to payment" }));
    await expect(pay).toBeEnabled();
    await setStock(0);
    try {
      await pay.click();
      await expect(visible(page.getByText(/Some items in your cart changed/))).toBeVisible();
      await expect(page.getByText(/sold out/).first()).toBeVisible();
      await expect(page).toHaveURL(/\/checkout$/);
      expect(await orderByEmail(user.email)).toBeUndefined();
    } finally {
      await setStock(original);
    }
  });

  test("shows a clear error for an invalid code and an empty cart", async ({ page }) => {
    const user = uniqueUser("badcode");
    await setClientIp(page, user.ip);
    await page.goto("/checkout");
    await expect(visible(page.getByText("Your cart is empty."))).toBeVisible();

    await addToCart(page, "brass-pen");
    await page.goto("/checkout");
    await visible(page.getByLabel("Discount code")).fill("NOT-A-CODE");
    await visible(page.getByRole("button", { name: "Apply" })).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "That code isn't valid." }),
    ).toBeVisible();
  });

  test("webhook endpoint refuses unsigned calls", async ({ request }) => {
    const response = await request.post("/api/webhooks/stripe", {
      data: { type: "checkout.session.completed" },
    });
    // 400 with Stripe configured (bad signature), 503 without it.
    expect([400, 503]).toContain(response.status());
  });
});
