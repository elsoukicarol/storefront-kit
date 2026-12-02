import type { Metadata } from "next";
import Link from "next/link";

import { ForgotPasswordForm } from "@/components/storefront/auth/auth-forms";
import { AuthHeading } from "@/components/storefront/auth/auth-shell";

export const metadata: Metadata = { title: "Reset your password", robots: { index: false } };

export default function ForgotPasswordPage() {
  return (
    <>
      <AuthHeading
        title="Reset your password"
        description="Enter your email and we'll send you a link to choose a new password."
      />
      <ForgotPasswordForm />
      <p className="mt-8 text-center text-sm text-muted-foreground">
        Remembered it?{" "}
        <Link href="/sign-in" className="font-medium text-foreground underline underline-offset-4">
          Back to sign in
        </Link>
      </p>
    </>
  );
}
