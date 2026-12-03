import { isValidIsoDate, parseMoney } from '@lume/core';
import type { Transaction } from '@lume/db';
import { useAccounts, useCategoryLookup, useLiveQuery, useSettings, useStore } from '@lume/ui';
import { X } from 'lucide-react';
import { useState } from 'react';
import { centsToInput } from '../../format';
import { useToast } from '../../shell/useToast';

type Kind = 'expense' | 'income';

export function TransactionEditor({
  transaction,
  onClose,
  onDelete,
}: {
  transaction: Transaction;
  onClose: () => void;
  onDelete: () => void;
}) {
  const { t, settings } = useSettings();
  const store = useStore();
  const toast = useToast();
  const { categories } = useCategoryLookup();
  const { data: accounts = [] } = useAccounts(true);
  const [amount, setAmount] = useState(centsToInput(transaction.amountCents, settings.locale));
  const [kind, setKind] = useState<Kind>(transaction.amountCents > 0 ? 'income' : 'expense');
  const [description, setDescription] = useState(transaction.description);
  const [occurredOn, setOccurredOn] = useState(transaction.occurredOn);
  const [categoryId, setCategoryId] = useState(transaction.categoryId ?? '');
  const [accountId, setAccountId] = useState(transaction.accountId);
  const [invalidAmount, setInvalidAmount] = useState(false);

  const kindCategories = categories.filter((category) => category.kind === kind);
  const { data: counterpart } = useLiveQuery(`counterpart:${transaction.id}`, (s) =>
    s.transfers.counterpart(transaction.id),
  );
  const counterpartAccount = accounts.find((account) => account.id === counterpart?.accountId);

  async function save() {
    const cents = parseMoney(amount);
    if (!cents || !isValidIsoDate(occurredOn)) {
      setInvalidAmount(!cents);
      return;
    }
    await store.transactions.update(transaction.id, {
      amountCents: kind === 'income' ? cents : -cents,
      description,
      occurredOn,
      categoryId: kindCategories.some((category) => category.id === categoryId) ? categoryId : null,
      accountId,
    });
    toast({ message: t('toast.saved') });
    onClose();
  }

  return (
    <form
      className="panel editor"
      aria-label={t('editor.title')}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          onClose();
        }
      }}
    >
      <div className="editor-head">
        <h2 className="panel-title">{t('editor.title')}</h2>
        <button
          className="icon-button"
          type="button"
          aria-label={t('editor.close')}
          onClick={onClose}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <label className="field">
        <span>{t('editor.amount')}</span>
        <input
          className="input money"
          autoFocus
          inputMode="decimal"
          value={amount}
          aria-invalid={invalidAmount}
          onChange={(event) => {
            setInvalidAmount(false);
            setAmount(event.target.value);
          }}
        />
        {invalidAmount && <span className="error-text">{t('editor.invalidAmount')}</span>}
      </label>
      <div className="field">
        <span>{t('editor.kind')}</span>
        <div className="segmented" role="group">
          {(['expense', 'income'] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={kind === option}
              onClick={() => setKind(option)}
            >
              {t(option === 'income' ? 'kind.income' : 'kind.expense')}
            </button>
          ))}
        </div>
      </div>
      <label className="field">
        <span>{t('transactions.description')}</span>
        <input
          className="input"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </label>
      <label className="field">
        <span>{t('editor.date')}</span>
        <input
          className="input"
          type="date"
          required
          value={occurredOn}
          onChange={(event) => setOccurredOn(event.target.value)}
        />
      </label>
      {transaction.isTransfer ? (
        <div className="field transfer-note">
          <span>{t('transactions.category')}</span>
          <p>{t('editor.transferWith', { account: counterpartAccount?.name ?? '' })}</p>
          <button
            className="button"
            type="button"
            onClick={() => void store.transfers.unpair(transaction.id)}
          >
            {t('editor.unpair')}
          </button>
        </div>
      ) : (
        <label className="field">
          <span>{t('transactions.category')}</span>
          <select
            className="select"
            value={kindCategories.some((category) => category.id === categoryId) ? categoryId : ''}
            onChange={(event) => setCategoryId(event.target.value)}
          >
            <option value="">{t('category.none')}</option>
            {kindCategories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="field">
        <span>{t('transactions.account')}</span>
        <select
          className="select"
          value={accountId}
          onChange={(event) => setAccountId(event.target.value)}
        >
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
            </option>
          ))}
        </select>
      </label>
      <div className="editor-actions">
        <button className="button" data-variant="primary" type="submit">
          {t('editor.save')}
        </button>
        <button className="button" data-variant="danger" type="button" onClick={onDelete}>
          {t('editor.delete')}
        </button>
      </div>
    </form>
  );
}
