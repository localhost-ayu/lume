import {
  formatMoney,
  limitUsage,
  relativeDay,
  type DateRange,
  type MonthSummary,
} from '@lume/core';
import {
  Icon,
  Money,
  useAccountBalances,
  useAccounts,
  useCardStatements,
  useMonthClose,
  useSettings,
  type CardSummary,
  type CategoryChange,
  type CategoryView,
  type DashboardWidget,
  type RecentMove,
  type useHome,
} from '@lume/ui';
import { ArrowDown, ArrowUp, EyeOff, GripVertical, TrendingDown, TrendingUp } from 'lucide-react';
import type { HTMLAttributes, ReactNode } from 'react';
import { dayOfMonth, formatDate, formatMonth, formatMonthName } from '../../format';

export type WidgetContext = {
  range: DateRange;
  summary: MonthSummary;
  categories: ReadonlyMap<string, CategoryView>;
  home: ReturnType<typeof useHome>;
  onSeeAll: () => void;
};

function deltaText(change: CategoryChange, t: ReturnType<typeof useSettings>['t']): string {
  if (change.ratio === null) {
    return '';
  }
  const percent = Math.round(change.ratio * 100);
  if (percent === 0) {
    return t('home.delta.same');
  }
  return `${percent > 0 ? '+' : '−'}${Math.abs(percent)}%`;
}

function ByCategory({ home, categories }: WidgetContext) {
  const { t } = useSettings();
  const colorOf = (categoryId: string | null) =>
    (categoryId ? categories.get(categoryId)?.color : undefined) ?? 'var(--color-text-muted)';
  return (
    <>
      <h2 className="widget-title">{t('dashboard.byCategory')}</h2>
      {home.categoryChanges.length === 0 ? (
        <p className="muted widget-empty">{t('dashboard.noExpenses')}</p>
      ) : (
        <>
          <div className="where-bar" aria-hidden="true">
            {home.categoryChanges.map((change) => (
              <span
                key={change.categoryId ?? 'none'}
                style={{ flexGrow: change.totalCents, background: colorOf(change.categoryId) }}
              />
            ))}
          </div>
          <ul className="where-list">
            {home.categoryChanges.map((change) => (
              <li key={change.categoryId ?? 'none'}>
                <span className="where-swatch" style={{ background: colorOf(change.categoryId) }} />
                <span className="where-name">
                  {(change.categoryId && categories.get(change.categoryId)?.name) ||
                    t('category.none')}
                </span>
                <span className="where-delta money">{deltaText(change, t)}</span>
                <Money cents={change.totalCents} className="where-value" />
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function reasonText(move: RecentMove, t: ReturnType<typeof useSettings>['t']): string {
  if (move.transaction.isTransfer) {
    return t('transfer.label');
  }
  if (!move.reason) {
    return t('home.reason.none');
  }
  return t(`home.reason.${move.reason}`, { detail: move.suggestion?.detail ?? '' });
}

function Recent({ home, categories, onSeeAll }: WidgetContext) {
  const { t, settings } = useSettings();
  return (
    <>
      <div className="widget-head">
        <h2 className="widget-title">{t('widget.recent')}</h2>
        <button className="link-button" type="button" onClick={onSeeAll}>
          {t('home.seeAll')}
        </button>
      </div>
      {home.recent.length === 0 ? (
        <p className="muted widget-empty">{t('home.recent.empty')}</p>
      ) : (
        <ul className="moves">
          {home.recent.map((move) => {
            const { transaction } = move;
            const day = relativeDay(transaction.occurredOn, home.today);
            const category = transaction.categoryId
              ? categories.get(transaction.categoryId)
              : undefined;
            return (
              <li key={transaction.id}>
                <span className="move-day money">
                  {day === 'today'
                    ? t('home.today')
                    : day === 'yesterday'
                      ? t('home.yesterday')
                      : formatDate(transaction.occurredOn, settings.locale)}
                </span>
                <span
                  className="move-bar"
                  style={{ background: category?.color ?? 'var(--color-border)' }}
                  aria-hidden="true"
                />
                <span className="move-text">
                  <span className="move-description">
                    {transaction.description || t('transactions.noDescription')}
                  </span>
                  <span className="muted move-reason">{reasonText(move, t)}</span>
                </span>
                <Money cents={transaction.amountCents} className="move-amount" signed />
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

function Upcoming({ home, range }: WidgetContext) {
  const { t, settings } = useSettings();
  return (
    <>
      <h2 className="widget-title">{t('dashboard.upcoming')}</h2>
      {home.upcoming.length === 0 ? (
        <p className="muted widget-empty">{t('home.upcoming.empty')}</p>
      ) : (
        <ol className="coming">
          {home.upcoming.map((entry) => {
            const recurrence = entry.source;
            const nextMonth = entry.date >= range.end;
            return (
              <li key={`${recurrence.id}-${entry.date}`}>
                <span className="coming-day">{dayOfMonth(entry.date)}</span>
                <span className="coming-text">
                  {recurrence.description}
                  <span className="muted">
                    {nextMonth
                      ? t('home.upcoming.expected', {
                          month: formatMonthName(entry.date, settings.locale),
                        })
                      : t(`cadence.${recurrence.cadence}`)}
                  </span>
                </span>
                <Money cents={entry.amountCents} className="coming-value" signed />
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}

function Comparison({ range }: WidgetContext) {
  const { t, settings } = useSettings();
  const { review, previousRange } = useMonthClose(range);
  const previousName = formatMonth(previousRange.start, settings.locale).split(' ')[0] ?? '';
  const rows = [
    {
      label: t('dashboard.expenses'),
      current: review.current.expenseCents,
      delta: review.expenseDeltaCents,
    },
    {
      label: t('dashboard.income'),
      current: review.current.incomeCents,
      delta: review.incomeDeltaCents,
    },
  ];
  return (
    <>
      <h2 className="widget-title">{t('widget.comparison.title', { month: previousName })}</h2>
      {review.previous.transactionCount === 0 ? (
        <p className="muted widget-empty">{t('close.noPrevious')}</p>
      ) : (
        <ul className="comparison-list">
          {rows.map((row) => {
            const Trend = row.delta >= 0 ? TrendingUp : TrendingDown;
            return (
              <li key={row.label}>
                <span>{row.label}</span>
                <Money cents={row.current} />
                <span className="comparison-delta">
                  <Trend size={13} aria-hidden="true" />
                  {row.delta === 0
                    ? t('widget.comparison.same')
                    : t(row.delta > 0 ? 'close.changeUp' : 'close.changeDown', {
                        amount: formatMoney(Math.abs(row.delta), { locale: settings.locale }),
                      })}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

function CardStatementLine({ statement }: { statement: CardSummary }) {
  const { t, settings } = useSettings();
  const rawUsage =
    statement.limitCents === null ? null : limitUsage(statement.totalCents, statement.limitCents);
  const usage = rawUsage === null ? null : Math.min(1, rawUsage);
  return (
    <div className="card-statement">
      <div className="account-line">
        <span className="muted">{t('card.openStatement')}</span>
        <Money cents={statement.totalCents} className="card-total" />
      </div>
      {usage !== null && (
        <div
          className="card-limit"
          role="meter"
          aria-label={t('card.limitUsed')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(usage * 100)}
        >
          <span
            className={rawUsage !== null && rawUsage > 1 ? 'over-limit' : undefined}
            style={{ width: `${usage * 100}%` }}
          />
        </div>
      )}
      <p className="muted card-meta">
        {statement.dueOn
          ? t('card.dueOn', { date: formatDate(statement.dueOn, settings.locale) })
          : t('card.closesOn', { date: formatDate(statement.range.end, settings.locale) })}
      </p>
    </div>
  );
}

function Accounts() {
  const { t } = useSettings();
  const { data: accounts = [] } = useAccounts();
  const statements = useCardStatements();
  const { data: balances } = useAccountBalances();
  return (
    <>
      <h2 className="widget-title">{t('dashboard.accounts')}</h2>
      <ul className="account-list">
        {accounts.map((account) => {
          const statement = statements.get(account.id);
          return (
            <li key={account.id}>
              <div className="account-line">
                <Icon name={account.kind} />
                {account.name}
                {account.kind === 'credit_card' || !balances ? (
                  <span className="muted account-trailing">
                    {t(`account.kind.${account.kind}`)}
                  </span>
                ) : (
                  <span className="account-trailing">
                    <Money cents={balances.get(account.id) ?? 0} />
                  </span>
                )}
              </div>
              {statement && <CardStatementLine statement={statement} />}
            </li>
          );
        })}
      </ul>
    </>
  );
}

const widgetViews: Record<DashboardWidget, (context: WidgetContext) => ReactNode> = {
  byCategory: ByCategory,
  recent: Recent,
  upcoming: Upcoming,
  comparison: Comparison,
  accounts: Accounts,
};

export function Widget({
  id,
  context,
  editing,
  isFirst,
  isLast,
  onMove,
  onHide,
  dragState,
  gripHandlers,
}: {
  id: DashboardWidget;
  context: WidgetContext;
  editing: boolean;
  isFirst: boolean;
  isLast: boolean;
  onMove: (offset: -1 | 1) => void;
  onHide: () => void;
  dragState?: 'dragging' | 'target' | undefined;
  gripHandlers?: HTMLAttributes<HTMLSpanElement>;
}) {
  const { t } = useSettings();
  const View = widgetViews[id];
  const name = t(`widget.${id}`);
  return (
    <section
      className="panel widget"
      data-editing={editing || undefined}
      data-drag={dragState}
      data-widget={id}
    >
      {editing && (
        <div className="widget-tools">
          <span className="widget-grip" title={t('widget.drag')} {...gripHandlers}>
            <GripVertical size={14} aria-hidden="true" />
          </span>
          <button
            className="icon-button"
            type="button"
            aria-label={t('widget.moveUp', { name })}
            disabled={isFirst}
            onClick={() => onMove(-1)}
          >
            <ArrowUp size={14} aria-hidden="true" />
          </button>
          <button
            className="icon-button"
            type="button"
            aria-label={t('widget.moveDown', { name })}
            disabled={isLast}
            onClick={() => onMove(1)}
          >
            <ArrowDown size={14} aria-hidden="true" />
          </button>
          <button
            className="icon-button"
            type="button"
            aria-label={t('widget.hide', { name })}
            onClick={onHide}
          >
            <EyeOff size={14} aria-hidden="true" />
          </button>
        </div>
      )}
      <View {...context} />
    </section>
  );
}
