import { serializeJsonLd, type JsonLdObject } from "@/lib/seo/json-ld";

/** Structured data for search engines. Escaped, so store text can't inject markup. */
export function JsonLd({ data }: { data: JsonLdObject | JsonLdObject[] }) {
  return (
    <script
      type="application/ld+json"
      // Safe: serializeJsonLd escapes <, >, & and line separators.
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  );
}
