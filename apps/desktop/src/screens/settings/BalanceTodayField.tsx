import { formatMoney, parseMoney, toIsoDate } from '@lume/core';
import type { Account } from '@lume/db';
import { useAccountBalances, useSettings, useStore } from '@lume/ui';
import { useState } from 'react';
import { centsToInput } from '../../format';
import { useToast } from '../../shell/useToast';

function parseSignedMoney(text: string): number | null {
  const trimmed = text.trim();
  const negative = trimmed.startsWith('-');
  const cents = parseMoney(negative ? trimmed.slice(1) : trimmed);
  return cents === null ? null : negative ? -cents : cents;
}

function toInput(cents: number, locale: string): string {
  return `${cents < 0 ? '-' : ''}${centsToInput(cents, locale)}`;
}

export function BalanceTodayField({ account }: { account: Account }) {
  const { t, settings } = useSettings();
  const store = useStore();
  const toast = useToast();
  const today = toIsoDate(new Date());
  const { data: balances } = useAccountBalances(today);
  const currentCents = balances?.get(account.id) ?? 0;
  const [value, setValue] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);

  async function save() {
    if (value === null) {
      return;
    }
    const cents = value.trim() ? parseSignedMoney(value) : null;
    if (cents === null) {
      setInvalid(value.trim() !== '');
      return;
    }
    setInvalid(false);
    setValue(null);
    if (cents === currentCents) {
      return;
    }
    const recorded = await store.balanceChecks.record({
      accountId: account.id,
      checkedOn: today,
      amountCents: cents,
      source: 'user',
    });
    toast({
      message: t('accounts.check.valueSet', {
        amount: formatMoney(cents, { locale: settings.locale }),
      }),
      action: { label: t('toast.undo'), run: () => store.balanceChecks.remove(recorded.id) },
    });
  }

  return (
    <label className="field balance-today">
      <span>{t('account.balanceToday')}</span>
      <input
        className="input money"
        inputMode="decimal"
        placeholder="0,00"
        aria-invalid={invalid}
        value={value ?? toInput(currentCents, settings.locale)}
        onChange={(event) => setValue(event.target.value)}
        onBlur={() => void save()}
      />
      {invalid ? (
        <span className="error-text">{t('account.openingBalanceInvalid')}</span>
      ) : (
        <span className="muted">{t('account.balanceTodayHint')}</span>
      )}
    </label>
  );
}
