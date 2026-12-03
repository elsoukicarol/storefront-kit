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
 * Admin, Phase 5b: orders (fulfil, refund, cancel), manual orders with a
 * payment link, customers, and shipping/tax/payment settings. Each test uses
 * its own product and email, and removes what it created.
 */

const cleanup = {
  productIds: [] as string[],
  emails: [] as string[],
  zoneNames: [] as string[],
  taxCountries: [] as string[],
};

test.afterEach(async () => {
  const { productIds, emails, zoneNames, taxCountries } = cleanup;
  await withDb(async (db) => {
    await db.query(`DELETE FROM "Order" WHERE email = ANY($1)`, [emails]);
    await db.query(`DELETE FROM "User" WHERE email = ANY($1)`, [emails]);
    await db.query(`DELETE FROM "Product" WHERE id = ANY($1)`, [productIds]);
    await db.query(`DELETE FROM "ShippingZone" WHERE name = ANY($1)`, [zoneNames]);
    await db.query(`DELETE FROM "TaxRate" WHERE country = ANY($1)`, [taxCountries]);
  });
  cleanup.productIds = [];
  cleanup.emails = [];
  cleanup.zoneNames = [];
  cleanup.taxCountries = [];
});

async function testProduct(stock: number) {
  const title = `Order Test ${uniqueId()}`;
  const product = await createTestProduct({ title, stock });
  cleanup.productIds.push(product.productId);
  return { ...product, title };
}

const stockOf = (variantId: string) =>
  withDb(async (db) => {
    const { rows } = await db.query(`SELECT stock FROM "ProductVariant" WHERE id = $1`, [
      variantId,
    ]);
    return rows[0].stock as number;
  });

async function orderByEmail(email: string) {
  return withDb(async (db) => {
    const { rows } = await db.query(
      `SELECT id, number, status, "paymentStatus", "paymentMethod", source, "accessToken",
              "refundedCents", "totalCents"
       FROM "Order" WHERE email = $1 ORDER BY "createdAt" DESC LIMIT 1`,
      [email],
    );
    return rows[0] as {
      id: string;
      number: number;
      status: string;
      paymentStatus: string;
      paymentMethod: string;
      source: string;
      accessToken: string;
      refundedCents: number;
      totalCents: number;
    };
  });
}

const movements = (orderId: string) =>
  withDb(async (db) => {
    const { rows } = await db.query(
      `SELECT reason, delta FROM "InventoryMovement" WHERE "orderId" = $1 ORDER BY "createdAt"`,
      [orderId],
    );
    return rows as { reason: string; delta: number }[];
  });

/** A guest buys one unit through the storefront and pays on the test payment page. */
async function buyAsGuest(page: Page, slug: string, email: string) {
  await setClientIp(
    page,
    `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`,
  );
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
  await visible(page.getByRole("button", { name: "Continue to payment" })).click();
  await page.getByRole("button", { name: /^Pay / }).click();
  await expect(page.getByRole("heading", { name: "Thank you for your order!" })).toBeVisible();
}

/** Build a draft order in the admin for one unit of a product. */
async function createDraft(page: Page, productTitle: string, email: string) {
  await page.goto("/admin/orders/new");
  await visible(page.getByPlaceholder("Search products by name or SKU")).fill(productTitle);
  await visible(page.getByRole("option", { name: new RegExp(productTitle) })).click();
  const field = (label: string) => visible(page.getByLabel(label, { exact: true }));
  await field("Email").fill(email);
  await field("Country").selectOption("US");
  await field("First name").fill("Sam");
  await field("Last name").fill("Phone");
  await field("Address").fill("2 Main St");
  await field("City").fill("Los Angeles");
  await field("State / province").selectOption("US-CA");
  await field("Postal code").fill("90001");
  await expect(visible(page.getByTestId("draft-total"))).not.toHaveText("—");
  await expect(visible(page.getByRole("radio", { name: /Standard/ }))).toBeChecked();
  await visible(page.getByRole("button", { name: "Create draft" })).click();
  await expect(page).toHaveURL(/\/admin\/orders\/\d+$/);
  await expect(visible(page.getByRole("heading", { name: /^Draft / }))).toBeVisible();
}

test.describe("admin orders", () => {
  test("fulfil an order with tracking, refund it, and the stock comes back", async ({
    page,
    browser,
  }) => {
    const product = await testProduct(5);
    const email = `buyer-${uniqueId()}@example.com`;
    cleanup.emails.push(email);

    const shopper = await browser.newContext();
    await buyAsGuest(await shopper.newPage(), product.slug, email);
    await shopper.close();
    const order = await orderByEmail(email);
    expect(order).toMatchObject({ status: "PAID", paymentStatus: "PAID" });
    expect(await stockOf(product.variantId)).toBe(4);

    await signIn(page, "admin@example.com");
    // Find it with the global search.
    await visible(page.getByRole("searchbox", { name: "Search the admin" })).fill(email);
    await page.keyboard.press("Enter");
    await visible(page.getByRole("link", { name: new RegExp(`#${order.number}`) })).click();
    await expect(page).toHaveURL(new RegExp(`/admin/orders/${order.number}$`));

    await visible(page.getByRole("button", { name: "Start processing" })).click();
    await expect(visible(page.getByText("Processing", { exact: true }))).toBeVisible();

    await visible(page.getByRole("button", { name: "Add tracking & ship" })).click();
    const ship = visible(page.getByRole("dialog", { name: "Ship this order" }));
    await ship.getByLabel("Carrier").selectOption("ups");
    await ship.getByLabel("Tracking number").fill("1Z999AA10123456784");
    await ship.getByRole("button", { name: "Mark as shipped" }).click();
    await expect(ship).toBeHidden();
    await expect(visible(page.getByText("Shipped", { exact: true }).first())).toBeVisible();
    await expect(visible(page.getByText("1Z999AA10123456784").first())).toBeVisible();
    await expect
      .poll(() =>
        withDb(async (db) => {
          const { rows } = await db.query(
            `SELECT 1 FROM "OrderEvent" WHERE "orderId" = $1 AND type = 'EMAIL_SENT' AND message LIKE 'Shipping confirmation%'`,
            [order.id],
          );
          return rows.length;
        }),
      )
      .toBe(1);

    await visible(page.getByRole("button", { name: "Refund", exact: true })).click();
    const refund = visible(page.getByRole("dialog", { name: "Refund" }));
    await refund.getByRole("button", { name: "Select everything" }).click();
    await expect(refund.getByLabel("Put the selected items back in stock")).toBeChecked();
    await refund.getByLabel("Reason (optional)").fill("Arrived damaged");
    await refund.getByRole("button", { name: /^Refund \$/ }).click();
    await expect(refund).toBeHidden();
    await expect(visible(page.getByText("Refunded", { exact: true }).first())).toBeVisible();

    expect(await orderByEmail(email)).toMatchObject({
      paymentStatus: "REFUNDED",
      refundedCents: order.totalCents,
    });
    expect(await stockOf(product.variantId)).toBe(5);
    expect(await movements(order.id)).toEqual([
      { reason: "ORDER_PLACED", delta: -1 },
      { reason: "REFUND_RESTOCK", delta: 1 },
    ]);

    // Printable documents.
    for (const doc of ["invoice", "packing-slip"]) {
      const response = await page.request.get(`/api/admin/orders/${order.number}/${doc}`);
      expect(response.status()).toBe(200);
      expect(response.headers()["content-type"]).toBe("application/pdf");
      expect((await response.body()).subarray(0, 4).toString()).toBe("%PDF");
    }
  });

  test("a manual order is paid through its payment link", async ({ page, browser }) => {
    const product = await testProduct(3);
    const email = `phone-${uniqueId()}@example.com`;
    cleanup.emails.push(email);

    await signIn(page, "admin@example.com");
    await createDraft(page, product.title, email);
    expect(await stockOf(product.variantId)).toBe(3); // drafts hold no stock

    await visible(page.getByRole("button", { name: "Send payment link" })).click();
    await visible(page.getByRole("alertdialog")).getByRole("button", { name: "Send link" }).click();
    await expect(visible(page.getByText("Pending", { exact: true }))).toBeVisible();
    await expect(visible(page.getByText(/Waiting for the customer to pay online/))).toBeVisible();
    expect(await stockOf(product.variantId)).toBe(2);

    const order = await orderByEmail(email);
    expect(order).toMatchObject({ status: "PENDING", source: "ADMIN", paymentMethod: "STRIPE" });

    const customer = await browser.newContext();
    const shopper = await customer.newPage();
    await shopper.goto(`/order/${order.accessToken}`);
    await expect(
      shopper.getByRole("heading", { name: "Your order is ready to pay" }),
    ).toBeVisible();
    await shopper.getByRole("link", { name: "Pay now" }).click();
    await expect(shopper).toHaveURL(/\/checkout\/test-payment\//);
    await shopper.getByRole("button", { name: /^Pay / }).click();
    await expect(shopper.getByRole("heading", { name: "Thank you for your order!" })).toBeVisible();
    await customer.close();

    expect(await orderByEmail(email)).toMatchObject({ status: "PAID", paymentStatus: "PAID" });
    expect(await stockOf(product.variantId)).toBe(2);
  });

  test("record a payment for a draft, then cancel it with a refund", async ({ page }) => {
    const product = await testProduct(4);
    const email = `cash-${uniqueId()}@example.com`;
    cleanup.emails.push(email);

    await signIn(page, "admin@example.com");
    await createDraft(page, product.title, email);
    await visible(page.getByRole("button", { name: "Mark as paid" })).click();
    await visible(page.getByRole("alertdialog"))
      .getByRole("button", { name: "Mark as paid" })
      .click();
    await expect(visible(page.getByRole("heading", { name: /^Order / }))).toBeVisible();
    expect(await stockOf(product.variantId)).toBe(3);
    expect(await orderByEmail(email)).toMatchObject({
      status: "PAID",
      paymentStatus: "PAID",
      paymentMethod: "MANUAL",
    });

    await visible(page.getByRole("button", { name: "Cancel order" })).click();
    const dialog = visible(page.getByRole("dialog", { name: "Cancel this order?" }));
    await expect(dialog.getByLabel("Put the items back in stock")).toBeChecked();
    await expect(dialog.getByLabel(/Refund the payment/)).toBeChecked();
    await dialog.getByRole("button", { name: "Cancel order" }).click();
    await expect(dialog).toBeHidden();
    await expect(visible(page.getByText("Cancelled", { exact: true }).first())).toBeVisible();

    const order = await orderByEmail(email);
    expect(order).toMatchObject({ status: "CANCELLED", paymentStatus: "REFUNDED" });
    expect(await stockOf(product.variantId)).toBe(4);
    expect(await movements(order.id)).toEqual([
      { reason: "ORDER_PLACED", delta: -1 },
      { reason: "ORDER_CANCELLED", delta: 1 },
    ]);
  });

  test("staff can fulfil orders but not refund them", async ({ page }) => {
    const number = await withDb(async (db) => {
      const { rows } = await db.query(
        `SELECT number FROM "Order" WHERE status = 'PAID' AND "paymentStatus" = 'PAID' ORDER BY number LIMIT 1`,
      );
      return rows[0]?.number as number | undefined;
    });
    test.skip(!number, "No paid order in the seed data.");
    await signIn(page, "staff@example.com");
    await page.goto(`/admin/orders/${number}`);
    await expect(visible(page.getByRole("button", { name: "Add tracking & ship" }))).toBeVisible();
    await expect(visible(page.getByRole("button", { name: "Refund", exact: true }))).toHaveCount(0);
    await page.goto("/admin/settings/shipping");
    await expect(visible(page.getByRole("heading", { name: /don.t have access/ }))).toBeVisible();
  });

  test("order list filters by status and finds an order by number", async ({ page }) => {
    await signIn(page, "admin@example.com");
    await page.goto("/admin/orders");
    await visible(page.getByRole("link", { name: /^To fulfil/ })).click();
    await expect(page).toHaveURL(/status=open/);
    // The oldest order on the page: seeded, so no parallel test deletes it mid-search.
    const first = visible(page.getByRole("row")).last();
    await expect(
      first
        .getByText(/Paid|Processing/)
        .filter({ visible: true })
        .first(),
    ).toBeVisible();

    const number = (await first.getByRole("link").first().textContent())!.replace(/\D/g, "");
    await visible(page.getByRole("searchbox", { name: /order number/ })).fill(number);
    await expect(page).toHaveURL(new RegExp(`q=${number}`));
    await expect(visible(page.getByRole("row"))).toHaveCount(2);
  });
});

test.describe("admin customers", () => {
  test("look up a customer, add a note and tag, and disable the account", async ({
    page,
    browser,
  }) => {
    const user = uniqueUser("cust");
    cleanup.emails.push(user.email);
    const context = await browser.newContext();
    const customer = await context.newPage();
    await signUp(customer, user);
    // Wait for the account to exist before closing the browser that's creating it.
    await expect(customer).toHaveURL(/\/account/);
    await context.close();

    await signIn(page, "admin@example.com");
    await page.goto(`/admin/customers?q=${encodeURIComponent(user.email)}`);
    await visible(page.getByRole("link", { name: user.name })).click();
    await expect(visible(page.getByRole("heading", { name: user.name }))).toBeVisible();

    await visible(page.getByPlaceholder("Only staff can see notes.")).fill("Prefers phone calls.");
    await visible(page.getByRole("button", { name: "Add a note" })).click();
    await expect(visible(page.getByText("Prefers phone calls."))).toBeVisible();

    await visible(page.getByPlaceholder("Add a tag, e.g. vip")).fill("Wholesale");
    await visible(page.getByRole("button", { name: "Add", exact: true })).click();
    await expect(
      visible(page.getByRole("list", { name: "Tags" }).getByText("wholesale")),
    ).toBeVisible();

    await visible(page.getByRole("button", { name: "Disable account" })).click();
    await visible(page.getByRole("alertdialog"))
      .getByRole("button", { name: "Disable account" })
      .click();
    await expect(visible(page.getByText("Account disabled", { exact: true }))).toBeVisible();

    const row = await withDb(async (db) => {
      const { rows } = await db.query(`SELECT "isActive", tags FROM "User" WHERE email = $1`, [
        user.email,
      ]);
      return rows[0];
    });
    expect(row).toEqual({ isActive: false, tags: ["wholesale"] });
  });

  test("exports the marketing list as CSV", async ({ page }) => {
    await signIn(page, "admin@example.com");
    await page.goto("/admin/customers");
    await visible(page.getByRole("button", { name: "Export" })).click();
    const download = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: /Marketing list/ }).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^customers-marketing-\d{4}-\d{2}-\d{2}\.csv$/);
  });
});

test.describe("admin settings", () => {
  test("add a shipping zone with a rate, and a tax rate", async ({ page }, testInfo) => {
    // Each browser project uses its own country, so parallel runs don't collide.
    const country = testInfo.project.name === "chromium" ? "LI" : "MC";
    const zone = `E2E zone ${uniqueId()}`;
    cleanup.zoneNames.push(zone);
    cleanup.taxCountries.push(country);

    await signIn(page, "admin@example.com");
    await page.goto("/admin/settings/shipping");
    await visible(page.getByRole("button", { name: "Add zone" })).click();
    const zoneDialog = visible(page.getByRole("dialog", { name: "Add a shipping zone" }));
    await zoneDialog.getByLabel("Name").fill(zone);
    await zoneDialog.getByLabel("Countries and regions").fill("XX");
    await zoneDialog.getByRole("button", { name: "Save zone" }).click();
    await expect(zoneDialog.getByText(/Unknown code: XX/)).toBeVisible();
    await zoneDialog.getByLabel("Countries and regions").fill(country.toLowerCase());
    await zoneDialog.getByRole("button", { name: "Save zone" }).click();
    await expect(zoneDialog).toBeHidden();

    const panel = visible(page.getByRole("region", { name: zone }));
    await expect(panel.getByText(/No rates yet/)).toBeVisible();
    await panel.getByRole("button", { name: "Add rate" }).click();
    const rateDialog = visible(page.getByRole("dialog", { name: "Add a rate" }));
    await rateDialog.getByLabel("Name shown at checkout").fill("Courier");
    await rateDialog.getByLabel("Price").fill("12.50");
    await rateDialog.getByRole("button", { name: "Save rate" }).click();
    await expect(rateDialog).toBeHidden();
    await expect(panel.getByText("Courier")).toBeVisible();
    await expect(panel.getByText("$12.50")).toBeVisible();

    await page.goto("/admin/settings/taxes");
    await visible(page.getByRole("button", { name: "Add rate" })).click();
    const taxDialog = visible(page.getByRole("dialog", { name: "Add a tax rate" }));
    await taxDialog.getByLabel("Country").selectOption(country);
    await taxDialog.getByLabel("Name on receipts").fill("VAT");
    await taxDialog.getByLabel("Rate (%)").fill("7.7");
    await taxDialog.getByRole("button", { name: "Save rate" }).click();
    await expect(taxDialog).toBeHidden();
    await expect(visible(page.getByText("7.7%"))).toBeVisible();
  });

  test("owners see the payment provider status; bank transfer needs details", async ({ page }) => {
    await signIn(page, "owner@example.com");
    await page.goto("/admin/settings/payments");
    await expect(
      visible(page.getByText(/Test payments|Connected to Stripe|Stripe rejected/)),
    ).toBeVisible();
    const bank = visible(page.getByRole("region", { name: "Bank transfer" }));
    await bank.getByLabel(/Offer bank transfer/).check();
    await bank.getByLabel("Bank details and instructions").fill("");
    await bank.getByRole("button", { name: "Save" }).click();
    await expect(
      bank.getByText("Add your bank details so customers know where to pay."),
    ).toBeVisible();
  });
});
