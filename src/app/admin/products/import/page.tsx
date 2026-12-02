import { DownloadIcon } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";

import { AdminPageHeader, Panel } from "@/components/admin/page";
import { ImportForm } from "@/components/admin/products/import-form";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { can } from "@/lib/permissions/permissions";
import { requirePermission } from "@/server/auth/session";

export const metadata: Metadata = { title: "Import products" };

const COLUMN_HELP: [string, string][] = [
  [
    "handle",
    "Required. The product's URL handle; rows with the same handle are variants of one product. An existing handle updates that product.",
  ],
  [
    "title",
    "Required for new products. Product columns are read from the first row of each handle.",
  ],
  ["status", "draft, active or archived. New products default to draft."],
  ["category", "The category's handle (e.g. kitchen). It must already exist."],
  ["tags", 'Comma-separated, in quotes: "linen, summer".'],
  [
    "option1_name … option3_name",
    "On the first row, e.g. Size and Color. Existing products must keep the same options.",
  ],
  ["option1_value … option3_value", "On every row, e.g. M and Blue."],
  [
    "price, compare_at_price, cost",
    "In the store currency, e.g. 24.00. Price is required on every row.",
  ],
  [
    "sku, barcode, weight_grams",
    "Optional. SKUs must be unique; a matching SKU updates that variant.",
  ],
  [
    "stock",
    "Optional. On existing variants an empty cell keeps the current stock; a number sets it (logged as an import in the inventory history).",
  ],
  ["image_url", "Exported for reference only. Upload images in the product editor."],
];

async function Guard({ children }: { children: React.ReactNode }) {
  const user = await requirePermission("products.import", "/admin/products/import");
  return (
    <>
      <AdminPageHeader
        title="Import products"
        description="Add or update many products at once from a spreadsheet saved as CSV."
        back={{ href: "/admin/products", label: "Products" }}
        actions={
          can(user.role, "products.export") && (
            <Button asChild variant="outline">
              <a href="/api/admin/products/export" download>
                <DownloadIcon /> Export all products
              </a>
            </Button>
          )
        }
      />
      {children}
    </>
  );
}

export default function ImportPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 w-full" />}>
      <Guard>
        <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
          <ImportForm />
          <Panel
            title="Columns"
            description="One row per variant. Tip: export first and edit that file."
          >
            <dl className="grid gap-3 p-4 text-sm">
              {COLUMN_HELP.map(([name, help]) => (
                <div key={name}>
                  <dt className="font-mono text-xs font-medium">{name}</dt>
                  <dd className="text-muted-foreground">{help}</dd>
                </div>
              ))}
            </dl>
            <p className="border-t p-4 text-sm text-muted-foreground">
              Imports are all-or-nothing: if any row has a problem, nothing changes and you get a
              list of every problem to fix.
            </p>
          </Panel>
        </div>
      </Guard>
    </Suspense>
  );
}
