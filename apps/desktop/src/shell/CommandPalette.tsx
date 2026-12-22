import { formatMoney, normalizeText, reviewMinutes, toIsoDate } from '@lume/core';
import {
  densities,
  previousFinancialMonth,
  resolvePreset,
  selectPreset,
  themePresets,
  useCategoryLookup,
  useDataExport,
  useInboxCount,
  useMonthSummary,
  useQuestions,
  useQuickAdd,
  useRules,
  useSavedSearches,
  useSettings,
  useSystemDark,
  useSystemReducedMotion,
  useTransactions,
  withGlow,
  type ThemePreset,
  useMonthStart,
} from '@lume/ui';
import {
  Archive,
  ArrowLeftRight,
  CalendarCheck,
  ChartPie,
  Target,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Download,
  FileUp,
  House,
  Inbox,
  List,
  Plus,
  RefreshCw,
  Repeat,
  Rows3,
  Search,
  Settings,
  Sparkles,
  Tag,
  User,
  Users,
  Wallet,
  Wand2,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatDate, formatMonthName, shortcutLabel } from '../format';
import { useSaveExport } from '../data/useSaveExport';
import { applyTheme } from '../theme/applyTheme';
import { Overlay } from './Overlay';
import type { MonthNavigation, Screen } from './screen';
import { useToast } from './useToast';

type Group = 'add' | 'questions' | 'actions' | 'places' | 'theme' | 'transactions';

const groupOrder: Group[] = ['add', 'actions', 'questions', 'places', 'theme', 'transactions'];

type Preview = {
  kicker: string;
  big: string;
  size: 'count' | 'money' | 'word';
  text?: string;
  swatch?: string;
  enter: string;
};

type Command = {
  id: string;
  group: Group;
  label: string;
  keys?: string;
  icon?: LucideIcon;
  tint?: string | undefined;
  shortcut?: string | undefined;
  preview: Preview;
  theme?: ThemePreset;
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
  onSwitchProfile: () => void;
  month: MonthNavigation;
};

function themeSwatch(preset: ThemePreset): string {
  const { accent, background } = preset.colors;
  return `radial-gradient(circle at 75% 25%, ${accent}, ${preset.accent2 ?? accent} 40%, transparent 62%), ${background}`;
}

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
  onSwitchProfile,
  month,
}: PaletteProps) {
  const { t, settings, update } = useSettings();
  const monthStart = useMonthStart();
  const locale = settings.locale;
  const theme = settings.theme;
  const systemDark = useSystemDark();
  const systemReduced = useSystemReducedMotion();
  const toast = useToast();
  const { exportBackup } = useDataExport();
  const saveExport = useSaveExport();
  const quickAdd = useQuickAdd();
  const answer = useQuestions();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const { data: transactions = [] } = useTransactions();
  const { saved: savedSearches } = useSavedSearches();
  const { byId: categoryById } = useCategoryLookup();
  const { data: rules = [] } = useRules();
  const inboxCount = useInboxCount();
  const today = toIsoDate(new Date());
  const closeRange = useMemo(() => previousFinancialMonth(today, monthStart), [today, monthStart]);
  const { summary: closeSummary } = useMonthSummary(closeRange);
  const { summary: currentSummary } = useMonthSummary(month.range);
  const currentPresetId = resolvePreset(theme, systemDark).id;

  const commands = useMemo<Command[]>(() => {
    const closeMonth = formatMonthName(closeRange.start, locale);
    const currentMonth = formatMonthName(month.range.start, locale);
    const action = (
      id: string,
      icon: LucideIcon,
      label: string,
      run: () => void,
      preview: Partial<Preview> = {},
      shortcut?: string,
    ): Command => ({
      id,
      group: 'actions',
      icon,
      label,
      shortcut,
      run,
      preview: {
        kicker: t('palette.kicker.action'),
        big: label,
        size: 'word',
        enter: t('palette.enter.run'),
        ...preview,
      },
    });
    const place = (
      screen: Screen,
      icon: LucideIcon,
      label: string,
      keys: string,
      preview: Partial<Preview> = {},
    ): Command => ({
      id: `place-${screen}`,
      group: 'places',
      icon,
      label,
      keys,
      run: () => onNavigate(screen),
      preview: {
        kicker: t('palette.kicker.place'),
        big: label,
        size: 'word',
        enter: t('palette.enter.open'),
        ...preview,
      },
    });
    const presets = [...themePresets, ...theme.customThemes];

    return [
      action(
        'quick-add',
        Plus,
        t('command.quickAdd'),
        onQuickAdd,
        {
          big: t('palette.preview.quickAdd.big'),
          text: t('palette.preview.quickAdd.text'),
          enter: t('palette.enter.quickAdd'),
        },
        shortcutLabel(settings.shortcuts.quickAdd),
      ),
      action(
        'import',
        FileUp,
        t('command.import'),
        onImport,
        {
          big: t('palette.preview.import.big'),
          text: t('palette.preview.import.text'),
          enter: t('palette.enter.import'),
        },
        shortcutLabel(settings.shortcuts.import),
      ),
      action(
        'close-month',
        CalendarCheck,
        t('palette.closeMonth', { month: closeMonth }),
        onCloseMonth,
        {
          kicker: t('palette.kicker.ritual'),
          big: closeMonth,
          text: t(
            closeSummary.netCents >= 0
              ? 'palette.preview.close.left'
              : 'palette.preview.close.over',
            { amount: formatMoney(Math.abs(closeSummary.netCents), { locale }) },
          ),
          enter: t('palette.enter.close'),
        },
      ),
      action('search', Search, t('command.goSearch'), () => onSearch('')),
      ...savedSearches.map((view) =>
        action(`search-${view.query}`, Search, t('command.savedSearch', { name: view.name }), () =>
          onSearch(view.query),
        ),
      ),
      action(
        'previous-month',
        ChevronLeft,
        t('command.previousMonth'),
        () => {
          onNavigate('home');
          month.previous();
        },
        {},
        '[',
      ),
      action(
        'next-month',
        ChevronRight,
        t('command.nextMonth'),
        () => {
          onNavigate('home');
          month.next();
        },
        {},
        ']',
      ),
      action(
        'switch-profile',
        Users,
        t('command.switchProfile'),
        onSwitchProfile,
        { text: t('palette.preview.switchProfile.text') },
        shortcutLabel(settings.shortcuts.switchProfile),
      ),
      action('export', Download, t('command.exportAll'), () => void saveExport(exportBackup)),
      action(
        'glow',
        Sparkles,
        t('command.toggleGlow'),
        () => void update('theme', withGlow(theme, !theme.glow)),
      ),
      action(
        'density',
        Rows3,
        t('command.toggleDensity'),
        () =>
          void update('theme', {
            ...theme,
            density:
              densities[(densities.indexOf(theme.density) + 1) % densities.length] ?? 'dense',
          }),
      ),
      place('inbox', Inbox, t('nav.inbox'), t('command.goInbox'), {
        big: String(inboxCount),
        size: 'count',
        text:
          inboxCount === 0
            ? t('palette.preview.inbox.zero')
            : t('palette.preview.inbox.text', { minutes: reviewMinutes(inboxCount) }),
      }),
      place('home', House, t('nav.home'), t('command.goHome')),
      place('transactions', List, t('nav.transactions'), t('command.goTransactions'), {
        big: String(currentSummary.transactionCount),
        size: 'count',
        text: t('palette.preview.transactions.text', { month: currentMonth }),
      }),
      place('rules', Wand2, t('palette.place.rules'), t('command.goRules'), {
        big: String(rules.length),
        size: 'count',
        text: t('palette.preview.rules.text'),
      }),
      place('recurrences', Repeat, t('nav.recurrences'), t('command.goRecurrences')),
      place('plan', Target, t('nav.plan'), t('command.goPlan')),
      place('reports', ChartPie, t('nav.reports'), t('command.goReports')),
      place('accounts', Wallet, t('palette.place.accounts'), t('command.goAccounts')),
      place('tags', Tag, t('palette.place.tags'), t('command.goTags')),
      place('transfers', ArrowLeftRight, t('palette.place.transfers'), t('command.goTransfers')),
      place('backup', Archive, t('palette.place.backup'), t('command.goBackup')),
      place('sync', RefreshCw, t('palette.place.sync'), t('command.goSync')),
      place('profile', User, t('palette.place.profile'), t('command.goProfile')),
      place('settings', Settings, t('nav.settings'), t('command.goSettings')),
      ...presets.map((preset): Command => ({
        id: `theme-${preset.id}`,
        group: 'theme',
        label:
          preset.id === currentPresetId
            ? t('palette.themeCurrent', { name: preset.name })
            : t('palette.theme', { name: preset.name }),
        keys: `${t('palette.themeKeys')} ${t('command.theme', { name: preset.name })}`,
        tint: themeSwatch(preset),
        theme: preset,
        run: () => void update('theme', selectPreset(theme, preset)),
        preview: {
          kicker: t('palette.kicker.theme'),
          big: preset.name,
          size: 'word',
          text: t('palette.preview.theme.text'),
          swatch: themeSwatch(preset),
          enter: t('palette.enter.theme'),
        },
      })),
    ];
  }, [
    t,
    locale,
    theme,
    currentPresetId,
    settings.shortcuts,
    update,
    onNavigate,
    onSearch,
    savedSearches,
    onQuickAdd,
    onImport,
    onCloseMonth,
    onSwitchProfile,
    month,
    saveExport,
    exportBackup,
    closeRange,
    closeSummary.netCents,
    currentSummary.transactionCount,
    inboxCount,
    rules.length,
  ]);

  const topCategoryId = currentSummary.expensesByCategory.find(
    (total) => total.categoryId,
  )?.categoryId;
  const topCategory = topCategoryId ? categoryById.get(topCategoryId)?.name : undefined;
  const questionCommand = useCallback(
    (question: string): Command[] => {
      const found = answer(question);
      const text = t(found?.count === 1 ? 'palette.preview.answerOne' : 'palette.preview.answer', {
        count: found?.count ?? 0,
      });
      return found
        ? [
            {
              id: `question-${question}`,
              group: 'questions',
              icon: CircleHelp,
              label: question,
              run: () => onSearch(found.query),
              preview: {
                kicker: t(found.direction === 'in' ? 'home.in' : 'home.out'),
                big: formatMoney(found.cents, { locale }),
                size: 'money',
                text: found.month
                  ? t('palette.preview.answerMonth', {
                      start: formatDate(found.month.start, locale),
                      end: formatDate(found.month.end, locale),
                      text,
                    })
                  : text,
                enter: t('palette.enter.answer'),
              },
            },
          ]
        : [];
    },
    [answer, locale, onSearch, t],
  );
  const examples = useMemo(
    () =>
      [
        t('palette.question.month'),
        ...(topCategory ? [t('palette.question.category', { category: topCategory })] : []),
        t('palette.question.income'),
      ].flatMap(questionCommand),
    [questionCommand, t, topCategory],
  );

  const firstWord = quickAdd.tokens.find((token) => token.kind !== 'space');
  const addPreview = quickAdd.preview;

  const filtered = useMemo((): Command[] => {
    if (addPreview.state === 'ready' && firstWord?.kind === 'amount') {
      const income = addPreview.kind === 'income';
      const amount = formatMoney(Math.abs(addPreview.amountCents), { locale });
      const description = addPreview.description || t('transactions.noDescription');
      const category = addPreview.category;
      return [
        {
          id: 'add-typed',
          group: 'add',
          icon: Plus,
          label: t(income ? 'palette.add.income' : 'palette.add.expense', { amount, description }),
          run: () =>
            void quickAdd.submit().then((item) => {
              if (item) {
                toast({
                  message: t('quickAdd.added', { description: item.description || amount }),
                  action: { label: t('toast.undo'), run: () => quickAdd.undo(item.id) },
                });
              }
            }),
          preview: {
            kicker: t('palette.kicker.add'),
            big: amount,
            size: 'money',
            text: category
              ? t('palette.preview.add.category', { description, category: category.name })
              : t('palette.preview.add.none', { description }),
            enter: t(income ? 'palette.enter.saveIncome' : 'palette.enter.saveExpense'),
          },
        },
      ];
    }
    const terms = normalizeText(query).split(' ').filter(Boolean);
    if (terms.length === 0) {
      return [...commands, ...examples];
    }
    const answered = questionCommand(query.trim());
    if (answered.length > 0) {
      return answered;
    }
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
            .map((transaction): Command => {
              const amount =
                (transaction.amountCents > 0 ? '+' : '') +
                formatMoney(transaction.amountCents, { locale });
              const category = transaction.categoryId
                ? categoryById.get(transaction.categoryId)
                : undefined;
              return {
                id: `transaction-${transaction.id}`,
                group: 'transactions',
                label: `${transaction.description} · ${amount}`,
                tint: category?.color,
                run: () => onOpenTransaction(transaction.id),
                preview: {
                  kicker: t('palette.kicker.transaction'),
                  big: amount,
                  size: 'money',
                  text: [
                    formatDate(transaction.occurredOn, locale),
                    category?.name ?? t('category.none'),
                  ].join(' · '),
                  enter: t('palette.enter.transaction'),
                },
              };
            });
    return [
      ...commands.filter((command) => matches(`${command.label} ${command.keys ?? ''}`)),
      ...found,
      ...(/^(quanto|how much)\b/.test(terms.join(' '))
        ? [
            {
              id: 'search-typed',
              group: 'questions' as const,
              icon: Search,
              label: t('palette.searchTyped', { query: query.trim() }),
              run: () => onSearch(query.trim()),
              preview: {
                kicker: t('palette.kicker.action'),
                big: t('command.goSearch'),
                size: 'word' as const,
                text: t('palette.preview.notUnderstood'),
                enter: t('palette.enter.answer'),
              },
            },
          ]
        : []),
    ];
  }, [
    addPreview,
    firstWord,
    commands,
    examples,
    questionCommand,
    onSearch,
    query,
    transactions,
    locale,
    categoryById,
    onOpenTransaction,
    quickAdd,
    toast,
    t,
  ]);

  const ordered = useMemo(
    () => groupOrder.flatMap((group) => filtered.filter((command) => command.group === group)),
    [filtered],
  );
  const active = Math.min(selected, Math.max(ordered.length - 1, 0));
  const current = ordered[active];
  const previewTheme = current?.theme;

  useEffect(() => {
    if (!previewTheme) {
      return;
    }
    applyTheme(selectPreset(theme, previewTheme), systemDark, systemReduced);
    return () => applyTheme(theme, systemDark, systemReduced);
  }, [previewTheme, theme, systemDark, systemReduced]);

  function changeQuery(next: string) {
    setQuery(next);
    quickAdd.setText(next);
    setSelected(0);
  }

  function run(command: Command | undefined) {
    if (!command) {
      return;
    }
    onClose();
    command.run();
  }

  return (
    <div className="palette">
      <label className="palette-search">
        <Search size={20} aria-hidden="true" />
        <span className="visually-hidden">{t('palette.label')}</span>
        <input
          className="palette-input"
          autoFocus
          autoComplete="off"
          spellCheck={false}
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={current ? `palette-${current.id}` : undefined}
          placeholder={t('palette.placeholder')}
          value={query}
          onChange={(event) => changeQuery(event.target.value)}
          onKeyDown={(event) => {
            const count = Math.max(ordered.length, 1);
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setSelected((active + 1) % count);
            } else if (event.key === 'ArrowUp') {
              event.preventDefault();
              setSelected((active - 1 + count) % count);
            } else if (event.key === 'Enter') {
              event.preventDefault();
              run(current);
            } else if (event.key === 'Tab' && current && current.group !== 'add') {
              event.preventDefault();
              changeQuery(current.label);
            }
          }}
        />
        <span className="kbd">Esc</span>
      </label>

      <div className="palette-main">
        <div
          className="palette-results"
          id="palette-list"
          role="listbox"
          aria-label={t('palette.results')}
        >
          {ordered.length === 0 ? (
            <p className="palette-empty muted">{t('palette.empty', { query })}</p>
          ) : (
            groupOrder.map((group) => {
              const items = ordered.filter((command) => command.group === group);
              if (items.length === 0) {
                return null;
              }
              return (
                <div key={group} role="group" aria-labelledby={`palette-group-${group}`}>
                  <p className="palette-group" id={`palette-group-${group}`}>
                    {t(`palette.group.${group}`)}
                  </p>
                  {items.map((command) => {
                    const index = ordered.indexOf(command);
                    const Icon = command.icon;
                    return (
                      <div
                        key={command.id}
                        id={`palette-${command.id}`}
                        role="option"
                        className="palette-item"
                        data-group={command.group}
                        aria-selected={index === active}
                        onMouseMove={() => index !== active && setSelected(index)}
                        onClick={() => run(command)}
                      >
                        <span
                          className="palette-icon"
                          aria-hidden="true"
                          style={command.tint ? { background: command.tint } : undefined}
                        >
                          {Icon && <Icon size={15} strokeWidth={2.2} />}
                        </span>
                        <span className="palette-label">{command.label}</span>
                        {command.shortcut && <span className="kbd">{command.shortcut}</span>}
                      </div>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>

        <aside className="palette-preview" aria-label={t('palette.preview')} aria-live="polite">
          {current && (
            <>
              <span className="palette-kicker">{current.preview.kicker}</span>
              <span className="palette-big" data-size={current.preview.size}>
                {current.preview.big}
              </span>
              {current.preview.text && <p className="palette-text">{current.preview.text}</p>}
              {current.preview.swatch && (
                <span
                  className="palette-swatch"
                  aria-hidden="true"
                  style={{ background: current.preview.swatch }}
                />
              )}
              <span className="palette-enter muted">
                <span className="kbd">Enter</span> {current.preview.enter}
              </span>
            </>
          )}
        </aside>
      </div>

      <div className="palette-keys muted">
        <span>
          <span className="kbd">↑ ↓</span> {t('palette.keys.move')}
        </span>
        <span>
          <span className="kbd">Enter</span> {t('palette.keys.run')}
        </span>
        <span>
          <span className="kbd">Tab</span> {t('palette.keys.complete')}
        </span>
        <span className="push">{t('palette.keys.themes')}</span>
      </div>
    </div>
  );
}
