# Storefront Kit

A white-label, full-stack e-commerce template: a storefront, checkout and admin panel
in one Next.js app. Rebrand it from one config file, or let the store owner do it from
the admin. Built with Next.js 16, TypeScript, Tailwind CSS, shadcn/ui, PostgreSQL +
Prisma, Auth.js and Stripe.

**Live demo:** [storefront-kit-demo.vercel.app](https://storefront-kit-demo.vercel.app).
Admin at `/admin`. Sign in as `owner@example.com` / `demo-password-123` (or `admin@`,
`staff@`, `customer@` with the same password). The demo is shared with other visitors
and resets every 6 hours, so don't enter real personal details. It takes test payments
only, through the built-in test payment page.

<table>
  <tr>
    <td width="68%"><img src="docs/screenshots/storefront-home.png" alt="Storefront home page with hero banner and new arrivals"></td>
    <td><img src="docs/screenshots/storefront-mobile.png" alt="Product page on a phone"></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/screenshots/storefront-product.png" alt="Product page with size and color options"></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/screenshots/admin-dashboard.png" alt="Admin dashboard with setup checklist and sales figures"></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/screenshots/admin-brand.png" alt="Admin brand settings with a live preview"></td>
  </tr>
</table>

## Contents

- [Quick start](#quick-start)
- [Features](#features)
- [Architecture](#architecture)
- [Rebrand your store](#rebrand-your-store)
- [Deployment](#deployment)
- [Design decisions](#design-decisions)
- [Development](#development)
- [Contributing](#contributing) and [license](#license)

## Quick start

Requires Node 22+ and Docker.

```bash
git clone https://github.com/elsoukicarol/storefront-kit.git && cd storefront-kit
npm install
npm run setup   # .env with a new AUTH_SECRET, Postgres + Mailpit in Docker, migrations, demo data
npm run dev     # http://localhost:3000
```

Then open [localhost:3000](http://localhost:3000) for the store and
[localhost:3000/admin](http://localhost:3000/admin) for the admin (`owner@example.com` /
`demo-password-123`). Emails land in Mailpit at [localhost:8025](http://localhost:8025).

`npm run setup` is safe to run again: it never overwrites `.env` values or a database that
already has data. Checkout works without a Stripe account (see
[Checkout and payments](#checkout-and-payments)).

## Features

**Storefront**

- Home page with hero banners and featured collections; nested categories; collections
  (hand-picked or rule-based); search as you type; filters (price and options such as
  size or color) and sorting.
- Product pages with an image gallery, options and variants (size, color…), stock
  status, reviews with a "Verified purchase" badge, and related products.
- Slide-out cart that survives sign-in (guest carts merge into the account), wishlist,
  and prices in several currencies.
- Customer accounts: order history and tracking, saved addresses, profile, password
  reset and optional Google sign-in.
- Content pages (About, FAQ, policies), header and footer menus, an announcement bar and
  a newsletter signup, all edited in the admin.

**Checkout and payments**

- Guest or signed-in checkout, shipping zones and rates, tax (inclusive or exclusive),
  and discount codes (percentage, fixed amount, free shipping, buy X get Y).
- Stripe Checkout (cards, wallets and any method enabled in the Stripe dashboard), cash
  on delivery and bank transfer. Orders are marked paid only by the Stripe webhook.
- Stock is reserved when the order is placed, so two buyers can't get the last item.
- Order confirmation, shipping, refund and abandoned-cart emails; PDF invoices and
  packing slips.

**Admin**

- **Dashboard**: sales, orders, average order, conversion, customers, refunds and
  profit, compared with the previous period; charts, top products and customers, a
  to-do list and CSV exports. New stores get a setup checklist.
- **Products**: variants, images (drag and drop, alt text), rich-text descriptions, SEO
  fields, scheduled publishing, bulk actions and CSV import/export.
- **Inventory** with a history of every change; **categories** and **collections**.
- **Orders**: fulfil with tracking (emails the customer), full or partial refunds with
  restocking, cancellations, and manual orders with a payment link for phone or
  social-media sales.
- **Customers** with notes, tags and exports; newsletter subscribers.
- **Marketing**: discounts (codes or automatic, with limits and dates), abandoned
  checkout reminders, review moderation.
- **Content**: pages, banners, menus and email templates with a live preview.
- **Settings**: brand and theme (logo, colors, fonts, corners, with a live preview),
  shipping, tax, currencies (exchange rates and rounding, with a price preview) and
  payments.
- **Staff** with three roles (owner, admin, staff), invitations, and an audit log of
  every change. Header search finds orders, customers and products.

**Platform**

- Accessible (aims for WCAG 2.2 AA, checked with axe in CI) and fast (partial
  prerendering, about 220 KB of JavaScript per storefront page, no layout shift).
- SEO: sitemaps, `robots.txt`, schema.org product data, canonical URLs and generated
  sharing images.
- Swappable providers: S3-compatible storage (or local disk), Resend or Mailpit for
  email, Stripe or the built-in test payment page.
- 26 unit test suites (Vitest) and 15 end-to-end suites (Playwright, desktop and mobile).

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    S[Storefront]
    A[Admin]
  end

  subgraph Next["Next.js 16 app (Vercel or Node)"]
    direction TB
    R["app/: routes and UI<br/>Server Components, Server Actions"]
    SV["server/: services, auth guards,<br/>permissions, Prisma, providers"]
    L["lib/: pure domain logic<br/>money, pricing, discounts, tax,<br/>brand, order rules"]
    R --> SV --> L
    R --> L
  end

  BC[/brand.config.ts/] --> SV
  S & A --> R
  SV --> DB[(PostgreSQL<br/>Neon / Supabase)]
  SV --> ST[(Images<br/>S3 / R2 / disk)]
  SV --> EM[Email<br/>Resend / Mailpit]
  SV --> PAY[Stripe Checkout]
  PAY -- webhook --> R
  CRON[Vercel Cron] --> R
```

- **`src/app`**: routes, kept thin (parse the request, call the server layer, render).
  The storefront, admin, account and checkout are route groups in one app.
- **`src/server`**: everything that touches the database or the outside world, marked
  `server-only`. Every admin page, action and API route checks a permission here.
- **`src/lib`**: pure functions with no Next.js or Prisma imports, unit tested.
- **`src/components`**: UI built from shadcn/ui. Components use theme tokens only; a
  lint check rejects hard-coded colors and brand names.

More detail, with the reasoning behind each choice, is in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Rebrand your store

There are two ways to change how the store looks. A developer sets the defaults in code;
the store owner can change most of them later in the admin, without a deploy. What the
owner saves wins, one setting at a time.

### As a developer: `brand.config.ts`

The quickest way is the setup wizard:

```bash
npm run brand:init                       # answer a few questions
npm run brand:init -- --example bold     # or start from an example: minimal, bold
```

It asks for the store name, a starting style, colors, fonts, corner roundness, currency
and contact email, checks that text will be readable on your colors, then writes
[`brand.config.ts`](brand.config.ts) and (if you like) simple text logos in
`public/brand/`. Restart `npm run dev` to see it.

Or edit `brand.config.ts` by hand. It's checked when the app starts, so a typo shows a
clear error instead of a broken page:

```ts
export default defineBrand({
  name: "Harbor & Pine",
  tagline: "Coastal goods, made to last.",
  logo: {
    default: "/brand/logo.svg",
    inverse: "/brand/logo-inverse.svg",
    mark: "/brand/mark.svg",
    alt: "Harbor & Pine",
  },
  colors: {
    primary: "#0e7490",
    accent: "#f59e0b",
    // also secondary, background, foreground, muted, destructive
  },
  fonts: { heading: "lora", body: "inter" },
  radius: 0.75,
  currency: { base: "EUR", locale: "en-IE" },
  features: { reviews: true, wishlist: true, coupons: true, guestCheckout: true },
  // contact, social, seo, announcement, payments…
});
```

- Put logos and images in `public/brand/`. SVG or PNG; a wide logo, a version for dark
  backgrounds and a square icon (also used as the favicon).
- Text colors on buttons and links are worked out for you so they stay readable.
- Fonts are chosen from a bundled set (`src/lib/brand/fonts.ts`), so no font is loaded
  from a third-party CDN.
- Content pages (About, FAQ, policies) are seeded with the store name. After changing it,
  edit them in Admin → Content, or reseed a demo database with `npm run db:reset`.
- The two [example brands](examples/) show how different the same store can look.

### As the store owner: Admin → Settings → Brand and theme

Sign in as an owner or admin and open **Settings → Brand and theme**. Change the name,
tagline, logos (upload), colors, fonts, corner roundness, announcement bar, contact
details, social links, SEO defaults and feature switches. A live preview shows the result
as you type, and a warning appears if text would be hard to read. **Save brand** updates
the store immediately; **Reset to defaults** goes back to `brand.config.ts`.

The base currency is the one thing that stays in code, because costs and reports are
recorded in it. Other currencies shoppers can choose (the demo has EUR and GBP) are added
in **Settings → Currencies**, each with an exchange rate and a rounding rule.

## Deployment

This guide uses Vercel for the app, Neon or Supabase for Postgres, an S3-compatible
bucket for images and Stripe for payments. Any Node host works too (`npm run build &&
npm run start`).

### 1. Database (Neon or Supabase)

1. Create a Postgres database.
   - **Neon**: create a project and copy the **pooled** connection string (the host
     contains `-pooler`) and the **direct** one.
   - **Supabase**: Project settings → Database → Connection string. Use the
     **transaction pooler** (port 6543) for the app and the **direct** connection (port 5432) for migrations.
2. Create the tables from your machine, with the direct connection string:

   ```bash
   DATABASE_URL="<direct connection string>" npx prisma migrate deploy
   ```

3. Optional, for a demo store: `DATABASE_URL="<direct…>" npm run db:seed`. Don't seed a
   real store: it creates demo customers and orders.

On Vercel, production deploys run `prisma migrate deploy` before building (the
`vercel-build` script), using `DATABASE_URL_UNPOOLED` when it is set. Preview deploys
skip it, so an unmerged branch never changes the production schema. On other hosts, run
`prisma migrate deploy` yourself whenever an update adds a migration.

With the Neon CLI, `neon init` links the project and `neon deploy` writes
`DATABASE_URL` (pooled) and `DATABASE_URL_UNPOOLED` (direct) to `.env`.

### 2. Image storage

Vercel's disk doesn't keep files, so uploads need a bucket: Neon Object Storage, AWS S3,
Cloudflare R2, Supabase Storage or any S3-compatible service. Create a public-read bucket
and set `STORAGE_PROVIDER=s3` and the `S3_*` variables below.

**Neon:** the `media` bucket is declared in [`neon.ts`](neon.ts); `neon deploy` creates
it and writes `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `AWS_ACCESS_KEY_ID` and
`AWS_SECRET_ACCESS_KEY`. Then `STORAGE_PROVIDER=s3` and `S3_BUCKET=media` are enough:
the other `S3_*` values are read from those, and the public URL is `<endpoint>/media`.

### 3. Vercel

Import the repository in Vercel (the Next.js preset needs no changes), then add these
environment variables (see [`.env.example`](.env.example) for every option):

| Variable                                                                                             | Value                                                                 |
| ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `DATABASE_URL`                                                                                       | The **pooled** connection string                                      |
| `DATABASE_URL_UNPOOLED`                                                                              | The **direct** connection string (used by migrations on deploy)       |
| `AUTH_SECRET`                                                                                        | `npx auth secret` or `openssl rand -base64 33`                        |
| `NEXT_PUBLIC_SITE_URL`                                                                               | Your store's URL, e.g. `https://shop.example.com`                     |
| `STORAGE_PROVIDER`                                                                                   | `s3`                                                                  |
| `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_URL` | From your bucket (`S3_ENDPOINT` only for non-AWS; Neon: see step 2)   |
| `EMAIL_PROVIDER`, `RESEND_API_KEY`, `EMAIL_FROM`                                                     | `resend`, your API key, and a sender on a domain verified in Resend   |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`                                                         | See step 4                                                            |
| `CRON_SECRET`                                                                                        | `openssl rand -hex 32` (protects the scheduled jobs)                  |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`                                                               | Optional Google sign-in                                               |
| `ALLOW_TEST_PAYMENTS`                                                                                | Only for a public demo without Stripe: `true`. Never on a real store. |

Deploy. The two scheduled jobs in [`vercel.json`](vercel.json) (release unpaid stock,
send abandoned-checkout reminders) start automatically. The Hobby plan runs them once a
day; on a paid plan you can run the reminders hourly.

Sign in with the owner account (from the seed, or create a user and set its `role` to
`OWNER` in the database), then work through the setup checklist on the dashboard.

### 4. Stripe webhook

Orders are marked paid by Stripe's webhook, so the store needs one:

1. In the Stripe dashboard, go to **Developers → Webhooks → Add endpoint**.
2. URL: `https://<your-domain>/api/webhooks/stripe`.
3. Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
   `checkout.session.async_payment_failed`, `checkout.session.expired` and
   `charge.refunded`.
4. Copy the signing secret (`whsec_…`) into `STRIPE_WEBHOOK_SECRET`, put your secret key
   in `STRIPE_SECRET_KEY`, and redeploy.
5. Check **Admin → Settings → Payments**: it tests the connection. Then place a test order
   with card `4242 4242 4242 4242` and watch it turn "Paid".

Use test-mode keys until you're ready, then repeat these steps with live keys. Payment
methods (Apple Pay, Klarna, iDEAL…) are switched on in the Stripe dashboard; no code
changes are needed.

## Design decisions

The main trade-offs. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) has the full list.

- **One app, not a headless backend plus a frontend.** The admin, storefront and API share
  types, validation and the database layer, so there's one thing to deploy. The cost: no
  separate public API for other clients (a mobile app would need one added).
- **Brand in a typed config, with database overrides on top.** Developers get a file
  they can review and version, with errors at startup; owners get a settings page.
  Overrides are merged key by key, and a stored value that no longer fits the schema is
  dropped and logged instead of taking the store down.
- **Readable colors are computed, not trusted.** Owners pick brand colors; the text
  color on each is chosen (and brand-colored text darkened or lightened) to meet WCAG
  contrast. Designers lose exact control over those shades, but a store can't become
  unreadable.
- **Stripe Checkout instead of a custom card form.** Less PCI scope and every Stripe
  payment method with no code, at the cost of leaving the site to pay. The webhook is
  the only thing that marks an order paid, and each event is processed once.
- **Stock is taken when the order is placed, not when it's paid.** A conditional update
  in the same transaction means two shoppers can't buy the last item. Unpaid orders give
  their stock back after a timeout, which needs a scheduled job.
- **Orders copy everything they need.** Titles, prices, costs, addresses and exchange
  rates are saved on the order, so editing or deleting a product never changes history.
  This uses more storage and means reports read from orders, not the catalog.
- **Money is stored as whole cents in one base currency.** Other currencies have an
  exchange rate and optional fixed prices per variant. Reports always add up in the base
  currency, which is why it can't be changed from the admin.
- **Permissions, not role names, in code.** Three fixed roles map to a permission list
  that's checked on the server for every admin page and action, and roles are re-read on
  every request so removed access takes effect at once. Custom roles aren't supported.
- **Postgres does more work.** Full-text and trigram search, rate limiting and the
  traffic counter all use Postgres, so there's no search service, Redis or analytics
  vendor to run. Very large catalogs might outgrow the built-in search.
- **Built-in test payment page.** Without Stripe keys, checkout uses a stand-in page that
  behaves like Stripe Checkout. It lets anyone try the full flow and lets CI test it end
  to end; production refuses it unless `ALLOW_TEST_PAYMENTS=true`.
- **Next.js Cache Components and partial prerendering.** Catalog and brand reads are
  cached and invalidated by tag when the admin changes them, and per-visitor parts
  (cart, currency, stock) stream in. Fast pages, at the cost of being careful about what
  can be cached.

## Development

### Scripts

| Script                                  | What it does                                                     |
| --------------------------------------- | ---------------------------------------------------------------- |
| `npm run setup`                         | First-time setup: `.env`, Docker services, migrations, demo data |
| `npm run dev` / `build` / `start`       | Next.js                                                          |
| `npm run lint`                          | ESLint (incl. `jsx-a11y`) + `check:brand` (no hard-coded brand)  |
| `npm run typecheck`                     | Route type generation + `tsc`                                    |
| `npm test` / `npm run test:e2e`         | Vitest unit tests / Playwright end-to-end tests                  |
| `npm run format` / `format:check`       | Prettier                                                         |
| `npm run ci`                            | Everything CI runs before the build                              |
| `npm run services:up` / `services:down` | Start or stop Postgres (port 5433) and Mailpit (port 8025)       |
| `npm run db:migrate` / `db:deploy`      | Create a migration in development / apply migrations             |
| `npm run db:seed` / `db:reset`          | Load the demo store / wipe the database and load it again        |
| `npm run db:studio`                     | Prisma Studio                                                    |
| `npm run brand:init`                    | Set up a new brand, or apply an example with `-- --example bold` |

### Demo data

`npm run db:seed` creates the same store every time: 33 products (including a draft, a
scheduled and an archived one) with 90 variants, collections, content pages, EUR and GBP
prices, shipping zones, tax rates, discount codes, 80 customers, 200 orders over the last
90 days and reviews. Product images are generated illustrations in `public/demo/`.

Demo logins all use the password `demo-password-123` (change it with
`SEED_DEMO_PASSWORD`): `owner@example.com`, `admin@example.com`, `staff@example.com` and
`customer@example.com`. The customer has an order history and a saved address.

Catalog reads are cached. After `npm run db:reset`, restart the dev server so it doesn't
serve data with the old ids. In normal use, admin changes clear the cache themselves.

### Running a public demo

The live demo is one shared store that anyone can sign in to. Three pieces keep it usable:

- **`DEMO_MODE=true`** shows a banner on every page, turns off sign-up (whatever visitors
  type would be visible to everyone), and blocks only what would lock others out or break
  the store until the next reset: staff management, deactivating customers, payment
  settings, and changing the demo accounts' passwords ([`src/lib/demo.ts`](src/lib/demo.ts)).
- **Two Neon branches**: `production` holds the clean store and is never served;
  the site runs on its child branch `demo`.
  [`.github/workflows/demo-reset.yml`](.github/workflows/demo-reset.yml) resets `demo` to
  `production` every 6 hours (database and bucket images, in seconds) and then calls
  `/api/cron/demo-reset` to clear the cached catalog, content and brand. It needs the
  repository secrets `NEON_API_KEY` and `DEMO_CRON_SECRET` (the Vercel `CRON_SECRET`).
- **Migrations reach both branches**: on production deploys,
  [`scripts/vercel-build.sh`](scripts/vercel-build.sh) migrates the site's database and
  then `DEMO_TEMPLATE_DATABASE_URL` (the `production` branch's direct connection), so a
  reset never brings back an old schema.

To change what the demo resets to, edit the `production` branch: with `.env` pointing at
it, use the admin locally or run `npm run db:reset`. Set `ALLOW_INDEXING=false` so search
engines skip the demo.

### Checkout and payments

Without Stripe keys, "Continue to payment" opens a built-in **test payment page** (Pay /
Decline / Cancel) that behaves like Stripe Checkout. Try the codes `WELCOME10`,
`FREESHIP50` and `SOCKS3FOR2`.

To use Stripe in test mode locally:

1. Put your test key in `.env`: `STRIPE_SECRET_KEY=sk_test_…`
2. Forward webhooks with the [Stripe CLI](https://docs.stripe.com/stripe-cli):
   `stripe listen --forward-to localhost:3000/api/webhooks/stripe`, copy the `whsec_…` it
   prints into `STRIPE_WEBHOOK_SECRET`, and restart `npm run dev`.
3. Pay with `4242 4242 4242 4242`, any future date and any CVC.

### Tests

- **Unit** (`npm test`): domain logic in `src/lib`, providers and scripts.
- **End to end** (`npm run test:e2e`): needs the database and runs against
  `npm run dev` (or reuses one already running). Every test makes its own products and
  users and removes them afterwards, so the suite runs in parallel on the demo database.
  [`tests/e2e/critical-paths.spec.ts`](tests/e2e/critical-paths.spec.ts) walks through
  the four main journeys: a customer buying with a coupon, an admin creating, selling,
  shipping and refunding a product, an owner rebranding, and staff being kept out of
  settings. `tests/e2e/a11y.spec.ts` runs axe on the main pages.
- To test a production build locally: `ALLOW_TEST_PAYMENTS=true npm run build`, then
  `npm run start`.

### Accessibility and performance

- Aims for WCAG 2.2 AA in the storefront and the admin: a skip link, visible focus,
  native form controls, labelled errors, reduced motion respected, and readable brand
  colors whatever the owner picks.
- On a throttled mid-range phone, storefront pages show their main content in about a
  second with no layout shift. Run `npx next analyze` to see what's in the bundles.

### Search engines

`robots.txt` keeps crawlers out of the admin, account, cart and checkout. Sitemaps are at
`/sitemap/pages.xml` and `/sitemap/products-N.xml`. Set `ALLOW_INDEXING=false` to keep a
store out of search results while you set it up; Vercel preview deployments are kept out
automatically.

## Contributing

Bug reports and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
