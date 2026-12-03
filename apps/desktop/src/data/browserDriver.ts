import type { Row, SqlDriver } from '@lume/db';
import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';

export async function createBrowserDriver(): Promise<SqlDriver> {
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });
  const database = new SQL.Database();
  database.run('PRAGMA foreign_keys = ON');

  return {
    async select<T extends Row>(sql: string, params: (string | number | null)[] = []) {
      const statement = database.prepare(sql, params);
      const rows: T[] = [];
      while (statement.step()) {
        rows.push(statement.getAsObject() as T);
      }
      statement.free();
      return rows;
    },
    async batch(statements) {
      database.run('BEGIN');
      try {
        for (const { sql, params = [] } of statements) {
          database.run(sql, params);
        }
        database.run('COMMIT');
      } catch (error) {
        database.run('ROLLBACK');
        throw error;
      }
    },
  };
}
