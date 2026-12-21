import { formatMoney, type DateRange } from '@lume/core';
import { useCategoryLookup, useSettings, type HomeInboxItem, type useHome } from '@lume/ui';
import { ChevronRight } from 'lucide-react';
import { dayOfMonth, formatMonthName, shortcutLabel } from '../../format';

type InboxPanelProps = {
  inbox: ReturnType<typeof useHome>['inbox'];
  onOpenInbox: () => void;
  onCloseMonth: (range: DateRange) => void;
};

function useItemText() {
  const { t, settings } = useSettings();
  const money = (cents: number) => formatMoney(Math.abs(cents), { locale: settings.locale });
  return (item: HomeInboxItem): { text: string; meta: string; tone: string } => {
    switch (item.kind) {
      case 'batch':
        return {
          text: t('home.inbox.batch', { file: item.batch.fileName }),
          meta: t('home.inbox.batchMeta', { count: item.batch.rowCount }),
          tone: 'var(--color-accent)',
        };
      case 'uncategorized':
        return {
          text: t('home.inbox.uncategorized', { count: item.count }),
          meta:
            item.suggested > 0
              ? t('home.inbox.uncategorizedMeta', { count: item.suggested })
              : t('home.inbox.uncategorizedPick'),
          tone: 'var(--category-2, var(--color-text-muted))',
        };
      case 'overdue':
        return {
          text: t('home.inbox.overdue', { name: item.recurrence.description }),
          meta: t('home.inbox.overdueMeta', {
            day: dayOfMonth(item.recurrence.nextExpectedOn),
            amount: money(item.recurrence.expectedAmountCents),
          }),
          tone: 'var(--color-warning)',
        };
      case 'candidate':
        return {
          text: t('home.inbox.candidate'),
          meta: t(
            item.candidate.subscription && item.candidate.transactionIds.length === 1
              ? 'home.inbox.subscriptionMeta'
              : 'home.inbox.candidateMeta',
            {
              name: item.candidate.description,
              count: item.candidate.transactionIds.length,
              amount: money(item.candidate.expectedAmountCents),
            },
          ),
          tone: 'var(--color-positive)',
        };
      case 'transfers':
        return {
          text: t('home.inbox.transfers', { count: item.count }),
          meta: t('home.inbox.transfersMeta'),
          tone: 'var(--color-text-muted)',
        };
      case 'bills':
        return {
          text: t('home.inbox.bills', { count: item.count }),
          meta: t('home.inbox.billsMeta'),
          tone: 'var(--color-text-muted)',
        };
      case 'alerts':
        return {
          text: t(item.count === 1 ? 'home.inbox.alertsOne' : 'home.inbox.alerts', {
            count: item.count,
          }),
          meta: t('home.inbox.alertsMeta'),
          tone: 'var(--color-warning)',
        };
      case 'monthClose':
        return {
          text: t('home.inbox.monthClose', {
            month: formatMonthName(item.range.start, settings.locale),
          }),
          meta: t('inbox.monthCloseMeta'),
          tone: 'var(--color-accent)',
        };
    }
  };
}

export function InboxPanel({ inbox, onOpenInbox, onCloseMonth }: InboxPanelProps) {
  const { t } = useSettings();
  const { byId } = useCategoryLookup();
  const textOf = useItemText();
  const proposal = inbox.proposal;
  const proposalCategory = proposal ? byId.get(proposal.categoryId) : undefined;

  return (
    <aside className="home-inbox" aria-labelledby="home-inbox-title">
      <div className="home-inbox-head">
        <div>
          <h2 id="home-inbox-title" className="home-inbox-title">
            {t('inbox.title')}
          </h2>
          <p className="home-inbox-count">
            {inbox.count}
            <span>{inbox.count === 0 ? '' : t('home.inbox.toReview')}</span>
          </p>
        </div>
        {inbox.count > 0 && (
          <span className="muted money home-inbox-minutes">
            {t('home.inbox.minutes', { count: inbox.minutes })}
          </span>
        )}
      </div>

      {inbox.count === 0 ? (
        <p className="muted">{t('home.inbox.clear')}</p>
      ) : (
        <ul className="home-inbox-list">
          {inbox.items.map((item, index) => {
            const { text, meta, tone } = textOf(item);
            return (
              <li key={`${item.kind}-${index}`}>
                <button
                  type="button"
                  onClick={() =>
                    item.kind === 'monthClose' ? onCloseMonth(item.range) : onOpenInbox()
                  }
                >
                  <span className="home-inbox-dot" style={{ background: tone }} />
                  <span className="home-inbox-text">
                    {text}
                    <span className="muted">{meta}</span>
                  </span>
                  <ChevronRight size={16} aria-hidden="true" className="muted" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {proposal && (
        <div className="home-proposal">
          <p>
            <span className="muted">
              {t('home.proposal.lead', { count: proposal.corrections })}
            </span>{' '}
            <b>{proposal.merchantKey}</b> {t('home.proposal.goesTo')}{' '}
            <b>{proposalCategory?.name ?? t('category.none')}</b>. {t('home.proposal.question')}
          </p>
          <div className="home-proposal-actions">
            <button
              className="button"
              data-variant="ink"
              type="button"
              onClick={() => void inbox.acceptProposal(proposal)}
            >
              {t('home.proposal.accept')}
            </button>
            <button
              className="button"
              data-variant="ghost-border"
              type="button"
              onClick={() => void inbox.dismissProposal(proposal)}
            >
              {t('inbox.notNow')}
            </button>
          </div>
        </div>
      )}

      {inbox.count > 0 && (
        <button className="home-review-all" type="button" onClick={onOpenInbox}>
          {t('home.reviewAll')}
          <span className="kbd-inline money">{`${shortcutLabel('mod')}+Enter`}</span>
        </button>
      )}
    </aside>
  );
}
