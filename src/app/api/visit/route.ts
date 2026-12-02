import { cookies } from "next/headers";

import { db } from "@/server/db";

/**
 * Anonymous visitor count for the dashboard's conversion rate. Stores one
 * number per UTC day and nothing about the visitor. A cookie holding today's
 * date makes a browser count once a day; bots are skipped.
 */
const COOKIE = "visited";
const BOT =
  /bot|crawl|spider|slurp|preview|headless|lighthouse|monitor|curl|wget|python|httpclient/i;

export async function POST(request: Request) {
  const today = new Date().toISOString().slice(0, 10);
  const cookieStore = await cookies();
  if (
    cookieStore.get(COOKIE)?.value === today ||
    BOT.test(request.headers.get("user-agent") ?? "")
  ) {
    return new Response(null, { status: 204 });
  }
  await db.$executeRaw`
    INSERT INTO "DailyTraffic" (date, visitors) VALUES (${today}::date, 1)
    ON CONFLICT (date) DO UPDATE SET visitors = "DailyTraffic".visitors + 1`;
  const midnight = new Date(`${today}T00:00:00Z`).getTime() + 86_400_000;
  cookieStore.set(COOKIE, today, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.max(60, Math.floor((midnight - Date.now()) / 1000)),
  });
  return new Response(null, { status: 204 });
}
