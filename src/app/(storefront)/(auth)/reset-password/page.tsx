import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { FormMessage } from "@/components/forms/form-fields";
import { ResetPasswordForm } from "@/components/storefront/auth/auth-forms";
import { AuthFormSkeleton, AuthHeading } from "@/components/storefront/auth/auth-shell";
import { peekToken } from "@/server/auth/tokens";

export const metadata: Metadata = {
  title: "Choose a new password",
  robots: { index: false },
  // The token is in the URL; don't leak it to other sites via the Referer header.
  referrer: "no-referrer",
};

async function ResetContent({ searchParams }: PageProps<"/reset-password">) {
  const { token } = await searchParams;
  const valid =
    typeof token === "string" && token.length <= 200 && (await peekToken(token, "password-reset"));
  if (!valid) {
    return (
      <div className="grid gap-4">
        <FormMessage message="This reset link has expired or was already used." />
        <Link href="/forgot-password" className="text-center text-sm underline underline-offset-4">
          Request a new link
        </Link>
      </div>
    );
  }
  return <ResetPasswordForm token={token} />;
}

export default function ResetPasswordPage(props: PageProps<"/reset-password">) {
  return (
    <>
      <AuthHeading title="Choose a new password" />
      <Suspense fallback={<AuthFormSkeleton />}>
        <ResetContent {...props} />
      </Suspense>
    </>
  );
}
