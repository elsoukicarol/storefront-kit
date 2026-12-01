export type PageLink =
  { type: "page"; page: number; current: boolean } | { type: "gap"; key: string };

export function pageCount(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}

/**
 * Compact pagination: always the first and last page, the current page and its
 * neighbours, with gaps in between. e.g. 1 … 4 5 6 … 12
 */
export function paginationLinks(current: number, totalPages: number, siblings = 1): PageLink[] {
  const pages = new Set<number>([1, totalPages]);
  for (let p = current - siblings; p <= current + siblings; p++) {
    if (p >= 1 && p <= totalPages) pages.add(p);
  }
  const sorted = [...pages].sort((a, b) => a - b);
  const links: PageLink[] = [];
  sorted.forEach((page, i) => {
    const prev = sorted[i - 1];
    if (prev !== undefined && page - prev === 2) {
      links.push({ type: "page", page: prev + 1, current: prev + 1 === current });
    } else if (prev !== undefined && page - prev > 2) {
      links.push({ type: "gap", key: `gap-${prev}` });
    }
    links.push({ type: "page", page, current: page === current });
  });
  return links;
}
