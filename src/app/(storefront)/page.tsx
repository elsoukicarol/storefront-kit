import { BrandLogo } from "@/components/brand/brand-logo";
import { AnnouncementBar } from "@/components/storefront/announcement-bar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getBrand } from "@/server/settings/brand";

/**
 * Phase 1 placeholder home page: proves that the brand (config + DB overrides)
 * drives the logo, copy, colors, fonts and radius. Replaced by the real
 * storefront home in Phase 2.
 */
export default async function HomePage() {
  const brand = await getBrand();
  const swatches = Object.entries(brand.colors);

  return (
    <>
      <AnnouncementBar announcement={brand.announcement} />
      <header className="border-b">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <BrandLogo brand={brand} priority />
          <Button variant="outline">Sign in</Button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-16">
        <section className="rounded-2xl bg-secondary px-8 py-20 text-center text-secondary-foreground">
          <Badge variant="outline" className="mb-6">
            {brand.currency.base}
          </Badge>
          <h1
            className="text-4xl font-semibold tracking-tight sm:text-6xl"
            data-testid="store-name"
          >
            {brand.name}
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-lg text-muted-foreground">{brand.tagline}</p>
          <div className="mt-8 flex justify-center gap-3">
            <Button size="lg">Shop now</Button>
            <Button size="lg" variant="secondary">
              Our story
            </Button>
          </div>
        </section>

        <section className="mt-16 grid gap-6 sm:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Brand palette</CardTitle>
              <CardDescription>Generated from your brand settings.</CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-4 gap-3">
              {swatches.map(([name]) => (
                <div key={name} className="text-center text-xs">
                  <div
                    className="mb-1 aspect-square rounded-md border border-border"
                    style={{ background: `var(--${name})` }}
                  />
                  {name}
                </div>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Contact</CardTitle>
              <CardDescription>{brand.contact.email}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-1 text-sm text-muted-foreground">
              {brand.contact.phone && <p>{brand.contact.phone}</p>}
              {brand.contact.address && <p>{brand.contact.address}</p>}
            </CardContent>
          </Card>
        </section>
      </main>

      <footer className="bg-foreground text-background">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-8 text-sm">
          <BrandLogo brand={brand} variant="inverse" />
          <p>© {brand.name}</p>
        </div>
      </footer>
    </>
  );
}
