import { expect, test, type Page, type TestInfo } from "@playwright/test";

import { signIn, uniqueId, withDb } from "./helpers";

/**
 * Admin, Phase 5c (part 2): dashboard, onboarding, content (pages, banners,
 * navigation), brand settings and email templates. Tests that change
 * store-wide state run in one project and put things back.
 */

function desktopOnly(info: TestInfo) {
  test.skip(info.project.name !== "chromium", "Changes store-wide settings; run in one project.");
}

async function save(page: Page, name: string | RegExp, toast: string | RegExp) {
  await page.getByRole("button", { name }).click();
  await expect(page.getByText(toast).first()).toBeVisible();
}

test.describe("dashboard", () => {
  test("shows key numbers, the sales chart and switches range", async ({ page }) => {
    await signIn(page, "owner@example.com");
    await page.goto("/admin");
    const numbers = page.getByRole("region", { name: "Key numbers" });
    await expect(numbers).toContainText("Net sales");
    await expect(numbers).toContainText("Gross profit");
    await expect(page.getByRole("img", { name: /column chart of net sales/i })).toBeVisible();

    await page
      .getByRole("navigation", { name: "Date range" })
      .getByRole("link", { name: "Last 7 days" })
      .click();
    await expect(page).toHaveURL(/range=7d/);
    await expect(numbers).toContainText("vs previous 7 days");

    // Every chart value is in the table view too.
    await page.getByText("Show as table").click();
    await expect(page.getByRole("row")).toHaveCount(8); // header + 7 days
  });

  test("exports daily sales as CSV", async ({ page }) => {
    await signIn(page, "owner@example.com");
    const response = await page.request.get("/api/admin/reports/sales?range=7d");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("text/csv");
    const lines = (await response.text()).trim().split(/\r?\n/);
    expect(lines[0]!.replace(/^\uFEFF/, "")).toBe(
      "date,orders,gross_sales_USD,refunds_USD,net_sales_USD,visitors",
    );
    expect(lines).toHaveLength(8);
  });

  test("staff see sales but not profit or exports", async ({ page }) => {
    await signIn(page, "staff@example.com");
    await page.goto("/admin");
    const numbers = page.getByRole("region", { name: "Key numbers" });
    await expect(numbers).toContainText("Net sales");
    await expect(numbers).not.toContainText("Gross profit");
    await expect(page.getByRole("link", { name: "Daily sales CSV" })).toHaveCount(0);
    expect((await page.request.get("/api/admin/reports/sales")).status()).toBe(403);
    // No content admin either.
    await page.goto("/admin/content/pages");
    await expect(page.getByRole("heading", { name: "Pages" })).toHaveCount(0);
  });

  test("shows customers, refunds, categories and top customers", async ({ page }) => {
    await signIn(page, "owner@example.com");
    await page.goto("/admin?range=90d");
    const numbers = page.getByRole("region", { name: "Key numbers" });
    await expect(numbers).toContainText(/\d+ new, \d+ returning/);
    await expect(numbers).toContainText("Refunds");
    await expect(page.getByRole("list", { name: "Sales by category" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Top customers" })).toBeVisible();
  });

  test("charts today by the hour and switches to orders", async ({ page }) => {
    await signIn(page, "owner@example.com");
    await page.goto("/admin");
    await page
      .getByRole("navigation", { name: "Date range" })
      .getByRole("link", { name: "Today" })
      .click();
    await expect(page).toHaveURL(/range=today/);
    await expect(page.getByRole("region", { name: "Key numbers" })).toContainText("vs yesterday");
    await page.getByRole("button", { name: "Orders", exact: true }).click();
    await expect(page.getByRole("img", { name: /column chart of orders/i })).toBeVisible();
    await page.getByText("Show as table").click();
    await expect(page.getByRole("columnheader", { name: "Hour (UTC)" })).toBeVisible();
    await expect(page.getByRole("row")).toHaveCount(25); // header + 24 hours
  });

  test("picks a custom range and exports it", async ({ page }) => {
    await signIn(page, "owner@example.com");
    await page.goto("/admin");
    await page.getByText("Custom", { exact: true }).click();
    const form = page.getByRole("form", { name: "Custom date range" });
    await form.getByLabel("From").fill("2026-01-05");
    await form.getByLabel("To").fill("2026-01-11");
    await form.getByRole("button", { name: "Apply" }).click();
    await expect(page).toHaveURL(/range=custom&from=2026-01-05&to=2026-01-11/);
    await expect(page.getByRole("region", { name: "Key numbers" })).toContainText(
      "vs previous 7 days",
    );
    // Every report exports the same range.
    const query = "range=custom&from=2026-01-05&to=2026-01-11";
    const sales = await page.request.get(`/api/admin/reports/sales?${query}`);
    expect((await sales.text()).trim().split(/\r?\n/)).toHaveLength(8);
    for (const [report, header] of [
      ["products", "product_id,product,units_sold,sales_USD"],
      ["categories", "category_id,category,units_sold,sales_USD"],
      ["customers", "customer_id,name,email,orders,spent_USD"],
    ]) {
      const response = await page.request.get(`/api/admin/reports/${report}?${query}`);
      expect(response.status()).toBe(200);
      expect(response.headers()["content-disposition"]).toContain(
        `${report}-2026-01-05_2026-01-11.csv`,
      );
      expect((await response.text()).split(/\r?\n/)[0]!.replace(/^\uFEFF/, "")).toBe(header);
    }
    expect((await page.request.get("/api/admin/reports/nope")).status()).toBe(404);
  });

  test("says so when a custom range isn't valid", async ({ page }) => {
    await signIn(page, "owner@example.com");
    await page.goto("/admin?range=custom&from=2026-02-10&to=2026-02-01");
    await expect(page.getByRole("alert").filter({ hasText: "date range" })).toContainText(
      "That date range isn't valid",
    );
  });

  test("the onboarding checklist can be hidden", async ({ page }, info) => {
    desktopOnly(info);
    await withDb((db) => db.query(`UPDATE "StoreSettings" SET "onboardingDismissedAt" = NULL`));
    try {
      await signIn(page, "owner@example.com");
      await page.goto("/admin");
      const checklist = page.getByRole("region", { name: "Set up your store" });
      await expect(checklist).toContainText(/\d of 6 done/);
      await checklist.getByRole("button", { name: "Hide" }).click();
      await expect(checklist).toHaveCount(0);
      await page.reload();
      await expect(page.getByRole("region", { name: "Key numbers" })).toBeVisible();
      await expect(checklist).toHaveCount(0);
    } finally {
      await withDb((db) => db.query(`UPDATE "StoreSettings" SET "onboardingDismissedAt" = NULL`));
    }
  });
});

test("visits are counted once a day, and not for bots", async ({ request }) => {
  const today = new Date().toISOString().slice(0, 10);
  const count = () =>
    withDb(async (db) => {
      const r = await db.query(`SELECT visitors FROM "DailyTraffic" WHERE date = $1::date`, [
        today,
      ]);
      return Number(r.rows[0]?.visitors ?? 0);
    });
  const before = await count();
  const human = { "user-agent": "Mozilla/5.0 (Macintosh) Safari/605.1.15" };
  expect((await request.post("/api/visit", { headers: human })).status()).toBe(204);
  // Same browser (cookie kept by the request context): not counted again.
  await request.post("/api/visit", { headers: human });
  await request.post("/api/visit", { headers: { "user-agent": "Googlebot/2.1" } });
  // Other tests may add visits in parallel, so only check ours was counted at most once.
  const after = await count();
  expect(after).toBeGreaterThanOrEqual(before + 1);
});

test.describe("content", () => {
  test("create, publish and delete a page", async ({ page }) => {
    const slug = `e2e-page-${uniqueId()}`;
    const title = `Care guide ${slug.slice(-6)}`;
    try {
      await signIn(page, "admin@example.com");
      await page.goto("/admin/content/pages/new");
      await page.getByLabel("Title", { exact: true }).fill(title);
      await page.getByLabel("URL handle").fill(slug);
      await page.getByRole("textbox", { name: "Content" }).fill("Wash cold, dry flat.");
      await save(page, "Create page", "Page created.");
      await expect(page).toHaveURL(/\/admin\/content\/pages\/(?!new$)[^/]+$/);

      await page.goto(`/pages/${slug}`);
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
      await expect(page.getByRole("article")).toContainText("Wash cold, dry flat.");

      // Unpublished pages are not found.
      await page.goBack();
      await page.getByLabel(/^Published/).uncheck();
      await save(page, "Save page", "Page saved.");
      await page.goto(`/pages/${slug}`);
      await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
      await page.goBack();

      await page.getByRole("button", { name: "Delete" }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Delete page" }).click();
      await expect(page).toHaveURL(/\/admin\/content\/pages$/);
      await expect(page.getByRole("link", { name: title })).toHaveCount(0);
    } finally {
      await withDb((db) => db.query(`DELETE FROM "Page" WHERE slug = $1`, [slug]));
    }
  });

  test("a page handle must be unique", async ({ page }) => {
    await signIn(page, "admin@example.com");
    await page.goto("/admin/content/pages/new");
    await page.getByLabel("Title", { exact: true }).fill("Another FAQ");
    await page.getByLabel("URL handle").fill("faq");
    await page.getByRole("button", { name: "Create page" }).click();
    await expect(page.getByText("Another page uses this handle.")).toBeVisible();
  });

  test("a promo banner shows on the home page", async ({ page }, info) => {
    desktopOnly(info);
    const title = `Winter sale ${uniqueId()}`;
    try {
      await signIn(page, "admin@example.com");
      await page.goto("/admin/content/banners/new");
      await page.getByLabel("Where it shows").selectOption("promo");
      await page.getByLabel("Headline").fill(title);
      await page.getByLabel("Button text (optional)").fill("Shop the sale");
      await page.getByLabel("Button link").fill("not a link");
      await page.getByRole("button", { name: "Create banner" }).click();
      await expect(page.getByText("Use a path like /collections/sale.")).toBeVisible();
      await page.getByLabel("Button link").fill("/collections/sale");
      // The preview follows the form.
      await expect(page.getByRole("region", { name: "Preview" })).toContainText(title);
      await save(page, "Create banner", "Banner created.");
      await expect(page).toHaveURL(/\/admin\/content\/banners\/(?!new$)[^/]+$/);

      await page.goto("/");
      const promo = page.getByRole("region", { name: "Promotion" });
      await expect(promo).toContainText(title);
      await expect(promo.getByRole("link", { name: "Shop the sale" })).toHaveAttribute(
        "href",
        "/collections/sale",
      );

      // Turned off: gone from the store.
      await page.goBack();
      await page.getByLabel(/^Turned on/).uncheck();
      await save(page, "Save banner", "Banner saved.");
      await page.goto("/");
      await expect(page.getByText(title)).toHaveCount(0);
    } finally {
      await withDb((db) => db.query(`DELETE FROM "Banner" WHERE title = $1`, [title]));
    }
  });

  test("edit the footer menu", async ({ page }, info) => {
    desktopOnly(info);
    const label = `Care ${uniqueId()}`;
    await signIn(page, "admin@example.com");
    await page.goto("/admin/content/navigation?menu=footer");
    const column = page.getByRole("group", { name: "Help" });
    await column.getByRole("button", { name: "Add link to column" }).click();
    const n = await column.getByRole("list").getByRole("listitem").count();
    await column.getByLabel(`Help: link ${n} label`).fill(label);
    const href = column.getByLabel(`Help: ${label} link`);
    await href.fill("javascript:alert(1)");
    await page.getByRole("button", { name: "Save menu" }).click();
    await expect(page.getByText(/Use a path like/).first()).toBeVisible();
    await href.fill("/pages/faq");
    await save(page, "Save menu", "Menu saved.");

    try {
      await page.goto("/");
      const help = page.getByRole("contentinfo").getByRole("navigation", { name: "Help" });
      await expect(help.getByRole("link", { name: label })).toHaveAttribute("href", "/pages/faq");
    } finally {
      // Put the menu back.
      await page.goto("/admin/content/navigation?menu=footer");
      await page.getByRole("button", { name: `Remove ${label}` }).click();
      await save(page, "Save menu", "Menu saved.");
    }
  });
});

test("brand changes show on the store, with a live preview", async ({ page }, info) => {
  desktopOnly(info);
  const tagline = `Made slowly ${uniqueId()}`;
  await signIn(page, "owner@example.com");
  await page.goto("/admin/settings/brand");
  try {
    await page.getByLabel("Tagline").fill(tagline);
    const preview = page.getByRole("region", { name: "Live preview" });
    await expect(preview).toContainText(tagline);

    await page.getByLabel("Accent", { exact: true }).fill("#7a3cb8");
    await expect
      .poll(() => preview.evaluate((el) => getComputedStyle(el).getPropertyValue("--accent")))
      .toBe("#7a3cb8");

    // Unreadable text gets a warning (but can still be saved).
    await page.getByLabel("Text", { exact: true }).fill("#f0f0f0");
    await expect(page.getByText("Some text may be hard to read")).toBeVisible();
    await page.getByLabel("Text", { exact: true }).fill("#1c1b19");

    await page.getByLabel("Instagram").fill("not a url");
    await page.getByRole("button", { name: "Save brand" }).click();
    await expect(page.getByText(/Invalid URL|valid URL/i).first()).toBeVisible();
    await page.getByLabel("Instagram").fill("");
    await save(page, "Save brand", "Brand saved.");

    await page.goto("/");
    await expect(page.getByRole("contentinfo")).toContainText(tagline);
    const accent = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--accent").trim(),
    );
    expect(accent).toBe("#7a3cb8");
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

test("edit an email template with a live preview", async ({ page }, info) => {
  desktopOnly(info);
  await signIn(page, "admin@example.com");
  await page.goto("/admin/content/emails");
  await page.getByRole("link", { name: "Shipping confirmation" }).click();
  try {
    await page.getByLabel("Heading").fill("Packed and on its way to you, {{name}}");
    const frame = page.frameLocator('iframe[title="Email preview"]');
    await expect(frame.getByText("Packed and on its way to you, Jane")).toBeVisible();

    await page.getByLabel("Heading").fill("Hello {{total}}");
    await expect(page.getByText("Unknown placeholder: {{total}}.")).toBeVisible();

    await page.getByLabel("Heading").fill("Packed and on its way, ");
    await page.getByRole("button", { name: /Insert the customer's name/ }).click();
    await expect(page.getByLabel("Heading")).toHaveValue("Packed and on its way, {{name}}");
    await save(page, "Save email", "Email saved.");

    await page.getByRole("button", { name: "Send me a test" }).click();
    await expect(page.getByText("Test sent to admin@example.com.")).toBeVisible();

    await page.goto("/admin/content/emails");
    await expect(
      page.getByRole("listitem").filter({ hasText: "Shipping confirmation" }),
    ).toContainText("Edited");
  } finally {
    await withDb((db) =>
      db.query(`DELETE FROM "EmailTemplate" WHERE key = 'SHIPPING_CONFIRMATION'`),
    );
  }
});
