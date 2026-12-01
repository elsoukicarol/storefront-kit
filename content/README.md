# Default content

These Markdown files seed the editable pages and the home page hero. After seeding, the
store owner edits them in **Admin → Content**. The database copy wins, and these files are
only the starting point.

- Frontmatter (`---` block) holds metadata such as `title` and SEO fields.
- `{{store.name}}`, `{{store.tagline}}`, `{{contact.email}}`, `{{contact.phone}}` and
  `{{contact.address}}` are filled from the brand config when seeding, so the copy stays
  correct after a rebrand.
- `home.md` holds the home page hero slides instead of a page.
- `privacy.md` and `terms.md` are placeholder text, **not legal advice**. Replace them with
  policies written for your business before launch.
