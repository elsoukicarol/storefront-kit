import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AcceptInviteForm } from "@/components/admin/accept-invite-form";
import { FormMessage } from "@/components/forms/form-fields";
import { AuthFormSkeleton, AuthHeading } from "@/components/storefront/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { findInvite } from "@/server/admin/staff/service";
import { getCurrentUser } from "@/server/auth/session";

export const metadata: Metadata = {
  title: "Join the team",
  robots: { index: false },
  // The token is in the URL; don't leak it to other sites via the Referer header.
  referrer: "no-referrer",
};

async function InviteContent({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const [invite, user] = await Promise.all([findInvite(token), getCurrentUser()]);
  if (!invite) {
    return (
      <FormMessage message="This invitation has expired or was already used. Ask the store owner to send a new one." />
    );
  }
  const role = invite.role.toLowerCase();
  const intro = (
    <p className="text-center text-sm text-muted-foreground">
      You&rsquo;re invited to join as {role === "admin" ? "an" : "a"} <strong>{role}</strong> with{" "}
      <strong>{invite.email}</strong>.
    </p>
  );

  if (user && user.email !== invite.email) {
    return (
      <div className="grid gap-4">
        {intro}
        <FormMessage
          message={`You're signed in as ${user.email}. Sign out, then open this link again to accept as ${invite.email}.`}
        />
      </div>
    );
  }
  if (user) {
    return (
      <div className="grid gap-4">
        {intro}
        <AcceptInviteForm token={token} email={invite.email} mode="existing" />
      </div>
    );
  }
  if (invite.hasAccount) {
    return (
      <div className="grid gap-4">
        {intro}
        <p className="text-center text-sm">You already have an account. Sign in to accept.</p>
        <Button asChild>
          <Link href={`/sign-in?callbackUrl=${encodeURIComponent(`/invite/${token}`)}`}>
            Sign in
          </Link>
        </Button>
      </div>
    );
  }
  return (
    <div className="grid gap-4">
      {intro}
      <AcceptInviteForm token={token} email={invite.email} mode="new" />
    </div>
  );
}

export default function InvitePage(props: PageProps<"/invite/[token]">) {
  return (
    <>
      <AuthHeading title="Join the team" />
      <Suspense fallback={<AuthFormSkeleton />}>
        <InviteContent {...props} />
      </Suspense>
    </>
  );
}
