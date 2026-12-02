import { MAX_FILES_PER_UPLOAD, MAX_UPLOAD_BYTES } from "@/lib/media/validate";
import { guardAdminRequest } from "@/server/admin/http";
import { storeUploadedImage, type UploadResult } from "@/server/media/upload";

/** POST multipart/form-data with one or more `files`. Returns one result per file. */
export async function POST(request: Request) {
  const guard = await guardAdminRequest(request, "products.write");
  if ("response" in guard) return guard.response;

  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_UPLOAD_BYTES * MAX_FILES_PER_UPLOAD + 64 * 1024) {
    return Response.json({ error: "Upload is too large." }, { status: 413 });
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "Expected a multipart form upload." }, { status: 400 });
  }
  const files = form.getAll("files").filter((f): f is File => f instanceof File);
  if (files.length === 0) return Response.json({ error: "No files were sent." }, { status: 400 });
  if (files.length > MAX_FILES_PER_UPLOAD) {
    return Response.json(
      { error: `Upload at most ${MAX_FILES_PER_UPLOAD} images at a time.` },
      { status: 400 },
    );
  }

  const results: UploadResult[] = [];
  // One at a time: image processing is CPU-heavy.
  for (const file of files) results.push(await storeUploadedImage(file, guard.user));
  return Response.json({ results });
}
