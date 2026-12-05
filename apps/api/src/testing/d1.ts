import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { D1Database, D1PreparedStatement, D1Value } from '../d1';

export function createTestD1(): D1Database {
  const database = new DatabaseSync(':memory:');
  database.exec('PRAGMA foreign_keys = ON');
  database.exec(readFileSync(new URL('../../migrations/0001_init.sql', import.meta.url), 'utf8'));

  function prepare(sql: string, values: D1Value[] = []): D1PreparedStatement {
    return {
      bind: (...next) => prepare(sql, next),
      first: async <T>() => (database.prepare(sql).get(...values) as T | undefined) ?? null,
      all: async <T>() => ({ results: database.prepare(sql).all(...values) as T[] }),
      run: async () => {
        const result = database.prepare(sql).run(...values);
        return {
          meta: { last_row_id: Number(result.lastInsertRowid), changes: Number(result.changes) },
        };
      },
    };
  }

  return {
    prepare: (sql) => prepare(sql),
    batch: async (statements) => {
      database.exec('BEGIN');
      try {
        const results = [];
        for (const statement of statements) {
          results.push(await statement.run());
        }
        database.exec('COMMIT');
        return results;
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    },
  };
}
