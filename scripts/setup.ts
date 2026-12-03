/**
 * `npm run setup`: everything between `npm install` and `npm run dev` on a fresh clone.
 *
 * 1. Creates `.env` from `.env.example` (if there isn't one) with a new AUTH_SECRET.
 * 2. Starts Postgres and Mailpit (`docker compose up -d --wait`).
 * 3. Applies the database migrations.
 * 4. Loads the demo store, unless the database already has products.
 *
 * Safe to run again: it never overwrites `.env` values or existing data.
 */
import { execSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { config } from "dotenv";
import { Client } from "pg";

const ROOT = join(import.meta.dirname, "..");
const ENV = join(ROOT, ".env");

function step(message: string) {
  console.log(`\n▸ ${message}`);
}

function run(command: string) {
  execSync(command, { cwd: ROOT, stdio: "inherit" });
}

step("Environment");
if (!existsSync(ENV)) {
  copyFileSync(join(ROOT, ".env.example"), ENV);
  console.log("  Created .env from .env.example.");
}
const env = readFileSync(ENV, "utf8");
if (/^AUTH_SECRET=\s*$/m.test(env)) {
  const secret = randomBytes(33).toString("base64");
  writeFileSync(ENV, env.replace(/^AUTH_SECRET=\s*$/m, `AUTH_SECRET=${secret}`));
  console.log("  Generated AUTH_SECRET.");
} else {
  console.log("  .env is ready.");
}
config({ path: ENV, override: true, quiet: true });

step("Postgres and Mailpit (Docker)");
run("npm run services:up");

step("Database migrations");
run("npx prisma migrate deploy");

async function productCount() {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    const { rows } = await db.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM "Product"`,
    );
    return rows[0]!.count;
  } finally {
    await db.end();
  }
}

step("Demo data");
void productCount().then((count) => {
  if (count > 0) {
    console.log(`  The database already has ${count} products; leaving it as it is.`);
    console.log("  To start over with the demo store: npm run db:reset (deletes all data).");
  } else {
    run("npm run db:seed");
  }
  console.log(`
Ready. Run \`npm run dev\` and open http://localhost:3000
  Admin: http://localhost:3000/admin (owner@example.com / demo-password-123)
  Email: http://localhost:8025 (Mailpit)`);
});
