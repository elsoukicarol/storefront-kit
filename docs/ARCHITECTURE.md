# Architecture & design decisions

Living document. It records the decisions approved before Phase 1, and the README's
"Design decisions" section will be built from it.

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
- The admin enables extra currencies (`Currency`), each with an exchange rate and a
  rounding rule (`none`, `whole`, `x.99`, `x.95`).
- Each variant has a base price plus **optional manual prices per currency**
  (`VariantPrice`). If there's no manual price, the base price is converted and rounded.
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
`src/lib/permissions` and is enforced in `requirePermission()` / `adminAction()` on the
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
  (Phase 4).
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

## Versions (pinned at scaffold time)

| Package    | Version  | Note                                                                                                                        |
| ---------- | -------- | --------------------------------------------------------------------------------------------------------------------------- |
| Next.js    | 16.4     | App Router, Turbopack, Cache Components                                                                                     |
| React      | 19.3     |                                                                                                                             |
| TypeScript | 6.0      | 7.x (native compiler) isn't supported by typescript-eslint yet                                                              |
| Prisma     | 7.10     | `latest` on npm is an 8.0 RC, so we stay on the stable line. Uses the `prisma-client` generator and the `pg` driver adapter |
| Tailwind   | 4.3      | CSS-first config; tokens in `globals.css`                                                                                   |
| Zod        | 4.6      |                                                                                                                             |
| Auth.js    | 5.0 beta | the App Router line of `next-auth` (5.0.0-beta.32, pinned)                                                                  |
