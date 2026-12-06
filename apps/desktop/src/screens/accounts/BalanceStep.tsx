import { findYieldProduct, formatMoney, parseMoney, yieldProducts } from '@lume/core';
import type { Account } from '@lume/db';
import {
  useAccountBalances,
  useBalanceReminders,
  useSettings,
  useStore,
  type BalanceEntry,
} from '@lume/ui';
import { useState, type FormEvent } from 'react';
import { useToast } from '../../shell/useToast';

const monthDays = Array.from({ length: 31 }, (_, index) => index + 1);

type Props = {
  accounts: Account[];
  onClose: () => void;
};

function hintKey(account: Account) {
  if (account.kind === 'credit_card') {
    return 'balanceStep.hint.card' as const;
  }
  return account.kind === 'savings'
    ? ('balanceStep.hint.savings' as const)
    : ('balanceStep.hint.account' as const);
}

function toCents(text: string, account: Account): number | null {
  const trimmed = text.trim();
  if (!trimmed) {
    return null;
  }
  const negative = trimmed.startsWith('-');
  const cents = parseMoney(negative ? trimmed.slice(1) : trimmed);
  if (cents === null) {
    return null;
  }
  if (account.kind === 'credit_card') {
    return -cents;
  }
  return negative ? -cents : cents;
}

function AccountRow({
  account,
  lumeCents,
  value,
  onChange,
}: {
  account: Account;
  lumeCents: number;
  value: string;
  onChange: (value: string) => void;
}) {
  const { t, settings } = useSettings();
  const store = useStore();
  const locale = settings.locale;
  const isCard = account.kind === 'credit_card';
  const invalid = value.trim() !== '' && toCents(value, account) === null;
  const product = findYieldProduct(account.yieldProduct);

  return (
    <li className="balance-step-row">
      <label className="field">
        <span>{account.name}</span>
        <input
          className="input money"
          inputMode="decimal"
          placeholder={formatMoney(isCard ? Math.abs(lumeCents) : lumeCents, { locale })}
          aria-invalid={invalid}
          aria-describedby={`balance-hint-${account.id}`}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <span className="muted" id={`balance-hint-${account.id}`}>
          {t(hintKey(account))}
        </span>
      </label>
      {isCard ? (
        <div className="balance-step-extra">
          {(['closingDay', 'dueDay'] as const).map((field) => (
            <label key={field} className="field">
              <span>{t(field === 'closingDay' ? 'card.closingDay' : 'card.dueDay')}</span>
              <select
                className="select"
                value={account[field] ?? ''}
                onChange={(event) => {
                  const day = event.target.value ? Number(event.target.value) : null;
                  void store.accounts.setCardDetails(
                    account.id,
                    field === 'closingDay' ? { closingDay: day } : { dueDay: day },
                  );
                }}
              >
                <option value="">{t('balanceStep.dayUnknown')}</option>
                {monthDays.map((day) => (
                  <option key={day} value={day}>
                    {day}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      ) : (
        <div className="balance-step-extra">
          <label className="field">
            <span>{t('yield.label')}</span>
            <select
              className="select"
              value={product?.id ?? (account.yieldCdiPercent ? 'custom' : 'none')}
              onChange={(event) => {
                const picked = findYieldProduct(event.target.value);
                void store.accounts.update(account.id, {
                  yieldProduct: picked?.id ?? null,
                  yieldCdiPercent: picked?.cdiPercent ?? null,
                });
              }}
            >
              <option value="none">{t('yield.none')}</option>
              {yieldProducts.map((item) => (
                <option key={item.id} value={item.id}>
                  {t(`yield.product.${item.id}`)}
                </option>
              ))}
              {!product && account.yieldCdiPercent ? (
                <option value="custom">
                  {t('balanceStep.customYield', { percent: account.yieldCdiPercent })}
                </option>
              ) : null}
            </select>
          </label>
        </div>
      )}
    </li>
  );
}

export function BalanceStep({ accounts, onClose }: Props) {
  const { t } = useSettings();
  const toast = useToast();
  const reminders = useBalanceReminders();
  const { data: balances } = useAccountBalances();
  const [values, setValues] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const entries: BalanceEntry[] = accounts.flatMap((account) => {
    const cents = toCents(values[account.id] ?? '', account);
    return cents === null ? [] : [{ accountId: account.id, cents }];
  });
  const hasInvalid = accounts.some(
    (account) =>
      (values[account.id] ?? '').trim() !== '' &&
      toCents(values[account.id] ?? '', account) === null,
  );

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (hasInvalid || saving) {
      return;
    }
    setSaving(true);
    const left = accounts
      .map((account) => account.id)
      .filter((id) => !entries.some((entry) => entry.accountId === id));
    const undo = entries.length > 0 ? await reminders.save(entries) : null;
    if (left.length > 0) {
      await reminders.skip(left);
    }
    setSaving(false);
    onClose();
    if (undo) {
      toast({
        message:
          entries.length === 1
            ? t('balanceStep.savedOne')
            : t('balanceStep.saved', { count: entries.length }),
        action: { label: t('toast.undo'), run: undo },
      });
    }
  }

  async function skipAll() {
    await reminders.skip(accounts.map((account) => account.id));
    onClose();
  }

  return (
    <form className="overlay-body balance-step" onSubmit={(event) => void submit(event)}>
      <h2 className="detail-label">{t('balanceStep.title')}</h2>
      <p className="muted">{t('balanceStep.body')}</p>
      <ul className="balance-step-list">
        {accounts.map((account) => (
          <AccountRow
            key={account.id}
            account={account}
            lumeCents={balances?.get(account.id) ?? 0}
            value={values[account.id] ?? ''}
            onChange={(value) => setValues((current) => ({ ...current, [account.id]: value }))}
          />
        ))}
      </ul>
      <p className="muted balance-step-later">{t('balanceStep.later')}</p>
      <div className="overlay-footer">
        <button
          className="button push"
          data-variant="ghost"
          type="button"
          onClick={() => void skipAll()}
        >
          {t('balanceStep.skip')}
        </button>
        <button
          className="button"
          data-variant="ink"
          type="submit"
          disabled={hasInvalid || saving || entries.length === 0}
        >
          {t('balanceStep.save')}
        </button>
      </div>
    </form>
  );
}
