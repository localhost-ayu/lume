import {
  Money,
  useAccountLookup,
  useCategoryLookup,
  useSettings,
  useTransactionDetail,
} from '@lume/ui';
import { Sparkles, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { formatMonthName } from '../../format';
import { useToast } from '../../shell/useToast';
import { TagPicker } from './TagPicker';

type Props = {
  id: string;
  onEdit: () => void;
  onOpenDetail: () => void;
};

function fullDate(isoDate: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${isoDate}T00:00:00Z`));
}

export function TransactionPanel({ id, onEdit, onOpenDetail }: Props) {
  const { t, settings } = useSettings();
  const toast = useToast();
  const detail = useTransactionDetail(id);
  const { categories, byId } = useCategoryLookup();
  const accounts = useAccountLookup();
  const [tagging, setTagging] = useState(false);
  const transaction = detail.transaction;
  const [note, setNote] = useState(transaction?.notes ?? '');

  if (!transaction) {
    return null;
  }

  const locale = settings.locale;
  const kind = transaction.amountCents > 0 ? 'income' : 'expense';
  const choices = categories.filter((category) => category.kind === kind);
  const current = transaction.categoryId ? byId.get(transaction.categoryId) : undefined;
  const raw = detail.origin?.rawDescription;
  const months = detail.placeByMonth;
  const peak = Math.max(1, ...months.map((month) => month.cents));
  const placeTotal = months.reduce((sum, month) => sum + month.cents, 0);

  async function withUndo(message: string, change: Promise<() => Promise<void>>) {
    const undo = await change;
    toast({ message, action: { label: t('toast.undo'), run: undo } });
  }

  function whyLine(): string {
    const move = detail.reason;
    if (!move?.reason) {
      return t('detail.why.none');
    }
    const value = move.suggestion?.detail ?? '';
    if (move.reason === 'memory') {
      return t('detail.why.memory', { name: current?.name ?? '', count: value });
    }
    return t(`detail.why.${move.reason}`, { detail: value });
  }

  return (
    <aside className="tx-panel" aria-label={t('transactions.panel')}>
      <div className="tx-panel-meta">
        <span>{fullDate(transaction.occurredOn, locale)}</span>
        <span>{accounts.get(transaction.accountId)?.name}</span>
      </div>
      <div>
        <Money
          className="tx-panel-amount"
          cents={transaction.amountCents}
          signed={transaction.amountCents > 0}
        />
        <p className="tx-panel-description">
          {transaction.description || t('transactions.noDescription')}
        </p>
        {raw && raw !== transaction.description && <p className="tx-panel-raw">{raw}</p>}
        {transaction.excluded && <p className="tx-panel-raw">{t('transactions.excluded')}</p>}
      </div>
      {!transaction.isTransfer && transaction.splits.length === 0 && (
        <div>
          <p className="tx-panel-label">{t('transactions.category')}</p>
          <div className="tx-chips">
            {choices.map((category) => (
              <button
                key={category.id}
                className="tx-chip"
                type="button"
                aria-pressed={category.id === transaction.categoryId}
                onClick={() =>
                  void withUndo(
                    t('transactions.movedTo', { name: category.name }),
                    detail.setCategory(category.id === transaction.categoryId ? null : category.id),
                  )
                }
              >
                <span className="category-dot" style={{ background: category.color }} />
                {category.name}
              </button>
            ))}
          </div>
          <p className="tx-panel-why">
            <Sparkles size={14} aria-hidden="true" />
            {whyLine()}
          </p>
        </div>
      )}
      <label className="tx-panel-note">
        <span className="tx-panel-label">{t('transactions.notes')}</span>
        <textarea
          rows={2}
          value={note}
          placeholder={t('transactions.notePlaceholder')}
          onChange={(event) => setNote(event.target.value)}
          onBlur={() => {
            if (note.trim() !== (transaction.notes ?? '')) {
              void detail.setNote(note.trim());
            }
          }}
        />
      </label>
      {months.length > 0 && (
        <div>
          <p className="tx-panel-label tx-panel-split">
            <span>{t('transactions.place')}</span>
            <Money cents={kind === 'income' ? placeTotal : -placeTotal} />
          </p>
          <div className="tx-place" aria-hidden="true">
            {months.map((month, index) => (
              <span
                key={month.month}
                data-current={index === months.length - 1 || undefined}
                style={{ height: `${Math.max(6, (month.cents / peak) * 100)}%` }}
              />
            ))}
          </div>
          <p className="tx-place-months" aria-hidden="true">
            <span>{formatMonthName(months[0]?.month ?? '', locale).slice(0, 3)}</span>
            <span>{formatMonthName(months.at(-1)?.month ?? '', locale).slice(0, 3)}</span>
          </p>
        </div>
      )}
      {tagging && (
        <TagPicker
          tags={detail.tags}
          selected={detail.tagIds}
          onChange={(next) => void detail.setTags(next)}
        />
      )}
      <div className="tx-panel-actions">
        <button className="button" type="button" onClick={onEdit}>
          {t('transactions.edit')}
        </button>
        <button
          className="button"
          type="button"
          aria-expanded={tagging}
          onClick={() => setTagging(!tagging)}
        >
          {t('transactions.tag')}
        </button>
        <button
          className="button tx-panel-delete"
          type="button"
          aria-label={t('detail.delete')}
          onClick={() => void withUndo(t('toast.deleted'), detail.remove())}
        >
          <Trash2 size={16} aria-hidden="true" />
        </button>
      </div>
      <button className="link-button tx-panel-more" type="button" onClick={onOpenDetail}>
        {t('transactions.openDetail')}
      </button>
    </aside>
  );
}
