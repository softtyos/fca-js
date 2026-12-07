/**
 * Pure TypeScript deep JSON traversal utility (replaces lodash/deepdash/jsonpath-plus).
 * Protected against circular references via WeakSet and bounded by maxDepth.
 */
export function findAllByKey(
  root: unknown,
  targetKey: string,
  maxDepth = 30
): unknown[] {
  const results: unknown[] = [];
  const visited = new WeakSet<object>();

  function walk(node: unknown, depth: number): void {
    if (depth > maxDepth || node === null || typeof node !== "object") {
      return;
    }
    if (visited.has(node)) return;
    visited.add(node);

    if (Array.isArray(node)) {
      for (const item of node) {
        walk(item, depth + 1);
      }
      return;
    }

    const record = node as Record<string, unknown>;
    for (const [key, value] of Object.entries(record)) {
      if (key === targetKey) {
        results.push(value);
      }
      walk(value, depth + 1);
    }
  }

  walk(root, 0);
  return results;
}

export function findFirstByPredicate(
  root: unknown,
  predicate: (key: string, value: unknown, parent: Record<string, unknown>) => boolean,
  maxDepth = 30
): unknown {
  const visited = new WeakSet<object>();

  function walk(node: unknown, depth: number): unknown {
    if (depth > maxDepth || node === null || typeof node !== "object") {
      return undefined;
    }
    if (visited.has(node)) return undefined;
    visited.add(node);

    if (Array.isArray(node)) {
      for (const item of node) {
        const found = walk(item, depth + 1);
        if (found !== undefined) return found;
      }
      return undefined;
    }

    const record = node as Record<string, unknown>;
    for (const [key, value] of Object.entries(record)) {
      if (predicate(key, value, record)) {
        return value;
      }
      const found = walk(value, depth + 1);
      if (found !== undefined) return found;
    }
    return undefined;
  }

  return walk(root, 0);
}
