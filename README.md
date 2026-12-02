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

| Script                             | What it does                                                     |
| ---------------------------------- | ---------------------------------------------------------------- |
| `npm run dev` / `build` / `start`  | Next.js                                                          |
| `npm run lint`                     | ESLint + `check:brand` (no hardcoded colors/brand strings in UI) |
| `npm run typecheck`                | Route type generation + `tsc`                                    |
| `npm test` / `npm run test:e2e`    | Vitest unit tests / Playwright E2E                               |
| `npm run db:migrate` / `db:studio` | Prisma migrations / Prisma Studio                                |
| `npm run ci`                       | Everything CI runs before the build                              |

## Demo data

`npm run db:seed` creates the same store every time: 33 products (including a draft, a
scheduled and an archived one), 90 variants, collections, content pages, EUR/GBP prices,
shipping zones, tax rates, discount codes, 80 customers, 200 orders over the last 90
days and reviews. Product images are generated illustrations in `public/demo/`.

Demo logins (password `demo-password-123`, override with `SEED_DEMO_PASSWORD`):
`owner@example.com`, `admin@example.com`, `staff@example.com`, `customer@example.com`.
The demo customer has an order history and a saved address.

Emails (welcome/verify, password reset) land in Mailpit at http://localhost:8025.
Google sign-in appears once `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET` are set.

Catalog reads are cached by Next.js. After `npm run db:reset`, restart the dev server
so it doesn't serve data with the old ids. In normal use, admin changes invalidate the
cache automatically.

## Rebranding (preview)

Edit [`brand.config.ts`](brand.config.ts) (name, logo, colors, fonts, radius, currency,
contact, social, SEO, announcement bar, feature flags) and put assets in `public/brand/`.
Values the owner saves in the admin settings are stored in the database and override this
file.

## License

MIT (added in Phase 7).
