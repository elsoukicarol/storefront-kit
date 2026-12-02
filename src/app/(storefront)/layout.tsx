import { CartProvider } from "@/components/storefront/cart/cart-provider";
import { AnnouncementBar } from "@/components/storefront/announcement-bar";
import { Footer } from "@/components/storefront/footer";
import { Header } from "@/components/storefront/header";
import { VisitBeacon } from "@/components/storefront/visit-beacon";
import { Toaster } from "@/components/ui/sonner";
import { getBrand } from "@/server/settings/brand";

export default async function StorefrontLayout({ children }: LayoutProps<"/">) {
  const brand = await getBrand();
  return (
    <CartProvider>
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <AnnouncementBar announcement={brand.announcement} />
      <Header brand={brand} />
      <main id="main" className="flex-1">
        {children}
      </main>
      <Footer brand={brand} />
      <Toaster position="bottom-center" />
      <VisitBeacon />
    </CartProvider>
  );
}
