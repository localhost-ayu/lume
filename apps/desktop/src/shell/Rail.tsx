import { useInboxCount, useSettings } from '@lume/ui';
import { Avatar } from '../screens/Avatar';
import { ChartColumnStacked, Inbox, LayoutDashboard, List, Repeat, Settings } from 'lucide-react';
import { MoonMark } from './MoonMark';
import type { Screen } from './screen';

const items = [
  { screen: 'home', icon: LayoutDashboard, label: 'nav.home' },
  { screen: 'transactions', icon: List, label: 'nav.transactions' },
  { screen: 'recurrences', icon: Repeat, label: 'nav.recurrences' },
  { screen: 'reports', icon: ChartColumnStacked, label: 'nav.reports' },
  { screen: 'inbox', icon: Inbox, label: 'nav.inbox' },
] as const;

export function Rail({ screen, onNavigate }: { screen: Screen; onNavigate: (s: Screen) => void }) {
  const { t, settings } = useSettings();
  const inboxCount = useInboxCount();
  const current =
    screen === 'review'
      ? 'inbox'
      : screen === 'tags' || screen === 'transfers' || screen === 'detail' || screen === 'search'
        ? 'transactions'
        : screen === 'rules' || screen === 'backup'
          ? 'settings'
          : screen;
  return (
    <nav className="rail" aria-label={t('nav.main')}>
      <span className="rail-mark">
        <MoonMark />
      </span>
      {items.map((item) => (
        <button
          key={item.screen}
          type="button"
          className="rail-link"
          aria-current={current === item.screen ? 'page' : undefined}
          onClick={() => onNavigate(item.screen)}
        >
          <span className="rail-icon">
            <item.icon size={20} strokeWidth={1.75} aria-hidden="true" />
            {item.screen === 'inbox' && inboxCount > 0 && (
              <span className="rail-badge">{inboxCount > 99 ? '99+' : inboxCount}</span>
            )}
          </span>
          {t(item.label)}
        </button>
      ))}
      <div className="rail-spacer" />
      <button
        type="button"
        className="rail-link"
        aria-current={screen === 'settings' || screen === 'accounts' ? 'page' : undefined}
        onClick={() => onNavigate('settings')}
      >
        <Settings size={20} strokeWidth={1.75} aria-hidden="true" />
        {t('nav.settings')}
      </button>
      <button
        type="button"
        className="rail-avatar"
        aria-label={t('profile.title')}
        aria-current={screen === 'profile' ? 'page' : undefined}
        onClick={() => onNavigate('profile')}
      >
        <Avatar profile={settings.profile} size={36} />
      </button>
    </nav>
  );
}
