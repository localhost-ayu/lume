export function moveItem<T>(items: readonly T[], item: T, offset: -1 | 1): T[] {
  const from = items.indexOf(item);
  const to = from + offset;
  if (from < 0 || to < 0 || to >= items.length) {
    return [...items];
  }
  const next = [...items];
  next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function toggleItem<T>(items: readonly T[], item: T): T[] {
  return items.includes(item) ? items.filter((current) => current !== item) : [...items, item];
}

export function knownUnique<T extends string>(stored: unknown, known: readonly T[]): T[] | null {
  if (!Array.isArray(stored)) {
    return null;
  }
  return [...new Set(stored.filter((item): item is T => known.includes(item as T)))];
}
