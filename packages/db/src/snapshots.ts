import {
  backupsToDrop,
  defaultBackupKeep,
  newestFirst,
  type BackupEntry,
  type BackupReason,
} from '@lume/core';
import { exportBackup, parseBackup, type BackupFile } from './backup';
import type { SqlDriver } from './driver';

export type SnapshotFiles = {
  read(name: string): Promise<string | null>;
  write(name: string, contents: string): Promise<void>;
  remove(name: string): Promise<void>;
  clear(): Promise<void>;
};

const indexName = 'timeline.json';
export const backupKeepKey = 'backup.keep';

export function snapshotFileName(id: string): string {
  return `snapshot-${id}.json`;
}

function isEntry(value: unknown): value is BackupEntry {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.id === 'string' &&
    typeof entry.createdAt === 'string' &&
    typeof entry.reason === 'string' &&
    typeof entry.transactions === 'number'
  );
}

function liveCount(file: BackupFile, table: string): number {
  return (file.tables[table] ?? []).filter((row) => row.deleted_at == null).length;
}

async function keepCount(driver: SqlDriver): Promise<number> {
  try {
    const [row] = await driver.select<{ value_json: string }>(
      'SELECT value_json FROM settings WHERE key = ?',
      [backupKeepKey],
    );
    const value = row ? Number(JSON.parse(row.value_json)) : NaN;
    return Number.isInteger(value) && value > 0 ? value : defaultBackupKeep;
  } catch {
    return defaultBackupKeep;
  }
}

export function createSnapshots(driver: SqlDriver, files: SnapshotFiles, now: () => string) {
  async function list(): Promise<BackupEntry[]> {
    const text = await files.read(indexName);
    if (!text) {
      return [];
    }
    try {
      const parsed: unknown = JSON.parse(text);
      return Array.isArray(parsed) ? newestFirst(parsed.filter(isEntry)) : [];
    } catch {
      return [];
    }
  }

  async function save(entries: readonly BackupEntry[]) {
    await files.write(indexName, JSON.stringify(newestFirst(entries), null, 2));
  }

  async function prune(entries: BackupEntry[]): Promise<BackupEntry[]> {
    const dropped = backupsToDrop(entries, await keepCount(driver));
    for (const entry of dropped) {
      await files.remove(snapshotFileName(entry.id));
    }
    const kept = entries.filter((entry) => !dropped.includes(entry));
    if (dropped.length > 0) {
      await save(kept);
    }
    return kept;
  }

  return {
    list,

    async take(reason: BackupReason, detail: string | null = null): Promise<BackupEntry | null> {
      const tables = await driver.select<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'transactions'",
      );
      if (tables.length === 0) {
        return null;
      }
      const createdAt = now();
      const file = await exportBackup(driver, createdAt);
      const contents = JSON.stringify(file);
      const entry: BackupEntry = {
        id: createdAt.replace(/\D/g, ''),
        createdAt,
        reason,
        detail,
        transactions: liveCount(file, 'transactions'),
        rules: liveCount(file, 'category_rules'),
        bytes: new TextEncoder().encode(contents).length,
      };
      await files.write(snapshotFileName(entry.id), contents);
      const others = (await list()).filter((item) => item.id !== entry.id);
      await save([entry, ...others]);
      await prune([entry, ...others]);
      return entry;
    },

    async read(id: string): Promise<BackupFile | null> {
      const text = await files.read(snapshotFileName(id));
      if (!text) {
        return null;
      }
      const parsed = parseBackup(text);
      return parsed.ok ? parsed.backup : null;
    },

    async remove(id: string): Promise<void> {
      await files.remove(snapshotFileName(id));
      await save((await list()).filter((entry) => entry.id !== id));
    },

    clear(): Promise<void> {
      return files.clear();
    },

    async rotate(): Promise<void> {
      await prune(await list());
    },
  };
}

export type Snapshots = ReturnType<typeof createSnapshots>;

export function memorySnapshotFiles(): SnapshotFiles {
  const store = new Map<string, string>();
  return {
    read: async (name) => store.get(name) ?? null,
    write: async (name, contents) => {
      store.set(name, contents);
    },
    remove: async (name) => {
      store.delete(name);
    },
    clear: async () => {
      store.clear();
    },
  };
}
