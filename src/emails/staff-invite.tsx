import { EmailButton, EmailHeading, EmailLayout, EmailMuted, EmailText } from "./layout";
import type { EmailBrand } from "./theme";

export function staffInviteSubject(brand: EmailBrand) {
  return `You're invited to help run ${brand.name}`;
}

export function StaffInviteEmail({
  brand,
  invitedBy,
  role,
  url,
  expiresInDays,
}: {
  brand: EmailBrand;
  invitedBy: string;
  role: string;
  url: string;
  expiresInDays: number;
}) {
  return (
    <EmailLayout brand={brand} preview={`${invitedBy} invited you to the ${brand.name} admin.`}>
      <EmailHeading brand={brand}>{`Join the ${brand.name} team`}</EmailHeading>
      <EmailText brand={brand}>
        {invitedBy} invited you to the {brand.name} admin as {role === "ADMIN" ? "an" : "a"}{" "}
        {role.toLowerCase()}. Accept the invitation to set up your access.
      </EmailText>
      <EmailButton brand={brand} href={url}>
        Accept invitation
      </EmailButton>
      <EmailMuted brand={brand}>
        This invitation expires in {expiresInDays} days and can only be used once. If you
        weren&apos;t expecting it, you can ignore this email.
      </EmailMuted>
    </EmailLayout>
  );
}
