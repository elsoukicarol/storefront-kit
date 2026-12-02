import { revalidateTag } from "next/cache";

import { guardAdminRequest } from "@/server/admin/http";
import { importProductsCsv } from "@/server/admin/products/csv";
import { CATALOG_TAG } from "@/server/catalog/queries";
import { getBrand } from "@/server/settings/brand";

const MAX_CSV_BYTES = 2 * 1024 * 1024;

/**
 * POST multipart/form-data: `file` (CSV) and `dryRun` ("true" to only check).
 * Responds with counts and every row error; nothing is written if any row fails.
 */
export async function POST(request: Request) {
  const guard = await guardAdminRequest(request, "products.import");
  if ("response" in guard) return guard.response;

  if (Number(request.headers.get("content-length") ?? 0) > MAX_CSV_BYTES + 16 * 1024) {
    return Response.json(
      { error: "The file is larger than 2 MB. Split it into smaller files." },
      { status: 413 },
    );
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "Expected a file upload." }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return Response.json({ error: "Choose a CSV file to import." }, { status: 400 });
  }
  if (file.size > MAX_CSV_BYTES) {
    return Response.json(
      { error: "The file is larger than 2 MB. Split it into smaller files." },
      { status: 413 },
    );
  }
  const text = await file.text();
  if (text.includes("\u0000"))
    return Response.json({ error: "That doesn't look like a CSV file." }, { status: 400 });

  const brand = await getBrand();
  const summary = await importProductsCsv(text, {
    currency: brand.currency.base,
    dryRun: form.get("dryRun") === "true",
    actor: guard.user,
  });
  if (summary.committed) revalidateTag(CATALOG_TAG, { expire: 0 });
  return Response.json(summary);
}
