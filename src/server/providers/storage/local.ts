import "server-only";

import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";

import type { StorageProvider } from "./types";

/**
 * Files on the server's disk, served by /media/[...key]. For local development
 * and single-server deployments with a persistent volume (Docker). Not for
 * Vercel, whose disk is wiped between requests.
 */
export const LOCAL_MEDIA_PREFIX = "/media/";

export function resolveLocalPath(root: string, key: string): string | null {
  const base = resolve(root);
  const full = resolve(base, key);
  // Refuse anything that escapes the upload directory (../, absolute paths).
  return full.startsWith(base + sep) ? full : null;
}

export function createLocalStorage(root: string): StorageProvider & {
  read(key: string): Promise<Buffer | null>;
} {
  return {
    id: "local",
    async put(key, body) {
      const path = resolveLocalPath(root, key);
      if (!path) throw new Error("Invalid storage key");
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, body);
      return { url: `${LOCAL_MEDIA_PREFIX}${key}` };
    },
    async delete(key) {
      const path = resolveLocalPath(root, key);
      if (path) await rm(path, { force: true });
    },
    async read(key) {
      const path = resolveLocalPath(root, key);
      if (!path) return null;
      try {
        return await readFile(path);
      } catch {
        return null;
      }
    },
  };
}
