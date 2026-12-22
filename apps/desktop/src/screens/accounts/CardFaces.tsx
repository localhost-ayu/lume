import { daysBetween, formatMoney, limitUsage, toIsoDate } from '@lume/core';
import { useCardFaces, useSettings, type AccountView, type CardBar } from '@lume/ui';
import type { CSSProperties } from 'react';
import { formatDate, formatMonthName } from '../../format';

export function CardFaces({
  views,
  selectedId,
  onPick,
}: {
  views: AccountView[];
  selectedId: string | null;
  onPick: (id: string) => void;
}) {
  const { t, settings } = useSettings();
  const today = toIsoDate(new Date());
  const faces = useCardFaces(views, today);
  const locale = settings.locale;
  const money = (cents: number) => formatMoney(cents, { locale });
  if (faces.length === 0) {
    return null;
  }

  return (
    <section className="card-faces" aria-labelledby="card-faces-title">
      <h2 id="card-faces-title">{t('cards.title')}</h2>
      <div className="card-faces-list">
        {faces.map(({ view, owedCents, owedDueOn, closesOn, bars }) => {
          const { account, statement } = view;
          const usedCents = (statement?.totalCents ?? 0) + (statement ? owedCents : 0);
          const usage =
            account.creditLimitCents && statement
              ? limitUsage(usedCents, account.creditLimitCents)
              : null;
          const daysToClose = closesOn ? daysBetween(today, closesOn) : null;
          return (
            <button
              key={account.id}
              className="card-face"
              type="button"
              aria-pressed={account.id === selectedId}
              onClick={() => onPick(account.id)}
              style={{ '--card-color': view.color } as CSSProperties}
            >
              <span className="card-face-head">
                <strong>{account.name}</strong>
                <span className="muted">{account.institution}</span>
              </span>
              <span className="card-face-total">
                <span className="muted">
                  {t(statement ? 'card.openStatement' : 'accounts.balance')}
                </span>
                <span className="money">
                  {money(statement ? statement.totalCents : view.balanceCents)}
                </span>
                <span className="muted">
                  {daysToClose === null
                    ? t('cards.noClosing')
                    : [
                        t(daysToClose === 1 ? 'cards.closesTomorrow' : 'cards.closesIn', {
                          count: daysToClose,
                        }),
                        statement?.dueOn
                          ? t('cards.due', { date: formatDate(statement.dueOn, locale) })
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                </span>
              </span>
              {owedCents > 0 && statement && (
                <span className="card-face-owed">
                  {owedDueOn
                    ? t('cards.owedDue', {
                        amount: money(owedCents),
                        date: formatDate(owedDueOn, locale),
                      })
                    : t('cards.owed', { amount: money(owedCents) })}
                </span>
              )}
              {usage !== null && account.creditLimitCents && (
                <span className="card-face-limit">
                  <span className="card-limit" aria-hidden="true">
                    <span
                      className={usage > 1 ? 'over-limit' : undefined}
                      style={{ width: `${Math.min(1, usage) * 100}%` }}
                    />
                  </span>
                  <span className="muted money">
                    {t('cards.limit', {
                      used: money(usedCents),
                      limit: money(account.creditLimitCents),
                    })}
                  </span>
                </span>
              )}
              {bars.length > 1 && <Bills bars={bars} locale={locale} money={money} />}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function Bills({
  bars,
  locale,
  money,
}: {
  bars: CardBar[];
  locale: string;
  money: (cents: number) => string;
}) {
  const { t } = useSettings();
  const largest = Math.max(1, ...bars.map((bar) => bar.totalCents + bar.committedCents));
  const height = (cents: number) => `${(Math.max(0, cents) / largest) * 100}%`;
  return (
    <span className="card-bills">
      {bars.map((bar) => {
        const total = money(bar.totalCents + bar.committedCents);
        const label = t(`cards.bar.${bar.kind}`, {
          month: formatMonthName(bar.on, locale),
          amount: total,
        });
        return (
          <span key={`${bar.kind}-${bar.on}`} className="card-bill" title={label}>
            <span className="visually-hidden">{label}</span>
            <span className="card-bill-bar" data-kind={bar.kind} aria-hidden="true">
              <span
                className="card-bill-committed"
                style={{ height: height(bar.committedCents) }}
              />
              <span className="card-bill-total" style={{ height: height(bar.totalCents) }} />
            </span>
            <span className="muted" aria-hidden="true">
              {formatMonthName(bar.on, locale).slice(0, 3)}
            </span>
          </span>
        );
      })}
    </span>
  );
}
