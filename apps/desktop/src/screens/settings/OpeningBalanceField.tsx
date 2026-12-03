import { parseMoney } from '@lume/core';
import type { Account } from '@lume/db';
import { useSettings, useStore } from '@lume/ui';
import { useState } from 'react';
import { centsToInput } from '../../format';

function parseSignedMoney(text: string): number | null {
  const trimmed = text.trim();
  const negative = trimmed.startsWith('-');
  const cents = parseMoney(negative ? trimmed.slice(1) : trimmed);
  return cents === null ? null : negative ? -cents : cents;
}

function toInput(cents: number, locale: string): string {
  return `${cents < 0 ? '-' : ''}${centsToInput(cents, locale)}`;
}

export function OpeningBalanceField({ account }: { account: Account }) {
  const { t, settings } = useSettings();
  const store = useStore();
  const [value, setValue] = useState(toInput(account.openingBalanceCents, settings.locale));
  const [invalid, setInvalid] = useState(false);

  function save() {
    const cents = value.trim() ? parseSignedMoney(value) : 0;
    if (cents === null) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    if (cents !== account.openingBalanceCents) {
      void store.accounts.setOpeningBalance(account.id, cents);
    }
  }

  return (
    <label className="field opening-balance">
      <span>{t('account.openingBalance')}</span>
      <input
        className="input money"
        inputMode="decimal"
        placeholder="0,00"
        aria-invalid={invalid}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onBlur={save}
      />
      {invalid && <span className="error-text">{t('account.openingBalanceInvalid')}</span>}
    </label>
  );
}
