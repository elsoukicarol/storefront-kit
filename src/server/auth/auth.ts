import "server-only";

import NextAuth, { CredentialsSignin, type NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";

import { signInSchema } from "@/lib/account/schemas";
import { db } from "@/server/db";
import { env, googleAuthEnabled } from "@/server/env";
import { AUTH_LIMITS, clientIp, rateLimiter, rateLimitKey } from "@/server/providers/rate-limit";

import { hashPassword, needsRehash, verifyPassword } from "./password";

/**
 * Auth.js configuration.
 *
 * - Sessions are JWTs (required by the Credentials provider). The token carries
 *   only the user id and a `sessionVersion`; role and active status are re-read
 *   from the DB on every request (see `getCurrentUser`), so revoking access or
 *   changing a password takes effect immediately.
 * - No database adapter: Google sign-ins are linked to users in `signIn` below,
 *   which lets us apply our own rules (verified email only, disabled users blocked).
 */

declare module "next-auth" {
  interface User {
    sessionVersion?: number;
  }
  interface Session {
    sessionVersion?: number;
  }
}

declare module "@auth/core/jwt" {
  interface JWT {
    uid?: string;
    sv?: number;
  }
}

export class InvalidCredentials extends CredentialsSignin {
  override code = "invalid";
}
export class RateLimited extends CredentialsSignin {
  override code = "rate_limited";
}

// Verifying against a real hash when the email is unknown keeps response times
// equal, so timing can't reveal which emails have accounts.
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= hashPassword("not-a-real-password-just-for-timing"));

async function authorizeCredentials(input: unknown, request: Request) {
  const parsed = signInSchema.safeParse(input);
  if (!parsed.success) throw new InvalidCredentials();
  const { email, password } = parsed.data;

  const emailKey = rateLimitKey("signin:email", email);
  const ipKey = rateLimitKey("signin:ip", clientIp(request.headers));
  const [byEmail, byIp] = await Promise.all([
    rateLimiter.check(emailKey, AUTH_LIMITS.signInPerEmail.limit),
    rateLimiter.check(ipKey, AUTH_LIMITS.signInPerIp.limit),
  ]);
  if (!byEmail.allowed || !byIp.allowed) throw new RateLimited();

  const user = await db.user.findUnique({
    where: { email },
    select: {
      id: true,
      email: true,
      name: true,
      passwordHash: true,
      isActive: true,
      sessionVersion: true,
    },
  });
  const valid = await verifyPassword(password, user?.passwordHash ?? (await getDummyHash()));

  if (!user || !user.passwordHash || !valid || !user.isActive) {
    // Only failures count towards the limit, so normal use never trips it.
    await Promise.all([
      rateLimiter.hit(emailKey, AUTH_LIMITS.signInPerEmail.windowSeconds),
      rateLimiter.hit(ipKey, AUTH_LIMITS.signInPerIp.windowSeconds),
    ]);
    throw new InvalidCredentials();
  }

  await Promise.all([
    rateLimiter.reset(emailKey),
    db.user.update({
      where: { id: user.id },
      data: {
        lastLoginAt: new Date(),
        // Upgrade old hashes transparently when the scrypt parameters are raised.
        ...(needsRehash(user.passwordHash) ? { passwordHash: await hashPassword(password) } : {}),
      },
    }),
  ]);
  return { id: user.id, email: user.email, name: user.name, sessionVersion: user.sessionVersion };
}

/**
 * Link (or create) the local user for a Google sign-in. Only Google-verified
 * emails are accepted. If an existing account was never verified, its password is
 * removed: whoever registered it can't have proven they own the address, so they
 * must not keep a way in (prevents account pre-hijacking).
 */
async function linkGoogleAccount(profile: {
  email?: string | null;
  email_verified?: boolean | null;
  name?: string | null;
  picture?: string | null;
  sub?: string | null;
}): Promise<boolean> {
  if (!profile.email || profile.email_verified !== true || !profile.sub) return false;
  const email = profile.email.trim().toLowerCase();

  const linked = await db.account.findUnique({
    where: { provider_providerAccountId: { provider: "google", providerAccountId: profile.sub } },
    select: { user: { select: { isActive: true } } },
  });
  if (linked) return linked.user.isActive;

  const existing = await db.user.findUnique({ where: { email } });
  if (existing && !existing.isActive) return false;

  if (existing) {
    await db.user.update({
      where: { id: existing.id },
      data: {
        emailVerified: existing.emailVerified ?? new Date(),
        ...(existing.emailVerified ? {} : { passwordHash: null, sessionVersion: { increment: 1 } }),
        image: existing.image ?? profile.picture ?? null,
        accounts: {
          create: { type: "oidc", provider: "google", providerAccountId: profile.sub },
        },
      },
    });
  } else {
    await db.user.create({
      data: {
        email,
        name: profile.name ?? null,
        image: profile.picture ?? null,
        emailVerified: new Date(),
        accounts: {
          create: { type: "oidc", provider: "google", providerAccountId: profile.sub },
        },
      },
    });
  }
  return true;
}

function providers(): NextAuthConfig["providers"] {
  const list: NextAuthConfig["providers"] = [
    Credentials({
      credentials: { email: { type: "email" }, password: { type: "password" } },
      authorize: authorizeCredentials,
    }),
  ];
  if (googleAuthEnabled()) {
    list.push(Google({ clientId: env().AUTH_GOOGLE_ID, clientSecret: env().AUTH_GOOGLE_SECRET }));
  }
  return list;
}

export const { handlers, auth, signIn, signOut } = NextAuth(() => ({
  secret: env().AUTH_SECRET,
  session: { strategy: "jwt", maxAge: 30 * 24 * 60 * 60 },
  pages: { signIn: "/sign-in", error: "/sign-in" },
  providers: providers(),
  callbacks: {
    async signIn({ account, profile }) {
      if (account?.provider === "google") return linkGoogleAccount(profile ?? {});
      return true;
    },
    async jwt({ token, user, account }) {
      if (account?.provider === "google") {
        const linked = await db.account.findUnique({
          where: {
            provider_providerAccountId: {
              provider: "google",
              providerAccountId: account.providerAccountId,
            },
          },
          select: { user: { select: { id: true, sessionVersion: true } } },
        });
        if (linked) {
          token.uid = linked.user.id;
          token.sv = linked.user.sessionVersion;
          await db.user.update({
            where: { id: linked.user.id },
            data: { lastLoginAt: new Date() },
          });
        }
      } else if (user?.id) {
        token.uid = user.id;
        token.sv = user.sessionVersion ?? 0;
      }
      return token;
    },
    session({ session, token }) {
      // Only ids go to the client; everything else is read from the DB on the server.
      if (token.uid) session.user.id = token.uid;
      session.sessionVersion = token.sv;
      return session;
    },
  },
}));
