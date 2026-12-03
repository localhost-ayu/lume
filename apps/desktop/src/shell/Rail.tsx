import { useT } from '@lume/ui';
import { LayoutDashboard, List, Settings } from 'lucide-react';
import type { Screen } from './screen';

const items = [
  { screen: 'home', icon: LayoutDashboard, label: 'nav.home' },
  { screen: 'transactions', icon: List, label: 'nav.transactions' },
] as const;

export function Rail({ screen, onNavigate }: { screen: Screen; onNavigate: (s: Screen) => void }) {
  const t = useT();
  return (
    <nav className="rail" aria-label={t('nav.main')}>
      <div className="rail-mark" aria-hidden="true" />
      {items.map((item) => (
        <button
          key={item.screen}
          type="button"
          className="rail-link"
          aria-current={screen === item.screen ? 'page' : undefined}
          onClick={() => onNavigate(item.screen)}
        >
          <item.icon size={20} strokeWidth={1.75} aria-hidden="true" />
          {t(item.label)}
        </button>
      ))}
      <div className="rail-spacer" />
      <button
        type="button"
        className="rail-link"
        aria-current={screen === 'settings' ? 'page' : undefined}
        onClick={() => onNavigate('settings')}
      >
        <Settings size={20} strokeWidth={1.75} aria-hidden="true" />
        {t('nav.settings')}
      </button>
    </nav>
  );
}
