import { isValidIsoDate, parseMoney } from '@lume/core';
import { InvalidCustomValueError, type Transaction } from '@lume/db';
import {
  readSplitDraft,
  useAccounts,
  useCustomFields,
  useCategoryLookup,
  useLiveQuery,
  useSettings,
  useSplitDraft,
  useStore,
  useTags,
} from '@lume/ui';
import { Split, X } from 'lucide-react';
import { useCallback, useState } from 'react';
import { centsToInput, customValueToInput } from '../../format';
import { CustomFieldInputs } from './CustomFieldInputs';
import { useToast } from '../../shell/useToast';
import { SplitFields } from './SplitFields';
import { TagPicker } from './TagPicker';

type Kind = 'expense' | 'income';

export function TransactionEditor({
  transaction,
  onClose,
  onOpenDetail,
  onDelete,
}: {
  transaction: Transaction;
  onClose: () => void;
  onOpenDetail: () => void;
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
  const [showSplitProblem, setShowSplitProblem] = useState(false);
  const formatCents = useCallback(
    (cents: number) => centsToInput(cents, settings.locale),
    [settings.locale],
  );
  const { data: fields = [] } = useCustomFields();
  const { data: storedValues } = useLiveQuery(`field-values:${transaction.id}`, (s) =>
    s.customFields.values(transaction.id),
  );
  const [fieldDraft, setFieldDraft] = useState<Record<string, string>>({});
  const [invalidFieldId, setInvalidFieldId] = useState<string | null>(null);
  const fieldValues = Object.fromEntries(
    fields.map((field) => [
      field.id,
      fieldDraft[field.id] ??
        customValueToInput(field.type, storedValues?.[field.id] ?? '', settings.locale),
    ]),
  );
  const { data: tags = [] } = useTags();
  const { data: storedTagIds = [] } = useLiveQuery(`tags:${transaction.id}`, (s) =>
    s.tags.forTransaction(transaction.id),
  );
  const [tagDraft, setTagDraft] = useState<string[] | null>(null);
  const split = useSplitDraft(transaction.splits, formatCents);
  const totalCents = (kind === 'income' ? 1 : -1) * (parseMoney(amount) ?? 0);
  const splitDraft = readSplitDraft(split.rows, totalCents);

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
    if (Object.keys(fieldDraft).length > 0) {
      try {
        await store.customFields.setValues(transaction.id, fieldDraft);
      } catch (error) {
        if (error instanceof InvalidCustomValueError) {
          setInvalidFieldId(error.fieldId);
          return;
        }
        throw error;
      }
    }
    if (split.enabled && splitDraft.problem) {
      setShowSplitProblem(true);
      return;
    }
    if (!split.enabled && transaction.splits.length > 0) {
      await store.transactions.setSplits(transaction.id, []);
    }
    await store.transactions.update(transaction.id, {
      amountCents: kind === 'income' ? cents : -cents,
      description,
      occurredOn,
      categoryId:
        !split.enabled && kindCategories.some((category) => category.id === categoryId)
          ? categoryId
          : null,
      accountId,
    });
    if (tagDraft) {
      await store.tags.setForTransaction(transaction.id, tagDraft);
    }
    if (split.enabled) {
      await store.transactions.setSplits(transaction.id, splitDraft.parts);
    }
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
        <button className="link-button push" type="button" onClick={onOpenDetail}>
          {t('editor.openDetail')}
        </button>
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
      ) : split.enabled ? (
        <SplitFields
          draft={splitDraft}
          totalCents={totalCents}
          categories={kindCategories}
          showProblem={showSplitProblem}
          onAdd={() => split.add(splitDraft.remainingCents)}
          onRemove={split.remove}
          onUpdate={split.update}
          onStop={split.stop}
        />
      ) : (
        <div className="field">
          <span className="field-label-row">
            <span id="editor-category">{t('transactions.category')}</span>
            <button
              className="link-button"
              type="button"
              disabled={totalCents === 0}
              onClick={() => split.start(totalCents, categoryId)}
            >
              <Split size={13} aria-hidden="true" />
              {t('split.start')}
            </button>
          </span>
          <select
            className="select"
            aria-labelledby="editor-category"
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
        </div>
      )}
      <CustomFieldInputs
        fields={fields}
        values={fieldValues}
        invalidFieldId={invalidFieldId}
        onChange={(fieldId, value) => {
          setInvalidFieldId(null);
          setFieldDraft((current) => ({ ...current, [fieldId]: value }));
        }}
      />
      <TagPicker tags={tags} selected={tagDraft ?? storedTagIds} onChange={setTagDraft} />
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
