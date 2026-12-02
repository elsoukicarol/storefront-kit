/**
 * ISO 3166-1 alpha-2 country codes. Display names come from `Intl.DisplayNames`
 * in the store's locale, so no translations live here.
 */
// prettier-ignore
export const COUNTRY_CODES = [
  "AD", "AE", "AF", "AG", "AI", "AL", "AM", "AO", "AQ", "AR", "AS", "AT", "AU", "AW", "AX", "AZ",
  "BA", "BB", "BD", "BE", "BF", "BG", "BH", "BI", "BJ", "BL", "BM", "BN", "BO", "BQ", "BR", "BS",
  "BT", "BV", "BW", "BY", "BZ", "CA", "CC", "CD", "CF", "CG", "CH", "CI", "CK", "CL", "CM", "CN",
  "CO", "CR", "CU", "CV", "CW", "CX", "CY", "CZ", "DE", "DJ", "DK", "DM", "DO", "DZ", "EC", "EE",
  "EG", "EH", "ER", "ES", "ET", "FI", "FJ", "FK", "FM", "FO", "FR", "GA", "GB", "GD", "GE", "GF",
  "GG", "GH", "GI", "GL", "GM", "GN", "GP", "GQ", "GR", "GS", "GT", "GU", "GW", "GY", "HK", "HM",
  "HN", "HR", "HT", "HU", "ID", "IE", "IL", "IM", "IN", "IO", "IQ", "IR", "IS", "IT", "JE", "JM",
  "JO", "JP", "KE", "KG", "KH", "KI", "KM", "KN", "KP", "KR", "KW", "KY", "KZ", "LA", "LB", "LC",
  "LI", "LK", "LR", "LS", "LT", "LU", "LV", "LY", "MA", "MC", "MD", "ME", "MF", "MG", "MH", "MK",
  "ML", "MM", "MN", "MO", "MP", "MQ", "MR", "MS", "MT", "MU", "MV", "MW", "MX", "MY", "MZ", "NA",
  "NC", "NE", "NF", "NG", "NI", "NL", "NO", "NP", "NR", "NU", "NZ", "OM", "PA", "PE", "PF", "PG",
  "PH", "PK", "PL", "PM", "PN", "PR", "PS", "PT", "PW", "PY", "QA", "RE", "RO", "RS", "RU", "RW",
  "SA", "SB", "SC", "SD", "SE", "SG", "SH", "SI", "SJ", "SK", "SL", "SM", "SN", "SO", "SR", "SS",
  "ST", "SV", "SX", "SY", "SZ", "TC", "TD", "TF", "TG", "TH", "TJ", "TK", "TL", "TM", "TN", "TO",
  "TR", "TT", "TV", "TW", "TZ", "UA", "UG", "UM", "US", "UY", "UZ", "VA", "VC", "VE", "VG", "VI",
  "VN", "VU", "WF", "WS", "YE", "YT", "ZA", "ZM", "ZW",
] as const;

export type CountryCode = (typeof COUNTRY_CODES)[number];

/**
 * Subdivisions (ISO 3166-2) for countries where tax or shipping depends on them.
 * Addresses in these countries must pick one; elsewhere the region is free text.
 */
// prettier-ignore
export const REGIONS: Partial<Record<CountryCode, readonly (readonly [code: string, name: string])[]>> = {
  US: [
    ["US-AL", "Alabama"], ["US-AK", "Alaska"], ["US-AZ", "Arizona"], ["US-AR", "Arkansas"],
    ["US-CA", "California"], ["US-CO", "Colorado"], ["US-CT", "Connecticut"], ["US-DE", "Delaware"],
    ["US-DC", "District of Columbia"], ["US-FL", "Florida"], ["US-GA", "Georgia"], ["US-HI", "Hawaii"],
    ["US-ID", "Idaho"], ["US-IL", "Illinois"], ["US-IN", "Indiana"], ["US-IA", "Iowa"],
    ["US-KS", "Kansas"], ["US-KY", "Kentucky"], ["US-LA", "Louisiana"], ["US-ME", "Maine"],
    ["US-MD", "Maryland"], ["US-MA", "Massachusetts"], ["US-MI", "Michigan"], ["US-MN", "Minnesota"],
    ["US-MS", "Mississippi"], ["US-MO", "Missouri"], ["US-MT", "Montana"], ["US-NE", "Nebraska"],
    ["US-NV", "Nevada"], ["US-NH", "New Hampshire"], ["US-NJ", "New Jersey"], ["US-NM", "New Mexico"],
    ["US-NY", "New York"], ["US-NC", "North Carolina"], ["US-ND", "North Dakota"], ["US-OH", "Ohio"],
    ["US-OK", "Oklahoma"], ["US-OR", "Oregon"], ["US-PA", "Pennsylvania"], ["US-RI", "Rhode Island"],
    ["US-SC", "South Carolina"], ["US-SD", "South Dakota"], ["US-TN", "Tennessee"], ["US-TX", "Texas"],
    ["US-UT", "Utah"], ["US-VT", "Vermont"], ["US-VA", "Virginia"], ["US-WA", "Washington"],
    ["US-WV", "West Virginia"], ["US-WI", "Wisconsin"], ["US-WY", "Wyoming"],
  ],
  CA: [
    ["CA-AB", "Alberta"], ["CA-BC", "British Columbia"], ["CA-MB", "Manitoba"],
    ["CA-NB", "New Brunswick"], ["CA-NL", "Newfoundland and Labrador"], ["CA-NS", "Nova Scotia"],
    ["CA-NT", "Northwest Territories"], ["CA-NU", "Nunavut"], ["CA-ON", "Ontario"],
    ["CA-PE", "Prince Edward Island"], ["CA-QC", "Quebec"], ["CA-SK", "Saskatchewan"],
    ["CA-YT", "Yukon"],
  ],
  AU: [
    ["AU-ACT", "Australian Capital Territory"], ["AU-NSW", "New South Wales"],
    ["AU-NT", "Northern Territory"], ["AU-QLD", "Queensland"], ["AU-SA", "South Australia"],
    ["AU-TAS", "Tasmania"], ["AU-VIC", "Victoria"], ["AU-WA", "Western Australia"],
  ],
};

export function isKnownRegion(country: string, region: string | null | undefined): boolean {
  const list = REGIONS[country as CountryCode];
  return !!list && !!region && list.some(([code]) => code === region);
}

export function regionName(country: string, region: string | null | undefined): string | null {
  if (!region) return null;
  return REGIONS[country as CountryCode]?.find(([code]) => code === region)?.[1] ?? region;
}

export function countryName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** All countries, sorted by display name in the given locale. */
export function countryOptions(locale: string): { code: CountryCode; name: string }[] {
  const names = new Intl.DisplayNames([locale], { type: "region" });
  return COUNTRY_CODES.map((code) => ({ code, name: names.of(code) ?? code })).sort((a, b) =>
    a.name.localeCompare(b.name, locale),
  );
}
