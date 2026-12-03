import { parseMoney } from '@lume/core';
import type { Account } from '@lume/db';
import { useSettings, useStore } from '@lume/ui';
import { useState } from 'react';
import { centsToInput } from '../../format';

const monthDays = Array.from({ length: 31 }, (_, index) => index + 1);

function parseDay(value: string): number | null {
  return value ? Number(value) : null;
}

export function CardDetailsFields({ account }: { account: Account }) {
  const { t, settings } = useSettings();
  const store = useStore();
  const [limit, setLimit] = useState(
    account.creditLimitCents === null
      ? ''
      : centsToInput(account.creditLimitCents, settings.locale),
  );
  const [limitInvalid, setLimitInvalid] = useState(false);

  function saveLimit() {
    if (!limit.trim()) {
      setLimitInvalid(false);
      void store.accounts.setCardDetails(account.id, { creditLimitCents: null });
      return;
    }
    const cents = parseMoney(limit);
    if (cents === null || cents <= 0) {
      setLimitInvalid(true);
      return;
    }
    setLimitInvalid(false);
    void store.accounts.setCardDetails(account.id, { creditLimitCents: cents });
  }

  return (
    <div className="card-details">
      <label className="field">
        <span>{t('card.limit')}</span>
        <input
          className="input money"
          inputMode="decimal"
          placeholder="0,00"
          aria-invalid={limitInvalid}
          value={limit}
          onChange={(event) => setLimit(event.target.value)}
          onBlur={saveLimit}
        />
        {limitInvalid && <span className="error-text">{t('card.limitInvalid')}</span>}
      </label>
      <label className="field">
        <span>{t('card.closingDay')}</span>
        <select
          className="select"
          value={account.closingDay ?? ''}
          onChange={(event) =>
            void store.accounts.setCardDetails(account.id, {
              closingDay: parseDay(event.target.value),
            })
          }
        >
          <option value="">{t('card.dayUnset')}</option>
          {monthDays.map((day) => (
            <option key={day} value={day}>
              {day}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>{t('card.dueDay')}</span>
        <select
          className="select"
          value={account.dueDay ?? ''}
          onChange={(event) =>
            void store.accounts.setCardDetails(account.id, {
              dueDay: parseDay(event.target.value),
            })
          }
        >
          <option value="">{t('card.dayUnset')}</option>
          {monthDays.map((day) => (
            <option key={day} value={day}>
              {day}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
