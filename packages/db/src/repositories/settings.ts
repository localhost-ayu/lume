import type { RepositoryDeps } from '../store';
import { settingStatements } from '../sync';

export function settingsRepository({ driver, context, write }: RepositoryDeps) {
  return {
    async get<T>(key: string): Promise<T | undefined> {
      const [row] = await driver.select<{ value_json: string }>(
        'SELECT value_json FROM settings WHERE key = ?',
        [key],
      );
      return row ? (JSON.parse(row.value_json) as T) : undefined;
    },

    async all(): Promise<Record<string, unknown>> {
      const rows = await driver.select<{ key: string; value_json: string }>(
        'SELECT key, value_json FROM settings',
      );
      return Object.fromEntries(rows.map((row) => [row.key, JSON.parse(row.value_json)]));
    },

    async set(key: string, value: unknown): Promise<void> {
      await write(settingStatements(key, value, context));
    },
  };
}
