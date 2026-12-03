import {
  Money,
  useAccountLookup,
  useCategoryLookup,
  useInbox,
  usePendingMonthClose,
  useSettings,
  type CategoryView,
  type UncategorizedItem,
} from '@lume/ui';
import type { BillPayment } from '@lume/db';
import { useState } from 'react';
import { friendlyDescription } from '@lume/core';
import type { DateRange } from '@lume/core';
import {
  ArrowLeftRight,
  CalendarCheck,
  CalendarClock,
  CalendarX,
  CreditCard,
  FileText,
  Sparkles,
  Upload,
} from 'lucide-react';
import { formatDate, formatMonth, shortcutLabel } from '../../format';
import { useToast } from '../../shell/useToast';

type Props = {
  onReview: (batchId: string) => void;
  onImport: () => void;
  onCloseMonth: (range: DateRange) => void;
};

export function InboxDesktop({ onReview, onImport, onCloseMonth }: Props) {
  const { t, settings } = useSettings();
  const toast = useToast();
  const inbox = useInbox();
  const accounts = useAccountLookup();
  const { categories, byId } = useCategoryLookup();
  const pendingMonth = usePendingMonthClose();
  const count = inbox.count + (pendingMonth ? 1 : 0);
  const empty = !inbox.loading && count === 0;

  return (
    <div className="page inbox">
      <header className="page-header">
        <h1 className="page-title">{t('inbox.title')}</h1>
        {count > 0 && <span className="count-badge">{count}</span>}
        <button className="button push" type="button" onClick={onImport}>
          <Upload size={16} aria-hidden="true" />
          {t('import.button')}
          <span className="kbd">{shortcutLabel(settings.shortcuts.import)}</span>
        </button>
      </header>

      {inbox.error ? <p className="error-text">{t('app.loadError')}</p> : null}

      {empty && (
        <div className="panel empty inbox-empty">
          <span className="inbox-glow" aria-hidden="true" />
          <h2>{t('inbox.empty.title')}</h2>
          <p className="muted">{t('inbox.empty.body')}</p>
        </div>
      )}

      {pendingMonth && (
        <section className="inbox-section" aria-labelledby="inbox-month-close">
          <ul className="inbox-list">
            <li className="inbox-item inbox-month-close">
              <CalendarCheck size={18} strokeWidth={1.75} aria-hidden="true" />
              <div className="inbox-item-text">
                <strong id="inbox-month-close">
                  {t('inbox.monthClose', {
                    month: formatMonth(pendingMonth.start, settings.locale),
                  })}
                </strong>
                <span className="muted">{t('inbox.monthCloseMeta')}</span>
              </div>
              <button
                className="button"
                data-variant="primary"
                type="button"
                onClick={() => onCloseMonth(pendingMonth)}
              >
                {t('inbox.monthCloseOpen')}
              </button>
            </li>
          </ul>
        </section>
      )}

      {inbox.batches.length > 0 && (
        <section className="inbox-section" aria-labelledby="inbox-batches">
          <h2 id="inbox-batches" className="panel-title">
            {t('inbox.batches')}
          </h2>
          <ul className="inbox-list">
            {inbox.batches.map((batch) => (
              <li key={batch.id} className="inbox-item">
                <FileText size={18} strokeWidth={1.75} aria-hidden="true" />
                <div className="inbox-item-text">
                  <strong>{batch.fileName}</strong>
                  <span className="muted">
                    {t('inbox.batchMeta', {
                      account: accounts.get(batch.accountId)?.name ?? '',
                      count: batch.rowCount,
                      date: formatDate(batch.createdAt.slice(0, 10), settings.locale),
                    })}
                  </span>
                </div>
                <button
                  className="button"
                  type="button"
                  onClick={() => void inbox.discardBatch(batch.id)}
                >
                  {t('inbox.discard')}
                </button>
                <button
                  className="button"
                  data-variant="primary"
                  type="button"
                  onClick={() => onReview(batch.id)}
                >
                  {t('inbox.review')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {inbox.transfers.length > 0 && (
        <section className="inbox-section" aria-labelledby="inbox-transfers">
          <h2 id="inbox-transfers" className="panel-title">
            {t('inbox.transfers')}
          </h2>
          <ul className="inbox-list">
            {inbox.transfers.map((pair) => (
              <li key={`${pair.outgoingId}|${pair.incomingId}`} className="inbox-item">
                <ArrowLeftRight size={18} strokeWidth={1.75} aria-hidden="true" />
                <div className="inbox-item-text">
                  <strong>
                    {pair.outgoing.description} · {pair.incoming.description}
                  </strong>
                  <span className="muted">
                    {t('inbox.transferMeta', {
                      from: accounts.get(pair.outgoing.accountId)?.name ?? '',
                      to: accounts.get(pair.incoming.accountId)?.name ?? '',
                      date: formatDate(pair.outgoing.occurredOn, settings.locale),
                    })}
                  </span>
                </div>
                <Money cents={pair.amountCents} />
                <button
                  className="button"
                  data-variant="ghost"
                  type="button"
                  onClick={() => void inbox.dismissTransfer(pair)}
                >
                  {t('inbox.notTransfer')}
                </button>
                <button
                  className="button"
                  data-variant="primary"
                  type="button"
                  onClick={async () => {
                    await inbox.pairTransfer(pair);
                    toast({ message: t('inbox.paired') });
                  }}
                >
                  {t('inbox.pair')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {inbox.overdue.length > 0 && (
        <section className="inbox-section" aria-labelledby="inbox-overdue">
          <h2 id="inbox-overdue" className="panel-title">
            {t('inbox.overdue')}
          </h2>
          <ul className="inbox-list">
            {inbox.overdue.map((recurrence) => (
              <li key={recurrence.id} className="inbox-item">
                <CalendarX size={18} strokeWidth={1.75} aria-hidden="true" />
                <div className="inbox-item-text">
                  <strong>{recurrence.description}</strong>
                  <span className="muted">
                    {t('inbox.overdueMeta', {
                      date: formatDate(recurrence.nextExpectedOn, settings.locale),
                    })}
                  </span>
                </div>
                <Money cents={recurrence.expectedAmountCents} signed />
                <button
                  className="button"
                  data-variant="ghost"
                  type="button"
                  onClick={() => void inbox.endRecurrence(recurrence.id)}
                >
                  {t('inbox.end')}
                </button>
                <button
                  className="button"
                  type="button"
                  onClick={() => void inbox.skipRecurrence(recurrence.id)}
                >
                  {t('inbox.skip')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {inbox.candidates.length > 0 && (
        <section className="inbox-section" aria-labelledby="inbox-recurrences">
          <h2 id="inbox-recurrences" className="panel-title">
            {t('inbox.recurrences')}
          </h2>
          <ul className="inbox-list">
            {inbox.candidates.map((candidate) => (
              <li key={candidate.key} className="inbox-item">
                <CalendarClock size={18} strokeWidth={1.75} aria-hidden="true" />
                <div className="inbox-item-text">
                  <strong>
                    {candidate.description}
                    {candidate.subscription && (
                      <span className="chip chip-static">{t('inbox.subscription')}</span>
                    )}
                  </strong>
                  <span className="muted">
                    {candidate.subscription && candidate.transactionIds.length === 1
                      ? t('inbox.subscriptionMeta', {
                          cadence: t(`cadence.${candidate.cadence}`),
                          date: formatDate(candidate.nextExpectedOn, settings.locale),
                        })
                      : t('inbox.recurrenceMeta', {
                          cadence: t(`cadence.${candidate.cadence}`),
                          count: candidate.transactionIds.length,
                          date: formatDate(candidate.nextExpectedOn, settings.locale),
                        })}
                  </span>
                </div>
                <Money cents={candidate.expectedAmountCents} signed />
                <button
                  className="button"
                  data-variant="ghost"
                  type="button"
                  onClick={() => void inbox.dismissRecurrence(candidate)}
                >
                  {t('inbox.notNow')}
                </button>
                <button
                  className="button"
                  data-variant="primary"
                  type="button"
                  onClick={async () => {
                    await inbox.trackRecurrence(candidate);
                    toast({ message: t('inbox.tracked') });
                  }}
                >
                  {t('inbox.track')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {inbox.proposals.length > 0 && (
        <section className="inbox-section" aria-labelledby="inbox-proposals">
          <h2 id="inbox-proposals" className="panel-title">
            {t('inbox.proposals')}
          </h2>
          <ul className="inbox-list">
            {inbox.proposals.map((proposal) => (
              <li key={`${proposal.merchantKey}|${proposal.categoryId}`} className="inbox-item">
                <Sparkles size={18} strokeWidth={1.75} aria-hidden="true" />
                <div className="inbox-item-text">
                  <strong>
                    {t('inbox.proposal', {
                      category: byId.get(proposal.categoryId)?.name ?? '',
                      merchant: friendlyDescription(proposal.merchantKey),
                    })}
                  </strong>
                  <span className="muted">
                    {t('inbox.proposalBody', { count: proposal.corrections })}
                  </span>
                </div>
                <button
                  className="button"
                  data-variant="ghost"
                  type="button"
                  onClick={() => void inbox.dismissProposal(proposal)}
                >
                  {t('inbox.notNow')}
                </button>
                <button
                  className="button"
                  data-variant="primary"
                  type="button"
                  onClick={async () => {
                    await inbox.acceptProposal(proposal);
                    toast({ message: t('inbox.ruleCreated') });
                  }}
                >
                  {t('inbox.createRule')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {inbox.bills.length > 0 && (
        <section className="inbox-section" aria-labelledby="inbox-bills">
          <h2 id="inbox-bills" className="panel-title">
            {t('inbox.bills')}
          </h2>
          <ul className="inbox-list">
            {inbox.bills.map((bill) => (
              <BillPaymentRow
                key={bill.transactionId}
                bill={bill}
                accountName={(id) => accounts.get(id)?.name ?? ''}
                locale={settings.locale}
                onDismiss={() => void inbox.dismissBill(bill.transactionId)}
                onPay={async (accountId) => {
                  const counterpartId = await inbox.payBill(bill.transactionId, accountId);
                  toast({
                    message: t('inbox.billPaired'),
                    action: {
                      label: t('toast.undo'),
                      run: () => inbox.undoBill(bill.transactionId, counterpartId),
                    },
                  });
                }}
              />
            ))}
          </ul>
        </section>
      )}

      {inbox.uncategorized.length > 0 && (
        <section className="inbox-section" aria-labelledby="inbox-uncategorized">
          <h2 id="inbox-uncategorized" className="panel-title">
            {t('inbox.uncategorized')}
            <span className="muted"> · {inbox.uncategorized.length}</span>
          </h2>
          <ul className="inbox-list">
            {inbox.uncategorized.map((item) => (
              <UncategorizedRow
                key={item.transaction.id}
                item={item}
                categories={categories}
                suggested={item.suggestion ? byId.get(item.suggestion.categoryId) : undefined}
                locale={settings.locale}
                onPick={(categoryId) => void inbox.categorize(item.transaction, categoryId)}
              />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function BillPaymentRow({
  bill,
  accountName,
  locale,
  onDismiss,
  onPay,
}: {
  bill: BillPayment;
  accountName: (id: string) => string;
  locale: string;
  onDismiss: () => void;
  onPay: (accountId: string) => Promise<void>;
}) {
  const { t } = useSettings();
  const [target, setTarget] = useState(bill.targetAccountIds[0] ?? '');
  const toCard = bill.amountCents < 0;
  return (
    <li className="inbox-item">
      <CreditCard size={18} strokeWidth={1.75} aria-hidden="true" />
      <div className="inbox-item-text">
        <strong>{bill.description}</strong>
        <span className="muted">
          {t('inbox.billMeta', {
            account: accountName(bill.accountId),
            date: formatDate(bill.occurredOn, locale),
          })}
        </span>
      </div>
      <Money cents={bill.amountCents} signed />
      {bill.targetAccountIds.length > 1 ? (
        <select
          className="input"
          aria-label={t(toCard ? 'inbox.billCard' : 'inbox.billSource')}
          value={target}
          onChange={(event) => setTarget(event.target.value)}
        >
          {bill.targetAccountIds.map((id) => (
            <option key={id} value={id}>
              {accountName(id)}
            </option>
          ))}
        </select>
      ) : null}
      <button className="button" data-variant="ghost" type="button" onClick={onDismiss}>
        {t('inbox.notBill')}
      </button>
      <button
        className="button"
        data-variant="primary"
        type="button"
        onClick={() => void onPay(target)}
      >
        {t(toCard ? 'inbox.payCard' : 'inbox.paidFrom', { account: accountName(target) })}
      </button>
    </li>
  );
}

function UncategorizedRow({
  item,
  categories,
  suggested,
  locale,
  onPick,
}: {
  item: UncategorizedItem;
  categories: CategoryView[];
  suggested: CategoryView | undefined;
  locale: string;
  onPick: (categoryId: string) => void;
}) {
  const { t } = useSettings();
  const { transaction } = item;
  const kind = transaction.amountCents < 0 ? 'expense' : 'income';
  return (
    <li className="inbox-item inbox-tx">
      <span className="tx-date">{formatDate(transaction.occurredOn, locale)}</span>
      <strong className="inbox-item-text">{transaction.description}</strong>
      <Money cents={transaction.amountCents} signed />
      {suggested && (
        <button className="chip" type="button" onClick={() => onPick(suggested.id)}>
          <span className="category-dot" style={{ background: suggested.color }} />
          {t('inbox.useSuggestion', { category: suggested.name })}
        </button>
      )}
      <select
        className="input"
        value=""
        aria-label={t('inbox.chooseCategory', { description: transaction.description })}
        onChange={(event) => event.target.value && onPick(event.target.value)}
      >
        <option value="">{t('category.none')}</option>
        {categories
          .filter((category) => category.kind === kind)
          .map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
      </select>
    </li>
  );
}
