import {
  Body,
  Button,
  Container,
  Head,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  Section,
  Text,
} from "react-email";

import type { EmailBrand } from "./theme";

export function EmailLayout({
  brand,
  preview,
  children,
}: {
  brand: EmailBrand;
  preview: string;
  children: React.ReactNode;
}) {
  const { colors } = brand;
  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
      <Body
        style={{
          backgroundColor: colors.surface,
          color: colors.foreground,
          fontFamily:
            "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
          margin: 0,
          padding: "32px 0",
        }}
      >
        <Container
          style={{
            backgroundColor: colors.background,
            border: `1px solid ${colors.border}`,
            borderRadius: 12,
            maxWidth: 560,
            padding: "32px 40px",
          }}
        >
          <Section style={{ marginBottom: 24 }}>
            <Link href={brand.siteUrl} style={{ color: colors.foreground, textDecoration: "none" }}>
              {brand.logoUrl ? (
                <Img src={brand.logoUrl} alt={brand.logoAlt} height={32} />
              ) : (
                <Text style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>{brand.name}</Text>
              )}
            </Link>
          </Section>
          {children}
          <Hr style={{ borderColor: colors.border, margin: "32px 0 16px" }} />
          <Text style={{ color: colors.mutedForeground, fontSize: 12, lineHeight: "18px" }}>
            {brand.name} ·{" "}
            <Link href={`mailto:${brand.contactEmail}`} style={{ color: colors.mutedForeground }}>
              {brand.contactEmail}
            </Link>
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

export function EmailHeading({ brand, children }: { brand: EmailBrand; children: string }) {
  return (
    <Text
      style={{
        color: brand.colors.foreground,
        fontSize: 22,
        fontWeight: 700,
        lineHeight: "30px",
        margin: "0 0 12px",
      }}
    >
      {children}
    </Text>
  );
}

export function EmailText({ brand, children }: { brand: EmailBrand; children: React.ReactNode }) {
  return (
    <Text style={{ color: brand.colors.foreground, fontSize: 15, lineHeight: "24px" }}>
      {children}
    </Text>
  );
}

export function EmailMuted({ brand, children }: { brand: EmailBrand; children: React.ReactNode }) {
  return (
    <Text style={{ color: brand.colors.mutedForeground, fontSize: 13, lineHeight: "20px" }}>
      {children}
    </Text>
  );
}

export function EmailButton({
  brand,
  href,
  children,
}: {
  brand: EmailBrand;
  href: string;
  children: string;
}) {
  return (
    <Section style={{ margin: "24px 0" }}>
      <Button
        href={href}
        style={{
          backgroundColor: brand.colors.primary,
          borderRadius: 8,
          color: brand.colors.primaryForeground,
          fontSize: 15,
          fontWeight: 600,
          padding: "12px 20px",
        }}
      >
        {children}
      </Button>
    </Section>
  );
}

/** The owner's editable message (sanitized HTML from markdown, see src/lib/email/templates.ts). */
export function EmailRichText({ brand, html }: { brand: EmailBrand; html: string }) {
  if (!html) return null;
  return (
    <Section>
      <div
        style={{ color: brand.colors.foreground, fontSize: 15, lineHeight: "24px" }}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </Section>
  );
}
