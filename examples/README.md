# Example brands

Two complete brands that show the store can be rebranded without touching any code.
Each folder has a `brand.config.ts` and its logos in `public/brand/`.

| Example                                                      | Look                                                                   | Also changes                                                                      |
| ------------------------------------------------------------ | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| [`brand-minimal`](brand-minimal/brand.config.ts) "Northline" | Black and white, one sans-serif (Geist), square corners                | Euros (`en-IE`), no announcement bar, reviews and wishlists off, bank transfer on |
| [`brand-bold`](brand-bold/brand.config.ts) "Juniper & Jolt"  | Purple, yellow and pink, Space Grotesk and DM Sans, very round corners | Pounds (`en-GB`), promo bar, social links                                         |

## Try one

```bash
npm run brand:init -- --example minimal   # or: bold
npm run dev
```

This replaces `brand.config.ts` and the files in `public/brand/` (use git to go back:
`git checkout -- brand.config.ts public/brand`). Content pages and the home page banner
keep the text they were seeded with; run `npm run db:reset` to reseed the demo database
with the new name and currency (this deletes all data).

## Add your own

Copy a folder to `examples/brand-<name>/` and edit it. `npm run lint` checks that no
store name from any example is hardcoded in the UI, and `npm test` checks every example
is valid, has readable colors and ships the logos it points at.
