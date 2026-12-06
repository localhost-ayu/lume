import { addDays, formatMoney, parseMoney, type GapCause } from '@lume/core';
import type { Account, ImportBatch } from '@lume/db';
import { useAccountCheck, useSettings } from '@lume/ui';
import { Check, FileText } from 'lucide-react';
import { useState } from 'react';
import { formatDate } from '../../format';
import { useToast } from '../../shell/useToast';

type Props = {
  account: Account;
  otherAccounts: Account[];
  onImport: (accountId: string) => void;
};

function CurrentValueField({ onSave }: { onSave: (cents: number) => Promise<void> }) {
  const { t } = useSettings();
  const [value, setValue] = useState('');
  const [invalid, setInvalid] = useState(false);

  function save() {
    if (!value.trim()) {
      return;
    }
    const cents = parseMoney(value);
    setInvalid(cents === null);
    if (cents !== null) {
      void onSave(cents).then(() => setValue(''));
    }
  }

  return (
    <label className="field">
      <span>{t('accounts.check.currentValue')}</span>
      <input
        className="input money"
        inputMode="decimal"
        placeholder="0,00"
        aria-invalid={invalid}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onBlur={save}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.currentTarget.blur();
          }
        }}
      />
      {invalid && <span className="error-text">{t('account.openingBalanceInvalid')}</span>}
    </label>
  );
}

function CauseText({ cause }: { cause: GapCause }) {
  const { t, settings } = useSettings();
  const locale = settings.locale;
  if (cause.kind === 'missing-period') {
    return (
      <>
        {t('accounts.check.missing', {
          start: formatDate(cause.range.start, locale),
          end: formatDate(addDays(cause.range.end, -1), locale),
        })}
      </>
    );
  }
  if (cause.kind === 'earlier-bill') {
    return (
      <>
        {t('accounts.check.earlierBill', {
          amount: formatMoney(cause.paymentCents, { locale }),
        })}
      </>
    );
  }
  return <>{t(cause.fromStatement ? 'accounts.check.fromStatement' : 'accounts.check.opening')}</>;
}

function ImportItem({
  batch,
  otherAccounts,
  onMove,
}: {
  batch: ImportBatch;
  otherAccounts: Account[];
  onMove: (accountId: string) => void;
}) {
  const { t, settings } = useSettings();
  const locale = settings.locale;
  const when = batch.period
    ? `${formatDate(batch.period.start, locale)} – ${formatDate(addDays(batch.period.end, -1), locale)}`
    : formatDate((batch.committedAt ?? batch.createdAt).slice(0, 10), locale);
  return (
    <li>
      <FileText size={14} aria-hidden="true" />
      <span className="account-import-name">
        <span>{batch.fileName}</span>
        <span className="muted">
          {when} ·{' '}
          {batch.rowCount === 1
            ? t('accounts.check.importRowsOne')
            : t('accounts.check.importRows', { count: batch.rowCount })}
        </span>
      </span>
      {otherAccounts.length > 0 && (
        <select
          className="cell-select"
          value=""
          aria-label={t('accounts.check.moveImport', { file: batch.fileName })}
          onChange={(event) => event.target.value && onMove(event.target.value)}
        >
          <option value="">{t('accounts.check.moveTo')}</option>
          {otherAccounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
            </option>
          ))}
        </select>
      )}
    </li>
  );
}

export function AccountCheck({ account, otherAccounts, onImport }: Props) {
  const { t, settings } = useSettings();
  const toast = useToast();
  const locale = settings.locale;
  const state = useAccountCheck(account);
  const money = (cents: number) => formatMoney(cents, { locale });

  async function applyOpening(cents: number) {
    const previous = account.openingBalanceCents;
    await state.setOpening(cents);
    toast({
      message: t('accounts.check.openingSet', { amount: money(cents) }),
      action: { label: t('toast.undo'), run: () => state.setOpening(previous) },
    });
  }

  async function moveImport(batch: ImportBatch, accountId: string) {
    const from = await state.moveImport(batch.id, accountId);
    toast({
      message: t('accounts.check.moved', {
        file: batch.fileName,
        account: otherAccounts.find((other) => other.id === accountId)?.name ?? '',
      }),
      action: {
        label: t('toast.undo'),
        run: async () => {
          await state.moveImport(batch.id, from);
        },
      },
    });
  }

  if (state.loading) {
    return null;
  }

  const { bank, check } = state;
  return (
    <section className="account-check" aria-label={t('accounts.check.title')}>
      <h3>{t('accounts.check.title')}</h3>
      {bank && check?.matches && (
        <p className="account-check-ok">
          <Check size={14} aria-hidden="true" />
          {t('accounts.check.matches', {
            amount: money(bank.cents),
            date: formatDate(bank.on, locale),
          })}
        </p>
      )}
      {bank && check && !check.matches && (
        <>
          <p>
            {t('accounts.check.differs', {
              bank: money(bank.cents),
              lume: money(state.lumeCents),
              date: formatDate(bank.on, locale),
            })}
          </p>
          <ul className="account-check-causes">
            {check.causes.map((cause) => (
              <li key={cause.kind === 'missing-period' ? cause.range.start : cause.kind}>
                <span>
                  <CauseText cause={cause} />
                </span>
                {cause.kind === 'missing-period' ? (
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => onImport(account.id)}
                  >
                    {t('accounts.importHere')}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="button"
                    data-variant="ghost-border"
                    onClick={() => void applyOpening(cause.suggestedOpeningCents)}
                  >
                    {t('accounts.check.useOpening', {
                      from: money(account.openingBalanceCents),
                      to: money(cause.suggestedOpeningCents),
                    })}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {!bank && account.kind === 'savings' && (
        <CurrentValueField
          onSave={async (cents) => {
            const previous = account.openingBalanceCents;
            await state.setCurrentValue(cents);
            toast({
              message: t('accounts.check.valueSet', { amount: money(cents) }),
              action: { label: t('toast.undo'), run: () => state.setOpening(previous) },
            });
          }}
        />
      )}
      {!bank && account.kind !== 'savings' && state.imports.length > 0 && (
        <p className="muted">{t('accounts.check.noBalance')}</p>
      )}
      {state.imports.length > 0 && (
        <>
          <h4 className="muted">{t('accounts.check.imports')}</h4>
          <ul className="account-imports">
            {state.imports.map((batch) => (
              <ImportItem
                key={batch.id}
                batch={batch}
                otherAccounts={otherAccounts}
                onMove={(accountId) => void moveImport(batch, accountId)}
              />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
