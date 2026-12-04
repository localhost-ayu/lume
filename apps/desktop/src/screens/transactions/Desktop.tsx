import { normalizeText } from '@lume/core';
import type { Transaction } from '@lume/db';
import {
  columnTemplate,
  fieldIdOf,
  Money,
  useAccountLookup,
  useCategoryLookup,
  useCustomFields,
  useCustomFieldValues,
  useSettings,
  useStore,
  useTags,
  useTagsByTransaction,
  useTransactions,
  VirtualList,
  type BaseColumn,
  type TransactionColumn,
} from '@lume/ui';
import { ArrowLeftRight, Hash, Plus, SlidersHorizontal, Upload } from 'lucide-react';
import { useMemo, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { customValueToInput, formatDate, shortcutLabel } from '../../format';
import { useToast } from '../../shell/useToast';
import { TransactionEditor } from './TransactionEditor';
import { CategoryLabel } from '../CategoryLabel';

const rowHeights = { dense: 32, comfortable: 44 } as const;

export function TransactionsDesktop({
  initialEditingId = null,
  initialQuery = '',
  onOpenTags,
  onOpenTransfers,
  onOpenDetail,
  onOpenSearch,
  onQuickAdd,
  onImport,
}: {
  initialEditingId?: string | null;
  initialQuery?: string;
  onOpenTags: () => void;
  onOpenTransfers: () => void;
  onOpenDetail: (id: string) => void;
  onOpenSearch: () => void;
  onQuickAdd: () => void;
  onImport: () => void;
}) {
  const { t, settings } = useSettings();
  const store = useStore();
  const toast = useToast();
  const { data: transactions = [], loading, error } = useTransactions();
  const { byId: categories } = useCategoryLookup();
  const accounts = useAccountLookup();
  const { data: tags = [] } = useTags();
  const { data: tagsByTransaction = new Map<string, string[]>() } = useTagsByTransaction();
  const tagNames = useMemo(() => new Map(tags.map((tag) => [tag.id, tag.name])), [tags]);
  const { data: fields = [] } = useCustomFields();
  const { data: fieldValues = new Map<string, Record<string, string>>() } = useCustomFieldValues();
  const fieldsById = useMemo(() => new Map(fields.map((field) => [field.id, field])), [fields]);
  const [query, setQuery] = useState(initialQuery);
  const [selectedId, setSelectedId] = useState<string | null>(initialEditingId);
  const [editingId, setEditingId] = useState<string | null>(initialEditingId);

  const filtered = useMemo(() => {
    const needle = normalizeText(query);
    if (!needle) {
      return transactions;
    }
    return transactions.filter(
      (transaction) =>
        normalizeText(transaction.description).includes(needle) ||
        (tagsByTransaction.get(transaction.id) ?? []).some((tagId) =>
          normalizeText(tagNames.get(tagId) ?? '').includes(needle),
        ),
    );
  }, [transactions, query, tagsByTransaction, tagNames]);

  const selectedIndex = filtered.findIndex((transaction) => transaction.id === selectedId);
  const editing = transactions.find((transaction) => transaction.id === editingId) ?? null;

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

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (filtered.length === 0) {
      return;
    }
    const move = (index: number) => {
      event.preventDefault();
      setSelectedId(filtered[Math.max(0, Math.min(filtered.length - 1, index))]?.id ?? null);
    };
    const current = filtered[selectedIndex];
    if (event.key === 'ArrowDown') {
      move(selectedIndex + 1);
    } else if (event.key === 'ArrowUp') {
      move(selectedIndex <= 0 ? 0 : selectedIndex - 1);
    } else if (event.key === 'Enter' && event.shiftKey && current) {
      event.preventDefault();
      onOpenDetail(current.id);
    } else if (event.key === 'Enter' && current) {
      event.preventDefault();
      setEditingId(current.id);
    } else if (event.key === 'Delete' && current) {
      event.preventDefault();
      void remove(current);
    }
  }

  const columns = settings.transactionColumns.filter((column) => {
    const fieldId = fieldIdOf(column);
    return fieldId === null || fieldsById.has(fieldId);
  });

  function columnLabel(column: TransactionColumn): string {
    const fieldId = fieldIdOf(column);
    return fieldId === null
      ? t(`transactions.${column as BaseColumn}`)
      : (fieldsById.get(fieldId)?.name ?? '');
  }

  function fieldCell(transaction: Transaction, column: TransactionColumn, fieldId: string) {
    const field = fieldsById.get(fieldId);
    const stored = fieldValues.get(transaction.id)?.[fieldId] ?? '';
    const shown =
      !stored || !field
        ? ''
        : field.type === 'date'
          ? formatDate(stored, settings.locale)
          : customValueToInput(field.type, stored, settings.locale);
    return (
      <span key={column} className="muted" role="gridcell">
        {shown}
      </span>
    );
  }
  const header = (
    <div className="tx-row tx-head" role="row">
      {columns.map((column) => (
        <span
          key={column}
          role="columnheader"
          className={column === 'amount' ? 'tx-amount' : undefined}
        >
          {columnLabel(column)}
        </span>
      ))}
    </div>
  );

  function cell(transaction: Transaction, column: TransactionColumn) {
    const fieldId = fieldIdOf(column);
    if (fieldId !== null) {
      return fieldCell(transaction, column, fieldId);
    }
    switch (column) {
      case 'date':
        return (
          <span key={column} className="tx-date" role="gridcell">
            {formatDate(transaction.occurredOn, settings.locale)}
          </span>
        );
      case 'description':
        return (
          <span key={column} className="tx-description" role="gridcell">
            {transaction.description || t('transactions.noDescription')}
          </span>
        );
      case 'category':
        return (
          <span key={column} className="tx-category" role="gridcell">
            <CategoryLabel transaction={transaction} categories={categories} />
          </span>
        );
      case 'account':
        return (
          <span key={column} className="muted" role="gridcell">
            {accounts.get(transaction.accountId)?.name}
          </span>
        );
      case 'tags':
        return (
          <span key={column} className="tx-tags" role="gridcell">
            {(tagsByTransaction.get(transaction.id) ?? []).map((tagId) => (
              <span key={tagId} className="tag">
                {tagNames.get(tagId)}
              </span>
            ))}
          </span>
        );
      case 'notes':
        return (
          <span key={column} className="muted" role="gridcell">
            {transaction.notes}
          </span>
        );
      case 'amount':
        return (
          <span key={column} role="gridcell" className="tx-amount">
            <Money cents={transaction.amountCents} signed />
          </span>
        );
    }
  }

  return (
    <div className="page page-fill">
      <header className="page-header">
        <h1 className="page-title">{t('transactions.title')}</h1>
        <span className="muted">{t('transactions.count', { count: filtered.length })}</span>
        <input
          className="input search push"
          type="search"
          aria-label={t('transactions.search')}
          placeholder={t('transactions.search')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <button className="button" type="button" onClick={onOpenSearch}>
          <SlidersHorizontal size={16} aria-hidden="true" />
          {t('search.crumb')}
        </button>
        <button className="button" type="button" onClick={onOpenTags}>
          <Hash size={16} aria-hidden="true" />
          {t('tags.title')}
        </button>
        <button className="button" type="button" onClick={onOpenTransfers}>
          <ArrowLeftRight size={16} aria-hidden="true" />
          {t('transfers.title')}
        </button>
        <button className="button" type="button" onClick={onImport}>
          <Upload size={16} aria-hidden="true" />
          {t('import.button')}
        </button>
        <button className="button" data-variant="primary" type="button" onClick={onQuickAdd}>
          <Plus size={16} aria-hidden="true" />
          {t('command.quickAdd')}
        </button>
      </header>

      {error ? <p className="error-text">{t('app.loadError')}</p> : null}

      <div className="transactions-layout" data-editing={Boolean(editing)}>
        {!loading && transactions.length === 0 ? (
          <div className="panel empty">
            <h2>{t('transactions.empty.title')}</h2>
            <p className="muted">
              {t('transactions.empty.body', {
                shortcut: shortcutLabel(settings.shortcuts.quickAdd),
              })}
            </p>
          </div>
        ) : (
          <div
            className="tx-table tx-list panel"
            style={{ '--tx-columns': columnTemplate(columns) } as CSSProperties}
            role="grid"
            aria-label={t('transactions.title')}
            aria-busy={loading}
            tabIndex={0}
            onKeyDown={onKeyDown}
          >
            {header}
            {filtered.length === 0 && query ? (
              <p className="empty muted">{t('transactions.noResults', { query })}</p>
            ) : (
              <VirtualList
                className="tx-scroll"
                label={t('transactions.title')}
                items={filtered}
                rowHeight={rowHeights[settings.theme.density]}
                getKey={(transaction) => transaction.id}
                scrollToIndex={selectedIndex}
                renderRow={(transaction) => {
                  return (
                    <div
                      className="tx-row"
                      role="row"
                      data-excluded={transaction.excluded || undefined}
                      title={transaction.excluded ? t('transactions.excluded') : undefined}
                      aria-selected={transaction.id === selectedId}
                      onClick={() => setSelectedId(transaction.id)}
                      onDoubleClick={() => setEditingId(transaction.id)}
                    >
                      {columns.map((column) => cell(transaction, column))}
                    </div>
                  );
                }}
              />
            )}
          </div>
        )}
        {editing && (
          <TransactionEditor
            key={editing.id}
            transaction={editing}
            onClose={() => setEditingId(null)}
            onOpenDetail={() => onOpenDetail(editing.id)}
            onDelete={() => void remove(editing)}
          />
        )}
      </div>
    </div>
  );
}
