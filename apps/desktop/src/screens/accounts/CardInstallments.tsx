import { formatMoney } from '@lume/core';
import type { Account } from '@lume/db';
import { useInstallments, useSettings } from '@lume/ui';
import { formatMonth, formatMonthName } from '../../format';

export function CardInstallments({ account }: { account: Account }) {
  const { t, settings } = useSettings();
  const { purchases, bills, totalCents } = useInstallments(account);
  const locale = settings.locale;
  const money = (cents: number) => formatMoney(cents, { locale });
  if (purchases.length === 0) {
    return null;
  }
  const largest = Math.max(...bills.map((bill) => bill.totalCents));

  return (
    <section className="card-installments" aria-labelledby="card-installments-title">
      <h2 id="card-installments-title">
        <span>{t('installments.title')}</span>
        <span className="money">{money(totalCents)}</span>
      </h2>
      <p className="muted">{t('installments.hint')}</p>
      <ul className="installment-bills">
        {bills.map((bill) => (
          <li key={bill.on}>
            <span className="muted">{formatMonth(bill.on, locale)}</span>
            <span className="installment-bar" aria-hidden="true">
              <span style={{ width: `${(bill.totalCents / largest) * 100}%` }} />
            </span>
            <span className="money">{money(bill.totalCents)}</span>
          </li>
        ))}
      </ul>
      <ul className="installment-purchases">
        {purchases.map((purchase) => (
          <li key={purchase.id}>
            <span>
              {purchase.description}
              <span className="muted">
                {t(purchase.upcoming.length === 1 ? 'installments.leftOne' : 'installments.left', {
                  count: purchase.upcoming.length,
                  month: formatMonthName(purchase.upcoming.at(-1) ?? '', locale),
                })}
              </span>
            </span>
            <span className="money">{money(purchase.installmentCents)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
