import { useSettings } from '@lume/ui';
import { isTauri } from '@tauri-apps/api/core';
import { relaunch } from '@tauri-apps/plugin-process';
import { check } from '@tauri-apps/plugin-updater';
import { useEffect } from 'react';
import { useToast } from '../shell/useToast';

export function useUpdateCheck() {
  const { t, settings } = useSettings();
  const toast = useToast();
  const enabled = settings.checkForUpdates;

  useEffect(() => {
    if (!enabled || !isTauri()) {
      return;
    }
    let cancelled = false;
    check()
      .then((update) => {
        if (!update || cancelled) {
          return;
        }
        toast({
          message: t('updates.available', { version: update.version }),
          action: {
            label: t('updates.install'),
            run: async () => {
              await update.downloadAndInstall();
              await relaunch();
            },
          },
        });
      })
      .catch((error: unknown) => console.warn('update check failed', error));
    return () => {
      cancelled = true;
    };
  }, [enabled, t, toast]);
}
