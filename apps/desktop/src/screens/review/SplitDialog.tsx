import { evenSplit, type SplitPart } from '@lume/core';
import {
  Money,
  readSplitDraft,
  useSettings,
  useSplitDraft,
  type CategoryView,
  type ImportRow,
} from '@lume/ui';
import { useCallback, useState } from 'react';
import { centsToInput } from '../../format';
import { SplitFields } from '../transactions/SplitFields';

function initialParts(row: ImportRow): SplitPart[] {
  if (row.splits.length > 0) {
    return row.splits;
  }
  const sign = Math.sign(row.amountCents);
  const [first = 0, second = 0] = evenSplit(Math.abs(row.amountCents), 2);
  return [
    { categoryId: row.categoryId, amountCents: sign * first },
    { categoryId: null, amountCents: sign * second },
  ];
}

export function SplitDialog({
  row,
  categories,
  onSave,
  onClose,
}: {
  row: ImportRow;
  categories: readonly CategoryView[];
  onSave: (parts: SplitPart[]) => Promise<void>;
  onClose: () => void;
}) {
  const { t, settings } = useSettings();
  const formatCents = useCallback(
    (cents: number) => centsToInput(cents, settings.locale),
    [settings.locale],
  );
  const [initial] = useState(() => initialParts(row));
  const split = useSplitDraft(initial, formatCents);
  const draft = readSplitDraft(split.rows, row.amountCents);
  const [showProblem, setShowProblem] = useState(false);
  const kind = row.amountCents < 0 ? 'expense' : 'income';

  async function save() {
    if (split.enabled && draft.problem) {
      setShowProblem(true);
      return;
    }
    await onSave(split.enabled ? draft.parts : []);
    onClose();
  }

  return (
    <form
      className="split-dialog"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="overlay-body">
        <p className="split-dialog-head">
          <span>{row.description}</span>
          <Money cents={row.amountCents} signed />
        </p>
        {split.enabled ? (
          <SplitFields
            draft={draft}
            totalCents={row.amountCents}
            categories={categories.filter((category) => category.kind === kind)}
            showProblem={showProblem}
            onAdd={() => split.add(draft.remainingCents)}
            onRemove={split.remove}
            onUpdate={split.update}
            onStop={split.stop}
          />
        ) : (
          <p className="muted">{t('review.split.single')}</p>
        )}
        <div className="overlay-footer">
          <button className="button" type="button" onClick={onClose}>
            {t('review.split.cancel')}
          </button>
          <button className="button push" data-variant="primary" type="submit">
            {t('review.split.save')}
          </button>
        </div>
      </div>
    </form>
  );
}
