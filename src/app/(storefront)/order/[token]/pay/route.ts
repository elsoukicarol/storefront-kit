import { NextResponse } from "next/server";

import { db } from "@/server/db";

/**
 * The link in a payment request email. It stays the same while the payment
 * page behind it (a provider checkout session) may change, and it sends
 * people to their order page once the link is used up or expired.
 */
export async function GET(request: Request, ctx: RouteContext<"/order/[token]/pay">) {
  const { token } = await ctx.params;
  const order =
    token.length >= 20 && token.length <= 100
      ? await db.order.findUnique({
          where: { accessToken: token },
          select: {
            status: true,
            paymentStatus: true,
            paymentLinkUrl: true,
            reservationExpiresAt: true,
          },
        })
      : null;
  if (!order || order.status === "DRAFT") return new NextResponse("Not found", { status: 404 });
  const open =
    order.status === "PENDING" &&
    order.paymentStatus === "UNPAID" &&
    order.paymentLinkUrl &&
    order.reservationExpiresAt &&
    order.reservationExpiresAt > new Date();
  const target = open ? order.paymentLinkUrl! : new URL(`/order/${token}`, request.url).toString();
  return NextResponse.redirect(target, { headers: { "Cache-Control": "no-store" } });
}
