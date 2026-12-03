import { formatMoney } from '@lume/core';
import { useSettings, type CategoryView, type SplitDraft, type SplitRow } from '@lume/ui';
import { Plus, X } from 'lucide-react';

type Props = {
  draft: SplitDraft;
  totalCents: number;
  categories: readonly CategoryView[];
  showProblem: boolean;
  onAdd: () => void;
  onRemove: (key: number) => void;
  onUpdate: (key: number, patch: Partial<Omit<SplitRow, 'key'>>) => void;
  onStop: () => void;
};

export function SplitFields({
  draft,
  totalCents,
  categories,
  showProblem,
  onAdd,
  onRemove,
  onUpdate,
  onStop,
}: Props) {
  const { t, settings } = useSettings();
  const remaining = Math.abs(draft.remainingCents);
  const amount = formatMoney(remaining, { locale: settings.locale });
  const over =
    draft.remainingCents !== 0 && Math.sign(draft.remainingCents) !== Math.sign(totalCents);
  const status =
    draft.remainingCents === 0
      ? t('split.done')
      : over
        ? t('split.over', { amount })
        : t('split.left', { amount });
  const problem =
    showProblem && draft.problem && draft.problem !== 'mismatch'
      ? t(`split.problem.${draft.problem}`)
      : null;

  return (
    <fieldset className="field split-fields">
      <legend className="split-legend">
        <span>{t('transactions.category')}</span>
        <button className="link-button" type="button" onClick={onStop}>
          {t('split.stop')}
        </button>
      </legend>
      <ul className="split-rows">
        {draft.rows.map((row, index) => (
          <li key={row.key}>
            <select
              className="select"
              aria-label={t('split.category', { n: index + 1 })}
              value={row.categoryId}
              onChange={(event) => onUpdate(row.key, { categoryId: event.target.value })}
            >
              <option value="">{t('category.none')}</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
            <input
              className="input money"
              inputMode="decimal"
              aria-label={t('split.amount', { n: index + 1 })}
              value={row.amount}
              onChange={(event) => onUpdate(row.key, { amount: event.target.value })}
            />
            <button
              className="icon-button"
              type="button"
              aria-label={t('split.remove', { n: index + 1 })}
              disabled={draft.rows.length <= 2}
              onClick={() => onRemove(row.key)}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <div className="split-footer">
        <button className="link-button" type="button" onClick={onAdd}>
          <Plus size={14} aria-hidden="true" />
          {t('split.add')}
        </button>
        <span
          className="split-status"
          data-state={draft.remainingCents === 0 ? 'done' : 'pending'}
          aria-live="polite"
        >
          {status}
        </span>
      </div>
      {problem && (
        <span className="error-text" role="alert">
          {problem}
        </span>
      )}
    </fieldset>
  );
}
