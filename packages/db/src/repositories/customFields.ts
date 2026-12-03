import { cleanOptions, parseCustomValue, type CustomFieldType } from '@lume/core';
import type { Statement } from '../driver';
import type { RepositoryDeps } from '../store';
import { insertRow, restoreRow, softDeleteRow, updateRow } from '../sync';

export type CustomFieldEntity = 'transaction';

export type CustomField = {
  id: string;
  entity: CustomFieldEntity;
  name: string;
  type: CustomFieldType;
  options: string[];
  sortOrder: number;
};

export type NewCustomField = {
  entity: CustomFieldEntity;
  name: string;
  type: CustomFieldType;
  options?: readonly string[];
};

type FieldRow = {
  id: string;
  entity: CustomFieldEntity;
  name: string;
  type: CustomFieldType;
  options_json: string;
  sort_order: number;
};

function toField(row: FieldRow): CustomField {
  let options: string[];
  try {
    const parsed: unknown = JSON.parse(row.options_json);
    options = Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string') : [];
  } catch {
    options = [];
  }
  return {
    id: row.id,
    entity: row.entity,
    name: row.name,
    type: row.type,
    options,
    sortOrder: row.sort_order,
  };
}

export class InvalidCustomValueError extends Error {
  constructor(readonly fieldId: string) {
    super(`Invalid value for custom field ${fieldId}`);
  }
}

export function customFieldsRepository({ driver, context, write }: RepositoryDeps) {
  async function field(id: string): Promise<CustomField | undefined> {
    const [row] = await driver.select<FieldRow>(
      'SELECT * FROM custom_fields WHERE id = ? AND deleted_at IS NULL',
      [id],
    );
    return row ? toField(row) : undefined;
  }

  return {
    async list(entity: CustomFieldEntity): Promise<CustomField[]> {
      const rows = await driver.select<FieldRow>(
        `SELECT * FROM custom_fields WHERE entity = ? AND deleted_at IS NULL
         ORDER BY sort_order, created_at`,
        [entity],
      );
      return rows.map(toField);
    },

    async create(input: NewCustomField): Promise<string> {
      const [last] = await driver.select<{ next: number | null }>(
        'SELECT MAX(sort_order) + 1 AS next FROM custom_fields WHERE entity = ?',
        [input.entity],
      );
      const id = context.newId();
      await write(
        insertRow(
          'custom_fields',
          {
            id,
            entity: input.entity,
            name: input.name.trim(),
            type: input.type,
            options_json: JSON.stringify(
              input.type === 'select' ? cleanOptions(input.options ?? []) : [],
            ),
            sort_order: last?.next ?? 0,
          },
          context,
        ),
      );
      return id;
    },

    async rename(id: string, name: string): Promise<void> {
      await write(updateRow('custom_fields', id, { name: name.trim() }, context));
    },

    async setOptions(id: string, options: readonly string[]): Promise<void> {
      await write(
        updateRow(
          'custom_fields',
          id,
          { options_json: JSON.stringify(cleanOptions(options)) },
          context,
        ),
      );
    },

    async remove(id: string): Promise<void> {
      await write(softDeleteRow('custom_fields', id, context));
    },

    async restore(id: string): Promise<void> {
      await write(restoreRow('custom_fields', id, context));
    },

    async values(entityId: string): Promise<Record<string, string>> {
      const rows = await driver.select<{ field_id: string; value: string }>(
        `SELECT v.field_id, v.value FROM custom_field_values v
         JOIN custom_fields f ON f.id = v.field_id AND f.deleted_at IS NULL
         WHERE v.entity_id = ? AND v.deleted_at IS NULL`,
        [entityId],
      );
      return Object.fromEntries(rows.map((row) => [row.field_id, row.value]));
    },

    async valuesByEntity(entity: CustomFieldEntity): Promise<Map<string, Record<string, string>>> {
      const rows = await driver.select<{ entity_id: string; field_id: string; value: string }>(
        `SELECT v.entity_id, v.field_id, v.value FROM custom_field_values v
         JOIN custom_fields f ON f.id = v.field_id AND f.deleted_at IS NULL
         WHERE f.entity = ? AND v.deleted_at IS NULL`,
        [entity],
      );
      const map = new Map<string, Record<string, string>>();
      for (const row of rows) {
        map.set(row.entity_id, { ...map.get(row.entity_id), [row.field_id]: row.value });
      }
      return map;
    },

    async allValues(fieldId: string): Promise<Map<string, string>> {
      const rows = await driver.select<{ entity_id: string; value: string }>(
        'SELECT entity_id, value FROM custom_field_values WHERE field_id = ? AND deleted_at IS NULL',
        [fieldId],
      );
      return new Map(rows.map((row) => [row.entity_id, row.value]));
    },

    async setValues(entityId: string, raw: Record<string, string>): Promise<void> {
      const statements: Statement[] = [];
      for (const [fieldId, text] of Object.entries(raw)) {
        const definition = await field(fieldId);
        if (!definition) {
          continue;
        }
        const parsed = parseCustomValue(definition.type, text, definition.options);
        if (!parsed.ok) {
          throw new InvalidCustomValueError(fieldId);
        }
        const [existing] = await driver.select<{ id: string; value: string }>(
          `SELECT id, value FROM custom_field_values
           WHERE field_id = ? AND entity_id = ? AND deleted_at IS NULL`,
          [fieldId, entityId],
        );
        if (parsed.value === null) {
          if (existing) {
            statements.push(...softDeleteRow('custom_field_values', existing.id, context));
          }
        } else if (!existing) {
          statements.push(
            ...insertRow(
              'custom_field_values',
              { id: context.newId(), field_id: fieldId, entity_id: entityId, value: parsed.value },
              context,
            ),
          );
        } else if (existing.value !== parsed.value) {
          statements.push(
            ...updateRow('custom_field_values', existing.id, { value: parsed.value }, context),
          );
        }
      }
      if (statements.length > 0) {
        await write(statements);
      }
    },
  };
}
