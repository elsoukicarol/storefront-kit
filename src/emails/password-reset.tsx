import { EmailButton, EmailHeading, EmailLayout, EmailMuted, EmailText } from "./layout";
import type { EmailBrand } from "./theme";

export function passwordResetSubject(brand: EmailBrand) {
  return `Reset your ${brand.name} password`;
}

export function PasswordResetEmail({
  brand,
  name,
  url,
  expiresInMinutes,
}: {
  brand: EmailBrand;
  name: string | null;
  url: string;
  expiresInMinutes: number;
}) {
  return (
    <EmailLayout brand={brand} preview="Use this link to choose a new password.">
      <EmailHeading brand={brand}>Reset your password</EmailHeading>
      <EmailText brand={brand}>
        Hi{name ? ` ${name}` : ""}, we received a request to reset the password for your{" "}
        {brand.name} account. Click the button below to choose a new one.
      </EmailText>
      <EmailButton brand={brand} href={url}>
        Choose a new password
      </EmailButton>
      <EmailMuted brand={brand}>
        This link expires in {expiresInMinutes} minutes and can only be used once. If you
        didn&apos;t ask to reset your password, you can ignore this email; your password won&apos;t
        change.
      </EmailMuted>
    </EmailLayout>
  );
}
