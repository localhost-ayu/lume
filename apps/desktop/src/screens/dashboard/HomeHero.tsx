import {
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
import { dayOfMonth, formatMonthName, shortcutLabel } from '../../format';

type HomeHeroProps = {
  home: ReturnType<typeof useHome>;
  range: DateRange;
};

function useCaption(home: HomeHeroProps['home'], range: DateRange): string {
  const { t, settings } = useSettings();
  const month = formatMonthName(range.start, settings.locale);
  if (home.dayCount === 0) {
    return t('home.ahead', { month });
  }
  const short = home.summary.netCents < 0;
  if (home.isCurrent) {
    return t(short ? 'home.overSoFar' : 'home.leftSoFar', { month });
  }
  return t(short ? 'home.over' : 'home.left', { month });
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

export function HomeHero({ home, range }: HomeHeroProps) {
  const { t, settings } = useSettings();
  const caption = useCaption(home, range);
  const firstName = settings.profile.name.trim().split(/\s+/)[0] ?? '';
  const period = dayPeriod(new Date().getHours());
  const greeting = firstName
    ? t(`greeting.${period}.named`, { name: firstName })
    : t(`greeting.${period}`);

  const actual = home.summary.daily.slice(0, home.dayCount).map((day) => day.cumulativeCents);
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
  const isEmpty = home.summary.transactionCount === 0 && projected.length < 2;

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
        <HeroMoney cents={home.summary.netCents} className="rise" />
      </span>
      <div className="hero-flow">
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
