import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { FormMessage } from "@/components/forms/form-fields";
import { SignInForm } from "@/components/storefront/auth/auth-forms";
import {
  AuthFormSkeleton,
  AuthHeading,
  GoogleSignIn,
} from "@/components/storefront/auth/auth-shell";
import { safeCallbackUrl } from "@/lib/account/schemas";
import { homeFor } from "@/lib/permissions/permissions";
import { getCurrentUser } from "@/server/auth/session";
import { googleAuthEnabled, isDemoMode } from "@/server/env";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

/** Messages for Auth.js redirects (`?error=`) and our own (`?reset=1`). */
function notice(params: Record<string, string | string[] | undefined>) {
  if (params.reset === "1") {
    return {
      ok: true,
      message: "Your password was changed. Please sign in with your new password.",
    };
  }
  switch (params.error) {
    case undefined:
      return null;
    case "AccessDenied":
      return {
        ok: false,
        message:
          "We couldn't sign you in with Google. Your Google email must be verified, and the account must be active.",
      };
    case "OAuthAccountNotLinked":
    case "OAuthCallbackError":
    case "Configuration":
    default:
      return { ok: false, message: "Something went wrong while signing you in. Please try again." };
  }
}

async function SignInContent({ searchParams }: PageProps<"/sign-in">) {
  const [params, user] = await Promise.all([searchParams, getCurrentUser()]);
  const callbackUrl = safeCallbackUrl(params.callbackUrl, "") || undefined;
  if (user) redirect(callbackUrl ?? homeFor(user.role));
  const message = notice(params);
  const signUpHref = callbackUrl
    ? `/sign-up?callbackUrl=${encodeURIComponent(callbackUrl)}`
    : "/sign-up";

  return (
    <>
      {message && (
        <div className="mb-6">
          <FormMessage {...message} />
        </div>
      )}
      {googleAuthEnabled() && <GoogleSignIn callbackUrl={callbackUrl} />}
      <SignInForm callbackUrl={callbackUrl} />
      {!isDemoMode() && (
        <p className="mt-8 text-center text-sm text-muted-foreground">
          New here?{" "}
          <Link
            href={signUpHref}
            className="font-medium text-foreground underline underline-offset-4"
          >
            Create an account
          </Link>
        </p>
      )}
    </>
  );
}

export default function SignInPage(props: PageProps<"/sign-in">) {
  return (
    <>
      <AuthHeading
        title="Sign in"
        description="Welcome back. Your cart will be saved to your account."
      />
      <Suspense fallback={<AuthFormSkeleton />}>
        <SignInContent {...props} />
      </Suspense>
    </>
  );
}
