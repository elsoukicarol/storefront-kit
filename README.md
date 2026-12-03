# Storefront Kit

A white-label, full-stack e-commerce template: Next.js 16, TypeScript, Tailwind, shadcn/ui,
PostgreSQL + Prisma, Stripe. Rebrand it from one config file or from the admin panel.

> 🚧 Work in progress. The full README (screenshots, rebrand guide, deployment) arrives in
> Phase 7. See [docs/SPEC.md](docs/SPEC.md) for the roadmap and
> [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for design decisions.

## Quick start

Requires Node 22+ and Docker.

```bash
cp .env.example .env     # then set AUTH_SECRET: npx auth secret
npm install
npm run services:up      # Postgres (localhost:5433) + Mailpit (http://localhost:8025)
npm run db:migrate
npm run db:seed          # demo catalog, customers and 90 days of orders
npm run dev              # http://localhost:3000
```

## Scripts

| Script                             | What it does                                                                   |
| ---------------------------------- | ------------------------------------------------------------------------------ |
| `npm run dev` / `build` / `start`  | Next.js                                                                        |
| `npm run lint`                     | ESLint + `check:brand` (no hardcoded colors/brand strings in UI)               |
| `npm run typecheck`                | Route type generation + `tsc`                                                  |
| `npm test` / `npm run test:e2e`    | Vitest unit tests / Playwright E2E                                             |
| `npm run db:migrate` / `db:studio` | Prisma migrations / Prisma Studio                                              |
| `npm run brand:init`               | Set up a new brand interactively, or apply an example with `-- --example bold` |
| `npm run ci`                       | Everything CI runs before the build                                            |

## Demo data

`npm run db:seed` creates the same store every time: 33 products (including a draft, a
scheduled and an archived one), 90 variants, collections, content pages, EUR/GBP prices,
shipping zones, tax rates, discount codes, 80 customers, 200 orders over the last 90
days and reviews. Product images are generated illustrations in `public/demo/`.

Demo logins (password `demo-password-123`, override with `SEED_DEMO_PASSWORD`):
`owner@example.com`, `admin@example.com`, `staff@example.com`, `customer@example.com`.
The demo customer has an order history and a saved address.

Emails (welcome/verify, password reset, order confirmations, new-order alerts) land in
Mailpit at http://localhost:8025.
Google sign-in appears once `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` are set.

Catalog reads are cached by Next.js. After `npm run db:reset`, restart the dev server
so it doesn't serve data with the old ids. In normal use, admin changes invalidate the
cache automatically.

## Checkout and payments

Checkout works out of the box: without Stripe keys, "Continue to payment" opens a built-in
**test payment page** (Pay / Decline / Cancel) that behaves like Stripe Checkout, so you can
try the whole flow with no account. Try the codes `WELCOME10`, `FREESHIP50` and
`SOCKS3FOR2`.

To take real (test-mode) payments with Stripe:

1. Put your test keys in `.env`: `STRIPE_SECRET_KEY=sk_test_…`
2. Forward webhooks locally with the [Stripe CLI](https://docs.stripe.com/stripe-cli):
   `stripe listen --forward-to localhost:3000/api/webhooks/stripe`, then copy the
   `whsec_…` it prints into `STRIPE_WEBHOOK_SECRET` and restart `npm run dev`.
3. Pay with the test card `4242 4242 4242 4242`, any future date and any CVC.

Orders are only marked paid by the webhook, never by the browser coming back.

## Admin

Sign in as `owner@example.com` (password from [Demo data](#demo-data)) and open
[`/admin`](http://localhost:3000/admin). So far it covers:

- **Products**: create, edit, duplicate, archive and delete products with a rich-text
  description, images (drag and drop, reorder, alt text), options and variants (price,
  compare-at price, cost, SKU, barcode, weight, starting stock, image), SEO fields and
  scheduled publishing. The table has search, filters, sorting and bulk actions (publish,
  unpublish, archive, change price, add to a collection, set stock, delete).
- **Categories**: nested categories with a description, image and SEO fields; reorder
  siblings, move a category under another (it can't go under its own subcategory), and
  delete (subcategories move up a level; products stay, without a category).
- **Collections**: hand-picked (search products, drag to reorder) or automatic (rules on
  tag, price and category, with a live count of what matches), sorted by hand, best
  selling, newest, price or name. Feature collections on the home page and drag them into
  order.
- **Inventory**: stock per variant with low/out-of-stock filters, adjustments with a reason
  (restock, damaged, count correction) and a full history per variant.
- **CSV import/export**: one row per variant. Every file is checked first and imports are
  all-or-nothing, with a downloadable error report.
- **Orders**: filter by status, payment, date, total and customer; search by order number,
  email or name. The order page shows items, payment, addresses and a timeline with internal
  notes. Staff move orders through processing → shipped (tracking number and carrier, which
  emails the customer) → delivered, mark offline payments as received, and cancel. Admins
  refund fully or partly, with the option to put items back in stock. Printable PDF invoice
  and packing slip.
- **Manual orders** for phone or social-media sales: pick products and a customer, set
  shipping and an optional discount, then email a payment link (valid 24 hours, stock held
  meanwhile) or record a payment taken another way.
- **Customers**: search with total spent, order count and last order; notes, tags and
  disabling an account. CSV export as a marketing list (only people who agreed) or a full
  record. Newsletter subscribers list and export.
- **Settings**: shipping zones and rates (flat, by weight, by order total, local pickup,
  free-shipping thresholds), tax rates by country or state with tax-inclusive or exclusive
  prices, and payments (Stripe connection check, cash on delivery, bank transfer).
- **Discounts**: codes or automatic discounts; percentage, fixed amount, free shipping or
  buy X get Y; for the whole order, specific products or collections; minimum order, usage
  limits (total and per customer), start and end dates, and whether it combines with
  another discount. Each discount shows how many orders used it and how much it took off.
- **Abandoned checkouts**: shoppers who entered their email at checkout but didn't order,
  with what was in the cart. Send a reminder email by hand, or turn on automatic reminders
  after a delay you choose. The email links back to the restored cart, and orders that
  follow are counted as recovered.
- **Reviews**: signed-in customers review products from the product page (marked "Verified
  purchase" when they bought it). Reviews wait for approval; staff publish, hide, reply or
  delete them, one at a time or in bulk. Product ratings update as reviews are published.
- **Dashboard**: net sales, orders, average order, conversion rate, customers (new and
  returning), refunds and (for admins) gross profit, for today, the last 7, 30 or 90 days,
  12 months or any custom dates, each compared with the period before. Charts of sales and
  orders over time and sales by category; top products and top customers; a to-do list
  (orders to fulfil, reviews to moderate, low stock) and recent orders. Admins can export
  every report as CSV (daily sales, products, categories, customers). New stores get a
  setup checklist (brand, products, shipping, taxes, payments, a test order) that can be
  hidden.
- **Content**: pages (rich text, SEO fields, publish/unpublish), home page banners (hero
  slides with images and a promo strip, scheduled with start and end dates), and the
  header and footer menus (two levels, reorder with buttons, link suggestions for pages,
  collections and categories).
- **Email templates**: edit the subject, preview text, heading and opening message of the
  order confirmation, shipping, refund and abandoned-cart emails, with placeholders such as
  `{{order}}` and `{{name}}`, a live preview and a "send me a test" button. Shipping and
  refund emails can be turned off.
- **Brand and theme** (Settings): store name, tagline, logos, colors (with a contrast
  warning), fonts, corner roundness, announcement bar, contact details, social links, SEO
  defaults and feature switches, with a live preview. Saving updates the store at once;
  "Reset to defaults" goes back to `brand.config.ts`.
- **Staff**: invite by email, change roles, deactivate. **Audit log** of every admin change.
- **Search** in the header finds orders, customers and products.

Scheduled jobs (`vercel.json`) need `CRON_SECRET` set: `/api/cron/release-reservations`
frees stock held by unpaid checkouts, and `/api/cron/abandoned-checkouts` sends due
reminders. Vercel's Hobby plan runs them once a day; on a paid plan, run the reminder job
hourly so emails go out close to the chosen delay.

Uploaded images are stored on disk in `.data/uploads` by default. For production, set
`STORAGE_PROVIDER=s3` and the `S3_*` variables in `.env` (works with AWS S3, Cloudflare R2,
MinIO and other S3-compatible storage).

## Search engines and sharing

- `robots.txt` lets crawlers into the storefront but not the admin, account, cart or
  checkout, and lists the sitemaps: `/sitemap/pages.xml` (home, collections, categories,
  content pages) and `/sitemap/products-N.xml` (10,000 products each, with images).
- Product pages carry schema.org `Product` data (price and stock per variant, rating) and
  breadcrumbs; the home page describes the store (`Organization`, `WebSite` with search).
- Every page has a title, description and canonical URL, and a sharing image: the
  product or collection image, the one set in Settings → Brand → SEO, or a card generated
  from the store's name and colors (`/og`). Filtered and sorted listings are `noindex`.
- Set `ALLOW_INDEXING=false` to keep a store out of search results (for example while it
  is being set up); Vercel preview deployments are kept out automatically. `robots.txt`
  is built at deploy time, so redeploy after changing it.

## Accessibility

- Aims for WCAG 2.2 AA in the storefront and the admin. The main pages are checked with axe
  on desktop and mobile (`tests/e2e/a11y.spec.ts`), and lint runs the full `jsx-a11y` rule set.
- Brand colors stay readable: text on brand-colored buttons is black or white, whichever
  reads, and brand-colored text on the page is darkened or lightened just enough to pass.
  The brand settings warn when the chosen text and background colors, or the focus outline,
  don't have enough contrast.
- Keyboard: a "Skip to content" link, visible focus, and native radio buttons for choices
  (arrow keys move between them). Animations stop when the device asks for reduced motion.

## Performance

- Pages are partially prerendered: the static part arrives at once and personal or live
  parts (cart, prices in your currency, stock) stream in.
- On a throttled mid-range phone, storefront pages paint their main content in about a
  second, with no layout shift. Each page loads about 220 KB of compressed JavaScript,
  most of it React and Next.js.
- Product images are resized for the screen they're shown on, and uploads are cached by
  browsers and CDNs for a year.
- To see what's in the JavaScript bundles, run `npx next analyze`.

## Rebranding

Run `npm run brand:init` and answer a few questions (name, a starting style, colors,
fonts, corners, currency, contact email). It writes [`brand.config.ts`](brand.config.ts)
and can create simple text logos in `public/brand/`. To try one of the
[example brands](examples/), run `npm run brand:init -- --example minimal` (or `bold`).

You can also edit `brand.config.ts` by hand (name, logo, colors, fonts, radius, currency,
contact, social, SEO, announcement bar, feature flags) and put assets in `public/brand/`.
Store owners can change most of it in **Admin → Settings → Brand and theme**; what they
save is stored in the database and overrides this file, one value at a time. The base
currency stays a developer setting, because costs and reports are recorded in it.

## License

MIT (added in Phase 7).
