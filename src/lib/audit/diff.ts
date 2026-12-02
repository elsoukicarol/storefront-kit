/**
 * Field-level change sets for the audit log: `{ field: [before, after] }`.
 * Values are compared by their JSON form, so dates, arrays and nested objects
 * work; long values (rich text) are summarized instead of stored whole.
 */
export type AuditDiff = Record<string, [unknown, unknown]>;

const MAX_VALUE_LENGTH = 200;

function normalize(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (value === undefined) return null;
  return value;
}

function compact(value: unknown): unknown {
  const v = normalize(value);
  if (typeof v === "string" && v.length > MAX_VALUE_LENGTH) {
    return `${v.slice(0, MAX_VALUE_LENGTH)}… (${v.length} chars)`;
  }
  if (v !== null && typeof v === "object") {
    const json = JSON.stringify(v);
    if (json.length > MAX_VALUE_LENGTH) return `(changed, ${json.length} chars)`;
  }
  return v;
}

export function diffFields<T extends Record<string, unknown>>(
  before: T,
  after: Partial<T>,
  fields: readonly (keyof T & string)[] = Object.keys(after) as (keyof T & string)[],
): AuditDiff | null {
  const diff: AuditDiff = {};
  for (const field of fields) {
    if (!(field in after)) continue;
    const a = normalize(before[field]);
    const b = normalize(after[field]);
    if (JSON.stringify(a) !== JSON.stringify(b)) diff[field] = [compact(a), compact(b)];
  }
  return Object.keys(diff).length > 0 ? diff : null;
}
