import type { TaggedTransaction } from '@lume/core';
import type { Statement } from '../driver';
import type { RepositoryDeps } from '../store';
import { insertRow, restoreRow, softDeleteRow, updateRow } from '../sync';

export type Tag = {
  id: string;
  name: string;
  color: string | null;
};

export type TagMerge = {
  sourceId: string;
  targetId: string;
  movedLinkIds: string[];
  droppedLinkIds: string[];
};

const maxTagLength = 40;

function cleanName(name: string): string {
  return name.replace(/\s+/g, ' ').trim().slice(0, maxTagLength);
}

export function tagsRepository({ driver, context, write }: RepositoryDeps) {
  return {
    async list(): Promise<Tag[]> {
      return driver.select<Tag>(
        `SELECT id, name, color FROM tags WHERE deleted_at IS NULL
         ORDER BY name COLLATE NOCASE, id`,
      );
    },

    async create(name: string, color: string | null = null): Promise<string | null> {
      const clean = cleanName(name);
      if (!clean) {
        return null;
      }
      const [existing] = await driver.select<{ id: string }>(
        'SELECT id FROM tags WHERE deleted_at IS NULL AND lower(name) = lower(?)',
        [clean],
      );
      if (existing) {
        return existing.id;
      }
      const id = context.newId();
      await write(insertRow('tags', { id, name: clean, color }, context));
      return id;
    },

    async rename(id: string, name: string): Promise<void> {
      const clean = cleanName(name);
      if (clean) {
        await write(updateRow('tags', id, { name: clean }, context));
      }
    },

    async remove(id: string): Promise<void> {
      await write(softDeleteRow('tags', id, context));
    },

    async restore(id: string): Promise<void> {
      await write(restoreRow('tags', id, context));
    },

    async setColor(id: string, color: string | null): Promise<void> {
      await write(updateRow('tags', id, { color }, context));
    },

    async tagged(): Promise<TaggedTransaction[]> {
      const rows = await driver.select<{
        tag_id: string;
        transaction_id: string;
        occurred_on: string;
        amount_cents: number;
        description: string;
        category_id: string | null;
      }>(
        `SELECT l.tag_id, x.id AS transaction_id, x.occurred_on, x.amount_cents, x.description,
                x.category_id
         FROM transaction_tags l
         JOIN tags t ON t.id = l.tag_id AND t.deleted_at IS NULL
         JOIN transactions x ON x.id = l.transaction_id AND x.deleted_at IS NULL
         WHERE l.deleted_at IS NULL`,
      );
      return rows.map((row) => ({
        tagId: row.tag_id,
        transactionId: row.transaction_id,
        occurredOn: row.occurred_on,
        amountCents: row.amount_cents,
        description: row.description,
        categoryId: row.category_id,
      }));
    },

    async merge(sourceId: string, targetId: string): Promise<TagMerge> {
      const links = await driver.select<{ id: string; tag_id: string; transaction_id: string }>(
        `SELECT id, tag_id, transaction_id FROM transaction_tags
         WHERE deleted_at IS NULL AND tag_id IN (?, ?)`,
        [sourceId, targetId],
      );
      const withTarget = new Set(
        links.filter((link) => link.tag_id === targetId).map((link) => link.transaction_id),
      );
      const sourceLinks = links.filter((link) => link.tag_id === sourceId);
      const dropped = sourceLinks.filter((link) => withTarget.has(link.transaction_id));
      const moved = sourceLinks.filter((link) => !withTarget.has(link.transaction_id));
      await write([
        ...moved.flatMap((link) =>
          updateRow('transaction_tags', link.id, { tag_id: targetId }, context),
        ),
        ...dropped.flatMap((link) => softDeleteRow('transaction_tags', link.id, context)),
        ...softDeleteRow('tags', sourceId, context),
      ]);
      return {
        sourceId,
        targetId,
        movedLinkIds: moved.map((link) => link.id),
        droppedLinkIds: dropped.map((link) => link.id),
      };
    },

    async undoMerge(merge: TagMerge): Promise<void> {
      await write([
        ...restoreRow('tags', merge.sourceId, context),
        ...merge.movedLinkIds.flatMap((id) =>
          updateRow('transaction_tags', id, { tag_id: merge.sourceId }, context),
        ),
        ...merge.droppedLinkIds.flatMap((id) => restoreRow('transaction_tags', id, context)),
      ]);
    },

    async forTransaction(transactionId: string): Promise<string[]> {
      const rows = await driver.select<{ tag_id: string }>(
        `SELECT l.tag_id FROM transaction_tags l
         JOIN tags t ON t.id = l.tag_id AND t.deleted_at IS NULL
         WHERE l.transaction_id = ? AND l.deleted_at IS NULL
         ORDER BY t.name COLLATE NOCASE`,
        [transactionId],
      );
      return rows.map((row) => row.tag_id);
    },

    async byTransaction(): Promise<Map<string, string[]>> {
      const rows = await driver.select<{ transaction_id: string; tag_id: string }>(
        `SELECT l.transaction_id, l.tag_id FROM transaction_tags l
         JOIN tags t ON t.id = l.tag_id AND t.deleted_at IS NULL
         WHERE l.deleted_at IS NULL
         ORDER BY t.name COLLATE NOCASE`,
      );
      const map = new Map<string, string[]>();
      for (const row of rows) {
        map.set(row.transaction_id, [...(map.get(row.transaction_id) ?? []), row.tag_id]);
      }
      return map;
    },

    async setForTransaction(transactionId: string, tagIds: readonly string[]): Promise<void> {
      const wanted = new Set(tagIds);
      const links = await driver.select<{ id: string; tag_id: string }>(
        'SELECT id, tag_id FROM transaction_tags WHERE transaction_id = ? AND deleted_at IS NULL',
        [transactionId],
      );
      const statements: Statement[] = [];
      for (const link of links) {
        if (wanted.has(link.tag_id)) {
          wanted.delete(link.tag_id);
        } else {
          statements.push(...softDeleteRow('transaction_tags', link.id, context));
        }
      }
      for (const tagId of wanted) {
        statements.push(
          ...insertRow(
            'transaction_tags',
            { id: context.newId(), transaction_id: transactionId, tag_id: tagId },
            context,
          ),
        );
      }
      if (statements.length > 0) {
        await write(statements);
      }
    },
  };
}
