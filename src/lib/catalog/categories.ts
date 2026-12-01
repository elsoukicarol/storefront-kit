export type CategoryRow = {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
  position: number;
};

export type CategoryTreeNode<T extends CategoryRow> = T & {
  path: string[];
  children: CategoryTreeNode<T>[];
};

/**
 * Build a category tree from flat rows. Orphans (missing parent) become roots
 * and cycles are broken, so bad data can never hang or crash navigation.
 */
export function buildCategoryTree<T extends CategoryRow>(
  rows: readonly T[],
): CategoryTreeNode<T>[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const sorted = [...rows].sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
  const nodes = new Map<string, CategoryTreeNode<T>>(
    sorted.map((r) => [r.id, { ...r, path: [], children: [] }]),
  );

  const effectiveParent = (row: T): string | null => {
    const seen = new Set([row.id]);
    let parentId = row.parentId;
    while (parentId) {
      if (seen.has(parentId) || !byId.has(parentId)) return null; // cycle or orphan
      seen.add(parentId);
      parentId = byId.get(parentId)!.parentId;
    }
    return row.parentId;
  };

  const roots: CategoryTreeNode<T>[] = [];
  for (const row of sorted) {
    const node = nodes.get(row.id)!;
    const parentId = effectiveParent(row);
    const parent = parentId ? nodes.get(parentId) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }

  const assignPaths = (list: CategoryTreeNode<T>[], prefix: string[]) => {
    for (const node of list) {
      node.path = [...prefix, node.slug];
      assignPaths(node.children, node.path);
    }
  };
  assignPaths(roots, []);
  return roots;
}

export function flattenTree<T extends CategoryRow>(
  roots: CategoryTreeNode<T>[],
): CategoryTreeNode<T>[] {
  return roots.flatMap((n) => [n, ...flattenTree(n.children)]);
}

/** Resolve a URL path like ["home", "kitchen"] to a node; every segment must match. */
export function findByPath<T extends CategoryRow>(
  roots: CategoryTreeNode<T>[],
  path: readonly string[],
): CategoryTreeNode<T> | undefined {
  let level = roots;
  let found: CategoryTreeNode<T> | undefined;
  for (const slug of path) {
    found = level.find((n) => n.slug === slug);
    if (!found) return undefined;
    level = found.children;
  }
  return found;
}

/** Ancestors from the root down to (and including) the node with `id`. */
export function ancestorsOf<T extends CategoryRow>(
  roots: CategoryTreeNode<T>[],
  id: string,
): CategoryTreeNode<T>[] {
  for (const node of roots) {
    if (node.id === id) return [node];
    const below = ancestorsOf(node.children, id);
    if (below.length > 0) return [node, ...below];
  }
  return [];
}
