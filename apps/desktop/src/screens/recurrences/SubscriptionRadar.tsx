import { formatMoney } from '@lume/core';
import { useAccountLookup, useSettings, type useRecurrenceMonth } from '@lume/ui';

type Radar = ReturnType<typeof useRecurrenceMonth>['radar'];

export function SubscriptionRadar({ radar }: { radar: Radar }) {
  const { t, settings } = useSettings();
  const accounts = useAccountLookup();
  const money = (cents: number) => formatMoney(cents, { locale: settings.locale });
  if (radar.items.length === 0) {
    return null;
  }

  return (
    <section className="radar" aria-labelledby="radar-title">
      <h2 id="radar-title" className="rec-group-title">
        {t('radar.title')}
      </h2>
      <p className="radar-total">
        <span className="money">{money(radar.yearlyCents)}</span>{' '}
        <span className="muted">{t('radar.total', { amount: money(radar.monthlyCents) })}</span>
      </p>
      <ul className="rec-list">
        {radar.items.map((item) => (
          <li key={item.name} className="radar-item">
            <span>
              {item.name}
              {item.recurrences.length > 1 && (
                <span className="rec-note" data-attention>
                  {t('radar.repeated', {
                    count: item.recurrences.length,
                    accounts: [
                      ...new Set(
                        item.recurrences.map(
                          (recurrence) => accounts.get(recurrence.accountId)?.name ?? '',
                        ),
                      ),
                    ].join(', '),
                  })}
                </span>
              )}
            </span>
            <span className="muted">{t('radar.perYear', { amount: money(item.yearlyCents) })}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
