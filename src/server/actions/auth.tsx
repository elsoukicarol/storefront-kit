"use server";

import { AuthError } from "next-auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";

import { PasswordResetEmail, passwordResetSubject } from "@/emails/password-reset";
import { VerifyEmail, verifyEmailSubject } from "@/emails/verify-email";
import {
  fieldErrors,
  passwordResetRequestSchema,
  passwordResetSchema,
  safeCallbackUrl,
  signInSchema,
  signUpSchema,
  type FieldErrors,
} from "@/lib/account/schemas";
import { DEMO_BLOCKED_MESSAGE, isDemoAccount } from "@/lib/demo";
import { homeFor } from "@/lib/permissions/permissions";
import { signIn, signOut } from "@/server/auth/auth";
import { hashPassword } from "@/server/auth/password";
import { getCurrentUser } from "@/server/auth/session";
import { consumeToken, createToken, TOKEN_TTL_MINUTES } from "@/server/auth/tokens";
import { db } from "@/server/db";
import { getEmailBrand, sendEmail } from "@/server/email/send";
import { env, isDemoMode } from "@/server/env";
import { AUTH_LIMITS, clientIp, consume, rateLimitKey } from "@/server/providers/rate-limit";

export type FormState = {
  ok?: boolean;
  message?: string;
  errors?: FieldErrors;
  /** Echoed back so the form keeps what was typed (never passwords). */
  values?: Record<string, string>;
};

const DEMO_SIGN_UP_MESSAGE =
  "Sign-up is turned off in the public demo. Sign in as customer@example.com instead.";

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function authErrorMessage(error: AuthError): string {
  if (error.type === "CredentialsSignin") {
    const code = (error as AuthError & { code?: string }).code;
    if (code === "rate_limited") {
      return "Too many attempts. Please wait a few minutes and try again, or reset your password.";
    }
    return "That email and password don't match. Please try again.";
  }
  return "Something went wrong while signing you in. Please try again.";
}

/** After a successful sign-in, go back where the shopper came from, or to their home. */
async function redirectAfterSignIn(email: string, callbackUrl: unknown): Promise<never> {
  const user = await db.user.findUnique({ where: { email }, select: { role: true } });
  redirect(safeCallbackUrl(callbackUrl, homeFor(user?.role ?? "CUSTOMER")));
}

export async function signInAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { email: text(formData, "email") };
  const parsed = signInSchema.safeParse({
    email: values.email,
    password: text(formData, "password"),
  });
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };

  try {
    await signIn("credentials", { ...parsed.data, redirect: false });
  } catch (error) {
    if (error instanceof AuthError) return { message: authErrorMessage(error), values };
    throw error;
  }
  return redirectAfterSignIn(parsed.data.email, formData.get("callbackUrl"));
}

export async function googleSignInAction(formData: FormData): Promise<void> {
  await signIn("google", { redirectTo: safeCallbackUrl(formData.get("callbackUrl"), "/account") });
}

export async function signOutAction(): Promise<void> {
  await signOut({ redirectTo: "/" });
}

async function sendVerificationEmail(email: string, name: string | null): Promise<void> {
  const token = await createToken(email, "verify-email");
  const url = new URL("/verify-email", env().NEXT_PUBLIC_SITE_URL);
  url.searchParams.set("token", token);
  const brand = await getEmailBrand();
  await sendEmail({
    to: email,
    subject: verifyEmailSubject(brand),
    react: <VerifyEmail brand={brand} name={name} url={url.toString()} />,
  });
}

export async function signUpAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { name: text(formData, "name"), email: text(formData, "email") };
  // The public demo is shared: whatever a visitor types would be visible to everyone.
  if (isDemoMode()) return { message: DEMO_SIGN_UP_MESSAGE, values };
  const parsed = signUpSchema.safeParse({
    ...values,
    password: text(formData, "password"),
    marketingConsent: formData.get("marketingConsent"),
  });
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };

  const ip = clientIp(await headers());
  if (!(await consume(rateLimitKey("signup:ip", ip), AUTH_LIMITS.signUpPerIp))) {
    return { message: "Too many sign-ups from your network. Please try again later.", values };
  }

  const { name, email, password, marketingConsent } = parsed.data;
  const existing = await db.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) {
    // Sign-up can't hide whether an email is registered without confusing real
    // customers; the rate limit above keeps this from being used to scan emails.
    return {
      errors: {
        email: "There's already an account with this email. Sign in or reset your password.",
      },
      values,
    };
  }

  await db.user.create({
    data: {
      name,
      email,
      passwordHash: await hashPassword(password),
      marketingConsent,
      marketingConsentAt: marketingConsent ? new Date() : null,
    },
  });
  if (marketingConsent) {
    await db.newsletterSubscriber.upsert({
      where: { email },
      create: { email, source: "signup" },
      update: { unsubscribedAt: null },
    });
  }
  after(() => sendVerificationEmail(email, name));

  try {
    await signIn("credentials", { email, password, redirect: false });
  } catch (error) {
    if (error instanceof AuthError) redirect("/sign-in");
    throw error;
  }
  redirect(safeCallbackUrl(formData.get("callbackUrl"), "/account?welcome=1"));
}

export async function resendVerificationAction(): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return { message: "Please sign in again." };
  if (user.emailVerified) return { ok: true, message: "Your email is already confirmed." };
  if (!(await consume(rateLimitKey("verify:email", user.email), AUTH_LIMITS.resetPerEmail))) {
    return { message: "We've sent a few already. Please check your inbox (and spam folder)." };
  }
  after(() => sendVerificationEmail(user.email, user.name));
  return { ok: true, message: `We sent a new link to ${user.email}.` };
}

const RESET_SENT: FormState = {
  ok: true,
  message:
    "If there's an account for that email, we've sent a link to reset your password. It expires in 60 minutes.",
};

export async function requestPasswordResetAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = { email: text(formData, "email") };
  const parsed = passwordResetRequestSchema.safeParse(values);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
  const { email } = parsed.data;

  const ip = clientIp(await headers());
  const [ipOk, emailOk] = await Promise.all([
    consume(rateLimitKey("reset:ip", ip), AUTH_LIMITS.resetPerIp),
    consume(rateLimitKey("reset:email", email), AUTH_LIMITS.resetPerEmail),
  ]);
  if (!ipOk) return { message: "Too many requests. Please try again later.", values };
  // Over the per-email limit we quietly skip sending but answer the same way.
  if (!emailOk) return RESET_SENT;

  // The same answer whether or not the account exists; the email goes out after
  // the response, so timing doesn't give it away either.
  after(async () => {
    const user = await db.user.findUnique({
      where: { email },
      select: { name: true, isActive: true },
    });
    if (!user?.isActive) return;
    const token = await createToken(email, "password-reset");
    const url = new URL("/reset-password", env().NEXT_PUBLIC_SITE_URL);
    url.searchParams.set("token", token);
    const brand = await getEmailBrand();
    await sendEmail({
      to: email,
      subject: passwordResetSubject(brand),
      react: (
        <PasswordResetEmail
          brand={brand}
          name={user.name}
          url={url.toString()}
          expiresInMinutes={TOKEN_TTL_MINUTES["password-reset"]}
        />
      ),
    });
  });
  return RESET_SENT;
}

export async function resetPasswordAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = passwordResetSchema.safeParse({
    token: text(formData, "token"),
    password: text(formData, "password"),
    confirmPassword: text(formData, "confirmPassword"),
  });
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };

  const email = await consumeToken(parsed.data.token, "password-reset");
  if (!email) {
    return {
      message: "This reset link has expired or was already used. Please request a new one.",
    };
  }
  const user = await db.user.findUnique({ where: { email }, select: { id: true, isActive: true } });
  if (!user?.isActive) {
    return {
      message: "This reset link has expired or was already used. Please request a new one.",
    };
  }
  if (isDemoMode() && isDemoAccount(email)) return { message: DEMO_BLOCKED_MESSAGE };

  await db.user.update({
    where: { id: user.id },
    data: {
      passwordHash: await hashPassword(parsed.data.password),
      // Signs out every existing session, including a possible attacker's.
      sessionVersion: { increment: 1 },
      // Following a link from the inbox proves the address is theirs.
      emailVerified: new Date(),
    },
  });
  await Promise.all([
    db.verificationToken.deleteMany({ where: { identifier: email, purpose: "password-reset" } }),
    db.rateLimitBucket.deleteMany({ where: { key: rateLimitKey("signin:email", email) } }),
  ]);
  redirect("/sign-in?reset=1");
}
