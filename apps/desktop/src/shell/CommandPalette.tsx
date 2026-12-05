import { normalizeText } from '@lume/core';
import {
  densities,
  Money,
  selectPreset,
  themePresets,
  useDataExport,
  useSavedSearches,
  useSettings,
  useTransactions,
  withGlow,
} from '@lume/ui';
import { useMemo, useState, type ReactNode } from 'react';
import { formatDate, shortcutLabel } from '../format';
import { useSaveExport } from '../data/useSaveExport';
import { Overlay } from './Overlay';
import type { MonthNavigation, Screen } from './screen';

type Command = {
  id: string;
  label: string;
  shortcut?: string;
  detail?: ReactNode;
  run: () => void;
};

const transactionResultLimit = 6;

type PaletteProps = {
  open: boolean;
  onClose: () => void;
  onNavigate: (screen: Screen) => void;
  onOpenTransaction: (id: string) => void;
  onSearch: (query: string) => void;
  onQuickAdd: () => void;
  onImport: () => void;
  onCloseMonth: () => void;
  month: MonthNavigation;
};

export function CommandPalette(props: PaletteProps) {
  const { t } = useSettings();
  return (
    <Overlay open={props.open} onClose={props.onClose} label={t('palette.label')}>
      <PaletteBody {...props} />
    </Overlay>
  );
}

function PaletteBody({
  onClose,
  onNavigate,
  onOpenTransaction,
  onSearch,
  onQuickAdd,
  onImport,
  onCloseMonth,
  month,
}: PaletteProps) {
  const { t, settings, update } = useSettings();
  const { exportBackup } = useDataExport();
  const saveExport = useSaveExport();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const { data: transactions = [] } = useTransactions();
  const { saved: savedSearches } = useSavedSearches();

  const commands = useMemo<Command[]>(() => {
    const theme = settings.theme;
    return [
      {
        id: 'quick-add',
        label: t('command.quickAdd'),
        shortcut: shortcutLabel(settings.shortcuts.quickAdd),
        run: onQuickAdd,
      },
      {
        id: 'import',
        label: t('command.import'),
        shortcut: shortcutLabel(settings.shortcuts.import),
        run: onImport,
      },
      { id: 'inbox', label: t('command.goInbox'), run: () => onNavigate('inbox') },
      { id: 'close-month', label: t('command.closeMonth'), run: onCloseMonth },
      {
        id: 'export',
        label: t('command.exportAll'),
        run: () => void saveExport(exportBackup),
      },
      { id: 'home', label: t('command.goHome'), run: () => onNavigate('home') },
      {
        id: 'transactions',
        label: t('command.goTransactions'),
        run: () => onNavigate('transactions'),
      },
      {
        id: 'recurrences',
        label: t('command.goRecurrences'),
        run: () => onNavigate('recurrences'),
      },
      { id: 'reports', label: t('command.goReports'), run: () => onNavigate('reports') },
      { id: 'profile', label: t('command.goProfile'), run: () => onNavigate('profile') },
      { id: 'accounts', label: t('command.goAccounts'), run: () => onNavigate('accounts') },
      { id: 'search', label: t('command.goSearch'), run: () => onSearch('') },
      ...savedSearches.map((view) => ({
        id: `search-${view.query}`,
        label: t('command.savedSearch', { name: view.name }),
        run: () => onSearch(view.query),
      })),
      { id: 'tags', label: t('command.goTags'), run: () => onNavigate('tags') },
      { id: 'rules', label: t('command.goRules'), run: () => onNavigate('rules') },
      {
        id: 'transfers',
        label: t('command.goTransfers'),
        run: () => onNavigate('transfers'),
      },
      { id: 'backup', label: t('command.goBackup'), run: () => onNavigate('backup') },
      { id: 'settings', label: t('command.goSettings'), run: () => onNavigate('settings') },
      {
        id: 'previous-month',
        label: t('command.previousMonth'),
        shortcut: '[',
        run: () => {
          onNavigate('home');
          month.previous();
        },
      },
      {
        id: 'next-month',
        label: t('command.nextMonth'),
        shortcut: ']',
        run: () => {
          onNavigate('home');
          month.next();
        },
      },
      ...[...themePresets, ...theme.customThemes].map((preset) => ({
        id: `theme-${preset.id}`,
        label: t('command.theme', { name: preset.name }),
        run: () => void update('theme', selectPreset(theme, preset)),
      })),
      {
        id: 'glow',
        label: t('command.toggleGlow'),
        run: () => void update('theme', withGlow(theme, !theme.glow)),
      },
      {
        id: 'density',
        label: t('command.toggleDensity'),
        run: () =>
          void update('theme', {
            ...theme,
            density:
              densities[(densities.indexOf(theme.density) + 1) % densities.length] ?? 'dense',
          }),
      },
    ];
  }, [
    t,
    settings.theme,
    settings.shortcuts,
    update,
    onNavigate,
    onSearch,
    savedSearches,
    onQuickAdd,
    onImport,
    onCloseMonth,
    month,
    saveExport,
    exportBackup,
  ]);

  const filtered = useMemo((): Command[] => {
    const terms = normalizeText(query).split(' ').filter(Boolean);
    const matches = (text: string) => {
      const normalized = normalizeText(text);
      return terms.every((term) => normalized.includes(term));
    };
    const found =
      terms.join('').length < 2
        ? []
        : transactions
            .filter((transaction) => matches(transaction.description))
            .slice(0, transactionResultLimit)
            .map((transaction) => ({
              id: `transaction-${transaction.id}`,
              label: transaction.description,
              detail: (
                <>
                  <span className="muted">
                    {formatDate(transaction.occurredOn, settings.locale)}
                  </span>
                  <Money cents={transaction.amountCents} signed />
                </>
              ),
              run: () => onOpenTransaction(transaction.id),
            }));
    return [...commands.filter((command) => matches(command.label)), ...found];
  }, [commands, query, transactions, settings.locale, onOpenTransaction]);

  const active = Math.min(selected, Math.max(filtered.length - 1, 0));

  function run(command: Command | undefined) {
    if (!command) {
      return;
    }
    onClose();
    command.run();
  }

  return (
    <div>
      <input
        className="overlay-input"
        autoFocus
        role="combobox"
        aria-expanded="true"
        aria-controls="palette-list"
        aria-activedescendant={filtered[active] ? `palette-${filtered[active].id}` : undefined}
        aria-label={t('palette.placeholder')}
        placeholder={t('palette.placeholder')}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setSelected(0);
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setSelected((active + 1) % Math.max(filtered.length, 1));
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            setSelected((active - 1 + filtered.length) % Math.max(filtered.length, 1));
          } else if (event.key === 'Enter') {
            event.preventDefault();
            run(filtered[active]);
          }
        }}
      />
      {filtered.length === 0 ? (
        <p className="overlay-body muted">{t('palette.empty')}</p>
      ) : (
        <ul className="palette-list" id="palette-list" role="listbox">
          {filtered.map((command, index) => (
            <li
              key={command.id}
              id={`palette-${command.id}`}
              role="option"
              className="palette-item"
              aria-selected={index === active}
              onMouseMove={() => setSelected(index)}
              onClick={() => run(command)}
            >
              <span className="palette-label">{command.label}</span>
              {command.detail && <span className="palette-detail">{command.detail}</span>}
              {command.shortcut && <span className="kbd">{command.shortcut}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
