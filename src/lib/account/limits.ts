/**
 * Password limits, on their own so client forms can show them without loading zod
 * (./schemas.ts builds the zod schemas and re-exports these).
 */
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;
