import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { SignUpForm } from "@/components/storefront/auth/auth-forms";
import {
  AuthFormSkeleton,
  AuthHeading,
  GoogleSignIn,
} from "@/components/storefront/auth/auth-shell";
import { safeCallbackUrl } from "@/lib/account/schemas";
import { getCurrentUser } from "@/server/auth/session";
import { googleAuthEnabled, isDemoMode } from "@/server/env";

export const metadata: Metadata = { title: "Create an account", robots: { index: false } };

async function SignUpContent({ searchParams }: PageProps<"/sign-up">) {
  const [params, user] = await Promise.all([searchParams, getCurrentUser()]);
  const callbackUrl = safeCallbackUrl(params.callbackUrl, "") || undefined;
  if (user) redirect(callbackUrl ?? "/account");
  const signInHref = callbackUrl
    ? `/sign-in?callbackUrl=${encodeURIComponent(callbackUrl)}`
    : "/sign-in";
  if (isDemoMode()) {
    return (
      <p className="text-center text-sm text-muted-foreground">
        Sign-up is turned off in the public demo, because it&apos;s shared with other visitors.{" "}
        <Link
          href={signInHref}
          className="font-medium text-foreground underline underline-offset-4"
        >
          Sign in
        </Link>{" "}
        as customer@example.com instead.
      </p>
    );
  }
  return (
    <>
      {googleAuthEnabled() && <GoogleSignIn callbackUrl={callbackUrl} />}
      <SignUpForm callbackUrl={callbackUrl} />
      <p className="mt-8 text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link
          href={signInHref}
          className="font-medium text-foreground underline underline-offset-4"
        >
          Sign in
        </Link>
      </p>
    </>
  );
}

export default function SignUpPage(props: PageProps<"/sign-up">) {
  return (
    <>
      <AuthHeading
        title="Create an account"
        description="Track orders, save addresses and keep a wishlist."
      />
      <Suspense fallback={<AuthFormSkeleton />}>
        <SignUpContent {...props} />
      </Suspense>
    </>
  );
}
