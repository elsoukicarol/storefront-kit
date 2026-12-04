import { DemoBanner } from "@/components/demo-banner";
import { CartProvider } from "@/components/storefront/cart/cart-provider";
import { AnnouncementBar } from "@/components/storefront/announcement-bar";
import { Footer } from "@/components/storefront/footer";
import { Header } from "@/components/storefront/header";
import { VisitBeacon } from "@/components/storefront/visit-beacon";
import { SkipLink } from "@/components/ui/skip-link";
import { Toaster } from "@/components/ui/sonner";
import { getBrand } from "@/server/settings/brand";

export default async function StorefrontLayout({ children }: LayoutProps<"/">) {
  const brand = await getBrand();
  return (
    <CartProvider>
      <SkipLink />
      <DemoBanner />
      <AnnouncementBar announcement={brand.announcement} />
      <Header brand={brand} />
      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        {children}
      </main>
      <Footer brand={brand} />
      <Toaster position="bottom-center" />
      <VisitBeacon />
    </CartProvider>
  );
}
