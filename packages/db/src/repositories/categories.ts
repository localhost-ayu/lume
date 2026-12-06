import { defaultCategories, type CategoryKind } from '@lume/core';
import type { RepositoryDeps } from '../store';
import { insertRow, restoreRow, softDeleteRow, updateRow } from '../sync';

export type Category = {
  id: string;
  parentId: string | null;
  key: string | null;
  name: string;
  kind: CategoryKind;
  color: string | null;
  icon: string | null;
  sortOrder: number;
};

type CategoryRow = {
  id: string;
  parent_id: string | null;
  key: string | null;
  name: string;
  kind: CategoryKind;
  color: string | null;
  icon: string | null;
  sort_order: number;
};

function toCategory(row: CategoryRow): Category {
  return {
    id: row.id,
    parentId: row.parent_id,
    key: row.key,
    name: row.name,
    kind: row.kind,
    color: row.color,
    icon: row.icon,
    sortOrder: row.sort_order,
  };
}

export function categoriesRepository({ driver, context, write }: RepositoryDeps) {
  return {
    async list(): Promise<Category[]> {
      const rows = await driver.select<CategoryRow>(
        `SELECT id, parent_id, key, name, kind, color, icon, sort_order FROM categories
         WHERE deleted_at IS NULL ORDER BY kind, sort_order, name`,
      );
      return rows.map(toCategory);
    },

    async seedDefaults(names: Record<string, string>): Promise<boolean> {
      const [row] = await driver.select<{ total: number }>(
        'SELECT COUNT(*) AS total FROM categories',
      );
      if ((row?.total ?? 0) > 0) {
        return false;
      }
      await write(
        defaultCategories.flatMap((category, index) =>
          insertRow(
            'categories',
            {
              id: context.newId(),
              parent_id: null,
              key: category.key,
              name: names[category.key] ?? category.key,
              kind: category.kind,
              color: null,
              icon: category.icon,
              sort_order: index,
            },
            context,
          ),
        ),
      );
      return true;
    },

    async seedMissing(names: Record<string, string>): Promise<string[]> {
      const rows = await driver.select<{ key: string | null }>('SELECT key FROM categories');
      if (rows.length === 0) {
        return [];
      }
      const known = new Set(rows.map((row) => row.key));
      const [last] = await driver.select<{ next: number }>(
        'SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM categories',
      );
      const missing = defaultCategories.filter((category) => !known.has(category.key));
      if (missing.length === 0) {
        return [];
      }
      await write(
        missing.flatMap((category, index) =>
          insertRow(
            'categories',
            {
              id: `default-${category.key}`,
              parent_id: null,
              key: category.key,
              name: names[category.key] ?? category.key,
              kind: category.kind,
              color: null,
              icon: category.icon,
              sort_order: (last?.next ?? 0) + index,
            },
            context,
          ),
        ),
      );
      return missing.map((category) => category.key);
    },

    async create(category: { name: string; kind: CategoryKind; icon?: string }): Promise<string> {
      const id = context.newId();
      const [row] = await driver.select<{ next: number }>(
        'SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM categories',
      );
      await write(
        insertRow(
          'categories',
          {
            id,
            parent_id: null,
            key: null,
            name: category.name.trim(),
            kind: category.kind,
            color: null,
            icon: category.icon ?? 'tag',
            sort_order: row?.next ?? 0,
          },
          context,
        ),
      );
      return id;
    },

    async rename(id: string, name: string): Promise<void> {
      await write(updateRow('categories', id, { name: name.trim() }, context));
    },

    async setColor(id: string, color: string | null): Promise<void> {
      await write(updateRow('categories', id, { color }, context));
    },

    async reorder(ids: readonly string[]): Promise<void> {
      await write(
        ids.flatMap((id, index) => updateRow('categories', id, { sort_order: index }, context)),
      );
    },

    async remove(id: string): Promise<void> {
      await write(softDeleteRow('categories', id, context));
    },

    async restore(id: string): Promise<void> {
      await write(restoreRow('categories', id, context));
    },
  };
}
