import {
  accountLabel,
  Money,
  reviewFilters,
  useAccountLookup,
  useCategoryLookup,
  useImportReview,
  useSettings,
  useTags,
  VirtualList,
  type CategoryView,
  type ImportRow,
  type ImportReview,
  useDelayedFlag,
} from '@lume/ui';
import {
  bankOfNewAccount,
  newBankAccount,
  newCardAccount,
  newOtherOwnAccount,
  newSavingsAccount,
} from '@lume/db';
import { counterpartBank, formatMoney, sameInstitution } from '@lume/core';
import type { Account } from '@lume/db';
import { Check, ChevronDown, FileText, Repeat2, Sparkles, Split, X } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import { formatDate } from '../../format';
import { Overlay } from '../../shell/Overlay';
import { ListSkeleton } from '../../shell/ListSkeleton';
import { useToast } from '../../shell/useToast';
import { SplitDialog } from './SplitDialog';
import { CommitFailure } from './CommitFailure';

const rowHeights = { dense: 52, comfortable: 60, spacious: 68 } as const;

type Props = {
  batchId: string;
  onDone: () => void;
  onBack: () => void;
  onOpenBackups: () => void;
};

function isEditable(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName))
  );
}

function categoryFieldId(rowId: string) {
  return `review-category-${rowId}`;
}

export function ReviewDesktop({ batchId, onDone, onBack, onOpenBackups }: Props) {
  const { t, settings } = useSettings();
  const toast = useToast();
  const review = useImportReview(batchId);
  const slow = useDelayedFlag(review.loading);
  const accounts = useAccountLookup();
  const { categories, byId } = useCategoryLookup();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [splittingId, setSplittingId] = useState<string | null>(null);
  const { data: tags = [] } = useTags();
  const tagNames = new Map(tags.map((tag) => [tag.id, tag.name]));
  const splitting = review.rows.find((row) => row.id === splittingId) ?? null;
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ error: unknown } | null>(null);
  const bulkSelectRef = useRef<HTMLSelectElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const { batch, summary } = review;

  async function confirm() {
    if (busy || !batch || batch.status !== 'staged') {
      return;
    }
    setBusy(true);
    try {
      const count = await review.commit();
      toast({
        message: t('review.imported', { count }),
        action: {
          label: t('toast.undo'),
          run: async () => {
            await review.revert();
            toast({ message: t('review.reverted') });
          },
        },
      });
      onDone();
    } catch (error) {
      setFailure({ error });
    } finally {
      setBusy(false);
    }
  }

  async function discard() {
    await review.discard();
    toast({ message: t('review.discarded') });
    onBack();
  }

  const confirmRef = useRef(confirm);
  useEffect(() => {
    confirmRef.current = confirm;
  });

  useEffect(() => {
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        void confirmRef.current();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  function onGridKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (isEditable(event.target)) {
      return;
    }
    const key = event.key.toLowerCase();
    const mod = event.ctrlKey || event.metaKey;
    const handled = () => event.preventDefault();
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      handled();
      review.move(event.key === 'ArrowDown' ? 1 : -1, event.shiftKey);
    } else if (mod && key === 'a') {
      handled();
      review.selectAll();
    } else if (event.key === 'Escape') {
      review.clearSelection();
    } else if (!mod && (key === 'i' || event.key === ' ')) {
      handled();
      const ids = review.targetIds();
      if (ids.length > 0) {
        void review.toggleIncluded(ids);
      }
    } else if (!mod && key === 'c') {
      handled();
      if (review.selected.size > 0) {
        bulkSelectRef.current?.focus();
      } else if (review.focusedId) {
        document.getElementById(categoryFieldId(review.focusedId))?.focus();
      }
    } else if (event.key === 'Enter' && !mod && review.focusedId) {
      handled();
      setEditingId(review.focusedId);
    }
  }

  if (!review.loading && (!batch || batch.status !== 'staged')) {
    return (
      <div className="page">
        <div className="panel empty">
          <h2>{t('review.missing')}</h2>
          <button className="button" type="button" onClick={onBack}>
            {t('review.back')}
          </button>
        </div>
      </div>
    );
  }

  const nothingNew = !review.loading && summary.included === 0;
  const accountName = (id: string) => {
    const account = accounts.get(id);
    return account ? accountLabel(account) : '';
  };
  const movableAccounts = [...accounts.values()].filter((account) => !account.archivedAt);

  return (
    <div
      className="page page-fill review"
      style={{ '--review-row-height': `${rowHeights[settings.theme.density]}px` } as CSSProperties}
    >
      <header className="review-top">
        <div className="review-heading">
          <p className="crumbs muted">
            <button className="link-button" type="button" onClick={onBack}>
              {t('inbox.title')}
            </button>{' '}
            / {t('review.crumb')}
          </p>
          <h1 className="screen-heading">{t('review.title')}</h1>
          <p className="muted">{t('review.lead')}</p>
        </div>
        {batch && (
          <div className="review-source">
            <span className="review-file">
              <FileText size={15} aria-hidden="true" />
              {batch.fileName}
            </span>
            {review.parserLabel && (
              <span className="muted">{t('review.detected', { parser: review.parserLabel })}</span>
            )}
            <span className="review-account">{accountName(batch.accountId)}</span>
          </div>
        )}
      </header>

      <div className="review-layout">
        <aside className="review-aside" aria-label={t('review.filters')}>
          <ul className="review-filter-list">
            {reviewFilters.map((filter) => (
              <li key={filter}>
                <button
                  type="button"
                  data-filter={filter}
                  aria-pressed={review.filter === filter}
                  disabled={filter !== 'all' && review.counts[filter] === 0}
                  onClick={() => review.setFilter(filter)}
                >
                  <span className="review-filter-dot" aria-hidden="true" />
                  <span>{t(`review.filter.${filter}`)}</span>
                  <span className="money">{review.counts[filter]}</span>
                </button>
              </li>
            ))}
          </ul>

          {review.transfers.map((match) => (
            <div
              key={match.rowId}
              className="review-transfer"
              data-paired={match.paired || undefined}
            >
              <p className="review-transfer-title">
                <Repeat2 size={16} aria-hidden="true" />
                {t('review.transfer.title')}
              </p>
              <p className="muted">
                {t(match.row.amountCents < 0 ? 'review.transfer.out' : 'review.transfer.in', {
                  amount: formatMoney(match.amountCents, { locale: settings.locale }),
                  date: formatDate(match.row.occurredOn, settings.locale),
                  account: accountName(match.transaction.accountId),
                })}
              </p>
              {match.paired ? (
                <p className="review-transfer-done">
                  <Check size={14} aria-hidden="true" />
                  {t('review.transfer.willPair')}
                  <button
                    className="link-button"
                    type="button"
                    onClick={() => review.chooseTransfer(match.rowId, null)}
                  >
                    {t('toast.undo')}
                  </button>
                </p>
              ) : (
                <div className="review-transfer-actions">
                  <button
                    className="button"
                    data-variant="primary"
                    type="button"
                    onClick={() => review.chooseTransfer(match.rowId, 'pair')}
                  >
                    {t('inbox.pair')}
                  </button>
                  <button
                    className="button"
                    type="button"
                    onClick={() => review.chooseTransfer(match.rowId, 'dismiss')}
                  >
                    {t('inbox.notTransfer')}
                  </button>
                </div>
              )}
            </div>
          ))}

          <dl className="review-keys">
            <dt>{t('review.keys.title')}</dt>
            <dd>
              <kbd className="kbd">↑ ↓</kbd>
              <span>{t('review.keys.move')}</span>
              <kbd className="kbd">C</kbd>
              <span>{t('review.keys.category')}</span>
              <kbd className="kbd">I</kbd>
              <span>{t('review.keys.ignore')}</span>
              <kbd className="kbd">Enter</kbd>
              <span>{t('review.keys.edit')}</span>
            </dd>
          </dl>
        </aside>

        <section className="review-main" aria-label={t('review.rows')}>
          {review.selected.size > 0 && (
            <BulkBar
              review={review}
              accounts={movableAccounts}
              categories={categories}
              tagNames={[...tagNames.values()]}
              selectRef={bulkSelectRef}
            />
          )}

          {failure && batch && (
            <CommitFailure
              error={failure.error}
              batchId={batch.id}
              rowCount={review.rows.length}
              retrying={busy}
              onRetry={() => void confirm()}
              onOpenBackups={onOpenBackups}
            />
          )}

          {batch && batch.issues.length > 0 && <IssueList issues={batch.issues} />}

          {nothingNew && review.filter === 'all' ? (
            <div className="panel empty">
              <h2>{t('review.empty.title')}</h2>
              <p className="muted">{t('review.empty.body')}</p>
            </div>
          ) : null}

          <div
            ref={gridRef}
            className="tx-table review-table"
            role="grid"
            aria-label={t('review.gridLabel')}
            aria-multiselectable="true"
            aria-busy={review.loading}
            tabIndex={0}
            onKeyDown={onGridKeyDown}
          >
            <div className="review-row tx-row tx-head" role="row">
              <span role="columnheader">{t('review.includeShort')}</span>
              <span role="columnheader">{t('transactions.date')}</span>
              <span role="columnheader">{t('transactions.description')}</span>
              <span role="columnheader">{t('review.categoryWhy')}</span>
              <span role="columnheader" className="tx-amount">
                {t('transactions.amount')}
              </span>
            </div>
            {slow ? (
              <ListSkeleton />
            ) : review.visible.length === 0 && !review.loading ? (
              <p className="empty muted">{t('review.noResults')}</p>
            ) : (
              <VirtualList
                className="tx-scroll"
                label={t('review.gridLabel')}
                items={review.visible}
                rowHeight={rowHeights[settings.theme.density]}
                getKey={(row) => row.id}
                scrollToIndex={review.focusedIndex}
                renderRow={(row) => (
                  <ReviewRow
                    row={row}
                    review={review}
                    categories={categories}
                    transferAccount={
                      review.transfers.find((match) => match.rowId === row.id)?.transaction
                        .accountId
                    }
                    accountName={accountName}
                    otherAccounts={movableAccounts.filter(
                      (account) => account.id !== batch?.accountId,
                    )}
                    editing={editingId === row.id}
                    onEdit={setEditingId}
                    onSplit={setSplittingId}
                    tagNames={tagNames}
                    onEditDone={() => {
                      setEditingId(null);
                      gridRef.current?.focus();
                    }}
                    locale={settings.locale}
                  />
                )}
              />
            )}
          </div>
        </section>
      </div>

      {review.hint && (
        <div className="review-hint" role="status">
          <Sparkles size={16} aria-hidden="true" />
          <span>
            {t('review.hint', {
              category: byId.get(review.hint.categoryId)?.name ?? '',
              count: review.hint.rowIds.length,
              merchant: review.hint.description,
            })}
          </span>
          <button
            className="button"
            data-variant="primary"
            type="button"
            onClick={() => void review.applyHint()}
          >
            {t('review.hint.apply')}
          </button>
          <button
            className="icon-button"
            type="button"
            aria-label={t('review.hint.dismiss')}
            onClick={review.dismissHint}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      )}

      <Overlay
        open={Boolean(splitting)}
        label={t('review.split.title')}
        onClose={() => {
          setSplittingId(null);
          gridRef.current?.focus();
        }}
      >
        {splitting && (
          <SplitDialog
            row={splitting}
            categories={categories}
            onSave={(parts) => review.setSplits(splitting.id, parts)}
            onClose={() => {
              setSplittingId(null);
              gridRef.current?.focus();
            }}
          />
        )}
      </Overlay>

      <footer className="review-footer" aria-live="polite">
        <span className="review-count">
          <b>{summary.included}</b> {t('review.summary.newWord')}
        </span>
        <span className="muted">
          {t('review.summary.duplicates', { count: summary.duplicates })}
        </span>
        <span className="muted">{t('review.summary.ignored', { count: summary.ignored })}</span>
        <span className="review-total">
          <span className="muted">{t('review.summary.expenses')}</span>
          <Money cents={summary.expenseCents} />
        </span>
        <span className="review-total">
          <span className="muted">{t('review.summary.income')}</span>
          <Money cents={summary.incomeCents} />
        </span>
        <button className="button push" type="button" onClick={() => void discard()}>
          {t('review.discard')}
        </button>
        <button
          className="button review-confirm"
          data-variant="primary"
          type="button"
          disabled={busy || nothingNew}
          onClick={() => void confirm()}
        >
          {t('review.confirm', { count: summary.included })}
          <span className="kbd">Ctrl+Enter</span>
        </button>
      </footer>
    </div>
  );
}

function ReviewRow({
  row,
  review,
  categories,
  transferAccount,
  accountName,
  otherAccounts,
  editing,
  onEdit,
  onSplit,
  tagNames,
  onEditDone,
  locale,
}: {
  row: ImportRow;
  review: ImportReview;
  categories: CategoryView[];
  transferAccount: string | undefined;
  accountName: (id: string) => string;
  otherAccounts: Account[];
  editing: boolean;
  onEdit: (id: string) => void;
  onSplit: (id: string) => void;
  tagNames: Map<string, string>;
  onEditDone: () => void;
  locale: string;
}) {
  const { t } = useSettings();
  const kind = row.amountCents < 0 ? 'expense' : 'income';
  const moveAccountName = (id: string) => {
    const newBank = bankOfNewAccount(id);
    return id === newSavingsAccount
      ? t('review.move.newSavings')
      : id === newCardAccount
        ? t('review.move.newCard')
        : id === newOtherOwnAccount
          ? t('review.move.newOther')
          : newBank
            ? t('review.move.newBank', { bank: newBank })
            : accountName(id);
  };
  const included = row.status === 'new';
  const selected = review.selected.has(row.id) || review.focusedId === row.id;

  return (
    <div
      className="review-row tx-row"
      role="row"
      aria-selected={selected}
      data-focused={review.focusedId === row.id}
      data-included={included}
      onClick={(event) =>
        review.click(row.id, { shift: event.shiftKey, toggle: event.ctrlKey || event.metaKey })
      }
      onDoubleClick={() => onEdit(row.id)}
    >
      <span role="gridcell">
        <input
          type="checkbox"
          checked={included}
          aria-label={t('review.include')}
          onClick={(event) => event.stopPropagation()}
          onChange={() => void review.toggleIncluded([row.id])}
        />
      </span>
      <span className="tx-date" role="gridcell">
        {formatDate(row.occurredOn, locale)}
      </span>
      <span className="tx-description" role="gridcell" title={row.rawDescription}>
        {editing ? (
          <DescriptionInput
            value={row.description}
            onSave={(value) => void review.setDescription(row.id, value)}
            onDone={onEditDone}
          />
        ) : (
          <>
            <span className="review-description-lines">
              <span className="review-description-text">{row.description}</span>
              {row.rawDescription !== row.description && (
                <span className="review-raw">{row.rawDescription}</span>
              )}
            </span>
            {row.accountId && (
              <button
                className="tag tag-remove review-moved"
                type="button"
                title={t('review.moveBack')}
                aria-label={t('review.moveBack')}
                onClick={(event) => {
                  event.stopPropagation();
                  void review.setAccount([row.id], null);
                }}
              >
                {t('review.movedTo', { account: accountName(row.accountId) })}
                <X size={11} aria-hidden="true" />
              </button>
            )}
            {row.planned && <PlannedControl row={row} review={review} locale={locale} />}
            {!transferAccount && included && (
              <MoveControl row={row} review={review} otherAccounts={otherAccounts} />
            )}
            {row.tagIds.map((tagId) => (
              <button
                key={tagId}
                className="tag tag-remove"
                type="button"
                aria-label={t('review.tags.remove', { name: tagNames.get(tagId) ?? '' })}
                onClick={(event) => {
                  event.stopPropagation();
                  void review.removeTag(row.id, tagId);
                }}
              >
                {tagNames.get(tagId)}
                <X size={11} aria-hidden="true" />
              </button>
            ))}
          </>
        )}
      </span>
      <span role="gridcell" className="review-category">
        <span className="review-category-field">
          {row.splits.length > 0 ? (
            <button
              className="cell-select split-label"
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onSplit(row.id);
              }}
            >
              <Split size={13} aria-hidden="true" />
              {t('split.label', { count: row.splits.length })}
            </button>
          ) : (
            <>
              <span
                className="category-dot"
                aria-hidden="true"
                style={{
                  background: row.categoryId
                    ? (categories.find((category) => category.id === row.categoryId)?.color ??
                      'transparent')
                    : 'transparent',
                }}
              />
              <select
                id={categoryFieldId(row.id)}
                className="cell-select"
                value={row.categoryId ?? ''}
                aria-label={t('transactions.category')}
                onClick={(event) => event.stopPropagation()}
                onChange={(event) => void review.setCategory([row.id], event.target.value || null)}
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
              <ChevronDown size={14} aria-hidden="true" />
              <button
                className="icon-button review-split"
                type="button"
                aria-label={t('review.split.open', { description: row.description })}
                title={t('split.start')}
                onClick={(event) => {
                  event.stopPropagation();
                  onSplit(row.id);
                }}
              >
                <Split size={13} aria-hidden="true" />
              </button>
            </>
          )}
        </span>
        <ReasonText
          row={row}
          transferAccount={transferAccount ? accountName(transferAccount) : null}
          moveAccount={row.transferAccountId ? moveAccountName(row.transferAccountId) : null}
        />
      </span>
      <span role="gridcell" className="tx-amount">
        <Money cents={row.amountCents} signed />
      </span>
    </div>
  );
}

function PlannedControl({
  row,
  review,
  locale,
}: {
  row: ImportRow;
  review: ImportReview;
  locale: string;
}) {
  const { t } = useSettings();
  if (!row.planned || row.status !== 'new') {
    return null;
  }
  const { accepted } = row.planned;
  const label = t(accepted ? 'review.planned.accepted' : 'review.planned.offer', {
    description: row.planned.description,
    amount: formatMoney(Math.abs(row.planned.amountCents), { locale }),
    date: formatDate(row.planned.occurredOn, locale),
  });
  return (
    <button
      className="tag tag-remove review-moved"
      type="button"
      title={accepted ? t('review.planned.undo') : undefined}
      aria-label={accepted ? `${label}. ${t('review.planned.undo')}` : undefined}
      onClick={(event) => {
        event.stopPropagation();
        void review.setPlanned(row.id, !accepted);
      }}
    >
      {label}
      {accepted && <X size={11} aria-hidden="true" />}
    </button>
  );
}

function MoveControl({
  row,
  review,
  otherAccounts,
}: {
  row: ImportRow;
  review: ImportReview;
  otherAccounts: Account[];
}) {
  const { t } = useSettings();
  if (row.excluded) {
    return (
      <button
        className="tag tag-remove review-moved"
        type="button"
        title={t('review.move.countIt')}
        aria-label={t('review.move.countIt')}
        onClick={(event) => {
          event.stopPropagation();
          void review.setExcluded([row.id], false);
        }}
      >
        {t('review.move.excluded')}
        <X size={11} aria-hidden="true" />
      </button>
    );
  }
  if (!row.move && !row.ownTransfer && !row.transferAccountId) {
    return null;
  }
  if (row.move === 'loan' && !row.transferAccountId) {
    return (
      <button
        className="tag review-move-exclude"
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          void review.setExcluded([row.id], true);
        }}
      >
        {t('review.move.exclude')}
      </button>
    );
  }
  const own = !row.move && row.ownTransfer !== null;
  const bank = own ? counterpartBank(row.rawDescription) : null;
  const placeholder = own
    ? bank
      ? newBankAccount(bank)
      : newOtherOwnAccount
    : row.move === 'cardTopUp'
      ? newCardAccount
      : newSavingsAccount;
  const placeholderName = bank
    ? t('review.move.newBank', { bank })
    : t(
        own
          ? 'review.move.newOther'
          : row.move === 'cardTopUp'
            ? 'review.move.newCard'
            : 'review.move.newSavings',
      );
  const targets = otherAccounts.filter((account) =>
    row.move === 'cardTopUp' ? account.kind === 'credit_card' : account.kind !== 'credit_card',
  );
  const existing = targets.find((account) =>
    own
      ? account.kind === 'checking' &&
        (bank
          ? sameInstitution(account.institution, bank)
          : !account.includeInTotal && !account.institution)
      : account.kind === (row.move === 'cardTopUp' ? 'credit_card' : 'savings'),
  );
  return (
    <span className="review-move" onClick={(event) => event.stopPropagation()}>
      <Repeat2 size={12} aria-hidden="true" />
      <select
        className="cell-select"
        value={
          (row.transferAccountId === placeholder && existing?.id) || (row.transferAccountId ?? '')
        }
        aria-label={t('review.move.label')}
        onChange={(event) => void review.setTransfer([row.id], event.target.value || null)}
      >
        <option value="">{t('review.move.none')}</option>
        {targets.map((account) => (
          <option key={account.id} value={account.id}>
            {t('review.move.to', {
              account: accountLabel(account),
            })}
          </option>
        ))}
        {!existing && (
          <option value={placeholder}>{t('review.move.to', { account: placeholderName })}</option>
        )}
      </select>
    </span>
  );
}

function ReasonText({
  row,
  transferAccount,
  moveAccount,
}: {
  row: ImportRow;
  transferAccount: string | null;
  moveAccount: string | null;
}) {
  const { t } = useSettings();
  const suggestion = row.suggestion;
  if (row.duplicateOf) {
    return (
      <span className="reason" data-kind="duplicate">
        {t('review.duplicate')}
      </span>
    );
  }
  if (row.excluded) {
    return (
      <span className="reason" data-kind="transfer">
        {t('review.why.loan')}
      </span>
    );
  }
  if (moveAccount) {
    return (
      <span className="reason" data-kind="transfer">
        {t(
          row.ownTransfer && !row.move
            ? 'review.why.own'
            : row.move === 'savings'
              ? 'review.why.savings'
              : 'review.why.move',
          { account: moveAccount },
        )}
      </span>
    );
  }
  if (row.ownTransfer && !row.move) {
    return (
      <span className="reason" data-kind="transfer">
        {t('review.why.ownPick')}
      </span>
    );
  }
  if (transferAccount) {
    return (
      <span className="reason" data-kind="transfer">
        {t('review.why.transfer', { account: transferAccount })}
      </span>
    );
  }
  if (suggestion && suggestion.categoryId === row.categoryId) {
    return (
      <span className="reason" data-kind={suggestion.source}>
        {t(`review.source.${suggestion.source}`, { detail: suggestion.detail })}
      </span>
    );
  }
  return (
    <span className="reason" data-kind="none">
      {t(row.categoryId || row.splits.length > 0 ? 'review.why.yours' : 'review.why.none')}
    </span>
  );
}

function DescriptionInput({
  value,
  onSave,
  onDone,
}: {
  value: string;
  onSave: (value: string) => void;
  onDone: () => void;
}) {
  const [draft, setDraft] = useState(value);
  const { t } = useSettings();
  return (
    <input
      className="cell-input"
      value={draft}
      aria-label={t('transactions.description')}
      autoFocus
      onFocus={(event) => event.currentTarget.select()}
      onClick={(event) => event.stopPropagation()}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        if (draft !== value) {
          onSave(draft);
        }
        onDone();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          event.currentTarget.blur();
        } else if (event.key === 'Escape') {
          event.preventDefault();
          setDraft(value);
          onDone();
        }
      }}
    />
  );
}

function BulkBar({
  review,
  accounts,
  categories,
  tagNames,
  selectRef,
}: {
  review: ImportReview;
  accounts: Account[];
  categories: CategoryView[];
  tagNames: string[];
  selectRef: RefObject<HTMLSelectElement | null>;
}) {
  const { t } = useSettings();
  const ids = review.targetIds();
  const rows = review.rows.filter((row) => ids.includes(row.id));
  const kinds = new Set<string>(rows.map((row) => (row.amountCents < 0 ? 'expense' : 'income')));
  const options = categories.filter((category) => kinds.size === 1 && kinds.has(category.kind));
  const [tagName, setTagName] = useState('');

  function addTag() {
    if (tagName.trim()) {
      void review.addTag(ids, tagName).then(() => setTagName(''));
    }
  }

  return (
    <div
      className="bulk-bar"
      role="toolbar"
      aria-label={t('review.selected', { count: ids.length })}
    >
      <strong>{t('review.selected', { count: ids.length })}</strong>
      <select
        ref={selectRef}
        className="input"
        aria-label={t('review.setCategory')}
        value=""
        disabled={options.length === 0}
        onChange={(event) => {
          if (event.target.value) {
            void review.setCategory(ids, event.target.value);
          }
        }}
      >
        <option value="">{t('review.setCategory')}</option>
        {options.map((category) => (
          <option key={category.id} value={category.id}>
            {category.name}
          </option>
        ))}
      </select>
      {accounts.length > 1 && (
        <select
          className="input"
          aria-label={t('review.moveTo')}
          value=""
          onChange={(event) => {
            if (event.target.value) {
              void review.setAccount(ids, event.target.value);
            }
          }}
        >
          <option value="">{t('review.moveTo')}</option>
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
            </option>
          ))}
        </select>
      )}
      <input
        className="input"
        list="review-tag-names"
        maxLength={40}
        aria-label={t('review.tags.add')}
        placeholder={t('review.tags.add')}
        value={tagName}
        onChange={(event) => setTagName(event.target.value)}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === 'Enter') {
            event.preventDefault();
            addTag();
          }
        }}
      />
      <datalist id="review-tag-names">
        {tagNames.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <button className="button" type="button" onClick={() => void review.toggleIncluded(ids)}>
        {t('review.toggleIgnore')}
        <span className="kbd">I</span>
      </button>
      <button
        className="icon-button push"
        type="button"
        aria-label={t('review.clearSelection')}
        onClick={review.clearSelection}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

function IssueList({ issues }: { issues: { line: number; reason: string; content: string }[] }) {
  const { t } = useSettings();
  return (
    <details className="review-issues">
      <summary>{t('review.issues', { count: issues.length })}</summary>
      <ul>
        {issues.map((issue) => (
          <li key={`${issue.line}-${issue.reason}`}>
            <span className="muted">{t('review.issueLine', { line: issue.line })}</span>
            <strong>
              {issue.reason in reasonKeys
                ? t(reasonKeys[issue.reason as keyof typeof reasonKeys])
                : issue.reason}
            </strong>
            <code>{issue.content}</code>
          </li>
        ))}
      </ul>
    </details>
  );
}

const reasonKeys = {
  'invalid-date': 'review.issue.invalid-date',
  'invalid-amount': 'review.issue.invalid-amount',
  'missing-description': 'review.issue.missing-description',
  'missing-columns': 'review.issue.missing-columns',
  'empty-file': 'review.issue.empty-file',
} as const;
