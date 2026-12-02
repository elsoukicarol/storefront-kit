import { NextResponse, type NextRequest } from "next/server";

import { consumeToken } from "@/server/auth/tokens";
import { db } from "@/server/db";
import { env } from "@/server/env";

/**
 * Link from the welcome email. Marks the address as verified and sends the
 * shopper to their account. A GET is fine here: verifying twice (e.g. a mail
 * scanner following the link first) has no downside.
 */
export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token");
  const email = token && token.length <= 200 ? await consumeToken(token, "verify-email") : null;
  const target = new URL("/account", env().NEXT_PUBLIC_SITE_URL);
  if (email) {
    await db.user.updateMany({
      where: { email, emailVerified: null },
      data: { emailVerified: new Date() },
    });
    target.searchParams.set("verified", "1");
  } else {
    target.searchParams.set("verified", "0");
  }
  return NextResponse.redirect(target, { headers: { "Referrer-Policy": "no-referrer" } });
}
