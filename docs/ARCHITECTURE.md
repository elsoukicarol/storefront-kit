# Architecture & design decisions

Living document. It records the decisions approved before Phase 1 and those made since; the README's
"Design decisions" section is a summary of it.

## Layering

```
src/
├── app/         Routes and UI (storefront, (auth), admin, api). Thin: parse → call server → render.
├── components/  UI components. Semantic theme tokens only (no colors or brand strings).
├── lib/         Pure domain logic: brand, money, pricing, discounts, tax, shipping,
│                inventory rules, permissions, order state machine. No Next.js, no Prisma.
│                Unit-tested with Vitest.
├── server/      "server-only": DB access (Prisma), services, server actions, auth guards,
│                provider adapters (payments, email, storage), rate limiting.
└── generated/   Prisma client (git-ignored, generated on install).
```

Other top-level folders: `brand.config.ts`, `content/` (default page copy, seeded),
`examples/` (alternate brands), `prisma/` (schema, migrations, seed), `scripts/`
(CLIs and checks) and `tests/e2e/` (Playwright).

## Branding

- `brand.config.ts` is validated by `brandSchema` (`src/lib/brand/schema.ts`).
- Admin edits are stored as a deep-partial JSON in `StoreSettings.brandOverrides` and
  validated by `brandOverridesSchema`, which is derived from the same schema, so the two
  can't drift apart.
- `resolveBrand()` merges overrides over the config **key by key**: an invalid stored
  value for one key (e.g. after a schema change) is dropped and logged, and the rest still
  apply. The store never goes down because of a bad setting.
- `getBrand()` is a cached (`"use cache"`) server function tagged `brand`. Settings
  mutations call `updateTag("brand")`. A 1-minute lifetime catches out-of-band DB edits.
  If the DB is unreachable it falls back to the config and caches the fallback for only
  seconds.
- Theme: `brandToCssVariables()` turns the palette into shadcn token variables, injected
  as one `<style>` in the root layout. Text colors (`*-foreground`) are **derived** for
  WCAG AA contrast, so an owner can't pick an unreadable button. Borders and chart
  colors are mixed from the palette.
- Fonts: a curated set bundled with `next/font` (`preload: false`), chosen by key. This
  avoids runtime calls to third-party font CDNs.
- `npm run check:brand` (part of `npm run lint` and CI) rejects hex/rgb/oklch colors,
  Tailwind palette classes and brand strings in `src/app` and `src/components`.
- Payment defaults in the config only **seed** the DB. At runtime the
  `PaymentMethodSetting` table is the source of truth.
- **`npm run brand:init`** (`scripts/brand-init.ts`, logic in `scripts/lib/brand-init.ts`)
  builds a config from a few answers on top of a starting style, checks it with
  `brandSchema` and the same contrast checks as the admin, and writes it with Prettier.
  Answers are read through readline's line iterator, so piped input works (the CLI test
  drives it that way). `--example <name>` copies `examples/brand-<name>/`. The two
  examples are type-checked, unit tested (valid, readable, logos present) and included
  in `check:brand`.

## Data model highlights

- **Money** is integer minor units. Unless a field says otherwise, amounts are in the
  **base currency**.
- **Variants carry price, SKU and stock.** Every product has at least one variant, and
  simple products have one default variant. `Product.priceMin/MaxCents` are copied from
  the variants for sorting and filtering.
- **Orders snapshot** titles, SKUs, prices, unit costs, category, addresses, currency and
  exchange rate. Deleting a product nulls `OrderItem.variantId` and history stays intact.
- **Inventory** is decremented when an order is **placed** (`PENDING`), in the same
  transaction, with a conditional update (`stock >= qty OR allowBackorder`). That is what
  stops two buyers getting the last item. Unpaid orders past `reservationExpiresAt` are
  cancelled and their stock restored. Every change writes an `InventoryMovement`.
- **Stripe webhooks** are the source of truth for paid and refunded status, and are made
  idempotent by `ProcessedWebhookEvent`.
- **Soft references for actors**: `actorId` / `createdById` are plain ids, so removing
  staff never breaks the audit trail. Audit rows also snapshot the actor's email.
- **Constraints Prisma can't express** (CHECKs on money, quantities, ratings, the
  singleton settings row; order numbers starting at 1001) are in the init migration's
  SQL. Trigram (`pg_trgm`) GIN indexes power fuzzy admin search.

## Multi-currency

- One **base currency** (from the brand config) is used for costs, analytics and
  reports.
- The admin enables extra currencies (`Currency`) in Settings → Currencies, each with an
  exchange rate and a rounding rule (`none`, `whole`, `x.99`, `x.95`). The rate is kept as
  a string end to end (`Decimal(18, 8)` in the database) so it isn't rounded through a
  float. Hiding a currency keeps its fixed prices; removing it deletes them (cascade) and
  shoppers who chose it fall back to the base currency. Orders keep their own copy of
  the currency and rate, so neither affects past orders. Saving updates the `currencies`
  cache tag (and `catalog` on removal).
- Each variant has a base price plus **optional manual prices per currency**
  (`VariantPrice`). If there's no manual price, the base price is converted and rounded.
  The seed creates some; the product editor doesn't edit them yet.
- Shipping rates and fixed-amount discounts are stored in base currency and converted the
  same way.
- The customer picks a currency (cookie, or saved on the user). The cart, checkout and
  Stripe session use it.
- Orders store `currency`, `exchangeRate` and `baseTotalCents`, so dashboards always add
  up in base currency.

## Payment methods

- `PaymentMethodSetting` has one row per method (`STRIPE`, `CASH_ON_DELIVERY`,
  `BANK_TRANSFER`). Each row holds: enabled, display name, instructions, min/max order
  total and allowed countries. Only the **OWNER** can edit these.
- Checkout lists only methods that are enabled **and** configured. The server rejects any
  other method.
- Stripe Checkout uses dynamic payment methods: cards, wallets, PayPal, Klarna, iDEAL and
  others are switched on in the Stripe dashboard, with no code changes. Keys stay in env
  vars. The admin only shows a connection check.

## Roles & permissions

Code checks **permissions**, never role names. The role → permission matrix lives in
`src/lib/permissions` and is enforced in `requirePermission()` (pages), `withPermission()` (server actions) and
`guardAdminRequest()` (route handlers) on the
server for every admin page, server action and route handler.

| Permission                                                          | OWNER | ADMIN |       STAFF       | CUSTOMER |
| ------------------------------------------------------------------- | :---: | :---: | :---------------: | :------: |
| `admin.access`                                                      |  ✅   |  ✅   |        ✅         |    —     |
| `dashboard.view`                                                    |  ✅   |  ✅   |        ✅         |    —     |
| `analytics.viewProfit` (cost, margin, profit)                       |  ✅   |  ✅   |        ❌         |    —     |
| `reports.export`                                                    |  ✅   |  ✅   |        ❌         |    —     |
| `products.read` / `products.write` / import & export                |  ✅   |  ✅   |        ✅         |    —     |
| `products.delete` (hard delete)                                     |  ✅   |  ✅   | ❌ (archive only) |    —     |
| `inventory.adjust`                                                  |  ✅   |  ✅   |        ✅         |    —     |
| `catalog.manage` (categories, collections)                          |  ✅   |  ✅   |        ✅         |    —     |
| `orders.read` / `orders.fulfill` / `orders.cancel`                  |  ✅   |  ✅   |        ✅         |    —     |
| `orders.create` (manual / draft orders)                             |  ✅   |  ✅   |        ✅         |    —     |
| `orders.refund`                                                     |  ✅   |  ✅   |        ❌         |    —     |
| `customers.read` / `customers.write` (notes, tags)                  |  ✅   |  ✅   |        ✅         |    —     |
| `customers.disable` / `customers.export`                            |  ✅   |  ✅   |        ❌         |    —     |
| `reviews.moderate`                                                  |  ✅   |  ✅   |        ✅         |    —     |
| `marketing.manage` (discounts, abandoned carts, banners)            |  ✅   |  ✅   |        ❌         |    —     |
| `content.manage` (pages, navigation, email templates)               |  ✅   |  ✅   |        ❌         |    —     |
| `settings.manage` (brand, currencies, shipping, tax, notifications) |  ✅   |  ✅   |        ❌         |    —     |
| `settings.payments`                                                 |  ✅   |  ❌   |        ❌         |    —     |
| `staff.manage` (invite, change role, deactivate)                    |  ✅   |  ❌   |        ❌         |    —     |
| `audit.view`                                                        |  ✅   |  ✅   |        ❌         |    —     |

STAFF see the dashboard without profit figures. Hard-coded guards:

- Nobody can change their own role or deactivate themselves.
- The last active OWNER can't be demoted or deactivated.
- Only an OWNER can grant OWNER.
- Role and `isActive` are re-read from the DB on every admin request (Auth.js uses JWT
  sessions because of the Credentials provider), so revoking access takes effect
  immediately.

## Other decisions

- **Discount stacking**: at most one code plus the best automatic discount, and only when
  both are marked combinable. Free shipping always combines. Buy X get Y discounts the
  cheapest qualifying items in the target set.
- **Categories**: one (nested) category per product. Collections cover many-to-many.
- **Conversion rate**: paid orders ÷ unique daily visitors, counted by a first-party,
  cookie-deduplicated counter (`DailyTraffic`). There is no third-party analytics.
- **Abandoned carts**: checkout started (email known) and no order after N hours. Guests
  who never reach checkout aren't tracked.
- **Reviews**: logged-in customers, one per product, moderated, with a verified-purchase
  badge. The whole feature is toggled with `features.reviews` (config default, admin
  override).
- **Tax**: rates by country/region, with region rates overriding country rates. Prices
  are either tax-inclusive or tax-exclusive store-wide. There are no per-product tax
  classes.
- **Scheduled publishing** is checked at query time (`publishAt <= now()`), so no cron
  job is needed.
- **Providers**: S3-compatible storage (UploadThing adapter too), Resend in production and
  Mailpit locally, and a Postgres-backed rate limiter. All sit behind interfaces in
  `src/server/providers`.
- **Next.js 16 Cache Components** are on: brand and settings reads are cached and tagged,
  and anything per-request (cart, session) streams inside `<Suspense>`.

## Catalog (Phase 2)

- **Caching**: catalog and content reads in `src/server/catalog/queries.ts` are
  `"use cache"` functions tagged `catalog` / `content` (plus `product:<slug>`,
  `page:<slug>`), with short lifetimes so scheduled products go live on time. They return
  plain objects and never read cookies.
- **Currency at render time**: cached data carries base prices plus any manual
  per-currency prices. The shopper's currency comes from a cookie and is applied when
  rendering (`resolvePrice` in `src/lib/money`). Price-bearing UI therefore streams
  inside `<Suspense>`, while the page shell (layout, headings, breadcrumbs) is
  prerendered.
- **URL-driven listings**: sort, page, price range and attribute filters live in the
  query string (`f.color=red,blue`) and are parsed defensively by
  `parseListingParams`. Filters are plain links and a GET form, so they work before
  JavaScript loads; `rel="nofollow"` keeps crawlers out of filter combinations.
  Attribute filters require one variant to match all selected options (a red **M**, not a
  red S plus a blue M).
- **Search**: a trigger-maintained `tsvector` (title > tags > description, `simple`
  configuration so it works for any language) with prefix matching, plus `pg_trgm`
  similarity on titles to tolerate typos. Ranked ids are capped at 500, which is plenty
  for a single-store catalog.
- **Price filters** convert the typed amount to base currency and compare against
  `priceMinCents`. A variant with a manual price in another currency can sit slightly
  outside the typed range; that's acceptable for a filter, and checkout always uses
  exact prices.
- **Not found under streaming**: an unknown or hidden product renders the not-found UI
  with `noindex`, but the HTTP status stays 200, because the shell has already streamed.
  This is documented Next.js behavior with Partial Prerendering. Phase 6 can prerender
  known slugs to return real 404s for the rest.
- **Rich text** (product descriptions, pages) is sanitized when written
  (`sanitizeRichText`) and stored as Tiptap JSON plus cached HTML. Default copy in
  `/content/*.md` uses `{{store.name}}`-style placeholders filled from the brand at seed
  time.
- **Passwords** use Node's built-in scrypt (`src/server/auth/password.ts`), with the
  parameters stored in each hash so they can be raised later.

## Cart, auth & accounts (Phase 3)

- **Auth.js v5** with JWT sessions (needed for email + password), Google OAuth when
  configured, and no database adapter. The JWT holds only the user id and a
  `sessionVersion`. `getCurrentUser()` (`src/server/auth/session.ts`) re-reads the user
  on every request and rejects disabled users and stale sessions. Changing or resetting
  a password bumps `sessionVersion`, which signs out every other device.
- **Guards**: `requireUser()` redirects to sign-in with a safe `callbackUrl`.
  `requirePermission()` renders the 403 page (`forbidden()`, `authInterrupts`).
  `assertPermission()` throws for server actions and route handlers. Every admin page
  checks its own permission; layouts never do the checking alone.
- **Google linking**: only Google-verified emails are accepted. Linking Google to an
  existing account whose email was never verified removes its password. This prevents
  account pre-hijacking, where someone registers your email first and keeps their
  password.
- **Passwords**: scrypt; at least 10 characters. Failed sign-ins are rate-limited per email
  (10 per 15 minutes) and per IP (50 per 15 minutes), in Postgres (`RateLimitBucket`,
  keys hashed). Sign-up and password-reset requests are limited too. Unknown emails
  are still hashed against a dummy, so response times don't reveal which accounts
  exist. Password-reset requests always give the same answer, and the email is sent
  in `after()`. The client IP comes from `X-Forwarded-For`, so deploy behind a proxy
  that sets it.
- **Email tokens** (verify email, reset password) are random 32-byte strings. Only
  their SHA-256 is stored. They are single-use and expire (24 h / 60 min).
- **Sign-up reveals existing emails** ("there's already an account"). Hiding it would
  confuse real customers, and the per-IP limit stops bulk checking.
- **Cart**: guests keep `{variantId, quantity}` lines in localStorage. Signed-in
  shoppers' carts live in `Cart`/`CartItem`. One server action (`cartAction`) handles
  both. It prices every line on the server (shopper's currency, manual prices first),
  lowers quantities above stock, and flags sold-out or removed items. When a guest
  cart arrives with a signed-in request, it is merged by adding quantities together.
  That's how "merged on login" works: the header re-renders with the new user id, and
  the cart reloads. Adding to the cart doesn't reserve stock; that happens at checkout
  (Phase 4, see below).
- **Account**: profile (with recorded marketing-consent timestamps), address book
  (ISO 3166-2 states for US/CA/AU, since tax depends on them), order history and
  detail. Guest orders placed with the same email show up once the email is
  verified. There's also a wishlist (`features.wishlist`).
- **Email** goes through `EmailProvider` (`src/server/providers/email`): Mailpit's
  HTTP API locally, Resend in production, console in CI. Templates are React Email
  components (`src/emails`) styled from the brand palette. A failed send is logged
  and never breaks the request.
- `/admin` currently has placeholder pages that enforce their permissions (dashboard,
  settings, staff). Phase 5a builds the real admin on top of the same guards.

## Checkout & payments (Phase 4)

- **One calculation, run twice.** `computeQuote` (`src/lib/checkout/quote.ts`) is pure:
  lines → discounts → shipping → tax → totals. The checkout page calls it (through
  `quoteCheckoutAction`) on every change to show the summary, and `placeOrder` runs it
  again with fresh data. The browser only sends choices (address, shipping rate, code,
  payment method) plus the total it showed. If the server's total differs, the order
  isn't placed and the shopper sees the new numbers first.
- **Order of operations**: discounts apply to item prices; shipping thresholds
  (`freeAboveCents`, price-based rates) use the discounted subtotal; tax is per line
  after discounts, plus shipping when the rate says so. Inclusive prices keep the total
  and extract the tax; exclusive prices add it. Rounding happens per line, and
  order-level discounts are spread over lines with a largest-remainder split
  (`allocate`), so line totals always add up to the order total.
- **Discounts**: dates, usage limits and per-customer limits are checked against the DB
  (`resolveDiscountCode`); the stacking rules (one code + the best automatic one, if
  both combine; otherwise the bigger wins and the shopper is told why) are pure
  (`selectDiscounts`). Fixed amounts convert without the price rounding rule (€13.80,
  not €13.99). Usage is counted with a conditional `UPDATE … WHERE usageCount <
usageLimit` inside the order transaction, so a limit can't be overshot by concurrent
  orders. Cancelling an unpaid order gives the use back.
- **Shipping**: the most specific zone wins (`US-HI` before `US`); options keep the
  admin's order; the default is the first delivery option (never local pickup).
- **Placing an order** is one transaction: create the order, reserve stock with
  `UPDATE "ProductVariant" SET stock = stock - n WHERE id = … AND (stock >= n OR
backorder) RETURNING stock` (rows locked in a fixed order so concurrent checkouts can't
  deadlock), snapshot the items, record discounts. If any row doesn't update, the whole
  order rolls back and the shopper is told which item sold out. Placing orders is
  rate-limited per IP, because each attempt holds stock.
- **Payment providers** sit behind `PaymentProvider` (`src/server/providers/payments`):
  create a hosted checkout, expire it, and turn webhooks into provider-neutral
  `PaymentEvent`s. Stripe Checkout gets ad-hoc prices per line, a tax line (exclusive
  prices only), the shipping rate, and our discount as a one-off coupon, so Stripe's
  total equals ours to the cent (a mismatch is still flagged on the order).
- **Test provider**: without Stripe keys, checkout redirects to `/checkout/test-payment`,
  whose buttons emit the same events a webhook would. Local dev, CI and E2E need no
  Stripe account. Env validation refuses it in production unless
  `ALLOW_TEST_PAYMENTS=true` (for a public demo).
- **Webhooks are the source of truth.** Returning from Stripe never marks an order paid;
  `/order/<token>` polls until the webhook lands. Each event id is inserted into
  `ProcessedWebhookEvent` in the same transaction as its effect, so redelivered events
  are no-ops. Delayed methods (bank debits) move the order to `AWAITING` and keep the
  stock; `async_payment_failed` and `checkout.session.expired` cancel and restock.
  Payment arriving for an order that was already cancelled is recorded as
  `PAID_AFTER_CANCEL` for staff to resolve rather than silently re-reserving stock.
- **Reservations**: online orders hold stock until the Stripe session expires (at least
  30 minutes, `checkoutReservationMinutes`) plus a 10-minute grace period. Expired holds
  are released by the expiry webhook, before every new order, and by
  `/api/cron/release-reservations` (daily on Vercel's Hobby plan; cron routes share
  `rejectUnauthorizedCron` in `src/server/cron.ts`). Leaving the payment
  page via "back" cancels that order at once, so retrying doesn't hold stock twice.
- **Offline methods** (cash on delivery, bank transfer) place the order immediately with
  `paymentStatus: AWAITING`; the instructions appear on the confirmation page and email.
  A fully discounted order is paid on placement.
- **Order access**: `/order/<token>` uses a random 24-byte `accessToken`, so guests can see
  their order without an account and order numbers can't be enumerated. The page is
  `noindex` and sends no referrer.
- **After an order is confirmed** (paid, or placed offline): best-seller counts go up, the
  bought items leave the customer's saved cart, and the confirmation plus the
  new-order alert (`StoreSettings.alertEmail`, falling back to the brand's contact
  email) are sent in `after()`. Email failures are logged as order events and never
  fail the payment.

## Admin: products, inventory, staff (Phase 5a)

- **Every admin action checks its permission on the server.** Server actions go through
  `withPermission()` (`src/server/admin/action.ts`), which returns
  `{ ok, data } | { ok: false, error, fieldErrors }` and never throws to the client. Route
  handlers (uploads, CSV) use `guardAdminRequest()`. It also refuses cross-origin POSTs,
  because route handlers don't get the CSRF protection that server actions do. The sidebar
  hides links a role can't use, but that's only a convenience.
- **Audit log**: `audit(actor, entry, tx)` writes in the same transaction as the change, so
  a rolled-back change never leaves an audit row. Updates store a field-level diff
  (`src/lib/audit/diff.ts`), including per-variant price changes. Long values are
  summarized.
- **Product editor**: one Zod schema (`src/lib/products/editor.ts`) validates the whole
  product, and one transaction saves it (`src/server/admin/products/save.ts`). Options
  expand into variants with `buildVariantGrid`, which keeps the data of combinations that
  still exist, even when an option is renamed. Options are edited in a draft and applied
  with **Done**, so a half-typed value can't drop variants. The editor remounts after
  each save to pick up new variant ids.
- **Stock only changes with a reason.** The editor sets starting stock for new variants
  only. Later changes go through inventory adjustments, bulk "set stock" or CSV import.
  Each one locks the row (`SELECT … FOR UPDATE`) and writes an `InventoryMovement`, so an
  order placed at the same moment can't be lost.
- **Images**: the browser shrinks photos (longest side 2400 px) so uploads stay under
  4 MB, below serverless request limits. The server checks the file's real type from its
  first bytes. Then `sharp` applies EXIF rotation, strips metadata (including GPS),
  resizes to 2000 px and saves WebP. Storage sits behind `StorageProvider`: local disk
  (served by `/media/[...key]`) or any S3-compatible bucket. Keys are random, so files
  are cached as immutable.
- **CSV**: one row per variant. The parser is pure and unit-tested
  (`src/lib/products/csv.ts`); the server then checks handles, SKUs and categories
  against the database. Imports are all-or-nothing in one transaction, and every error is
  reported with its line and column. Export neutralizes spreadsheet formulas. Images
  aren't imported from URLs, which avoids fetching arbitrary URLs from the server (SSRF).
- **Staff invites**: a single-use token, stored hashed and valid for 7 days, claimed with
  a conditional update. New people set a password. Existing customers sign in and
  accept. Only owners can grant or change the owner role. Deactivating someone bumps
  `sessionVersion`, which signs them out everywhere.
- **Status colors use brand tokens** (primary, accent, destructive, muted), not fixed
  greens or ambers, so the admin follows every rebrand (`npm run check:brand`).
- **Product deletion is permanent**; orders keep their snapshots.

## Admin: orders, customers, settings (Phase 5b)

- **One place decides what an order can do next.** `availableActions()`
  (`src/lib/orders/workflow.ts`) maps status and payment to the allowed steps. The order
  page shows only those buttons, and every service locks the order row
  (`SELECT … FOR UPDATE`) and checks again (`lockOrder`), so two people clicking at once,
  or a webhook arriving meanwhile, can't act on a stale page. Online payments are only
  marked paid by the webhook; offline ones (cash on delivery, bank transfer, manual) by
  staff. Cash on delivery may ship before it's paid.
- **Refunds** (`src/server/admin/orders/refunds.ts`) run in three steps: record a PENDING
  refund while the order is locked (pending refunds count as refunded, so concurrent
  refunds can't exceed what was paid); call the provider outside the transaction, with
  the refund id as the idempotency key; then apply the result. The order's `refundedCents`
  is the larger of its current value and the sum of succeeded refunds, so the
  `charge.refunded` webhook never counts a refund twice. The webhook only records money
  refunded outside the store (Stripe dashboard), and never restocks. Refunds of offline
  payments are recorded only: staff return the money themselves.
- **Suggested refund amounts** split each line's paid total (after discounts, with tax)
  across its units, so refunding unit by unit adds up to the line exactly
  (`src/lib/orders/refunds.ts`). Staff can still type any amount.
- **Restocking never exceeds what the order took.** `returnToStock`
  (`src/server/orders/stock.ts`) works from the order's inventory movements (taken minus
  already returned). Cancelling after a restocking refund, or refunding a cancelled order,
  can't inflate stock. Checkout expiry and cancellation use the same helper.
- **Cancelling** closes an open checkout session first; if the customer just paid, the
  cancel is refused. When asked to, it refunds the payment before cancelling, so a
  provider failure never leaves a cancelled order with the money kept by mistake.
- **Manual orders** are priced by the checkout engine (`computeQuote`) in the base
  currency. A custom shipping price or "no shipping" becomes a one-rate zone, and a manual
  discount a one-off automatic discount, so tax on them matches checkout. Drafts hold no
  stock. Sending a payment link takes the stock and creates a 24-hour provider checkout
  session. The email links to `/order/<token>/pay`, which redirects to the session while
  it's open and to the order page afterwards. Unpaid links expire through the normal
  reservation cleanup. Recording a payment places the order as paid (`MANUAL`).
- **Emails**: shipping confirmation (with tracking link), refund, and payment request
  join the order emails. All are sent in `after()` and logged on the timeline.
  Carrier tracking links are built for common carriers, or pasted by staff.
- **PDFs** (`@react-pdf/renderer`) use the standard PDF fonts: Latin scripts and common
  currency symbols. Other scripts need `Font.register` in
  `src/server/admin/orders/documents.tsx`.
- **Customers**: list stats (orders, spent net of refunds in the base currency, last
  order) come from one SQL aggregate that ignores drafts and checkouts abandoned before
  payment. Disabling an account bumps `sessionVersion` (signs them out) and blocks sign-in;
  their orders stay. Exports respect consent. The marketing list only has active customers
  who agreed to marketing. The full export states everyone's consent, and each export is
  written to the audit log.
- **Settings**: a place can be in only one shipping zone, and only one tax rate covers a
  given country or state. Shipping prices and payment limits are in the base currency. At
  least one payment method must stay on. "Check connection" asks Stripe for the account
  behind the key, and reports test/live mode and whether the webhook secret is set.
- **Not yet in the admin**: categories and collections editing, analytics, content and
  theme settings (Phase 5c).

## Admin: discounts, abandoned checkouts, reviews (Phase 5c, part 1)

- **Discounts** reuse the checkout engine (`src/lib/checkout/discounts.ts`) unchanged; the
  admin adds validation (`src/lib/marketing/discounts.ts`). It keeps only the fields the
  chosen type, method and target use, so a stale value can't sneak back. Codes are stored
  uppercase and are unique (a race between two saves is caught by the index).
  "Status" (active, scheduled, expired, used up, off) is computed, not stored, with the
  same rules in TypeScript and as a Prisma filter. Deleting a discount keeps past orders'
  discount snapshots (`OrderDiscount.discountId` is set to null).
- **Abandoned checkouts** (`src/server/marketing/abandoned.ts`). A checkout counts once the
  quote has an email address. Signed-in shoppers' carts are already in the database. For
  guests (cart in localStorage) the browser keeps a random checkout id next to its cart
  and sends it with each quote. The server keeps a snapshot cart under that id, written
  in `after()` and only when something changed. When an order is confirmed, the
  shopper's open checkouts (own cart, and guest snapshots with the same email) get
  `recoveredOrderId`. They count as recovered only if the reminder went out first.
  The reminder job claims a cart (`abandonedEmailSentAt`) before sending, so a cart is
  never emailed twice. A failed send releases the claim. The email links to
  `/cart/recover/<token>` (a random `recoveryToken`, not the cart id). Guests get the
  lines merged into their browser cart and adopt the snapshot's checkout id. Signed-in
  owners go straight to checkout. A guest cart opened by a signed-in shopper is merged
  into their account. Guest snapshots are deleted after 90 days without activity.
- **The checkout can't submit a stale total.** The summary is re-priced 250 ms after
  each change, and the pay button stays disabled until the quote matches the current
  inputs. The server's "total changed" check is the safety net, not the normal path.
- **Reviews**: one per customer per product (`@@unique([productId, userId])`); writing again
  edits it and sends it back for approval. "Verified purchase" means a paid order with
  that product. `Product.ratingAvg/ratingCount` are recomputed from published reviews
  in the same transaction as every status change, and both the product's review cache
  tag and the catalog tag are invalidated. Text is plain (shown as text, never HTML).
  Submissions are rate-limited per account.

## Admin: dashboard, content, brand, email templates (Phase 5c, part 2)

- **Sales numbers** (`src/server/admin/analytics.ts`). A sale is an order that was paid
  (`PAID`, `PARTIALLY_REFUNDED` or `REFUNDED`, never a draft); unpaid offline orders
  count once the money is marked received. Orders are dated by `placedAt` (falling back
  to `createdAt`). Everything is in the base currency, using each order's stored
  exchange rate. Net sales = what customers paid (tax and shipping included) minus
  refunds; average order = gross / orders. Gross profit is sales before tax, net of
  refunded units, minus `unitCostCents`, **only for items with a known cost**; the tile
  says when that isn't all sales. Profit and the CSV export are admin-only.
- **Days are UTC calendar days** (`src/lib/analytics/range.ts`), so totals don't change
  with the viewer's time zone. "Last 30 days" includes today; it is compared with the 30
  days before. "Last 12 months" is this month and the 11 before it.
- **Ranges** are presets (`today`, `7d`, `30d`, `90d`, `12m`) or `range=custom&from=…&to=…`
  (inclusive UTC days, up to two years). Today is charted by the hour and compared with
  yesterday; custom ranges by day, or by month past 92 days, and compared with the same
  number of days just before. An invalid custom range falls back to 30 days and says so.
  Every link and export carries the range (`rangeQuery`).
- **Customers** are an account, or a lowercased email for guest checkouts. "New" means
  their first paid order ever falls in the range. **Refunds** on the dashboard are the
  successful refunds issued in the range (whenever the order was placed), unlike net
  sales, which subtracts refunds from the orders placed in the range.
- **Sales by category** rolls subcategories up to their top-level category with a
  recursive CTE; sales of products without a category (or since deleted) are "No
  category". Item sales are net of refunded units, tax included, like top products.
- **CSV exports** (`/api/admin/reports/[report]`: `sales`, `products`, `categories`,
  `customers`) need `reports.export`; the customer list also needs `customers.export`.
- **Visitors** (for the conversion rate) are counted without storing anything
  personal. The storefront posts to `/api/visit` once a day per browser (skipped when Do Not
  Track or Global Privacy Control is on), and the server adds 1 to that day's
  `DailyTraffic.visitors`. A `visited` cookie holding the date stops repeat counts;
  common bots are skipped. Nothing about the visitor is stored. It is an estimate, not
  an audit-grade number: anyone can post to the endpoint.
- **Onboarding** steps are derived from data (a brand override exists, an active
  product, a shipping rate, a tax rate, a way to pay, a non-draft order), so they can't
  get out of sync. Hiding the checklist stores `onboardingDismissedAt`.
- **Content**: pages store sanitized HTML plus Tiptap JSON (same pipeline as product
  descriptions). Banners are `hero` (slides) or `promo` (the first live one shows on the
  home page); "live" follows the same rules as `getActiveBanners`. Menus are saved whole
  (delete and re-insert in one transaction), two levels deep; links must be a site path,
  an http(s) URL, `mailto:` or `tel:`. Every content change calls
  `updateTag("content")` (and `page:<slug>` for pages).
- **Brand settings** store only what differs from `brand.config.ts`
  (`src/lib/brand/overrides.ts`), so values the owner never touched keep following the
  developer's file. Before saving, the result is run through `resolveBrand`; nothing is
  stored that it would reject. The live preview is the real theme: the editor applies
  `brandToCssVariables(draft)` to the preview element, and because the Tailwind tokens
  are `@theme inline`, every `bg-primary`/`font-heading` inside it follows the draft.
- **Email templates** (`src/lib/email/templates.ts`). The owner edits the words; the
  layout, order tables, tracking and buttons stay in the React Email components. The
  message is markdown, rendered and sanitized like page content. Placeholders are checked
  per email (an unknown `{{x}}` can't be saved). Values are escaped before rendering, so
  a customer named `**Bob**` can't add formatting or HTML. Without a saved row, the
  defaults in code are used. Order confirmations and cart reminders can't be turned off
  here (cart reminders have their own switch).
- Admin toasts appear at the top: the sticky save bars sit at the bottom.

## Admin: categories and collections (Phase 5d)

- **Category tree** (`src/lib/catalog/admin.ts`, `src/server/admin/catalog/categories.ts`).
  A save checks the whole tree (`isValidParent`) so a category can't sit under itself or
  a descendant; the editor also leaves those out of the parent list. Moving to a new
  parent puts the category last among its new siblings. Deleting moves its children up
  to its parent and leaves products uncategorized (`onDelete: SetNull`).
- **Automatic collections refer to categories by slug.** Renaming a category's slug
  rewrites those rules in the same transaction; deleting a category a rule uses is
  refused, naming the collections.
- **Collections** (`src/server/admin/catalog/collections.ts`). The input is validated for
  its type, and only what that type uses is stored (products for manual, rules for
  automatic), so switching back can't revive stale data. Manual product links are
  replaced whole with their positions. Counts and the rules preview use the same
  `rulesWhere`/`visibleProductWhere` as the storefront, so "visible to shoppers" matches
  what shoppers get. A collection a discount targets can't be deleted.
- **Home page order** is `Collection.homePosition` (null = not featured). Featuring one
  appends it; the order panel saves the whole featured list and is refused if the set
  changed since the page loaded.
- **Ordering UI**: `ReorderList` (native drag and drop plus up/down buttons and a live
  announcement, so it works with a keyboard and screen readers) and `MoveButtons` (one
  step at a time through a server action, for long lists like the category tree).
- Every change calls `updateTag("catalog")`.
- **"New" forms start blank** (`FreshForm`). With Cache Components, Next keeps visited
  routes mounted (hidden, in React `<Activity>`) with their state, so going back to
  `/…/new` showed the last thing created. Editors bump a key on successful create, in the
  same transition as navigating away.

## SEO (Phase 6)

- **Structured data** is built by pure functions in `src/lib/seo/json-ld.ts` and rendered
  by `<JsonLd>`. Prices are in the base currency (crawlers have no currency cookie); a
  product has one `Offer` per variant (`?variant=` URLs), with availability from stock and
  the backorder setting. Ratings are only included while reviews are switched on. The JSON
  is escaped (`<`, `>`, `&`, U+2028/9) so product or review text can't close the script tag.
- **`openGraph` is set whole on every page** (`openGraphFor` in `src/server/seo/metadata.ts`).
  Next replaces a parent's `openGraph` object instead of merging it, so a page that set only
  its title would lose the site name and image. SVG images are skipped (social networks
  don't render them) in favour of the generated `/og` card.
- **Listings**: each page of a plain listing is its own canonical URL (`?page=2`), so
  products deep in a category stay discoverable; any filter, sort or search makes the view
  `noindex, follow` with the unfiltered page as canonical (`listingSeo`).
- **Sitemaps** use `generateSitemaps`, split by `PRODUCTS_PER_SITEMAP`, ordered by id so a
  product stays in the same file. Next doesn't write a sitemap index, so `robots.txt`
  lists every file. Both are cached under the catalog/content tags.
- Next 16 streams metadata into the body for ordinary browsers and blocks for crawlers
  (by user agent), so crawlers always get it in `<head>`. E2E tests wait for it.

## Accessibility (Phase 6)

Target: WCAG 2.2 AA, storefront and admin.

- **Checks.** `eslint-plugin-jsx-a11y`'s full recommended set runs as errors (Next turns on
  only a few rules, as warnings). `tests/e2e/a11y.spec.ts` runs axe on every storefront,
  account and admin page, on desktop and mobile, and tests the keyboard paths below. axe
  finds roughly a third of real problems, so the rest of this list is checked by hand
  when a page changes.
- **Brand colors stay readable whatever the owner picks.** Text on a fill (`*-foreground`)
  is black or white, whichever reads. Brand colors used as _text_ on the page
  (`text-primary-text`, `text-accent-text`: links, "In stock", "Only 2 left") come from
  `readableTint`, which darkens or lightens the color only as far as 4.5:1 needs. Fills,
  buttons and the focus ring use the exact brand color; the brand editor warns when that
  color fails 3:1 as a focus ring. Never use `text-primary` or `text-accent` for text.
- **Skip link** (`SkipLink`) is the first Tab stop in the storefront and admin. It targets
  `<main id="main" tabIndex={-1}>` so focus really moves, not just the scroll position.
- **Forms.** Every control with an error has `aria-invalid` and `aria-describedby` pointing
  at the error text: `TextField`, the admin `Field` (its render prop passes the id), or
  `useErrorIds()` for rows and custom layouts. Form-level messages are `role="alert"`.
- **Choices are native radios** (product options, rating, shipping method): one Tab stop
  per group and arrow keys, with no custom key handling. Product options stretch a
  transparent radio over the styled label.
- **Motion.** `prefers-reduced-motion` cuts animations, transitions and smooth scrolling
  to near zero (not `none`, so dialogs' end events still fire); code that scrolls with JS
  checks the same media query.
- **Page titles** are unique per page: Next's route announcer reads `document.title` on
  client-side navigation.
- **`global-error.tsx`** replaces the whole document when the root layout fails. It has
  no app styles, so it uses system colors (`Canvas`/`CanvasText`) and a React `<title>`.

## Performance (Phase 6)

Measured on a production build with a throttled mid-range phone (4× CPU, 1.6 Mbps,
150 ms RTT): storefront pages have LCP under 1.1 s, under 25 ms of blocking time and no
layout shift. Every route is partially prerendered: the static shell is served
immediately and the dynamic parts stream in.

- **Keep zod out of the browser.** Shared files in `src/lib` are imported by client
  components too, and a module-level `z.object(...)` can't be tree-shaken, so one schema
  in a shared file ships all of zod (~35 KB compressed) to every page. Schemas for what
  the browser sends live in their own files (`src/lib/cart/schemas.ts`); constants client
  forms need live apart from the schemas (`src/lib/account/limits.ts`); and
  `listing-params.ts` checks its values without zod. Admin editors do validate in the
  browser with zod, and that's fine there.
- **Native `<select>`** for the storefront's currency and sort controls: no dropdown
  library on every page, and phones show their own picker. The Radix `Select` is
  admin-only.
- **Images.** `sizes` matches the layout, capped at the content width (1232 px), so wide
  screens don't download images twice the size they show. Above-the-fold images use
  `loading="eager"` and, when they are likely the largest thing on screen (hero, main
  product image, first listing row), `fetchPriority="high"`. `priority` is deprecated in
  Next 16. Uploads are served with a one-year immutable cache (their keys are unique).
- **No layout shift while client data loads**: the cart area reserves its loading
  placeholder's height, so an empty cart doesn't pull the footer up.
- **Fonts**: every font in the catalog is declared, but with `preload: false` browsers
  download only the two the brand uses.
- **Checking bundles**: `npx next analyze` opens Turbopack's analyzer;
  `next analyze --output --snapshot <name>` then `next analyze export --snapshot <name>`
  writes JSON Lines you can compare between branches.

## Tests and docs (Phase 7)

- `tests/e2e/critical-paths.spec.ts` runs the spec's four journeys end to end, one test
  each: customer (search → cart → `WELCOME10` → test payment → order in the account),
  admin (create a product with variants and an image → a shopper buys it → ship with
  tracking → refund → stock restored), owner (upload a logo, change colors → the
  storefront's header and CSS variables change) and staff (no Settings or Staff links,
  and the pages refuse). Payment uses the built-in test provider, since CI has no Stripe
  account; the Stripe adapter and webhook handling are unit tested.
- It replaced the brand test in `admin-content.spec.ts`: two tests changing and
  resetting the store-wide brand in parallel would undo each other.
- `npm run setup` (`scripts/setup.ts`) brings the quick start down to four commands. It
  only fills an empty `AUTH_SECRET` and only seeds a database without products, so it's
  safe to rerun.
- The phone header didn't fit (the currency picker pushed the cart off screen below
  452 px). The picker moved into the mobile menu below `sm`, and the logo can shrink.

## Follow-ups after Phase 7

- **Currencies screen** (Settings → Currencies): see [Multi-currency](#multi-currency).
- **Guest cart race**: a cart reload that started before a cart was restored from a
  reminder email (in practice, the header's sign-in state arriving late) answered with
  the old, empty cart and wiped the restored one. Server actions run one at a time, so
  the reload waited behind the restore with stale input. A plain reload now only writes
  the stored guest cart back if it hasn't changed since the request was sent; changes
  (add, remove) still always write. Covered by an e2e test that fails without the fix.
- **Brand text on brand tints**: `--primary-text` is now made readable against a 12%
  primary tint rather than the page background, because active filter chips put it on
  `bg-primary/10`. With some colors (e.g. `#0e7490`) the text was 4.45:1 there.

## Versions (pinned at scaffold time)

| Package    | Version  | Note                                                                                                                        |
| ---------- | -------- | --------------------------------------------------------------------------------------------------------------------------- |
| Next.js    | 16.4     | App Router, Turbopack, Cache Components                                                                                     |
| React      | 19.3     |                                                                                                                             |
| TypeScript | 6.0      | 7.x (native compiler) isn't supported by typescript-eslint yet                                                              |
| Prisma     | 7.10     | `latest` on npm is an 8.0 RC, so we stay on the stable line. Uses the `prisma-client` generator and the `pg` driver adapter |
| Tailwind   | 4.3      | CSS-first config; tokens in `globals.css`                                                                                   |
| Zod        | 4.6      |                                                                                                                             |
| stripe     | 23.2     | Stripe API version 2026-11-18 (pinned by the SDK)                                                                           |
| sharp      | 0.35     | Image resizing / WebP for uploads                                                                                           |
| Tiptap     | 3.35     | Rich-text product descriptions                                                                                              |
| react-pdf  | 4.9      | Invoices and packing slips                                                                                                  |
| Auth.js    | 5.0 beta | the App Router line of `next-auth` (5.0.0-beta.32, pinned)                                                                  |
