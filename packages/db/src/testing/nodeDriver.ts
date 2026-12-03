import { DatabaseSync } from 'node:sqlite';
import type { Row, SqlDriver, SqlValue, Statement } from '../driver';

export function createNodeDriver(path = ':memory:'): SqlDriver & { close(): void } {
  const database = new DatabaseSync(path);
  database.exec('PRAGMA foreign_keys = ON');

  return {
    async select<T extends Row>(sql: string, params: SqlValue[] = []) {
      return database.prepare(sql).all(...params) as T[];
    },
    async batch(statements: Statement[]) {
      database.exec('BEGIN');
      try {
        for (const { sql, params = [] } of statements) {
          database.prepare(sql).run(...params);
        }
        database.exec('COMMIT');
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    },
    close() {
      database.close();
    },
  };
}
