/**
 * URL state for admin tables (?q=&sort=title&dir=asc&page=2&status=ACTIVE).
 * Unknown or malformed values fall back to defaults instead of erroring, so a
 * hand-edited URL never breaks the page.
 */
export type RawParams = Record<string, string | string[] | undefined>;

export type TableParams<S extends string, F extends string> = {
  q: string;
  sort: S;
  dir: "asc" | "desc";
  page: number;
  filters: Partial<Record<F, string>>;
};

export const ADMIN_PAGE_SIZE = 25;

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

export function parseTableParams<S extends string, F extends string>(
  raw: RawParams,
  config: {
    sorts: readonly S[];
    defaultSort: S;
    defaultDir?: "asc" | "desc";
    filters?: Partial<Record<F, readonly string[] | "any">>;
  },
): TableParams<S, F> {
  const sort = first(raw.sort) as S;
  const dir = first(raw.dir);
  const page = Number.parseInt(first(raw.page), 10);
  const filters: Partial<Record<F, string>> = {};
  for (const [name, allowed] of Object.entries(config.filters ?? {}) as [
    F,
    readonly string[] | "any",
  ][]) {
    const value = first(raw[name]);
    if (value && value.length <= 100 && (allowed === "any" || allowed.includes(value)))
      filters[name] = value;
  }
  return {
    q: first(raw.q).slice(0, 100),
    sort: config.sorts.includes(sort) ? sort : config.defaultSort,
    dir: dir === "asc" || dir === "desc" ? dir : (config.defaultDir ?? "desc"),
    page: Number.isFinite(page) && page >= 1 && page <= 10_000 ? page : 1,
    filters,
  };
}

/** Query string for a table URL, dropping defaults so links stay short. */
export function tableHref<S extends string, F extends string>(
  path: string,
  params: TableParams<S, F>,
  patch: Partial<Omit<TableParams<S, F>, "filters">> & {
    filters?: Partial<Record<F, string | undefined>>;
  } = {},
): string {
  const next = { ...params, ...patch, filters: { ...params.filters, ...patch.filters } };
  const search = new URLSearchParams();
  if (next.q) search.set("q", next.q);
  for (const [k, v] of Object.entries(next.filters)) if (v) search.set(k, v as string);
  search.set("sort", next.sort);
  search.set("dir", next.dir);
  if (next.page > 1) search.set("page", String(next.page));
  return `${path}?${search.toString()}`;
}
