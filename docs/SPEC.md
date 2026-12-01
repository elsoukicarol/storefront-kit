# Project: White-Label E-commerce Storefront Template

## Goal
Build a production-quality, full-stack e-commerce web app that works as a **white-label template**.
Anyone who clones the repo should be able to rebrand it (name, logo, colors, fonts, copy, currency,
social links, policies) either by editing ONE config file (developers) or from the admin panel (non-technical
store owners), without touching component code. The store owner must be able to run the entire business
from the admin panel.
This is also a portfolio project, so code quality, tests, docs and clear architecture matter as much as features.

## Tech stack (use these unless you have a strong reason not to; explain any deviation)
- Next.js (App Router) + TypeScript (strict mode)
- Tailwind CSS + shadcn/ui, with theme values driven by CSS variables generated from the brand settings
- PostgreSQL + Prisma ORM
- Auth.js (email/password + Google OAuth), with roles: CUSTOMER, STAFF, ADMIN, OWNER
- Stripe Checkout + Stripe webhooks for payments and refunds (test mode)
- Zod for validation on every API boundary / server action
- Resend (or nodemailer) for transactional emails, with React Email templates
- Image uploads via UploadThing or S3-compatible storage (abstract behind an interface)
- Recharts for admin analytics, TanStack Table for admin tables, Tiptap for rich-text editing
- PDF generation for invoices/packing slips (e.g. @react-pdf/renderer)
- Vitest for unit tests, Playwright for E2E
- Docker Compose for local Postgres; GitHub Actions CI (lint, typecheck, test, build)

## Branding system (the core feature)
- `brand.config.ts` at the root, validated by a Zod schema, containing: store name, tagline, logo paths,
  favicon, color palette (primary, secondary, accent, background, foreground, muted, destructive),
  font families, border radius, currency + locale, contact info, social links, SEO defaults,
  announcement bar text, feature flags (reviews, wishlist, coupons, guest checkout).
- Admin-editable settings (stored in the DB) take priority over `brand.config.ts`, which acts as the
  default/fallback. Developers can rebrand from code; non-technical owners can rebrand from the UI.
- `/public/brand/` folder for default logos and images.
- Default editable content (hero, about page, FAQ, shipping/returns/privacy policies) in `/content/*.md`,
  which seeds the DB-backed pages editable from the admin.
- No hardcoded brand strings or colors anywhere in components. Add a lint check or test that enforces this.
- Ship two example configs (`examples/brand-minimal`, `examples/brand-bold`) to prove that rebranding works.
- `npm run brand:init`: an interactive CLI that asks questions and writes `brand.config.ts`.

## Storefront features
- Home: announcement bar, hero/banners, featured collections, best sellers, newsletter signup
  (all managed from the admin)
- Catalog: categories/collections, search, filters (price, category, attributes), sorting, pagination
- Product page: image gallery, variants (size/color) with per-variant price/stock/SKU, compare-at price,
  related products, reviews
- Cart: persistent for logged-in users, localStorage for guests, merged on login
- Checkout: guest + logged-in, address, shipping method, discount codes + automatic discounts,
  tax calculation, Stripe payment (plus optional cash on delivery / bank transfer if enabled)
- Order confirmation page + email; shipping email with tracking link
- Account: profile, saved addresses, order history and order detail, wishlist
- Responsive, accessible (WCAG AA, keyboard navigation), SEO (metadata, sitemap, robots, JSON-LD Product schema)

## Admin panel (/admin): full store management, no code required

### Access & roles
- Roles: OWNER (everything incl. settings & staff), ADMIN (everything except billing/staff),
  STAFF (orders, products, customers; no settings).
- Permission checks enforced on the server for every admin route, server action and API call (not just hidden in the UI).
- Staff management: invite by email, assign role, deactivate.
- Audit log: who changed what and when (products, prices, orders, settings), filterable.

### Dashboard & analytics
- KPI cards with date range picker (today, 7d, 30d, 90d, custom) and comparison vs. previous period:
  revenue, orders, average order value, conversion rate, new vs. returning customers, refunds, profit (using cost per item).
- Charts: revenue over time, orders over time, sales by category, top products, top customers.
- Low-stock and out-of-stock alerts, recent orders, pending orders needing action.
- Export any report to CSV.

### Products
- Create/edit/duplicate/archive/delete products with: title, slug, rich-text description, price,
  compare-at price, cost per item (for profit margin), SKU, barcode, weight, tags, SEO title/description.
- Variants (size, color, etc.), each with its own price, SKU, stock and image; bulk-generate variants from options.
- Image upload: drag-and-drop, multiple images, reorder, set main image, alt text, auto-resize/optimize.
- Status: draft / active / archived; scheduled publish date.
- Bulk actions: publish, unpublish, delete, change price, add to collection, edit stock.
- CSV import/export of products (with validation and an error report for bad rows).
- Search, filters and sorting in the product table; pagination.

### Inventory
- Stock per variant, low-stock threshold per product, manual stock adjustments with a reason (restock, damaged, correction).
- Inventory history log per variant.
- Option to allow/deny backorders.

### Categories & collections
- CRUD for categories (nested) and collections, with image, description, SEO fields.
- Manual collections (pick products) and automatic collections (rules: tag, price, category).
- Drag-and-drop ordering of products within a collection and of collections on the home page.

### Orders
- Order list with filters (status, payment status, date, customer, total) and search by order number/email.
- Order detail: items, customer, addresses, payment info, timeline of events, internal notes.
- Status workflow: pending → paid → processing → shipped → delivered; cancel; full or partial refund via Stripe
  (restocks inventory when chosen).
- Add tracking number + carrier → sends a shipping email to the customer automatically.
- Printable invoice and packing slip (PDF).
- Manual/draft orders created by the admin (e.g. phone or Instagram orders) with a payment link.

### Customers
- Customer list with search, total spent, order count, last order date.
- Customer detail: orders, addresses, notes, tags; ability to disable an account.
- Export customers to CSV (respecting marketing consent).
- Newsletter subscribers list.

### Marketing
- Discount codes: percentage, fixed amount, free shipping, buy X get Y; limits by date, usage count,
  per-customer use, minimum order, specific products/collections.
- Automatic discounts (no code needed).
- Abandoned cart list, with an optional recovery email.
- Announcement bar and home page hero/banners editable from the admin.

### Reviews
- Moderate product reviews: approve, hide, reply, delete.

### Content & storefront settings (edit the brand without code)
- Settings page that overrides `brand.config.ts` defaults at runtime (stored in the DB):
  store name, logo, favicon, colors, fonts, contact info, social links, currency, SEO defaults, feature flags.
- Live preview of theme changes before saving.
- Edit pages: About, FAQ, Shipping, Returns, Privacy, Terms (rich-text editor).
- Navigation menu editor (header and footer links).

### Shipping, taxes & payments
- Shipping zones (countries/regions) with flat, weight-based or price-based rates; free-shipping threshold; local pickup.
- Tax rates by region, prices tax-inclusive or tax-exclusive.
- Payment settings: Stripe keys status/connection check; option to enable cash on delivery / bank transfer.

### Notifications
- Email templates (order confirmation, shipping, refund, password reset, abandoned cart) editable with
  brand colors and preview.
- Admin email alerts for new orders and low stock (toggleable).

### Admin UX requirements
- Responsive (usable on a phone), sidebar navigation, global search (products, orders, customers).
- Optimistic UI, toast notifications, confirmation dialogs for destructive actions, unsaved-changes warning.
- Every table: search, filters, sort, pagination, bulk select.
- Empty states that guide a new owner ("Add your first product").
- First-run onboarding checklist: add logo → set colors → add first product → set shipping → connect Stripe → go live.

## Engineering requirements
- Prices stored as integer cents. Never trust client-sent prices: recompute totals, discounts, shipping and tax on the server.
- Inventory is reserved/decremented safely, using transactions so two buyers can't buy the last item.
- Stripe webhook is the source of truth for marking orders paid/refunded; it is idempotent and verifies signatures.
- Clear layering: `app/` (routes/UI), `components/`, `lib/` (domain logic, services), `server/` (DB access).
  Business logic (pricing, discounts, tax, shipping, inventory, permissions) must be unit-testable without Next.js.
- Payment, email and file-storage providers sit behind interfaces so they can be swapped.
- Security: role/permission checks on every admin route/action, rate limiting on auth endpoints, CSRF-safe patterns,
  upload validation (type/size), no secrets in the client, `.env.example` documented.
- Analytics queries are efficient (proper indexes, aggregated in SQL, not in JS loops).
- Seed script with realistic demo data: categories, ~30 products with variants and images, ~200 orders spread
  over the last 90 days (so the dashboard looks real), customers, reviews, discount codes, and one user per role.

## Testing
- Unit tests for cart, pricing, discounts, tax, shipping, inventory and permission logic.
- E2E (Playwright):
  1. Customer: browse → add to cart → apply coupon → checkout (Stripe test card) → order visible in account.
  2. Admin: log in → create product with variants and images → it appears in the storefront →
     fulfill an order with tracking → refund it → stock restored.
  3. Owner: change logo and colors in settings → storefront reflects the new brand.
  4. Staff: cannot access settings or staff management.

## Documentation
- README: screenshots (storefront + admin), live demo link placeholder with demo admin credentials,
  features, architecture diagram (Mermaid), quick start (≤5 commands), "Rebrand your store" guide
  (both via config and via admin), deployment guide (Vercel + Neon/Supabase + Stripe webhook setup),
  and a "Design decisions" section explaining key trade-offs.
- CONTRIBUTING.md and an MIT LICENSE.

## How to work
Work in phases. At the end of each phase, stop, summarize what you built, list how to verify it,
and wait for me before continuing. Commit after each phase with a clear message.
1. Scaffold, tooling, CI, Docker, Prisma schema, brand config system + theming (config + DB override)
2. Catalog + product pages + seed data
3. Cart + auth + roles + account
4. Checkout + Stripe + webhooks + emails + inventory
5a. Admin shell, roles/permissions, audit log, products + inventory + image upload + CSV import
5b. Orders, customers, refunds, invoices, manual orders, shipping/tax/payment settings
5c. Dashboard analytics, marketing/discounts, abandoned carts, reviews, content & theme settings
    with live preview, navigation editor, email templates, onboarding checklist
6. SEO, accessibility, performance pass
7. Tests covering all critical paths, README and docs, example brands, brand:init CLI

Before Phase 1, show me the proposed Prisma schema, folder structure and role/permission matrix for approval.
Ask me if anything in this spec is ambiguous instead of guessing.
