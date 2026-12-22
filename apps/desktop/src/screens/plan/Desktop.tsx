import { addDays, daysBetween, formatMoney, isInRange, parseMoney, toIsoDate } from '@lume/core';
import {
  Money,
  useDelayedFlag,
  useMonthNavigation,
  useMonthPlan,
  useSettings,
  type MonthPlanView,
  type PlanEnvelope,
} from '@lume/ui';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { centsToInput, formatDate, formatMonth, formatMonthName } from '../../format';
import { ListSkeleton } from '../../shell/ListSkeleton';
import { useToast } from '../../shell/useToast';

const comingShown = 8;

function MoneyField({
  label,
  cents,
  placeholder,
  onSave,
}: {
  label: string;
  cents: number | null;
  placeholder?: string;
  onSave: (cents: number | null) => void;
}) {
  const { t, settings } = useSettings();
  const saved = cents === null ? '' : centsToInput(cents, settings.locale);
  const [draft, setDraft] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);

  function save() {
    if (draft === null || draft === saved) {
      setDraft(null);
      setInvalid(false);
      return;
    }
    const parsed = draft.trim() ? parseMoney(draft) : null;
    if (draft.trim() && (parsed === null || parsed < 0)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setDraft(null);
    onSave(parsed);
  }

  return (
    <label className="field">
      <span>{label}</span>
      <input
        className="input money"
        inputMode="decimal"
        placeholder={placeholder ?? '0,00'}
        aria-invalid={invalid}
        value={draft ?? saved}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={save}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            save();
          }
        }}
      />
      {invalid && <span className="error-text">{t('plan.invalid')}</span>}
    </label>
  );
}

export function PlanDesktop({ onBack }: { onBack: () => void }) {
  const { t, settings } = useSettings();
  const toast = useToast();
  const today = toIsoDate(new Date());
  const month = useMonthNavigation(today);
  const plan = useMonthPlan(month.range, today);
  const slow = useDelayedFlag(plan.loading);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const locale = settings.locale;
  const money = (cents: number) => formatMoney(cents, { locale });
  const name = formatMonthName(month.range.start, locale);
  const selected =
    plan.planned.find((row) => row.categoryId === selectedId) ?? plan.planned[0] ?? null;
  const { previous, next } = month;

  useEffect(() => {
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.target instanceof HTMLInputElement || event.ctrlKey || event.metaKey) {
        return;
      }
      if (event.key === '[') {
        previous();
      } else if (event.key === ']') {
        next();
      } else if (event.key === 'Escape' && !event.defaultPrevented) {
        onBack();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [next, onBack, previous]);

  async function run(change: ReturnType<MonthPlanView['setAmount']>, message: string) {
    const undo = await change;
    toast({ message, action: { label: t('toast.undo'), run: undo } });
  }

  function setAmount(row: PlanEnvelope, cents: number | null) {
    setSelectedId(row.categoryId);
    void run(
      plan.setAmount(row.categoryId, cents),
      cents === null
        ? t('plan.removed', { category: row.category.name })
        : t('plan.saved', { category: row.category.name, amount: money(cents) }),
    );
  }

  const isEmpty = plan.planned.length === 0 && plan.others.length === 0;

  return (
    <div className="page plan-screen">
      <header className="screen-hero plan-hero">
        <div>
          <div className="month-nav">
            <button
              className="icon-button"
              type="button"
              aria-label={t('dashboard.previousMonth')}
              onClick={month.previous}
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <span className="muted">{formatMonth(month.range.start, locale)}</span>
            <button
              className="icon-button"
              type="button"
              aria-label={t('dashboard.nextMonth')}
              onClick={month.next}
            >
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
          <h1 className="screen-heading">{t('plan.heading')}</h1>
        </div>
        <div className="plan-free">
          <p className="muted">{t(plan.freeCents < 0 ? 'plan.over' : 'plan.free')}</p>
          <p className="money plan-free-value" data-over={plan.freeCents < 0 || undefined}>
            {money(Math.abs(plan.freeCents))}
          </p>
          <p className="muted money">
            {t('plan.freeMath', {
              income: money(plan.incomeCents),
              planned: money(plan.plannedCents),
              outside: money(plan.outsideCents),
            })}
          </p>
        </div>
      </header>

      {plan.error ? (
        <p className="muted">{t('plan.error')}</p>
      ) : slow ? (
        <ListSkeleton rows={4} height={64} />
      ) : (
        <div className="plan-layout">
          <section className="plan-main" aria-label={t('plan.byCategory')}>
            {plan.inheritedFrom && plan.planned.length > 0 && (
              <p className="muted plan-note">
                {t('plan.inherited', { month: formatMonthName(plan.inheritedFrom, locale) })}
              </p>
            )}
            {isEmpty && !plan.loading && (
              <div className="panel empty">
                <h2>{t('plan.emptyTitle')}</h2>
                <p className="muted">{t('plan.emptyBody')}</p>
              </div>
            )}
            {plan.planned.length > 0 && (
              <Tubes
                rows={plan.planned}
                selectedId={selected?.categoryId ?? null}
                pace={paceOf(month.range, today)}
                onPick={setSelectedId}
              />
            )}
            {selected && (
              <section
                key={selected.categoryId}
                className="panel plan-editor rise"
                aria-label={selected.category.name}
              >
                <MoneyField
                  label={t('plan.amountOf', { category: selected.category.name, month: name })}
                  cents={selected.plannedCents}
                  onSave={(cents) => setAmount(selected, cents)}
                />
                <dl className="plan-facts">
                  <div>
                    <dt className="muted">{t('plan.spent')}</dt>
                    <dd>
                      <Money cents={selected.spentCents} />
                    </dd>
                  </div>
                  <div>
                    <dt className="muted">{t('plan.coming')}</dt>
                    <dd>
                      <Money cents={selected.comingCents} />
                    </dd>
                  </div>
                  <div>
                    <dt className="muted">
                      {t(selected.leftCents < 0 ? 'plan.passed' : 'plan.left')}
                    </dt>
                    <dd>
                      <Money cents={Math.abs(selected.leftCents)} />
                    </dd>
                  </div>
                </dl>
                <div className="plan-actions">
                  {selected.suggestedCents > 0 &&
                    selected.suggestedCents !== selected.plannedCents && (
                      <button
                        className="button"
                        type="button"
                        onClick={() => setAmount(selected, selected.suggestedCents)}
                      >
                        {t('plan.useAverage', { amount: money(selected.suggestedCents) })}
                      </button>
                    )}
                  <button
                    className="button"
                    data-variant="ghost-border"
                    type="button"
                    onClick={() => setAmount(selected, null)}
                  >
                    {t('plan.remove')}
                  </button>
                </div>
              </section>
            )}
            {plan.others.length > 0 && (
              <section className="plan-others" aria-labelledby="plan-others-title">
                <div className="transfers-title">
                  <h2 id="plan-others-title">{t('plan.others')}</h2>
                  <button
                    className="button"
                    data-variant={plan.planned.length === 0 ? 'primary' : undefined}
                    type="button"
                    onClick={() => void run(plan.acceptSuggestions(), t('plan.allSaved'))}
                  >
                    {t('plan.acceptAll', { count: plan.others.length })}
                  </button>
                </div>
                <p className="muted plan-note">{t('plan.othersHint')}</p>
                <ul>
                  {plan.others.map((row) => (
                    <li key={row.categoryId}>
                      <button
                        className="plan-other"
                        type="button"
                        onClick={() => setAmount(row, row.suggestedCents)}
                      >
                        <span
                          className="category-dot"
                          style={{ background: row.category.color }}
                          aria-hidden="true"
                        />
                        {row.category.name}
                        <span className="money muted">{money(row.suggestedCents)}</span>
                        <Plus size={14} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </section>

          <aside className="plan-side">
            <section className="panel" aria-label={t('plan.income')}>
              <MoneyField
                key={month.range.start}
                label={t('plan.incomeOf', { month: name })}
                cents={plan.isIncomeGuessed ? null : plan.incomeCents}
                placeholder={centsToInput(plan.incomeCents, locale)}
                onSave={(cents) => void run(plan.setIncome(cents), t('plan.incomeSaved'))}
              />
              <p className="muted plan-note">
                {t(plan.isIncomeGuessed ? 'plan.incomeGuessed' : 'plan.incomeYours')}
              </p>
            </section>
            <section className="panel" aria-labelledby="plan-coming-title">
              <h2 id="plan-coming-title">{t('plan.stillComing')}</h2>
              {plan.coming.length === 0 ? (
                <p className="muted plan-note">{t('plan.nothingComing')}</p>
              ) : (
                <ul className="plan-coming">
                  {plan.coming.slice(0, comingShown).map((entry, index) => (
                    <li key={`${entry.on}-${index}`}>
                      <span className="muted">{formatDate(entry.on, locale)}</span>
                      <span>{entry.description}</span>
                      <Money cents={-entry.amountCents} />
                    </li>
                  ))}
                </ul>
              )}
              {plan.coming.length > comingShown && (
                <p className="muted plan-note">
                  {t('plan.more', { count: plan.coming.length - comingShown })}
                </p>
              )}
            </section>
          </aside>
        </div>
      )}
    </div>
  );
}

function paceOf(range: { start: string; end: string }, today: string): number | null {
  return isInRange(today, range)
    ? daysBetween(range.start, addDays(today, 1)) / daysBetween(range.start, range.end)
    : null;
}

function Tubes({
  rows,
  selectedId,
  pace,
  onPick,
}: {
  rows: PlanEnvelope[];
  selectedId: string | null;
  pace: number | null;
  onPick: (id: string) => void;
}) {
  const { t, settings } = useSettings();
  const listRef = useRef<HTMLDivElement>(null);
  const money = (cents: number) => formatMoney(cents, { locale: settings.locale });

  function move(event: KeyboardEvent) {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    const row = rows[rows.findIndex((item) => item.categoryId === selectedId) + step];
    if (step && row) {
      event.preventDefault();
      onPick(row.categoryId);
      listRef.current
        ?.querySelector<HTMLButtonElement>(`[data-category="${row.categoryId}"]`)
        ?.focus();
    }
  }

  return (
    <div
      className="plan-tubes"
      role="group"
      aria-label={t('plan.byCategory')}
      ref={listRef}
      onKeyDown={move}
    >
      {rows.map((row) => {
        const planned = row.plannedCents ?? 0;
        const share = (cents: number) =>
          planned > 0 ? Math.min(1, cents / planned) : cents > 0 ? 1 : 0;
        const spent = share(row.spentCents);
        const total = share(row.spentCents + row.comingCents);
        const state =
          row.leftCents < 0
            ? t('plan.tubePassed', { amount: money(-row.leftCents) })
            : t('plan.tubeLeft', { amount: money(row.leftCents) });
        return (
          <button
            key={row.categoryId}
            className="plan-tube"
            type="button"
            data-category={row.categoryId}
            aria-pressed={row.categoryId === selectedId}
            onClick={() => onPick(row.categoryId)}
            style={
              {
                '--tube-color': row.category.color,
                '--tube-spent': `${spent * 100}%`,
                '--tube-total': `${total * 100}%`,
                ...(pace === null ? {} : { '--tube-pace': `${pace * 100}%` }),
              } as CSSProperties
            }
          >
            <span className="plan-tube-glass" data-over={row.leftCents < 0 || undefined}>
              <span className="plan-tube-coming" />
              <span className="plan-tube-spent" />
              {pace !== null && <span className="plan-tube-pace" />}
            </span>
            <span className="plan-tube-name">{row.category.name}</span>
            <span className="muted money">
              {t('plan.tubeOf', { spent: money(row.spentCents), planned: money(planned) })}
            </span>
            <span className="plan-tube-state" data-over={row.leftCents < 0 || undefined}>
              {state}
            </span>
          </button>
        );
      })}
    </div>
  );
}
