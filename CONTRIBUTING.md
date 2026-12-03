# Contributing

Thanks for helping. Bug reports, fixes, docs and new features are all welcome.

## Before you start

- **Bugs**: open an issue with the steps to reproduce it, what you expected and what
  happened. Screenshots help for anything visual.
- **Features**: open an issue first so we can agree on the approach before you spend
  time on it. Storefront Kit is a template, so a feature should be useful to most stores
  and switchable when it isn't.
- **Security problems**: please don't open a public issue. Report them privately through
  GitHub's "Report a vulnerability" on the Security tab.

## Set up

Requires Node 22+ and Docker.

```bash
npm install
npm run setup   # .env, Postgres + Mailpit, migrations, demo data
npm run dev
```

Demo logins and the rest are in the [README](README.md#development).

## How the code is organized

Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) first. In short:

- `src/lib`: pure domain logic (money, pricing, discounts, tax, brand, order rules). No
  Next.js or Prisma imports, so it can be unit tested. Put business rules here.
- `src/server`: database access, services, server actions, auth and permission checks,
  and provider adapters. Files here are `server-only`.
- `src/app`: routes. Keep them thin: parse input, call `src/server`, render.
- `src/components`: UI. Use theme tokens (`bg-primary`, `text-muted-foreground`…), never
  raw colors, Tailwind palette classes or the store's name. `npm run check:brand` fails
  on those.

## Rules of thumb

- **Permissions**: every admin page, action and API route checks a permission with
  `requirePermission()` (pages), `withPermission()` (server actions) or
  `guardAdminRequest()` (route handlers), never a role name. Add new permissions to
  `src/lib/permissions` and the table in `docs/ARCHITECTURE.md`.
- **Money** is integer cents. Use the helpers in `src/lib/money`; never floats.
- **Validation**: parse every input with zod on the server, even if the form already
  checks it.
- **Database changes**: edit `prisma/schema.prisma`, run `npm run db:migrate -- --name
short-description`, and commit the migration. Update the seed if the demo needs the new
  data.
- **Accessibility**: use real buttons, links and form controls with labels; connect
  errors with `aria-describedby`. Lint runs `jsx-a11y`, and `tests/e2e/a11y.spec.ts` runs
  axe on the main pages: add new pages there.
- **Next.js 16**: some APIs differ from older versions. Check the docs in
  `node_modules/next/dist/docs/` before using one you're unsure about.
- **Copy**: short, plain sentences in the UI and docs. Say what happened and what to do
  next.

## Tests

- Unit tests (Vitest) sit next to the code: `foo.ts` → `foo.test.ts`. Cover new logic in
  `src/lib` with them.
- End-to-end tests (Playwright) are in `tests/e2e/`. Each test creates the products and
  users it needs and deletes them afterwards, because the suite runs in parallel against
  the demo database. Tests that change store-wide settings run only in the `chromium`
  project and put things back in a `finally` block.
- Run a single file with `npx playwright test tests/e2e/checkout.spec.ts`.

## Before you open a pull request

```bash
npm run ci          # lint, format check, typecheck, unit tests
npm run test:e2e    # end-to-end tests (needs the database)
```

Run `npm run format` if the format check fails. CI runs the same checks plus a
production build and the end-to-end tests on desktop and mobile.

In the pull request, say what changed and why, how you tested it, and add screenshots for
UI changes. Keep each pull request to one change; small ones get reviewed faster.

## License

By contributing, you agree that your contributions are licensed under the
[MIT License](LICENSE).
