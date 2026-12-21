import { formatMoney, type HistoryEvent, type StatementTokenKind } from '@lume/core';
import type { TransactionSource } from '@lume/db';
import {
  Money,
  useAccountLookup,
  useCategoryLookup,
  useSettings,
  useStore,
  useTransactionDetail,
  type CategoryView,
  useDelayedFlag,
} from '@lume/ui';
import { EyeOff, Info, Split, Trash2, X } from 'lucide-react';
import { useState, type CSSProperties, type KeyboardEvent } from 'react';
import { formatDate, formatMonthName } from '../../format';
import { ListSkeleton } from '../../shell/ListSkeleton';
import { useToast } from '../../shell/useToast';

type Detail = ReturnType<typeof useTransactionDetail>;

const navKeys: Record<string, number> = { ArrowDown: 1, j: 1, ArrowUp: -1, k: -1 };

export function TransactionDetailDesktop({
  transactionId,
  onSelect,
  onBack,
  onSplit,
}: {
  transactionId: string;
  onSelect: (id: string) => void;
  onBack: () => void;
  onSplit: () => void;
}) {
  const { t, settings } = useSettings();
  const detail = useTransactionDetail(transactionId);
  const slow = useDelayedFlag(detail.loading);
  const { byId: categories } = useCategoryLookup();
  const { monthList, transaction } = detail;
  const index = monthList.findIndex((item) => item.id === transactionId);

  function onListKey(event: KeyboardEvent<HTMLElement>) {
    const step = navKeys[event.key];
    if (step === undefined || monthList.length === 0) {
      return;
    }
    event.preventDefault();
    const next = monthList[Math.max(0, Math.min(monthList.length - 1, index + step))];
    if (next) {
      onSelect(next.id);
    }
  }

  if (!transaction) {
    return (
      <div className="page">
        {slow ? (
          <ListSkeleton rows={3} height={72} />
        ) : detail.loading ? null : (
          <p className="muted">{t('detail.missing')}</p>
        )}
      </div>
    );
  }

  return (
    <div className="page detail-screen">
      <nav
        className="detail-nav"
        tabIndex={0}
        onKeyDown={onListKey}
        aria-label={t('detail.navLabel')}
      >
        <p className="crumbs muted">
          <button className="link-button" type="button" onClick={onBack}>
            {t('transactions.title')}
          </button>{' '}
          / {formatMonthName(detail.month?.start ?? transaction.occurredOn, settings.locale)}
        </p>
        <ul className="detail-list">
          {monthList.map((item) => {
            const current = item.id === transactionId;
            const color = categories.get(item.categoryId ?? '')?.color ?? 'var(--color-border)';
            const gone = current && detail.deleted;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  className="detail-list-row"
                  aria-current={current}
                  data-deleted={gone || undefined}
                  data-excluded={item.excluded || undefined}
                  style={{ '--mark': current ? color : 'transparent' } as CSSProperties}
                  onClick={() => onSelect(item.id)}
                >
                  <span className="dot" style={{ background: color }} aria-hidden="true" />
                  <span className="detail-list-text">
                    <span>{item.description || t('transactions.noDescription')}</span>
                    <span className="muted">{formatDate(item.occurredOn, settings.locale)}</span>
                  </span>
                  <Money cents={item.amountCents} signed className="detail-list-amount" />
                </button>
              </li>
            );
          })}
        </ul>
        <p className="muted detail-hint">
          <kbd>↑</kbd>
          <kbd>↓</kbd> {t('detail.navHint')}
        </p>
      </nav>
      <DetailArticle key={transactionId} detail={detail} onSplit={onSplit} />
    </div>
  );
}

function DetailArticle({ detail, onSplit }: { detail: Detail; onSplit: () => void }) {
  const { t, settings } = useSettings();
  const toast = useToast();
  const { categories, byId } = useCategoryLookup();
  const accounts = useAccountLookup();
  const transaction = detail.transaction;
  const [promptFor, setPromptFor] = useState<string | null>(null);
  const tagNames = new Map(detail.tags.map((tag) => [tag.id, tag.name]));
  if (!transaction) {
    return null;
  }

  const kind = transaction.amountCents > 0 ? 'income' : 'expense';
  const category = byId.get(transaction.categoryId ?? '') ?? null;
  const longDate = new Intl.DateTimeFormat(settings.locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${transaction.occurredOn}T00:00:00Z`));

  function undoable(message: string, undo: () => Promise<void>) {
    toast({
      message,
      action: {
        label: t('toast.undo'),
        run: async () => {
          await undo();
          toast({ message: t('toast.restored') });
        },
      },
    });
  }

  async function pickCategory(next: CategoryView) {
    if (next.id === transaction?.categoryId) {
      return;
    }
    const undo = await detail.setCategory(next.id);
    setPromptFor(transaction?.merchantKey ? next.id : null);
    undoable(t('detail.categoryChanged', { name: next.name }), async () => {
      setPromptFor(null);
      await undo();
    });
  }

  async function learn() {
    if (!promptFor) {
      return;
    }
    const undo = await detail.createRule(promptFor);
    setPromptFor(null);
    if (undo) {
      undoable(t('detail.ruleCreated', { name: byId.get(promptFor)?.name ?? '' }), undo);
    }
  }

  async function remove() {
    if (detail.deleted) {
      return;
    }
    const undo = await detail.remove();
    undoable(t('detail.deletedToast', { name: transaction?.description ?? '' }), undo);
  }

  return (
    <article className="detail-article" aria-label={t('detail.label')}>
      {detail.deleted && <div className="detail-deleted">{t('detail.deletedBanner')}</div>}
      <header className="detail-head">
        <div className="detail-head-main">
          <p className="muted tabular">
            {longDate} · {accounts.get(transaction.accountId)?.name}
          </p>
          <p className="detail-amount" data-positive={transaction.amountCents > 0}>
            <Money cents={transaction.amountCents} signed />
          </p>
          {detail.installment && transaction.amountCents < 0 && (
            <p className="muted">
              {t(
                detail.installment.current === detail.installment.total
                  ? 'detail.installmentLast'
                  : 'detail.installment',
                {
                  current: detail.installment.current,
                  total: detail.installment.total,
                  amount: formatMoney(
                    -transaction.amountCents *
                      (detail.installment.total - detail.installment.current),
                    { locale: settings.locale },
                  ),
                },
              )}
            </p>
          )}
          <DescriptionInput
            value={transaction.description}
            onCommit={async (description) => {
              const undo = await detail.rename(description);
              undoable(t('detail.renamed'), undo);
            }}
          />
        </div>
        <div className="detail-actions">
          <button className="button" type="button" onClick={onSplit}>
            <Split size={16} aria-hidden="true" />
            {t('detail.split')}
          </button>
          <button
            className="button"
            type="button"
            aria-pressed={transaction.excluded}
            onClick={async () => {
              const undo = await detail.toggleExcluded();
              undoable(
                t(transaction.excluded ? 'detail.backInTotals' : 'detail.outOfTotals'),
                undo,
              );
            }}
          >
            <EyeOff size={16} aria-hidden="true" />
            {t(transaction.excluded ? 'detail.excluded' : 'detail.exclude')}
          </button>
          <button
            className="button"
            type="button"
            aria-disabled={detail.deleted}
            onClick={() => void remove()}
          >
            <Trash2 size={16} aria-hidden="true" />
            {t('detail.delete')}
          </button>
        </div>
      </header>

      <div className="detail-columns">
        <div className="detail-column">
          <section className="detail-section" aria-labelledby="detail-category">
            <div className="detail-section-head">
              <h2 id="detail-category" className="detail-label">
                {t('detail.category')}
              </h2>
              <span className="reason" data-kind={detail.reason?.reason ?? undefined}>
                <Info size={12} aria-hidden="true" /> {whyLine(detail, category, t)}
              </span>
            </div>
            <div className="detail-chips" role="radiogroup" aria-label={t('detail.category')}>
              {categories
                .filter((item) => item.kind === kind)
                .map((item) => {
                  const checked = item.id === transaction.categoryId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      className="detail-chip"
                      style={{ '--chip-color': item.color } as CSSProperties}
                      onClick={() => void pickCategory(item)}
                    >
                      <span className="dot" aria-hidden="true" />
                      {item.name}
                    </button>
                  );
                })}
            </div>
            {promptFor && promptFor === transaction.categoryId && (
              <div className="detail-prompt">
                <p>
                  {t('detail.promptBefore')} <code>{transaction.merchantKey}</code>
                  {t('detail.promptMiddle')} <strong>{byId.get(promptFor)?.name}</strong>?
                </p>
                <button
                  className="button"
                  data-variant="primary"
                  type="button"
                  onClick={() => void learn()}
                >
                  {t('detail.createRule')}
                </button>
                <button className="button" type="button" onClick={() => setPromptFor(null)}>
                  {t('detail.justOnce')}
                </button>
              </div>
            )}
          </section>

          <section className="detail-card" aria-labelledby="detail-source">
            <h2 id="detail-source" className="detail-label">
              {t('detail.source')}
            </h2>
            <p className="muted detail-small">{t('detail.rawLine')}</p>
            <div className="detail-tokens">
              {detail.tokens.map((token, position) => (
                <span key={position} className="detail-token" data-kind={token.kind}>
                  <span className="tabular">{token.text}</span>
                  <span className="muted">
                    {t(`detail.token.${token.kind as StatementTokenKind}`)}
                  </span>
                </span>
              ))}
            </div>
            {transaction.merchantKey && (
              <p>
                {t('detail.keyBefore')} <code>{transaction.merchantKey}</code>
                {t('detail.keyAfter')}
              </p>
            )}
            <p className="muted detail-small tabular">
              {sourceLine(detail, transaction.source, t)}
            </p>
          </section>
        </div>

        <div className="detail-column">
          <PlaceHistory detail={detail} color={category?.color ?? 'var(--color-accent)'} />
          <TagsAndNote detail={detail} undoable={undoable} />
          <section className="detail-section" aria-labelledby="detail-history">
            <h2 id="detail-history" className="detail-label">
              {t('detail.history')}
            </h2>
            <ol className="detail-log">
              {detail.history.map((event, position) => (
                <li key={position}>
                  <span
                    className="detail-log-dot"
                    data-latest={position === 0 || undefined}
                    style={{ '--dot': category?.color } as CSSProperties}
                    aria-hidden="true"
                  />
                  <HistoryText event={event} tagNames={tagNames} />
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </article>
  );
}

type Translate = ReturnType<typeof useSettings>['t'];

function whyLine(detail: Detail, category: CategoryView | null, t: Translate): string {
  const move = detail.reason;
  if (!move?.reason) {
    return t('detail.why.none');
  }
  const value = move.suggestion?.detail ?? '';
  if (move.reason === 'memory') {
    return t('detail.why.memory', { name: category?.name ?? '', count: value });
  }
  return t(`detail.why.${move.reason}`, { detail: value });
}

function sourceLine(detail: Detail, source: string, t: Translate): string {
  if (source === 'import' && detail.origin?.fileName) {
    return `${detail.parserLabel ?? ''} · ${detail.origin.fileName}`;
  }
  return t(source === 'recurring' ? 'detail.from.recurring' : 'detail.from.manual');
}

function DescriptionInput({
  value,
  onCommit,
}: {
  value: string;
  onCommit: (value: string) => Promise<void>;
}) {
  const { t } = useSettings();
  const [draft, setDraft] = useState(value);
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    setDraft(value);
  }
  function commit() {
    const next = draft.trim();
    if (next && next !== value) {
      void onCommit(next);
    } else {
      setDraft(value);
    }
  }
  return (
    <input
      className="detail-description"
      aria-label={t('detail.description')}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.currentTarget.blur();
        } else if (event.key === 'Escape') {
          setDraft(value);
        }
      }}
    />
  );
}

function PlaceHistory({ detail, color }: { detail: Detail; color: string }) {
  const { t, settings } = useSettings();
  const { visits, comparison } = detail.place;
  const [picked, setPicked] = useState<number | null>(null);
  if (visits.length === 0) {
    return null;
  }
  const last = visits.length - 1;
  const highest = Math.max(...visits.map((visit) => Math.abs(visit.amountCents)), 1);
  const money = (cents: number) => formatMoney(Math.abs(cents), { locale: settings.locale });
  const pickedVisit = picked !== null && picked !== last ? visits[picked] : null;
  const line = pickedVisit
    ? t('detail.place.thatTime', { amount: money(pickedVisit.amountCents) })
    : !comparison
      ? t('detail.place.first')
      : comparison.trend === 'within'
        ? t('detail.place.within')
        : t(`detail.place.${comparison.trend}`, { percent: comparison.percent });

  return (
    <section className="detail-card" aria-labelledby="detail-place">
      <div className="detail-section-head detail-spread">
        <h2 id="detail-place" className="detail-label">
          {t('detail.place.title')}
        </h2>
        {comparison && (
          <span className="muted detail-small tabular">
            {t('detail.place.summary', {
              count: comparison.count,
              average: money(comparison.averageCents),
            })}
          </span>
        )}
      </div>
      <div className="detail-bars" role="group" aria-label={t('detail.place.bars')}>
        {visits.map((visit, position) => (
          <button
            key={visit.id}
            type="button"
            aria-pressed={position === (picked ?? last)}
            aria-label={t(position === last ? 'detail.place.this' : 'detail.place.before', {
              amount: money(visit.amountCents),
              date: formatDate(visit.occurredOn, settings.locale),
            })}
            onClick={() => setPicked(position)}
          >
            <span
              className="detail-bar"
              data-current={position === last || undefined}
              style={
                {
                  height: `${(Math.abs(visit.amountCents) / highest) * 100}%`,
                  '--bar-color': color,
                } as CSSProperties
              }
            />
          </button>
        ))}
      </div>
      <p>{line}</p>
    </section>
  );
}

function TagsAndNote({
  detail,
  undoable,
}: {
  detail: Detail;
  undoable: (message: string, undo: () => Promise<void>) => void;
}) {
  const { t } = useSettings();
  const names = new Map(detail.tags.map((tag) => [tag.id, tag.name]));
  const stored = detail.transaction?.notes ?? '';
  const [note, setNote] = useState(stored);
  const [seen, setSeen] = useState(stored);
  if (stored !== seen) {
    setSeen(stored);
    setNote(stored);
  }

  async function changeTags(next: string[], message: string) {
    undoable(message, await detail.setTags(next));
  }

  return (
    <section className="detail-section" aria-labelledby="detail-tags">
      <h2 id="detail-tags" className="detail-label">
        {t('detail.tagsAndNote')}
      </h2>
      <div className="detail-chips">
        {detail.tagIds.map((tagId) => (
          <span key={tagId} className="tag detail-tag">
            #{names.get(tagId)}
            <button
              type="button"
              aria-label={t('detail.removeTag', { name: names.get(tagId) ?? '' })}
              onClick={() =>
                void changeTags(
                  detail.tagIds.filter((id) => id !== tagId),
                  t('detail.tagRemoved', { name: names.get(tagId) ?? '' }),
                )
              }
            >
              <X size={12} aria-hidden="true" />
            </button>
          </span>
        ))}
        {detail.suggestedTags.map((tag) => (
          <button
            key={tag.id}
            type="button"
            className="detail-tag-suggest"
            onClick={() =>
              void changeTags([...detail.tagIds, tag.id], t('detail.tagAdded', { name: tag.name }))
            }
          >
            + #{tag.name}
          </button>
        ))}
      </div>
      <textarea
        className="input detail-note"
        rows={3}
        aria-label={t('detail.note')}
        placeholder={t('detail.notePlaceholder')}
        value={note}
        onChange={(event) => setNote(event.target.value)}
        onBlur={async () => {
          if (note.trim() !== stored.trim()) {
            undoable(t('detail.noteSaved'), await detail.setNote(note.trim()));
          }
        }}
      />
    </section>
  );
}

function HistoryText({
  event,
  tagNames,
}: {
  event: HistoryEvent;
  tagNames: ReadonlyMap<string, string>;
}) {
  const { t, settings } = useSettings();
  const store = useStore();
  const { byId } = useCategoryLookup();
  const accounts = useAccountLookup();
  const when = new Intl.DateTimeFormat(settings.locale, {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(event.at));
  const device = t(
    event.deviceId === store.deviceId ? 'detail.device.this' : 'detail.device.other',
  );

  function show(field: string, value: string | number | null): string {
    if (value === null || value === '') {
      return t('detail.log.empty');
    }
    switch (field) {
      case 'category':
        return byId.get(String(value))?.name ?? t('detail.log.empty');
      case 'account':
        return accounts.get(String(value))?.name ?? '';
      case 'amount':
        return formatMoney(Number(value), { locale: settings.locale });
      case 'date':
        return formatDate(String(value), settings.locale);
      default:
        return String(value);
    }
  }

  let text: string;
  switch (event.kind) {
    case 'created':
      text = t(`detail.log.created.${(event.source ?? 'manual') as TransactionSource}`);
      break;
    case 'changed':
      text =
        event.field === 'notes'
          ? t(event.to ? 'detail.log.noteEdited' : 'detail.log.noteCleared')
          : event.field === 'excluded'
            ? t(event.to ? 'detail.log.excludedOn' : 'detail.log.excludedOff')
            : t(`detail.log.${event.field}`, {
                from: show(event.field, event.from),
                to: show(event.field, event.to),
              });
      break;
    case 'tagAdded':
    case 'tagRemoved':
      text = t(`detail.log.${event.kind}`, { name: tagNames.get(event.tagId) ?? '' });
      break;
    default:
      text = t(`detail.log.${event.kind}`);
  }
  return (
    <>
      {text}
      <span className="muted detail-small tabular">
        {when} · {device}
      </span>
    </>
  );
}
