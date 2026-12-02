import type { Metadata } from "next";
import { Suspense } from "react";

import { AccountPageHeader, AccountSkeleton } from "@/components/storefront/account/account-page";
import { PasswordForm, ProfileForm } from "@/components/storefront/account/profile-forms";
import { Separator } from "@/components/ui/separator";
import { getProfile } from "@/server/account/queries";
import { requireUser } from "@/server/auth/session";

export const metadata: Metadata = { title: "Profile & security" };

async function Profile() {
  const user = await requireUser("/account/profile");
  const profile = await getProfile(user);
  return (
    <>
      <AccountPageHeader title="Profile & security" />
      <section aria-labelledby="details-heading" className="space-y-4">
        <h2 id="details-heading" className="text-lg font-semibold">
          Your details
        </h2>
        <ProfileForm profile={profile} />
      </section>
      <Separator className="my-10" />
      <section aria-labelledby="password-heading" className="space-y-4">
        <div className="space-y-1">
          <h2 id="password-heading" className="text-lg font-semibold">
            {user.hasPassword ? "Change password" : "Set a password"}
          </h2>
          <p className="text-sm text-muted-foreground">
            {user.hasPassword
              ? "Changing your password signs you out on all other devices."
              : "You sign in with Google. Add a password to also sign in with your email."}
          </p>
        </div>
        <PasswordForm hasPassword={user.hasPassword} />
      </section>
    </>
  );
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<AccountSkeleton />}>
      <Profile />
    </Suspense>
  );
}
