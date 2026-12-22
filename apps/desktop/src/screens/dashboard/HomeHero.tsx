import {
  balanceViews,
  dayPeriod,
  daysBetween,
  formatCompactMoney,
  formatMoney,
  orbScale,
  type DateRange,
} from '@lume/core';
import {
  HeroMoney,
  Money,
  MonthRiver,
  useSettings,
  type RiverMarker,
  type useHome,
} from '@lume/ui';
import type { CSSProperties } from 'react';
import { dayOfMonth, formatDate, formatMonthName, shortcutLabel } from '../../format';

type HomeHeroProps = {
  home: ReturnType<typeof useHome>;
  range: DateRange;
  onBalances: (accountIds: string[]) => void;
};

function Sources({ home, onBalances }: Pick<HomeHeroProps, 'home' | 'onBalances'>) {
  const { t, settings, update } = useSettings();
  const locale = settings.locale;
  const source = home.balanceSource;
  return (
    <div className="hero-sources">
      {home.parts && (
        <div className="segmented hero-view" role="radiogroup" aria-label={t('home.viewLabel')}>
          {balanceViews.map((view) => (
            <button
              key={view}
              type="button"
              role="radio"
              aria-checked={home.view === view}
              onClick={() => void update('homeBalance', view)}
            >
              {t(`home.view.${view}`)}
            </button>
          ))}
        </div>
      )}
      {home.parts && home.view === 'all' && (
        <span>
          {t('home.partAccount')} <Money cents={home.parts.accountCents} /> · {t('home.partSaved')}{' '}
          <Money cents={home.parts.savedCents} />
        </span>
      )}
      {source && source.partial.length > 0 ? (
        <span className="hero-source" data-partial>
          {source.partial.length === 1
            ? t('home.partialOne', { account: source.partial[0]?.name ?? '' })
            : t('home.partial', { count: source.partial.length })}{' '}
          <button
            type="button"
            className="link-button"
            onClick={() => onBalances(source.partial.map((account) => account.id))}
          >
            {t('home.checkBalances')}
          </button>
        </span>
      ) : (
        source?.checkedOn && (
          <span className="hero-source">
            {t('home.checkedOn', { date: formatDate(source.checkedOn, locale) })}
          </span>
        )
      )}
    </div>
  );
}

function Free({ home }: { home: HomeHeroProps['home'] }) {
  const { t, settings } = useSettings();
  const locale = settings.locale;
  const { free } = home;
  if (!free) {
    return null;
  }
  const money = (cents: number) => formatMoney(cents, { locale });
  const laterBills = home.openBills.filter((bill) => !free.openBills.includes(bill));
  return (
    <details className="hero-free">
      <summary>
        {t('home.freeUntil', { date: formatDate(free.until, locale) })} <Money cents={free.cents} />
        {free.perDayCents > 0 && (
          <span className="muted">{t('home.freePerDay', { amount: money(free.perDayCents) })}</span>
        )}
      </summary>
      <dl>
        <div>
          <dt>{t('home.free.available')}</dt>
          <dd className="money">{money(home.available)}</dd>
        </div>
        {home.bills.map((bill) => (
          <div key={bill.accountId}>
            <dt>{t('home.free.bill', { name: bill.name })}</dt>
            <dd className="money">{money(-bill.owedCents)}</dd>
          </div>
        ))}
        {free.openBills.map((bill) => (
          <div key={bill.accountId}>
            <dt>
              {t('home.free.openBill', { name: bill.name })}{' '}
              <span className="muted">
                {t('home.free.due', { date: formatDate(bill.dueOn ?? '', locale) })}
              </span>
            </dt>
            <dd className="money">{money(-bill.totalCents)}</dd>
          </div>
        ))}
        {free.toPay.map((entry) => (
          <div key={`${entry.source.id}:${entry.date}`}>
            <dt>
              {entry.source.description}{' '}
              <span className="muted">
                {t(entry.date < home.today ? 'home.free.late' : 'home.free.due', {
                  date: formatDate(entry.date, locale),
                })}
              </span>
            </dt>
            <dd className="money">{money(entry.amountCents)}</dd>
          </div>
        ))}
        <div data-total>
          <dt>{t('home.free.total')}</dt>
          <dd className="money">{money(free.cents)}</dd>
        </div>
      </dl>
      {laterBills.map((bill) => (
        <p key={bill.accountId} className="muted">
          {bill.dueOn
            ? t('home.openBill', {
                name: bill.name,
                amount: money(bill.totalCents),
                closes: formatDate(bill.range.end, locale),
                due: formatDate(bill.dueOn, locale),
              })
            : t('home.openBillNoDue', {
                name: bill.name,
                amount: money(bill.totalCents),
                closes: formatDate(bill.range.end, locale),
              })}
        </p>
      ))}
    </details>
  );
}

function useCaption(home: HomeHeroProps['home'], range: DateRange): string {
  const { t, settings } = useSettings();
  const month = formatMonthName(range.start, settings.locale);
  if (!home.isCurrent && range.start < home.today) {
    return t('home.availableEnd', { month });
  }
  return t('home.available');
}

function Bills({ home }: { home: HomeHeroProps['home'] }) {
  const { t, settings } = useSettings();
  if (home.bills.length === 0) {
    return null;
  }
  return (
    <p className="hero-bills">
      {home.bills.map((bill) => {
        const amount = formatMoney(bill.owedCents, { locale: settings.locale });
        return (
          <span key={bill.accountId}>
            {bill.dueOn
              ? t('home.billDue', {
                  name: bill.name,
                  amount,
                  day: Number(dayOfMonth(bill.dueOn)),
                })
              : t('home.billOwed', { name: bill.name, amount })}
          </span>
        );
      })}
    </p>
  );
}

function Comparison({ home }: { home: HomeHeroProps['home'] }) {
  const { t, settings } = useSettings();
  if (home.sameDay === null) {
    return null;
  }
  const month = formatMonthName(home.previousRange.start, settings.locale);
  const amount = formatMoney(Math.abs(home.sameDay), { locale: settings.locale });
  const prefix = home.isCurrent ? 'home.sameDay' : 'home.month';
  const key =
    home.sameDay === 0 ? `${prefix}Equal` : home.sameDay > 0 ? `${prefix}More` : `${prefix}Less`;
  return <span className="hero-chip">{t(key as 'home.sameDayMore', { amount, month })}</span>;
}

export function HomeHero({ home, range, onBalances }: HomeHeroProps) {
  const { t, settings } = useSettings();
  const caption = useCaption(home, range);
  const firstName = settings.profile.name.trim().split(/\s+/)[0] ?? '';
  const period = dayPeriod(new Date().getHours());
  const greeting = firstName
    ? t(`greeting.${period}.named`, { name: firstName })
    : t(`greeting.${period}`);

  const actual = home.daily.slice(0, home.dayCount).map((day) => day.cumulativeCents);
  const projected = home.projection?.days.map((day) => day.cumulativeCents) ?? [];
  const end = home.projection?.endCents;
  const markers: RiverMarker[] = home.notable.map((transaction) => ({
    index: daysBetween(range.start, transaction.occurredOn),
    text: `${transaction.description || t('transactions.noDescription')} ${formatCompactMoney(
      transaction.amountCents,
      settings.locale,
    )}`,
  }));
  if (home.nextInMonth) {
    markers.push({
      index: daysBetween(range.start, home.nextInMonth.date),
      text: t('home.dueOn', {
        name: home.nextInMonth.source.description,
        day: Number(dayOfMonth(home.nextInMonth.date)),
      }),
      tone: 'muted',
    });
  }
  const endAmount = end === undefined ? '' : formatMoney(end, { locale: settings.locale });
  const isEmpty =
    home.summary.transactionCount === 0 && projected.length < 2 && home.available === 0;

  return (
    <section className="home-hero" aria-busy={home.loading}>
      <p className="hero-caption">
        <span className="hero-greeting">{greeting}.</span> {caption}
      </p>
      <span className="hero-orb-place">
        <span
          className="hero-orb"
          aria-hidden="true"
          style={
            {
              '--orb-scale': orbScale(home.summary.netCents, home.summary.incomeCents),
            } as CSSProperties
          }
        >
          <span />
        </span>
        <HeroMoney cents={home.available} className="rise" />
      </span>
      <Sources home={home} onBalances={onBalances} />
      <Free home={home} />
      <Bills home={home} />
      <div className="hero-flow">
        <span className="hero-flow-label">{t('home.thisMonth')}</span>
        <span>
          {t('home.in')} <Money cents={home.summary.incomeCents} />
        </span>
        <span>
          {t('home.out')} <Money cents={home.summary.expenseCents} />
        </span>
        <Comparison home={home} />
      </div>

      <figure className="home-river">
        <figcaption>
          <span>{t('home.river')}</span>
          {projected.length > 1 && <span>{t('home.riverLegend')}</span>}
        </figcaption>
        {isEmpty ? (
          <p className="muted river-empty">
            {t('home.empty', { shortcut: shortcutLabel(settings.shortcuts.quickAdd) })}
          </p>
        ) : (
          <MonthRiver
            actual={actual}
            projected={projected}
            slots={home.totalDays}
            label={
              end === undefined
                ? t('home.riverLabel')
                : t('home.riverLabelProjected', { amount: endAmount })
            }
            todayLabel={home.isCurrent ? t('home.today') : undefined}
            endLabel={end === undefined ? undefined : t('home.endOfMonth', { amount: endAmount })}
            markers={markers}
          />
        )}
      </figure>
    </section>
  );
}
