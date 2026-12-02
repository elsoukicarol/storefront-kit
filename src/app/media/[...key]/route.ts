import { localStorage } from "@/server/providers/storage";

/**
 * Serves files saved by the local storage provider. Keys are immutable (each
 * upload gets a new random key), so responses are cached for a year.
 */
export async function GET(_request: Request, { params }: RouteContext<"/media/[...key]">) {
  const { key } = await params;
  const path = key.join("/");
  if (!/^[\w./-]+\.webp$/.test(path)) return new Response("Not found", { status: 404 });
  const file = await localStorage().read(path);
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
