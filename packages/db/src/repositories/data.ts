import { exportBackup, restoreStatements, type BackupFile } from '../backup';
import type { RepositoryDeps } from '../store';

export function dataRepository({ driver, context, write, backup }: RepositoryDeps) {
  return {
    backup,

    export(): Promise<BackupFile> {
      return exportBackup(driver, context.now());
    },

    async restore(file: BackupFile): Promise<void> {
      await backup('restore');
      await write(await restoreStatements(driver, file, context));
    },
  };
}
