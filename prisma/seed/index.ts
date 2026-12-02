/**
 * Demo data: `npm run db:seed` (empty database) or `npm run db:seed -- --reset`
 * (wipe and reseed). Produces the same store every time (fixed random seed).
 *
 * Safety: refuses to touch a database that already has data unless --reset
 * is given, and refuses production unless --force is given too.
 */
import "dotenv/config";

import brandConfig from "../../brand.config";
import { brandSchema } from "../../src/lib/brand/schema";
import { createPrismaClient } from "../../src/server/db/client";
import { PRODUCTS } from "./catalog-data";
import { seedCatalog } from "./catalog";
import { seedCommerce } from "./commerce";
import { seedContent } from "./content";
import { seedOrders } from "./orders";
import { DEMO_ACCOUNTS, DEMO_PASSWORD, seedPeople } from "./people";
import { createRandom } from "./random";
import { seedTraffic } from "./traffic";

const args = new Set(process.argv.slice(2));

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set (see .env.example).");
  if (process.env.NODE_ENV === "production" && !args.has("--force")) {
    throw new Error(
      "Refusing to seed with NODE_ENV=production. Pass --force if this is a demo deployment.",
    );
  }

  const db = createPrismaClient(url);
  try {
    const existing = await db.product.count();
    if (existing > 0 && !args.has("--reset")) {
      console.error(
        `The database already has ${existing} products. Re-run with --reset to wipe it and reseed.`,
      );
      process.exitCode = 1;
      return;
    }

    const started = Date.now();
    const brand = brandSchema.parse(brandConfig);
    const rnd = createRandom(20261201);

    if (args.has("--reset")) {
      const tables = await db.$queryRaw<{ tablename: string }[]>`
        SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
      const list = tables.map((t) => `"public"."${t.tablename}"`).join(", ");
      await db.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
      await db.$executeRawUnsafe(`ALTER SEQUENCE "Order_number_seq" RESTART WITH 1001`);
      console.log("✓ Wiped existing data");
    }

    const catalog = await seedCatalog(db, rnd);
    console.log(`✓ Catalog: ${PRODUCTS.length} products, ${catalog.variants.length} variants`);
    await seedContent(db, brand);
    console.log("✓ Content: pages, hero banners, menus");
    const discounts = await seedCommerce(db, brand, catalog.productIds);
    console.log("✓ Settings: currencies, payment methods, shipping, tax, discounts");
    const people = await seedPeople(db, rnd);
    console.log(
      `✓ People: ${DEMO_ACCOUNTS.length} demo accounts, ${people.customers.length} customers`,
    );
    const weights = new Map(PRODUCTS.map((p) => [catalog.productIds.get(p.slug)!, p.weight]));
    const orders = await seedOrders(db, rnd, brand, {
      variants: catalog.variants,
      customers: people.customers,
      guestPlace: people.guestPlace,
      discounts,
      weights,
    });
    console.log(`✓ Orders: ${orders.orders} over 90 days, ${orders.reviews} reviews`);
    const days = await seedTraffic(db, rnd);
    console.log(`✓ Traffic: ${days} days of visitor counts`);

    console.log(
      `\nDone in ${((Date.now() - started) / 1000).toFixed(1)}s. Demo logins (password "${DEMO_PASSWORD}"):`,
    );
    for (const account of DEMO_ACCOUNTS)
      console.log(`  ${account.role.padEnd(8)} ${account.email}`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
