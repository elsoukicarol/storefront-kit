import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { db } from "@/server/db";

/**
 * Single-use tokens for email links (verify email, reset password). The raw token
 * only ever exists in the email; the DB stores its SHA-256, so a database leak
 * doesn't hand out working links.
 */
export type TokenPurpose = "verify-email" | "password-reset";

export const TOKEN_TTL_MINUTES: Record<TokenPurpose, number> = {
  "verify-email": 24 * 60,
  "password-reset": 60,
};

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Create a token for `email`, replacing any earlier one for the same purpose. */
export async function createToken(email: string, purpose: TokenPurpose): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.$transaction([
    db.verificationToken.deleteMany({ where: { identifier: email, purpose } }),
    db.verificationToken.create({
      data: {
        identifier: email,
        purpose,
        token: hashToken(token),
        expires: new Date(Date.now() + TOKEN_TTL_MINUTES[purpose] * 60_000),
      },
    }),
  ]);
  return token;
}

/** The email a token was issued for, if it is valid. Does not use it up. */
export async function peekToken(token: string, purpose: TokenPurpose): Promise<string | null> {
  const row = await db.verificationToken.findUnique({ where: { token: hashToken(token) } });
  if (!row || row.purpose !== purpose || row.expires <= new Date()) return null;
  return row.identifier;
}

/** Use a token up. Returns the email it was issued for, or null if invalid/expired/used. */
export async function consumeToken(token: string, purpose: TokenPurpose): Promise<string | null> {
  // deleteMany + count makes "use once" atomic even if the link is clicked twice at once.
  const hashed = hashToken(token);
  const row = await db.verificationToken.findUnique({ where: { token: hashed } });
  if (!row || row.purpose !== purpose) return null;
  const { count } = await db.verificationToken.deleteMany({ where: { token: hashed, purpose } });
  if (count === 0 || row.expires <= new Date()) return null;
  return row.identifier;
}
