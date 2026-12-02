import { createHash, randomBytes } from "node:crypto";

import { expect, type Locator, type Page } from "@playwright/test";
import { Client } from "pg";

export const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD ?? "demo-password-123";

/** A unique email + fake client IP per test, so parallel runs never share accounts or rate-limit buckets. */
export function uniqueUser(prefix = "e2e") {
  const id = `${Date.now().toString(36)}${randomBytes(3).toString("hex")}`;
  return {
    name: "Pat Tester",
    email: `${prefix}-${id}@example.com`,
    password: "correct-horse-battery",
    ip: `10.${randomBytes(1)[0]}.${randomBytes(1)[0]}.${randomBytes(1)[0]}`,
  };
}

/** Give this page its own client IP (the app reads X-Forwarded-For for rate limiting). */
export async function setClientIp(page: Page, ip: string) {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": ip });
}

/**
 * Next.js keeps recently visited routes mounted but hidden (<Activity>), so a page
 * you return to can exist twice in the DOM. Always act on the visible copy.
 */
export function visible(locator: Locator): Locator {
  return locator.filter({ visible: true });
}

export async function signIn(
  page: Page,
  email: string,
  password = DEMO_PASSWORD,
  path = "/sign-in",
) {
  await page.goto(path);
  await visible(page.getByLabel("Email", { exact: true })).fill(email);
  await visible(page.getByLabel("Password", { exact: true })).fill(password);
  await visible(page.getByRole("button", { name: "Sign in", exact: true })).click();
  await expect(page).not.toHaveURL(/\/sign-in/);
}

export async function signUp(page: Page, user: ReturnType<typeof uniqueUser>, path = "/sign-up") {
  await setClientIp(page, user.ip);
  await page.goto(path);
  await visible(page.getByLabel("Name")).fill(user.name);
  await visible(page.getByLabel("Email", { exact: true })).fill(user.email);
  await visible(page.getByLabel("Password")).fill(user.password);
  await visible(page.getByRole("button", { name: "Create account" })).click();
}

/** Run SQL against the test database (same DATABASE_URL as the app). */
export async function withDb<T>(fn: (db: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

/** Issue a password-reset token directly (the real one is only in the email). */
export async function createResetToken(email: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const hash = createHash("sha256").update(token).digest("hex");
  await withDb((db) =>
    db.query(
      `INSERT INTO "VerificationToken" (identifier, token, purpose, expires) VALUES ($1, $2, 'password-reset', now() + interval '1 hour')`,
      [email, hash],
    ),
  );
  return token;
}

/** A unique, short id for names and SKUs created by one test. */
export function uniqueId(): string {
  return `${Date.now().toString(36)}${randomBytes(2).toString("hex")}`;
}

/** A real 1×1 PNG, small enough to upload instantly. */
export const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==",
  "base64",
);

/** A single-variant product that only this test touches. Returns ids. */
export async function createTestProduct(opts: { title: string; stock: number; status?: string }) {
  const id = `e2e_${uniqueId()}`;
  const slug = `${opts.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${id.slice(-6)}`;
  await withDb(async (db) => {
    await db.query(
      `INSERT INTO "Product" (id, title, slug, status, "priceMinCents", "priceMaxCents", "updatedAt")
       VALUES ($1, $2, $3, $4, 1500, 1500, now())`,
      [id, opts.title, slug, opts.status ?? "ACTIVE"],
    );
    await db.query(
      `INSERT INTO "ProductVariant" (id, "productId", title, "priceCents", stock, "isDefault")
       VALUES ($1, $2, 'Default', 1500, $3, true)`,
      [`${id}_v`, id, opts.stock],
    );
  });
  return { productId: id, variantId: `${id}_v`, slug };
}

/** Issue a staff invite directly (the real link is only in the email). */
export async function createStaffInvite(
  email: string,
  role: "STAFF" | "ADMIN" | "OWNER" = "STAFF",
) {
  const token = randomBytes(32).toString("base64url");
  const hash = createHash("sha256").update(token).digest("hex");
  await withDb((db) =>
    db.query(
      `INSERT INTO "StaffInvite" (id, email, role, "tokenHash", "invitedById", "expiresAt")
       VALUES ($1, $2, $3, $4, 'e2e', now() + interval '1 day')`,
      [`inv_${uniqueId()}`, email, role, hash],
    ),
  );
  return token;
}
