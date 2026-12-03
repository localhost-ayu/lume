import { useSettings, useSystemDark } from '@lume/ui';
import { useEffect } from 'react';
import { applyTheme } from './applyTheme';

export function ThemeApplier() {
  const { settings } = useSettings();
  const systemDark = useSystemDark();

  useEffect(() => {
    applyTheme(settings.theme, systemDark);
    document.documentElement.lang = settings.locale;
  }, [settings.theme, settings.locale, systemDark]);

  return null;
}
