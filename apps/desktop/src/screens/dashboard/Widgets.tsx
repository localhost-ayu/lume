import { formatMoney, limitUsage, type DateRange, type MonthSummary } from '@lume/core';
import {
  Icon,
  Money,
  useAccountBalances,
  useAccounts,
  useCardStatements,
  type CardSummary,
  useInboxCount,
  useMonthClose,
  useRecurrences,
  useSettings,
  type CategoryView,
  type DashboardWidget,
} from '@lume/ui';
import {
  ArrowDown,
  ArrowUp,
  EyeOff,
  GripVertical,
  Inbox,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { HTMLAttributes, ReactNode } from 'react';
import { formatDate, formatMonth } from '../../format';

export type WidgetContext = {
  range: DateRange;
  summary: MonthSummary;
  categories: ReadonlyMap<string, CategoryView>;
  onOpenInbox: () => void;
};

function ByCategory({ summary, categories }: WidgetContext) {
  const { t } = useSettings();
  const max = summary.expensesByCategory[0]?.totalCents ?? 0;
  return (
    <>
      <h2 className="panel-title">{t('dashboard.byCategory')}</h2>
      {summary.expensesByCategory.length === 0 ? (
        <p className="muted widget-empty">{t('dashboard.noExpenses')}</p>
      ) : (
        <ul className="category-bars">
          {summary.expensesByCategory.map((total) => {
            const category = total.categoryId ? categories.get(total.categoryId) : null;
            const color = category?.color ?? 'var(--color-text-muted)';
            return (
              <li key={total.categoryId ?? 'none'}>
                <div className="category-bar-head">
                  <span className="category-dot" style={{ background: color }} />
                  {category?.name ?? t('category.none')}
                  <Money cents={total.totalCents} />
                </div>
                <div className="category-bar-track">
                  <div
                    className="category-bar-fill"
                    style={{ width: `${(total.totalCents / max) * 100}%`, background: color }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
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
      <h2 className="panel-title">{t('widget.comparison.title', { month: previousName })}</h2>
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

function Upcoming({ range }: WidgetContext) {
  const { t, settings } = useSettings();
  const { data: recurrences = [] } = useRecurrences();
  const upcoming = recurrences.filter(
    (recurrence) => recurrence.status === 'active' && recurrence.nextExpectedOn < range.end,
  );
  return (
    <>
      <h2 className="panel-title">{t('dashboard.upcoming')}</h2>
      {upcoming.length === 0 ? (
        <p className="muted widget-empty">{t('widget.upcoming.empty')}</p>
      ) : (
        <ul className="upcoming-list">
          {upcoming.map((recurrence) => (
            <li key={recurrence.id}>
              <span className="tx-date">
                {formatDate(recurrence.nextExpectedOn, settings.locale)}
              </span>
              <span className="upcoming-name">{recurrence.description}</span>
              <Money cents={recurrence.expectedAmountCents} signed />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function InboxWidget({ onOpenInbox }: WidgetContext) {
  const { t } = useSettings();
  const count = useInboxCount();
  return (
    <>
      <h2 className="panel-title">{t('inbox.title')}</h2>
      <div className="inbox-widget">
        <Inbox size={18} strokeWidth={1.75} aria-hidden="true" />
        <span>{count === 0 ? t('widget.inbox.clear') : t('widget.inbox.count', { count })}</span>
        {count > 0 && (
          <button className="link-button" type="button" onClick={onOpenInbox}>
            {t('widget.inbox.open')}
          </button>
        )}
      </div>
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
      <h2 className="panel-title">{t('dashboard.accounts')}</h2>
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
  comparison: Comparison,
  upcoming: Upcoming,
  inbox: InboxWidget,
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
