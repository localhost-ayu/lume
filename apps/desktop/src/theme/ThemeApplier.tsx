import { useSettings, useSystemDark, useSystemReducedMotion } from '@lume/ui';
import { useEffect } from 'react';
import { applyTheme } from './applyTheme';

export function ThemeApplier() {
  const { settings } = useSettings();
  const systemDark = useSystemDark();
  const systemReduced = useSystemReducedMotion();

  useEffect(() => {
    applyTheme(settings.theme, systemDark, systemReduced);
    document.documentElement.lang = settings.locale;
  }, [settings.theme, settings.locale, systemDark, systemReduced]);

  return null;
}
