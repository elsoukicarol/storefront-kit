import { renderOrderDocument } from "@/server/admin/orders/documents";
import { getAdminOrder } from "@/server/admin/orders/queries";
import { guardAdminRequest } from "@/server/admin/http";
import { getOrderNumberPrefix } from "@/server/orders/queries";
import { getBrand } from "@/server/settings/brand";

const DOCUMENTS = ["invoice", "packing-slip"] as const;

/** /api/admin/orders/1042/invoice and /packing-slip: PDFs to print or attach. */
export async function GET(
  request: Request,
  ctx: RouteContext<"/api/admin/orders/[number]/[document]">,
) {
  const guard = await guardAdminRequest(request, "orders.read");
  if ("response" in guard) return guard.response;
  const { number, document } = await ctx.params;
  const kind = DOCUMENTS.find((d) => d === document);
  const orderNumber = Number(number);
  if (!kind || !Number.isSafeInteger(orderNumber))
    return new Response("Not found", { status: 404 });

  const [order, brand, prefix] = await Promise.all([
    getAdminOrder(orderNumber),
    getBrand(),
    getOrderNumberPrefix(),
  ]);
  if (!order || order.status === "DRAFT") return new Response("Not found", { status: 404 });

  const pdf = await renderOrderDocument(kind, { order, brand, prefix });
  const download = new URL(request.url).searchParams.has("download");
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${kind}-${order.number}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
