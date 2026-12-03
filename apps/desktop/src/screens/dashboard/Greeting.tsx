import { dayPeriod } from '@lume/core';
import { useSettings } from '@lume/ui';
import { Avatar } from '../Avatar';

export function Greeting() {
  const { t, settings } = useSettings();
  const period = dayPeriod(new Date().getHours());
  const firstName = settings.profile.name.trim().split(/\s+/)[0] ?? '';
  return (
    <div className="greeting">
      <Avatar profile={settings.profile} />
      <div>
        <p className="greeting-title">
          {firstName ? t(`greeting.${period}.named`, { name: firstName }) : t(`greeting.${period}`)}
        </p>
        <p className="muted">{t('greeting.welcome')}</p>
      </div>
    </div>
  );
}
