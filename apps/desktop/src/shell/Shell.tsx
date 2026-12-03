import { useMonthNavigation } from '@lume/ui';
import { useEffect, useState } from 'react';
import { Dashboard, Settings, Transactions } from '../screens';
import { CommandPalette } from './CommandPalette';
import { QuickAdd } from './QuickAdd';
import { Rail } from './Rail';
import type { Screen } from './screen';

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName))
  );
}

export function Shell() {
  const [screen, setScreen] = useState<Screen>('home');
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const month = useMonthNavigation();

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (mod && key === 'k') {
        event.preventDefault();
        setQuickAddOpen(false);
        setPaletteOpen((open) => !open);
      } else if (mod && key === 'n') {
        event.preventDefault();
        setPaletteOpen(false);
        setQuickAddOpen(true);
      } else if (screen === 'home' && !mod && !isTyping(event.target)) {
        if (event.key === '[') {
          month.previous();
        } else if (event.key === ']') {
          month.next();
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen, month]);

  return (
    <div className="app">
      <Rail screen={screen} onNavigate={setScreen} />
      <main className="main">
        {screen === 'home' && (
          <Dashboard
            month={month}
            onSeeAll={() => setScreen('transactions')}
            onQuickAdd={() => setQuickAddOpen(true)}
          />
        )}
        {screen === 'transactions' && <Transactions onQuickAdd={() => setQuickAddOpen(true)} />}
        {screen === 'settings' && <Settings />}
      </main>
      <QuickAdd open={quickAddOpen} onClose={() => setQuickAddOpen(false)} />
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onNavigate={setScreen}
        onQuickAdd={() => setQuickAddOpen(true)}
        month={month}
      />
    </div>
  );
}
