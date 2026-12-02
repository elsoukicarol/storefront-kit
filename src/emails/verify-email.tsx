import { EmailButton, EmailHeading, EmailLayout, EmailMuted, EmailText } from "./layout";
import type { EmailBrand } from "./theme";

export function verifyEmailSubject(brand: EmailBrand) {
  return `Welcome to ${brand.name}! Please confirm your email`;
}

export function VerifyEmail({
  brand,
  name,
  url,
}: {
  brand: EmailBrand;
  name: string | null;
  url: string;
}) {
  return (
    <EmailLayout
      brand={brand}
      preview="Confirm your email address to finish setting up your account."
    >
      <EmailHeading brand={brand}>{`Welcome${name ? `, ${name}` : ""}!`}</EmailHeading>
      <EmailText brand={brand}>
        Thanks for creating a {brand.name} account. Please confirm this is your email address so we
        can keep your account secure and send you order updates.
      </EmailText>
      <EmailButton brand={brand} href={url}>
        Confirm my email
      </EmailButton>
      <EmailMuted brand={brand}>
        The link expires in 24 hours. If you didn&apos;t create this account, you can ignore this
        email.
      </EmailMuted>
    </EmailLayout>
  );
}
