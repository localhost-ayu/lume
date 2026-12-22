import {
  Money,
  useInboxQueue,
  useSettings,
  type InboxAction,
  type InboxEntry,
  type Undo,
  useDelayedFlag,
} from '@lume/ui';
import type { DateRange } from '@lume/core';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { formatDate, formatMonth } from '../../format';
import { ListSkeleton } from '../../shell/ListSkeleton';
import { useToast } from '../../shell/useToast';

type Props = {
  onReview: (batchId: string) => void;
  onImport: () => void;
  onCloseMonth: (range: DateRange) => void;
  onBalances: (accountIds: string[]) => void;
  onHome: () => void;
  onOpenTransaction: (id: string) => void;
};

const pipLimit = 14;
const actionKeys = ['1', '2', '3'];

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  );
}

export function InboxDesktop({
  onReview,
  onImport,
  onCloseMonth,
  onBalances,
  onHome,
  onOpenTransaction,
}: Props) {
  const { t, settings } = useSettings();
  const toast = useToast();
  const locale = settings.locale;
  const queue = useInboxQueue({
    formatDate: useCallback((iso: string) => formatDate(iso, locale), [locale]),
    formatMonth: useCallback((iso: string) => formatMonth(iso, locale), [locale]),
    onReview,
    onCloseMonth,
    onImport,
    onBalances,
    onOpenTransaction,
  });
  const entries = queue.entries;
  const slow = useDelayedFlag(queue.loading);
  const [resolved, setResolved] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [lastIndex, setLastIndex] = useState(0);
  const lastUndo = useRef<Undo | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const found = entries.findIndex((entry) => entry.id === selectedId);
  const selectedIndex = found >= 0 ? found : Math.min(lastIndex, entries.length - 1);
  const selected = entries[selectedIndex];
  const left = entries.length;
  const total = left + resolved;
  const progress = total > 0 ? resolved / total : 0;
  const empty = !queue.loading && left === 0;

  const select = useCallback((index: number, list: InboxEntry[]) => {
    const entry = list[index];
    if (entry) {
      setSelectedId(entry.id);
      setLastIndex(index);
    }
  }, []);

  const undo = useCallback(async () => {
    const run = lastUndo.current;
    if (!run) {
      return;
    }
    lastUndo.current = null;
    await run();
    setResolved((count) => Math.max(0, count - 1));
  }, []);

  const act = useCallback(
    async (entry: InboxEntry, action: InboxAction) => {
      setLastIndex(entries.indexOf(entry));
      const reverse = await action.run();
      if (!action.done) {
        return;
      }
      setResolved((count) => count + 1);
      lastUndo.current = reverse;
      toast(
        reverse
          ? { message: action.done, action: { label: t('toast.undo'), run: () => void undo() } }
          : { message: action.done },
      );
    },
    [entries, t, toast, undo],
  );

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (isTyping(event.target) || event.altKey) {
        return;
      }
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === 'z') {
        if (lastUndo.current) {
          event.preventDefault();
          void undo();
        }
        return;
      }
      if (mod) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === 'j' || key === 'arrowdown') {
        event.preventDefault();
        select(Math.min(selectedIndex + 1, entries.length - 1), entries);
      } else if (key === 'k' || key === 'arrowup') {
        event.preventDefault();
        select(Math.max(selectedIndex - 1, 0), entries);
      } else if (selected && actionKeys.includes(key)) {
        const action = selected.actions[actionKeys.indexOf(key)];
        if (action) {
          event.preventDefault();
          void act(selected, action);
        }
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [act, entries, select, selected, selectedIndex, undo]);

  useEffect(() => {
    if (selected) {
      listRef.current
        ?.querySelector(`[data-entry="${CSS.escape(selected.id)}"]`)
        ?.scrollIntoView({ block: 'nearest' });
    }
  }, [selected]);

  const pipCount = Math.min(total, pipLimit);
  const filledPips = Math.round(progress * pipCount);

  return (
    <div
      className="page inbox"
      data-empty={empty || undefined}
      style={{ '--inbox-progress': empty ? 1 : progress } as CSSProperties}
    >
      <span className="inbox-light" aria-hidden="true" />
      <section className="inbox-summary" aria-label={t('inbox.summary')}>
        <p className="crumbs muted">
          <button className="link-button" type="button" onClick={onHome}>
            {t('nav.home')}
          </button>{' '}
          / {t('inbox.title')}
        </p>
        {queue.error ? <p className="error-text">{t('app.loadError')}</p> : null}
        {!empty && left > 0 && (
          <>
            <p className="inbox-count" key={left}>
              {left}
            </p>
            <p className="inbox-left">{t(left === 1 ? 'inbox.leftOne' : 'inbox.leftMany')}</p>
            <p className="muted">{t('inbox.minutes', { count: queue.minutes })}</p>
            {pipCount > 1 && (
              <div className="inbox-pips" aria-hidden="true">
                {Array.from({ length: pipCount }, (_, index) => (
                  <span key={index} data-done={index < filledPips || undefined} />
                ))}
              </div>
            )}
          </>
        )}
        {empty && (
          <>
            <div className="inbox-zero" aria-hidden="true">
              <span className="inbox-ring" />
              <span className="inbox-ring" />
              <span className="inbox-count">0</span>
            </div>
            <h1 className="inbox-zero-title">{t('inbox.zero.title')}</h1>
            <p className="inbox-zero-body">{t('inbox.zero.body')}</p>
            <div className="inbox-zero-actions">
              <button className="button" data-variant="primary" type="button" onClick={onHome}>
                {t('inbox.zero.back')}
              </button>
              <button className="button" type="button" onClick={onImport}>
                {t('import.button')}
              </button>
            </div>
          </>
        )}
        <dl className="inbox-keys">
          <dt>
            <kbd className="kbd">J</kbd> <kbd className="kbd">K</kbd>
          </dt>
          <dd>{t('inbox.keys.move')}</dd>
          <dt>
            <kbd className="kbd">1</kbd> <kbd className="kbd">2</kbd> <kbd className="kbd">3</kbd>
          </dt>
          <dd>{t('inbox.keys.act')}</dd>
          <dt>
            <kbd className="kbd">Ctrl</kbd> <kbd className="kbd">Z</kbd>
          </dt>
          <dd>{t('inbox.keys.undo')}</dd>
        </dl>
      </section>

      <section className="inbox-items" aria-label={t('inbox.items')} ref={listRef}>
        {!empty && <h1 className="visually-hidden">{t('inbox.title')}</h1>}
        {slow && <ListSkeleton rows={4} height={56} />}
        {queue.groups.map((group) => (
          <div key={group.id} className="inbox-group" data-group={group.id}>
            <h2 className="inbox-group-title">
              <span className="inbox-group-dot" aria-hidden="true" />
              {t(`inbox.group.${group.id}`)}
              <span className="money">{group.entries.length}</span>
            </h2>
            <ul className="inbox-entries">
              {group.entries.map((entry) => (
                <Entry
                  key={entry.id}
                  entry={entry}
                  selected={entry === selected}
                  onSelect={() => select(entries.indexOf(entry), entries)}
                  onAct={(action) => void act(entry, action)}
                />
              ))}
            </ul>
          </div>
        ))}
        {empty && <p className="inbox-zero-hint">{t('inbox.zero.hint')}</p>}
      </section>
    </div>
  );
}

function Entry({
  entry,
  selected,
  onSelect,
  onAct,
}: {
  entry: InboxEntry;
  selected: boolean;
  onSelect: () => void;
  onAct: (action: InboxAction) => void;
}) {
  const { t } = useSettings();
  const pick = entry.pick;
  return (
    <li
      className="inbox-entry"
      data-entry={entry.id}
      data-selected={selected || undefined}
      aria-current={selected || undefined}
      onPointerDown={onSelect}
      onFocus={onSelect}
    >
      <div className="inbox-entry-text">
        <p className="inbox-entry-head">
          <strong>{entry.title}</strong>
          {entry.amountCents !== null && (
            <span className="inbox-entry-amount">
              {entry.approximate && '≈ '}
              <Money cents={entry.amountCents} signed />
            </span>
          )}
          {entry.amountText && <span className="inbox-entry-amount money">{entry.amountText}</span>}
        </p>
        <p className="inbox-entry-sub">{entry.sub}</p>
      </div>
      <div className="inbox-entry-actions">
        {entry.actions.map((action, index) => (
          <button
            key={action.label}
            className="inbox-action"
            data-tone={action.tone}
            type="button"
            onClick={() => onAct(action)}
          >
            {selected && (
              <span className="inbox-action-key" aria-hidden="true">
                {index + 1}
              </span>
            )}
            {action.color && <span className="category-dot" style={{ background: action.color }} />}
            {action.label}
          </button>
        ))}
        {pick && (
          <select
            className="inbox-action inbox-pick"
            data-tone="ghost"
            value=""
            aria-label={t('inbox.chooseCategory', { description: entry.title })}
            onChange={(event) => {
              const category = pick.categories.find((item) => item.id === event.target.value);
              if (category) {
                onAct({
                  label: category.name,
                  tone: 'chip',
                  done: t('inbox.done.categorized', {
                    description: entry.title,
                    category: category.name,
                  }),
                  run: () => pick.run(category.id),
                });
              }
            }}
          >
            <option value="">{t('inbox.other')}</option>
            {pick.categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        )}
      </div>
    </li>
  );
}
