# Storefront Kit

A white-label, full-stack e-commerce template: Next.js 16, TypeScript, Tailwind, shadcn/ui,
PostgreSQL + Prisma, Stripe. Rebrand it from one config file or from the admin panel.

> 🚧 Work in progress. The full README (screenshots, rebrand guide, deployment) arrives in
> Phase 7. See [docs/SPEC.md](docs/SPEC.md) for the roadmap and
> [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for design decisions.

## Quick start

Requires Node 22+ and Docker.

```bash
cp .env.example .env
npm install
npm run services:up      # Postgres (localhost:5433) + Mailpit (http://localhost:8025)
npm run db:migrate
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

## Rebranding (preview)

Edit [`brand.config.ts`](brand.config.ts) (name, logo, colors, fonts, radius, currency,
contact, social, SEO, announcement bar, feature flags) and put assets in `public/brand/`.
Values the owner saves in the admin settings are stored in the database and override this
file.

## License

MIT (added in Phase 7).
