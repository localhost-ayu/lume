import { balanceTolerance, formatMoney } from '@lume/core';
import type { Account, CheckHistoryItem } from '@lume/db';
import { useBalanceHistory, useCategories, useSettings, useStore } from '@lume/ui';
import { Trash2 } from 'lucide-react';
import { formatDate } from '../../format';
import { useToast } from '../../shell/useToast';

function yieldToRecord(item: CheckHistoryItem): number {
  if (item.previousOn === null || item.estimatedYieldCents === null) {
    return 0;
  }
  if (item.differenceCents <= balanceTolerance || item.estimatedYieldCents <= 0) {
    return 0;
  }
  return Math.min(item.differenceCents, item.estimatedYieldCents);
}

export function BalanceHistory({ account }: { account: Account }) {
  const { t, settings } = useSettings();
  const store = useStore();
  const toast = useToast();
  const locale = settings.locale;
  const { data: items = [] } = useBalanceHistory(account.id);
  const { data: categories = [] } = useCategories();
  const yieldCategory = categories.find((category) => category.key === 'yield') ?? null;
  const money = (cents: number) => formatMoney(cents, { locale });

  if (items.length === 0) {
    return null;
  }

  function gapText(item: CheckHistoryItem): string {
    if (item.previousOn === null) {
      return t('balanceHistory.start');
    }
    if (Math.abs(item.differenceCents) <= balanceTolerance) {
      return t('balanceHistory.matched');
    }
    const amount = money(Math.abs(item.differenceCents));
    return t(item.differenceCents > 0 ? 'balanceHistory.more' : 'balanceHistory.less', {
      amount,
      date: formatDate(item.previousOn, locale),
    });
  }

  async function remove(item: CheckHistoryItem) {
    await store.balanceChecks.remove(item.id);
    toast({
      message: t('balanceHistory.removed', { date: formatDate(item.checkedOn, locale) }),
      action: { label: t('toast.undo'), run: () => store.balanceChecks.restore(item.id) },
    });
  }

  async function recordYield(item: CheckHistoryItem, cents: number) {
    const transactionId = await store.transactions.create({
      accountId: account.id,
      categoryId: yieldCategory?.id ?? null,
      occurredOn: item.checkedOn,
      amountCents: cents,
      description: t('balanceHistory.yieldDescription'),
    });
    await store.balanceChecks.explain(item.id, cents);
    toast({
      message: t('balanceHistory.yieldRecorded', { amount: money(cents) }),
      action: {
        label: t('toast.undo'),
        run: async () => {
          await store.transactions.remove(transactionId);
          await store.balanceChecks.explain(item.id, -cents);
        },
      },
    });
  }

  return (
    <section className="balance-history" aria-label={t('balanceHistory.title')}>
      <h3>{t('balanceHistory.title')}</h3>
      <ul>
        {items.map((item) => {
          const yieldCents = yieldToRecord(item);
          return (
            <li key={item.id}>
              <span className="balance-history-date">{formatDate(item.checkedOn, locale)}</span>
              <span className="balance-history-what">
                <span>
                  <span className="money">{money(item.amountCents)}</span>
                  <span className="muted"> · {t(`balanceHistory.source.${item.source}`)}</span>
                </span>
                <span className="muted">{gapText(item)}</span>
                {yieldCents > 0 && (
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => void recordYield(item, yieldCents)}
                  >
                    {t('balanceHistory.recordYield', { amount: money(yieldCents) })}
                  </button>
                )}
              </span>
              <button
                type="button"
                className="icon-button"
                aria-label={t('balanceHistory.remove', {
                  date: formatDate(item.checkedOn, locale),
                })}
                onClick={() => void remove(item)}
              >
                <Trash2 size={14} aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
