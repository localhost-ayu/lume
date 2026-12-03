import { toIsoDate, withBillingDay } from '@lume/core';
import { Money, useRecurrences, useSettings, useStore } from '@lume/ui';
import { formatDate } from '../../format';

const monthDays = Array.from({ length: 31 }, (_, index) => index + 1);

export function RecurrencesSection() {
  const { t, settings } = useSettings();
  const store = useStore();
  const { data: recurrences = [] } = useRecurrences();
  const today = toIsoDate(new Date());

  return (
    <section>
      <h2>{t('recurrences.title')}</h2>
      {recurrences.length === 0 ? (
        <p className="muted">{t('recurrences.empty')}</p>
      ) : (
        <ul className="list-editor recurrence-list">
          {recurrences.map((recurrence) => {
            const paused = recurrence.status === 'paused';
            return (
              <li key={recurrence.id} data-paused={paused}>
                <strong className="recurrence-name">{recurrence.description}</strong>
                <span className="muted">
                  {t(`cadence.${recurrence.cadence}`)} ·{' '}
                  {paused
                    ? t('recurrences.paused')
                    : t('recurrences.next', {
                        date: formatDate(recurrence.nextExpectedOn, settings.locale),
                      })}
                </span>
                <Money cents={recurrence.expectedAmountCents} signed />
                {recurrence.cadence === 'monthly' && !paused && (
                  <select
                    className="select"
                    aria-label={t('recurrences.billingDay', { name: recurrence.description })}
                    value={Number(recurrence.nextExpectedOn.slice(8, 10))}
                    onChange={(event) =>
                      void store.recurrences.setNextDate(
                        recurrence.id,
                        withBillingDay(
                          recurrence.nextExpectedOn,
                          Number(event.target.value),
                          today,
                        ),
                      )
                    }
                  >
                    {monthDays.map((day) => (
                      <option key={day} value={day}>
                        {t('recurrences.onDay', { day })}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  className="button"
                  data-variant="ghost"
                  type="button"
                  onClick={() =>
                    void store.recurrences.setStatus(
                      recurrence.id,
                      paused ? 'active' : 'paused',
                      today,
                    )
                  }
                >
                  {t(paused ? 'recurrences.resume' : 'recurrences.pause')}
                </button>
                <button
                  className="button"
                  data-variant="ghost"
                  type="button"
                  onClick={() => void store.recurrences.setStatus(recurrence.id, 'ended', today)}
                >
                  {t('recurrences.end')}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
