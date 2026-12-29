/** Adds a just-created catalog row to a list held in state, keeping it sorted
 * by name. Skips one that's already there: most catalog POSTs return the
 * existing row when the name is taken, so "created" doesn't always mean new,
 * and appending blindly would list it twice under the same React key. */
export function addToCatalog<T extends { id: number; name: string }>(items: T[], item: T): T[] {
  if (items.some((existing) => existing.id === item.id)) return items;
  return [...items, item].sort((a, b) => a.name.localeCompare(b.name));
}

/** The same, for catalogs scoped to a parent (seasons or divisions by league). */
export function addToScopedCatalog<T extends { id: number; name: string }>(
  itemsByParent: Record<number, T[]>,
  parentId: number,
  item: T
): Record<number, T[]> {
  return { ...itemsByParent, [parentId]: addToCatalog(itemsByParent[parentId] ?? [], item) };
}
