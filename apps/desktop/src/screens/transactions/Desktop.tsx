import { shiftFinancialMonth, toIsoDate, type IsoDate } from '@lume/core';
import type { Transaction } from '@lume/db';
import {
  accountLabel,
  densities,
  fieldIdOf,
  Money,
  useAccountLookup,
  useCategoryLookup,
  useCustomFields,
  useCustomFieldValues,
  useSettings,
  useStore,
  useTransactionList,
  VirtualList,
  type TransactionListRow,
  useDelayedFlag,
  useMonthStart,
} from '@lume/ui';
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Hash,
  Landmark,
  Plus,
  Search,
  SlidersHorizontal,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { customValueToInput, formatDate, formatMonthHeading, shortcutLabel } from '../../format';
import { ListSkeleton } from '../../shell/ListSkeleton';
import { useToast } from '../../shell/useToast';
import { ColumnsSection } from '../settings/ColumnsSection';
import { FirstUse } from './FirstUse';
import { TransactionEditor } from './TransactionEditor';
import { TransactionPanel } from './TransactionPanel';

const dayHeight = 56;
const groupGap = 14;
const rowHeights = { dense: 52, comfortable: 62, spacious: 72 } as const;

type Props = {
  initialEditingId?: string | null;
  initialQuery?: string;
  onOpenTags: () => void;
  onOpenTransfers: () => void;
  onOpenDetail: (id: string) => void;
  onOpenSearch: () => void;
  onQuickAdd: () => void;
  onImport: () => void;
};

type Row = TransactionListRow & { first?: boolean; last?: boolean };

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  );
}

function weekday(isoDate: IsoDate, locale: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(
    new Date(`${isoDate}T00:00:00Z`),
  );
}

export function TransactionsDesktop({
  initialEditingId = null,
  initialQuery = '',
  onOpenTags,
  onOpenTransfers,
  onOpenDetail,
  onOpenSearch,
  onQuickAdd,
  onImport,
}: Props) {
  const { t, settings, update } = useSettings();
  const monthStart = useMonthStart();
  const store = useStore();
  const toast = useToast();
  const locale = settings.locale;
  const today = toIsoDate(new Date());
  const [anchor, setAnchor] = useState<IsoDate | null>(null);
  const [query, setQuery] = useState(initialQuery);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(initialEditingId);
  const [editingId, setEditingId] = useState<string | null>(initialEditingId);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const [initialDate, setInitialDate] = useState<IsoDate | null>(null);
  const [bank, setBank] = useState<string | null>(null);
  const list = useTransactionList(anchor ?? initialDate, query, categoryId, bank, today);
  const slow = useDelayedFlag(list.loading);
  const opened =
    initialEditingId && !initialDate
      ? list.all.find((transaction) => transaction.id === initialEditingId)
      : undefined;
  if (opened) {
    setInitialDate(opened.occurredOn);
  }
  const { byId: categories } = useCategoryLookup();
  const accounts = useAccountLookup();
  const tagNames = useMemo(() => new Map(list.tags.map((tag) => [tag.id, tag.name])), [list.tags]);
  const { data: fields = [] } = useCustomFields();
  const { data: fieldValues = new Map<string, Record<string, string>>() } = useCustomFieldValues();
  const columns = settings.transactionColumns;
  const shows = (column: string) => columns.includes(column as (typeof columns)[number]);
  const searching = query.trim().length > 0;

  const rows: Row[] = useMemo(
    () =>
      list.rows.map((row, index) =>
        row.kind === 'transaction'
          ? {
              ...row,
              first: list.rows[index - 1]?.kind === 'day',
              last: list.rows[index + 1]?.kind !== 'transaction',
            }
          : row,
      ),
    [list.rows],
  );
  const transactionRows = list.filtered;
  const selected =
    transactionRows.find((transaction) => transaction.id === selectedId) ??
    transactionRows[0] ??
    null;
  const selectedIndex = rows.findIndex(
    (row) => row.kind === 'transaction' && row.transaction.id === selected?.id,
  );
  const editing = list.all.find((transaction) => transaction.id === editingId) ?? null;
  const rowHeight = rowHeights[settings.theme.density];
  const heightOf = useCallback(
    (row: Row) => (row.kind === 'day' ? dayHeight : rowHeight + (row.last ? groupGap : 0)),
    [rowHeight],
  );

  const shiftMonth = useCallback(
    (months: number) => {
      setAnchor(shiftFinancialMonth(list.range, months, monthStart).start);
      setCategoryId(null);
    },
    [list.range, monthStart],
  );

  useEffect(() => {
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (isTyping(event.target) || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      if (event.key === '/') {
        event.preventDefault();
        searchRef.current?.focus();
      } else if (event.key === '[') {
        shiftMonth(-1);
      } else if (event.key === ']') {
        shiftMonth(1);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shiftMonth]);

  async function remove(transaction: Transaction) {
    await store.transactions.remove(transaction.id);
    if (editingId === transaction.id) {
      setEditingId(null);
    }
    toast({
      message: t('toast.deleted'),
      action: {
        label: t('toast.undo'),
        run: async () => {
          await store.transactions.restore(transaction.id);
          toast({ message: t('toast.restored') });
        },
      },
    });
  }

  function onListKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (transactionRows.length === 0) {
      return;
    }
    const position = selected ? transactionRows.indexOf(selected) : -1;
    const move = (index: number) => {
      event.preventDefault();
      const next = transactionRows[Math.max(0, Math.min(transactionRows.length - 1, index))];
      setSelectedId(next?.id ?? null);
    };
    if (event.key === 'ArrowDown') {
      move(position + 1);
    } else if (event.key === 'ArrowUp') {
      move(position <= 0 ? 0 : position - 1);
    } else if (event.key === 'Enter' && event.shiftKey && selected) {
      event.preventDefault();
      onOpenDetail(selected.id);
    } else if (event.key === 'Enter' && selected) {
      event.preventDefault();
      setEditingId(selected.id);
    } else if (event.key === 'Delete' && selected) {
      event.preventDefault();
      void remove(selected);
    }
  }

  function transferRoute(transaction: Transaction): string {
    const own = accounts.get(transaction.accountId);
    const other = accounts.get(transaction.otherAccountId ?? '');
    if (!own || !other) {
      return t('transfers.title');
    }
    const [from, to] = transaction.amountCents < 0 ? [own, other] : [other, own];
    return t('transactions.transferTo', { from: accountLabel(from), to: accountLabel(to) });
  }

  function subtitle(transaction: Transaction): string {
    const parts: string[] = [];
    if (shows('category')) {
      parts.push(
        transaction.isTransfer
          ? transferRoute(transaction)
          : transaction.splits.length > 0
            ? t('split.label', { count: transaction.splits.length })
            : ((transaction.categoryId && categories.get(transaction.categoryId)?.name) ??
              t('category.none')),
      );
    }
    if (shows('account') && !(transaction.otherAccountId && shows('category'))) {
      const account = accounts.get(transaction.accountId);
      parts.push(
        account?.institution && list.banks.length > 1
          ? `${account.institution} · ${account.name}`
          : (account?.name ?? ''),
      );
    }
    if (shows('notes') && transaction.notes) {
      parts.push(transaction.notes);
    }
    for (const column of columns) {
      const fieldId = fieldIdOf(column);
      const field = fieldId ? fields.find((item) => item.id === fieldId) : undefined;
      const stored = fieldId ? fieldValues.get(transaction.id)?.[fieldId] : undefined;
      if (field && stored) {
        parts.push(
          field.type === 'date'
            ? formatDate(stored, locale)
            : customValueToInput(field.type, stored, locale),
        );
      }
    }
    if (searching) {
      parts.push(formatDate(transaction.occurredOn, locale));
    }
    return parts.filter(Boolean).join(' · ');
  }

  function renderRow(row: Row) {
    if (row.kind === 'day') {
      const { group } = row;
      return (
        <div className="tx-day" role="row">
          <span className="tx-day-number" role="rowheader">
            {Number(group.date.slice(8, 10))}
          </span>
          <span className="tx-day-weekday">
            {searching ? formatDate(group.date, locale) : weekday(group.date, locale)}
          </span>
          <span className="tx-day-bar" aria-hidden="true">
            <span
              style={{
                width: `${list.maxDayOutCents ? (group.outCents / list.maxDayOutCents) * 100 : 0}%`,
              }}
            />
          </span>
          {group.outCents > 0 ? (
            <Money className="tx-day-total" cents={-group.outCents} />
          ) : (
            <span className="tx-day-total" />
          )}
        </div>
      );
    }
    const { transaction } = row;
    const category = transaction.categoryId ? categories.get(transaction.categoryId) : undefined;
    const tagIds = shows('tags') ? (list.tagsByTransaction.get(transaction.id) ?? []) : [];
    return (
      <div
        className="tx-item"
        role="row"
        data-first={row.first || undefined}
        data-last={row.last || undefined}
        data-excluded={transaction.excluded || undefined}
        aria-selected={transaction.id === selected?.id}
        title={transaction.excluded ? t('transactions.excluded') : undefined}
        onClick={() => setSelectedId(transaction.id)}
        onDoubleClick={() => setEditingId(transaction.id)}
      >
        <span
          className="tx-avatar"
          aria-hidden="true"
          style={{ background: category?.color ?? 'var(--color-surface-raised)' }}
        >
          {transaction.isTransfer ? (
            <ArrowLeftRight size={14} />
          ) : (
            (transaction.description.trim()[0] ?? '·').toLocaleUpperCase(locale)
          )}
        </span>
        <span className="tx-item-text" role="gridcell">
          <span className="tx-item-description">
            {transaction.description || t('transactions.noDescription')}
          </span>
          <span className="tx-item-meta">{subtitle(transaction)}</span>
        </span>
        {tagIds.slice(0, 2).map((tagId) => (
          <span key={tagId} className="tx-item-tag">
            {tagNames.get(tagId)}
          </span>
        ))}
        <span className="tx-item-amount" role="gridcell">
          <Money cents={transaction.amountCents} signed={transaction.amountCents > 0} />
        </span>
      </div>
    );
  }

  if (list.isEmpty) {
    return (
      <div className="page">
        <FirstUse
          quickAddShortcut={shortcutLabel(settings.shortcuts.quickAdd)}
          onImport={onImport}
          onQuickAdd={onQuickAdd}
        />
      </div>
    );
  }

  return (
    <div className="page page-fill tx-page">
      <header className="tx-header">
        <div>
          <p className="crumbs muted">{t('transactions.title')}</p>
          <div className="tx-month">
            <h1 className="screen-heading">
              {searching
                ? t('transactions.allMonths')
                : formatMonthHeading(list.range.start, today, locale)}
            </h1>
            {!searching && (
              <span className="tx-month-nav">
                <button
                  className="icon-button"
                  type="button"
                  aria-label={t('command.previousMonth')}
                  title="["
                  onClick={() => shiftMonth(-1)}
                >
                  <ChevronLeft size={18} aria-hidden="true" />
                </button>
                <button
                  className="icon-button"
                  type="button"
                  aria-label={t('command.nextMonth')}
                  title="]"
                  onClick={() => shiftMonth(1)}
                >
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
              </span>
            )}
          </div>
        </div>
        <p className="tx-stats">
          <span>
            <b className="num">{list.filtered.length}</b> {t('transactions.title').toLowerCase()}
          </span>
          <span>
            {t('transactions.stats.out')} <Money className="tx-stat" cents={list.totals.outCents} />
          </span>
          <span>
            {t('transactions.stats.in')}{' '}
            <Money className="tx-stat tx-stat-in" cents={list.totals.inCents} />
          </span>
        </p>
        <div className="tx-tools">
          <div className="segmented" role="radiogroup" aria-label={t('settings.density')}>
            {densities.map((density) => (
              <button
                key={density}
                type="button"
                role="radio"
                aria-checked={settings.theme.density === density}
                onClick={() => void update('theme', { ...settings.theme, density })}
              >
                {t(`settings.density.${density}`)}
              </button>
            ))}
          </div>
          <span className="tx-columns">
            <button
              className="button"
              type="button"
              aria-expanded={columnsOpen}
              onClick={() => setColumnsOpen(!columnsOpen)}
            >
              <SlidersHorizontal size={15} aria-hidden="true" />
              {t('transactions.columns')}
            </button>
            {columnsOpen && (
              <div className="tx-columns-popover">
                <ColumnsSection />
              </div>
            )}
          </span>
          <button
            className="icon-button"
            type="button"
            aria-label={t('tags.title')}
            title={t('tags.title')}
            onClick={onOpenTags}
          >
            <Hash size={17} aria-hidden="true" />
          </button>
          <button
            className="icon-button"
            type="button"
            aria-label={t('transfers.title')}
            title={t('transfers.title')}
            onClick={onOpenTransfers}
          >
            <ArrowLeftRight size={17} aria-hidden="true" />
          </button>
          <button
            className="icon-button"
            type="button"
            aria-label={t('import.button')}
            title={t('import.button')}
            onClick={onImport}
          >
            <Upload size={17} aria-hidden="true" />
          </button>
          <button className="button" data-variant="primary" type="button" onClick={onQuickAdd}>
            <Plus size={16} aria-hidden="true" />
            {t('command.quickAdd')}
          </button>
        </div>
      </header>

      <div className="tx-filters">
        <label className="tx-search">
          <Search size={18} aria-hidden="true" />
          <span className="visually-hidden">{t('transactions.searchLabel')}</span>
          <input
            ref={searchRef}
            type="search"
            value={query}
            placeholder={t('transactions.searchPlaceholder')}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setQuery('');
                listRef.current?.focus();
              }
            }}
          />
          <button className="link-button" type="button" onClick={onOpenSearch}>
            {t('transactions.fullSearch')}
          </button>
          <kbd className="kbd">/</kbd>
        </label>
        <div className="tx-chips">
          {list.banks.length > 1 && (
            <div className="tx-chip-group" role="group" aria-label={t('account.institution')}>
              {list.banks.map((name) => (
                <button
                  key={name}
                  className="tx-chip"
                  type="button"
                  aria-pressed={bank === name}
                  onClick={() => setBank(bank === name ? null : name)}
                >
                  <Landmark size={14} aria-hidden="true" />
                  {name}
                </button>
              ))}
            </div>
          )}
          {list.topCategoryIds.map((id) => {
            const category = categories.get(id);
            if (!category) {
              return null;
            }
            return (
              <button
                key={id}
                className="tx-chip"
                type="button"
                aria-pressed={categoryId === id}
                onClick={() => setCategoryId(categoryId === id ? null : id)}
              >
                <span className="category-dot" style={{ background: category.color }} />
                {category.name}
              </button>
            );
          })}
        </div>
      </div>

      {list.error ? <p className="error-text">{t('app.loadError')}</p> : null}

      <div className="tx-body">
        <div
          ref={listRef}
          className="tx-groups"
          role="grid"
          aria-label={t('transactions.title')}
          aria-busy={list.loading}
          tabIndex={0}
          onKeyDown={onListKeyDown}
        >
          {slow ? (
            <ListSkeleton />
          ) : rows.length === 0 && !list.loading ? (
            <div className="tx-nothing">
              {searching ? (
                <>
                  <p className="tx-nothing-title">{t('transactions.noResults.title', { query })}</p>
                  <p className="muted">{t('transactions.noResults.hint')}</p>
                </>
              ) : (
                <p className="muted">{t('transactions.emptyMonth')}</p>
              )}
            </div>
          ) : (
            <VirtualList
              className="tx-scroll"
              label={t('transactions.title')}
              items={rows}
              rowHeight={rowHeight}
              heightOf={heightOf}
              getKey={(row) => (row.kind === 'day' ? `day:${row.group.date}` : row.transaction.id)}
              scrollToIndex={selectedIndex}
              renderRow={renderRow}
            />
          )}
        </div>
        {editing ? (
          <TransactionEditor
            key={editing.id}
            transaction={editing}
            onClose={() => setEditingId(null)}
            onOpenDetail={() => onOpenDetail(editing.id)}
            onDelete={() => void remove(editing)}
          />
        ) : selected ? (
          <TransactionPanel
            key={selected.id}
            id={selected.id}
            onEdit={() => setEditingId(selected.id)}
            onOpenDetail={() => onOpenDetail(selected.id)}
          />
        ) : (
          <aside className="tx-panel tx-panel-empty">
            <p className="muted">{t('transactions.selectHint')}</p>
          </aside>
        )}
      </div>
    </div>
  );
}
