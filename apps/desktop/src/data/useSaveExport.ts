import { useSettings, type ExportedFile } from '@lume/ui';
import { useCallback } from 'react';
import { useToast } from '../shell/useToast';
import { saveFile } from './saveFile';

export function useSaveExport() {
  const { t } = useSettings();
  const toast = useToast();
  return useCallback(
    async (build: () => Promise<ExportedFile>) => {
      try {
        const saved = await saveFile(await build());
        toast({
          message:
            saved.where === 'path'
              ? t('settings.data.saved', { path: saved.path })
              : t('settings.data.downloaded', { name: saved.name }),
        });
      } catch (error) {
        console.error(error);
        toast({ message: t('settings.data.saveError') });
      }
    },
    [t, toast],
  );
}
