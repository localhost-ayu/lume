import { formatMoney, splitBoundaries, type SplitTemplate } from '@lume/core';
import type { Transaction } from '@lume/db';
import { maxSplitParts, useCategoryLookup, useSettings, useSplitPlanner } from '@lume/ui';
import { Check, Minus, Sparkles } from 'lucide-react';
import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useToast } from '../../shell/useToast';

type Props = {
  transaction: Transaction;
  templates: Record<string, SplitTemplate>;
};

const grabDistance = 22;

export function SplitPanel(props: Props) {
  const { categories } = useCategoryLookup();
  const expenseIds = categories
    .filter((category) => category.kind === 'expense')
    .map((category) => category.id);
  return expenseIds.length > 0 ? <SplitEditor {...props} expenseIds={expenseIds} /> : null;
}

function SplitEditor({
  transaction,
  templates,
  expenseIds,
}: Props & { expenseIds: readonly string[] }) {
  const { t, settings } = useSettings();
  const toast = useToast();
  const { byId, categories } = useCategoryLookup();
  const planner = useSplitPlanner(transaction, templates, expenseIds);
  const [remember, setRemember] = useState(true);
  const drag = useRef<{ index: number; rect: DOMRect } | null>(null);
  const locale = settings.locale;
  const money = (cents: number) => formatMoney(cents, { locale });
  const total = planner.totalCents;
  const bounds = splitBoundaries(planner.pieces.map((piece) => piece.cents));
  const expenseCategories = categories.filter((category) => category.kind === 'expense');
  const nameOf = (id: string) => byId.get(id)?.name ?? t('category.none');
  const colorOf = (id: string) => byId.get(id)?.color ?? 'var(--color-text-muted)';

  const positionAt = (clientX: number, rect: DOMRect) =>
    ((clientX - rect.left) / rect.width) * total;

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    let best = -1;
    let distance = grabDistance;
    bounds.slice(0, -1).forEach((bound, index) => {
      const gap = Math.abs((bound / total) * rect.width - x);
      if (gap < distance) {
        distance = gap;
        best = index;
      }
    });
    if (best >= 0) {
      drag.current = { index: best, rect };
      event.currentTarget.setPointerCapture(event.pointerId);
    }
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (drag.current) {
      planner.move(drag.current.index, positionAt(event.clientX, drag.current.rect));
    }
  }

  function onHandleKey(event: KeyboardEvent, index: number) {
    const step = event.shiftKey ? 1000 : 100;
    const bound = bounds[index] ?? 0;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      planner.move(index, bound + (event.key === 'ArrowLeft' ? -step : step));
    }
  }

  async function save() {
    const undo = await planner.save(remember);
    toast({
      message: t(remember ? 'split.savedRemember' : 'split.saved', {
        count: planner.pieces.length,
      }),
      action: { label: t('toast.undo'), run: undo },
    });
  }

  return (
    <>
      {planner.fromTemplate && (
        <p className="split-hint-card">
          <Sparkles size={16} aria-hidden="true" />
          <span>
            {t('split.fromTemplate', {
              categories: planner.pieces.map((piece) => nameOf(piece.categoryId)).join(', '),
            })}
          </span>
        </p>
      )}

      <div
        className="split-bar"
        role="group"
        aria-label={t('split.bar')}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        <div className="split-segments">
          {planner.pieces.map((piece, index) => (
            <div
              key={index}
              className="split-segment"
              style={{ flexGrow: piece.cents, background: colorOf(piece.categoryId) }}
            >
              <span>{nameOf(piece.categoryId)}</span>
              <span className="money">{money(piece.cents)}</span>
            </div>
          ))}
        </div>
        {bounds.slice(0, -1).map((bound, index) => {
          const left = planner.pieces[index];
          const right = planner.pieces[index + 1];
          if (!left || !right) {
            return null;
          }
          return (
            <span
              key={index}
              role="slider"
              tabIndex={0}
              className="split-handle"
              style={{ left: `${(bound / total) * 100}%` }}
              aria-label={t('split.handle', {
                a: nameOf(left.categoryId),
                b: nameOf(right.categoryId),
              })}
              aria-valuemin={0}
              aria-valuemax={total / 100}
              aria-valuenow={bound / 100}
              aria-valuetext={t('split.handleText', {
                a: nameOf(left.categoryId),
                amountA: money(left.cents),
                b: nameOf(right.categoryId),
                amountB: money(right.cents),
              })}
              onKeyDown={(event) => onHandleKey(event, index)}
            >
              <span />
            </span>
          );
        })}
      </div>
      <p className="muted split-hint">{t('split.hint')}</p>

      <ul className="split-parts">
        {planner.pieces.map((piece, index) => (
          <li key={index}>
            <span className="split-dot" style={{ background: colorOf(piece.categoryId) }} />
            <select
              className="select"
              aria-label={t('split.partCategory', { number: index + 1 })}
              value={piece.categoryId}
              onChange={(event) => planner.setCategory(index, event.target.value)}
            >
              {expenseCategories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
            <span className="money split-amount">{money(piece.cents)}</span>
            <span className="money muted split-percent">
              {Math.round((piece.cents / total) * 100)}%
            </span>
            <button
              className="icon-button"
              type="button"
              aria-label={t('split.merge')}
              disabled={planner.pieces.length < 3}
              onClick={() => planner.merge(index)}
            >
              <Minus size={14} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>

      <div className="split-tools">
        <button
          className="button"
          data-variant="ghost-border"
          type="button"
          disabled={planner.pieces.length >= maxSplitParts}
          onClick={planner.add}
        >
          {t('split.addPart')}
        </button>
        <button
          className="button"
          data-variant="ghost-border"
          type="button"
          onClick={planner.equalize}
        >
          {t('split.equalize')}
        </button>
      </div>

      <div className="split-footer">
        {planner.saved ? (
          <>
            <span className="split-done pop">
              <Check size={16} aria-hidden="true" />
              {t(remember ? 'split.savedRemember' : 'split.saved', {
                count: planner.pieces.length,
              })}
            </span>
            <button className="link-button" type="button" onClick={planner.edit}>
              {t('split.editAgain')}
            </button>
          </>
        ) : (
          <>
            <label className="switch">
              <input
                type="checkbox"
                checked={remember}
                onChange={(event) => setRemember(event.target.checked)}
              />
              {t('split.remember')}
            </label>
            <button className="button" data-variant="ink" type="button" onClick={() => void save()}>
              {t('split.save')}
            </button>
          </>
        )}
      </div>
    </>
  );
}
