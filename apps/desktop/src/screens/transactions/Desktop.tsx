import { normalizeText } from '@lume/core';
import type { Transaction } from '@lume/db';
import {
  Money,
  useAccountLookup,
  useCategoryLookup,
  useSettings,
  useStore,
  useTransactions,
  VirtualList,
} from '@lume/ui';
import { Plus, Upload } from 'lucide-react';
import { useMemo, useState, type KeyboardEvent } from 'react';
import { formatDate } from '../../format';
import { useToast } from '../../shell/useToast';
import { TransactionEditor } from './TransactionEditor';

const rowHeights = { dense: 32, comfortable: 44 } as const;

export function TransactionsDesktop({
  onQuickAdd,
  onImport,
}: {
  onQuickAdd: () => void;
  onImport: () => void;
}) {
  const { t, settings } = useSettings();
  const store = useStore();
  const toast = useToast();
  const { data: transactions = [], loading, error } = useTransactions();
  const { byId: categories } = useCategoryLookup();
  const accounts = useAccountLookup();
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const needle = normalizeText(query);
    if (!needle) {
      return transactions;
    }
    return transactions.filter((transaction) =>
      normalizeText(transaction.description).includes(needle),
    );
  }, [transactions, query]);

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
    } else if (event.key === 'Enter' && current) {
      event.preventDefault();
      setEditingId(current.id);
    } else if (event.key === 'Delete' && current) {
      event.preventDefault();
      void remove(current);
    }
  }

  const header = (
    <div className="tx-row tx-head" role="row">
      <span role="columnheader">{t('transactions.date')}</span>
      <span role="columnheader">{t('transactions.description')}</span>
      <span role="columnheader">{t('transactions.category')}</span>
      <span role="columnheader">{t('transactions.account')}</span>
      <span role="columnheader" className="tx-amount">
        {t('transactions.amount')}
      </span>
    </div>
  );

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
            <p className="muted">{t('transactions.empty.body')}</p>
          </div>
        ) : (
          <div
            className="tx-table panel"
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
                  const category = transaction.categoryId
                    ? categories.get(transaction.categoryId)
                    : null;
                  return (
                    <div
                      className="tx-row"
                      role="row"
                      aria-selected={transaction.id === selectedId}
                      onClick={() => setSelectedId(transaction.id)}
                      onDoubleClick={() => setEditingId(transaction.id)}
                    >
                      <span className="tx-date" role="gridcell">
                        {formatDate(transaction.occurredOn, settings.locale)}
                      </span>
                      <span className="tx-description" role="gridcell">
                        {transaction.description || t('transactions.noDescription')}
                      </span>
                      <span className="tx-category" role="gridcell">
                        {category && (
                          <span className="category-dot" style={{ background: category.color }} />
                        )}
                        {transaction.isTransfer
                          ? t('transfer.label')
                          : (category?.name ?? t('category.none'))}
                      </span>
                      <span className="muted" role="gridcell">
                        {accounts.get(transaction.accountId)?.name}
                      </span>
                      <span role="gridcell" className="tx-amount">
                        <Money cents={transaction.amountCents} signed />
                      </span>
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
            onDelete={() => void remove(editing)}
          />
        )}
      </div>
    </div>
  );
}
