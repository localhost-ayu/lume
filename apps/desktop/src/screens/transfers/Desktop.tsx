import { formatMoney, transferPairKey, type TransferReason } from '@lume/core';
import {
  accountLabel,
  accountPaletteSize,
  categoryColor,
  useAccounts,
  useActivePreset,
  useSettings,
  useSplitCandidates,
  useTransferPairs,
  type TransferPairView,
  useDelayedFlag,
} from '@lume/ui';
import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { formatDate, formatMonthName } from '../../format';
import { ListSkeleton } from '../../shell/ListSkeleton';
import { SplitPanel } from './SplitPanel';

type Props = { onBack: () => void };

type Resolved = {
  pair: TransferPairView;
  outcome: 'joined' | 'rejected';
  undo: () => Promise<void>;
};

export function TransfersDesktop({ onBack }: Props) {
  const { t, settings } = useSettings();
  const preset = useActivePreset();
  const transfers = useTransferPairs();
  const slow = useDelayedFlag(transfers.loading);
  const split = useSplitCandidates();
  const { data: accounts = [] } = useAccounts(true);
  const [resolved, setResolved] = useState<Resolved[]>([]);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const locale = settings.locale;
  const money = (cents: number) => formatMoney(cents, { locale });

  const accountView = (id: string) => {
    const index = accounts.findIndex((account) => account.id === id);
    const account = accounts[index];
    const stored = Number(account?.color);
    const colorIndex =
      account?.color != null && Number.isInteger(stored) ? stored : index % accountPaletteSize;
    return {
      name: account ? accountLabel(account) : '',
      color: categoryColor(preset, Math.max(colorIndex, 0)),
    };
  };

  const resolvedKeys = new Set(resolved.map((item) => transferPairKey(item.pair)));
  const pending = transfers.pairs.filter((pair) => !resolvedKeys.has(transferPairKey(pair)));
  const chosen =
    split.expenses.find((transaction) => transaction.id === chosenId) ?? split.suggested;
  const options =
    chosen && !split.candidates.includes(chosen) ? [chosen, ...split.candidates] : split.candidates;

  if (chosenId === null && split.suggested) {
    setChosenId(split.suggested.id);
  }

  async function decide(pair: TransferPairView, outcome: Resolved['outcome']) {
    const undo = await (outcome === 'joined' ? transfers.join(pair) : transfers.reject(pair));
    setResolved((current) => [...current, { pair, outcome, undo }]);
  }

  async function undo(item: Resolved) {
    await item.undo();
    setResolved((current) => current.filter((entry) => entry !== item));
  }

  function reason(item: TransferReason) {
    return item.kind === 'daysApart'
      ? t('transfers.reason.daysApart', { days: item.days })
      : t(`transfers.reason.${item.kind}`);
  }

  function side(id: string, accountId: string, date: string, description: string, cents: number) {
    const account = accountView(accountId);
    return (
      <div className="pair-side" key={id}>
        <p className="pair-account muted">
          <span className="pair-dot" style={{ background: account.color }} />
          {account.name} · {formatDate(date, locale)}
        </p>
        <p className="money pair-amount">
          {cents < 0 ? '−' : '+'}
          {money(Math.abs(cents))}
        </p>
        <p className="money muted pair-raw">{description}</p>
      </div>
    );
  }

  function card(pair: TransferPairView, done?: Resolved) {
    const joined = done?.outcome === 'joined';
    return (
      <article
        key={transferPairKey(pair)}
        className="pair-card rise"
        data-state={done?.outcome ?? 'pending'}
        aria-label={t('transfers.pair', {
          from: accountView(pair.outgoing.accountId).name,
          to: accountView(pair.incoming.accountId).name,
          amount: money(pair.amountCents),
        })}
      >
        <div className="pair-sides">
          {side(
            pair.outgoingId,
            pair.outgoing.accountId,
            pair.outgoing.occurredOn,
            pair.outgoing.description,
            -pair.amountCents,
          )}
          <svg className="pair-arc" aria-hidden="true" viewBox="0 0 96 60" width="96" height="60">
            <path
              d="M2 30 C 30 2, 66 2, 94 30"
              fill="none"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <circle cx="48" cy="9" r={joined ? 5 : 3} />
          </svg>
          {side(
            pair.incomingId,
            pair.incoming.accountId,
            pair.incoming.occurredOn,
            pair.incoming.description,
            pair.amountCents,
          )}
        </div>
        <div className="pair-foot">
          <span className="pair-reasons">
            {pair.reasons.map((item) => (
              <span key={item.kind} data-strong={item.kind !== 'daysApart' || undefined}>
                {reason(item)}
              </span>
            ))}
          </span>
          {done ? (
            <>
              <span className="pair-done pop">
                {joined
                  ? t('transfers.joined', { amount: money(pair.amountCents) })
                  : t('transfers.rejected')}
              </span>
              <button className="link-button" type="button" onClick={() => void undo(done)}>
                {t('toast.undo')}
              </button>
            </>
          ) : (
            <>
              <button
                className="button"
                data-variant="ghost-border"
                type="button"
                onClick={() => void decide(pair, 'rejected')}
              >
                {t('transfers.reject')}
              </button>
              <button
                className="button"
                data-variant="ink"
                type="button"
                onClick={() => void decide(pair, 'joined')}
              >
                {t('transfers.join')}
              </button>
            </>
          )}
        </div>
      </article>
    );
  }

  const chosenAccount = chosen ? accountView(chosen.accountId) : null;

  return (
    <div className="page transfers-screen">
      <header className="screen-hero transfers-hero">
        <div>
          <p className="crumbs muted">
            <button className="link-button" type="button" onClick={onBack}>
              {t('nav.transactions')}
            </button>{' '}
            / {t('transfers.crumb')}
          </p>
          <h1 className="screen-heading">{t('transfers.heading')}</h1>
        </div>
        <div className="transfers-spent">
          <p className="muted">
            {t('transfers.realSpent', { month: formatMonthName(transfers.month.start, locale) })}
          </p>
          <p className="money transfers-spent-value">{money(transfers.spentCents)}</p>
          <p className="money" data-moved={transfers.movedCents > 0 || undefined}>
            {transfers.movedCents > 0
              ? t('transfers.moved', { amount: money(transfers.movedCents) })
              : t('transfers.notMoved')}
          </p>
        </div>
      </header>

      <div className="transfers-layout">
        <section className="transfers-pairs" aria-label={t('transfers.section')}>
          <div className="transfers-title">
            <h2>{t('transfers.found')}</h2>
            <span className="muted">
              {pending.length > 0
                ? t('transfers.waiting', { count: pending.length })
                : t('transfers.resolved')}
            </span>
          </div>
          {transfers.error ? (
            <p className="muted">{t('transfers.error')}</p>
          ) : slow ? (
            <ListSkeleton rows={3} height={64} />
          ) : pending.length === 0 && resolved.length === 0 && !transfers.loading ? (
            <p className="panel empty">{t('transfers.empty')}</p>
          ) : (
            <>
              {pending.map((pair) => card(pair))}
              {resolved.map((item) => card(item.pair, item))}
            </>
          )}
          {transfers.flows.length > 0 && (
            <section className="transfer-flows" aria-labelledby="transfer-flows-title">
              <h2 id="transfer-flows-title">
                {t('transfers.flows', { month: formatMonthName(transfers.month.start, locale) })}
              </h2>
              <ul>
                {transfers.flows.map((flow) => {
                  const from = accountView(flow.fromId);
                  const to = accountView(flow.toId);
                  return (
                    <li key={`${flow.fromId}-${flow.toId}`}>
                      <span className="pair-dot" style={{ background: from.color }} />
                      <span>{from.name}</span>
                      <ArrowRight size={14} role="img" aria-label="→" />
                      <span className="pair-dot" style={{ background: to.color }} />
                      <span>{to.name}</span>
                      <span className="muted transfer-flow-count">
                        {t(flow.count === 1 ? 'transfers.flowOne' : 'transfers.flowMany', {
                          count: flow.count,
                        })}
                      </span>
                      <span className="money">{money(flow.totalCents)}</span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          <p className="muted transfers-explain">{t('transfers.explain')}</p>
        </section>

        <section className="split-panel" aria-label={t('split.section')}>
          {chosen && chosenAccount ? (
            <>
              <div>
                <p className="muted split-meta">
                  {t('split.meta', {
                    date: formatDate(chosen.occurredOn, locale),
                    account: chosenAccount.name,
                  })}
                </p>
                <div className="split-title">
                  <h2>{chosen.description}</h2>
                  <span className="money">{money(Math.abs(chosen.amountCents))}</span>
                </div>
                <select
                  className="select split-picker"
                  aria-label={t('split.pick')}
                  value={chosen.id}
                  onChange={(event) => setChosenId(event.target.value)}
                >
                  {options.map((transaction) => (
                    <option key={transaction.id} value={transaction.id}>
                      {t('split.pickOption', {
                        description: transaction.description,
                        amount: money(Math.abs(transaction.amountCents)),
                        date: formatDate(transaction.occurredOn, locale),
                      })}
                    </option>
                  ))}
                </select>
              </div>
              <SplitPanel key={chosen.id} transaction={chosen} templates={split.templates} />
            </>
          ) : (
            !split.loading && <p className="muted">{t('split.empty')}</p>
          )}
        </section>
      </div>
    </div>
  );
}
