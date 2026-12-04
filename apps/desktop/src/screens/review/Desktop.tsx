import {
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
} from '@lume/ui';
import { ChevronDown, Split, X } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { formatDate } from '../../format';
import { Overlay } from '../../shell/Overlay';
import { useToast } from '../../shell/useToast';
import { SplitDialog } from './SplitDialog';
import { CommitFailure } from './CommitFailure';

const rowHeights = { dense: 36, comfortable: 46, spacious: 54 } as const;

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

  return (
    <div className="page page-fill review">
      <header className="page-header">
        <div className="review-heading">
          <h1 className="page-title">{t('review.title')}</h1>
          {batch && (
            <span className="muted">
              {batch.fileName} · {accounts.get(batch.accountId)?.name}
            </span>
          )}
        </div>
        <button className="button push" type="button" onClick={() => void discard()}>
          {t('review.discard')}
        </button>
        <button
          className="button"
          data-variant="primary"
          type="button"
          disabled={busy || nothingNew}
          onClick={() => void confirm()}
        >
          {t('review.confirm')}
          <span className="kbd">Ctrl+Enter</span>
        </button>
      </header>

      <div className="chips review-filters" role="toolbar" aria-label={t('review.filters')}>
        {reviewFilters.map((filter) => (
          <button
            key={filter}
            type="button"
            className="chip"
            aria-pressed={review.filter === filter}
            disabled={filter !== 'all' && review.counts[filter] === 0}
            onClick={() => review.setFilter(filter)}
          >
            {t(`review.filter.${filter}`)}
            <span className="chip-count">{review.counts[filter]}</span>
          </button>
        ))}
      </div>

      {review.hint && (
        <div className="review-hint" role="status">
          <span>
            {t('review.hint', {
              category: byId.get(review.hint.categoryId)?.name ?? '',
              count: review.hint.rowIds.length,
              merchant: review.hint.description,
            })}
          </span>
          <button className="button" type="button" onClick={() => void review.applyHint()}>
            {t('review.hint.apply')}
          </button>
          <button
            className="button"
            data-variant="ghost"
            type="button"
            onClick={review.dismissHint}
          >
            {t('review.hint.dismiss')}
          </button>
        </div>
      )}

      {review.selected.size > 0 && (
        <BulkBar
          review={review}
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
        className="tx-table panel review-table"
        role="grid"
        aria-label={t('review.title')}
        aria-multiselectable="true"
        aria-busy={review.loading}
        tabIndex={0}
        onKeyDown={onGridKeyDown}
      >
        <div className="review-row tx-row tx-head" role="row">
          <span role="columnheader" aria-label={t('review.include')} />
          <span role="columnheader">{t('transactions.date')}</span>
          <span role="columnheader">{t('transactions.description')}</span>
          <span role="columnheader">{t('transactions.category')}</span>
          <span role="columnheader">{t('review.reason')}</span>
          <span role="columnheader" className="tx-amount">
            {t('transactions.amount')}
          </span>
        </div>
        {review.visible.length === 0 && !review.loading ? (
          <p className="empty muted">{t('review.noResults')}</p>
        ) : (
          <VirtualList
            className="tx-scroll"
            label={t('review.title')}
            items={review.visible}
            rowHeight={rowHeights[settings.theme.density]}
            getKey={(row) => row.id}
            scrollToIndex={review.focusedIndex}
            renderRow={(row) => (
              <ReviewRow
                row={row}
                review={review}
                categories={categories}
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
        <span>{t('review.summary.new', { count: summary.included })}</span>
        <span className="muted">
          {t('review.summary.duplicates', { count: summary.duplicates })}
        </span>
        <span className="muted">{t('review.summary.ignored', { count: summary.ignored })}</span>
        <span className="review-total push">
          <span className="muted">{t('review.summary.expenses')}</span>
          <Money cents={summary.expenseCents} />
        </span>
        <span className="review-total">
          <span className="muted">{t('review.summary.income')}</span>
          <Money cents={summary.incomeCents} />
        </span>
      </footer>
    </div>
  );
}

function ReviewRow({
  row,
  review,
  categories,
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
  editing: boolean;
  onEdit: (id: string) => void;
  onSplit: (id: string) => void;
  tagNames: Map<string, string>;
  onEditDone: () => void;
  locale: string;
}) {
  const { t } = useSettings();
  const kind = row.amountCents < 0 ? 'expense' : 'income';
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
            <span className="review-description-text">{row.description}</span>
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
      <span role="gridcell">
        <ReasonChip row={row} />
      </span>
      <span role="gridcell" className="tx-amount">
        <Money cents={row.amountCents} signed />
      </span>
    </div>
  );
}

function ReasonChip({ row }: { row: ImportRow }) {
  const { t } = useSettings();
  if (row.duplicateOf) {
    return (
      <span className="reason" data-kind="duplicate">
        {t('review.duplicate')}
      </span>
    );
  }
  const suggestion = row.suggestion;
  if (!suggestion || suggestion.categoryId !== row.categoryId) {
    return null;
  }
  return (
    <span className="reason" data-kind={suggestion.source}>
      {t(`review.source.${suggestion.source}`, { detail: suggestion.detail })}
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
  categories,
  tagNames,
  selectRef,
}: {
  review: ImportReview;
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
