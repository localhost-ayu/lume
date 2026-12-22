import { formatMoney, type SearchToken } from '@lume/core';
import {
  Money,
  useAccounts,
  useCategoryLookup,
  useSearch,
  useSettings,
  VirtualList,
  type SearchFacet,
  type SearchRow,
  useDelayedFlag,
} from '@lume/ui';
import { Bookmark, Search, X } from 'lucide-react';
import { useEffect, useRef, type CSSProperties } from 'react';
import { formatDate } from '../../format';
import { ListSkeleton } from '../../shell/ListSkeleton';
import { useToast } from '../../shell/useToast';

const rowHeight = 60;

function binLabel(min: number, max: number | null): string {
  if (min === 0) {
    return `<${(max ?? 0) / 100}`;
  }
  return max === null ? `${min / 100 >= 1000 ? `${min / 100000}k` : min / 100}+` : `${min / 100}`;
}

export function SearchDesktop({
  initialQuery = '',
  onBack,
  onOpenTransaction,
}: {
  initialQuery?: string;
  onBack: () => void;
  onOpenTransaction: (id: string) => void;
}) {
  const { t, settings } = useSettings();
  const toast = useToast();
  const search = useSearch(initialQuery);
  const slow = useDelayedFlag(search.loading);
  const { data: accounts = [] } = useAccounts(true);
  const { byId: categories } = useCategoryLookup();
  const inputRef = useRef<HTMLInputElement>(null);
  const money = (cents: number) => formatMoney(Math.abs(cents), { locale: settings.locale });

  useEffect(() => {
    inputRef.current?.focus();
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing = target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
      if (event.key === '/' && !typing) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function tokenLabel(token: SearchToken): string {
    switch (token.type) {
      case 'amount':
        return t(token.op === '>' ? 'search.above' : 'search.below', {
          amount: money(token.cents),
        });
      case 'month':
        return new Intl.DateTimeFormat(settings.locale, { month: 'long', timeZone: 'UTC' }).format(
          new Date(Date.UTC(2026, token.month - 1, 1)),
        );
      case 'account':
        return accounts
          .filter((account) => token.accountIds.includes(account.id))
          .map((account) => account.name)
          .join(', ');
      case 'category':
        return categories.get(token.categoryId)?.name ?? token.word;
      case 'direction':
        return t(token.direction === 'out' ? 'search.expenses' : 'search.incomes');
      default:
        return token.word;
    }
  }

  async function saveView() {
    const name = search.tokens.map(tokenLabel).join(' · ');
    const undo = await search.saveView(name);
    toast({
      message: t('search.saved'),
      action: { label: t('toast.undo'), run: undo },
    });
  }

  const blocker = search.blocker ? search.tokens[search.blocker.index] : null;

  return (
    <div className="page search-screen">
      <p className="crumbs muted">
        <button className="link-button" type="button" onClick={onBack}>
          {t('transactions.title')}
        </button>{' '}
        / {t('search.crumb')}
      </p>

      <div className="search-top">
        <label className="search-bar">
          <Search size={22} aria-hidden="true" />
          <input
            ref={inputRef}
            value={search.query}
            onChange={(event) => search.setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && search.query) {
                event.stopPropagation();
                search.setQuery('');
              }
            }}
            aria-label={t('search.label')}
            placeholder={t('search.placeholder')}
            spellCheck={false}
            autoComplete="off"
          />
          <kbd>/</kbd>
        </label>
        <div className="search-chips">
          <span className="muted">
            {search.tokens.length ? t('search.understood') : t('search.hint')}
          </span>
          {search.tokens.map((token, index) => (
            <span key={`${index}-${token.word}`} className="search-chip" data-type={token.type}>
              <span className="muted">{t(`search.kind.${token.type}`)}</span>
              <span>{tokenLabel(token)}</span>
              <button
                type="button"
                aria-label={t('search.removeChip', { label: tokenLabel(token) })}
                onClick={() => search.removeWord(index)}
              >
                <X size={10} aria-hidden="true" />
              </button>
            </span>
          ))}
          {search.tokens.length > 0 && !search.currentView && (
            <button className="search-save" type="button" onClick={() => void saveView()}>
              <Bookmark size={14} aria-hidden="true" />
              {t('search.save')}
            </button>
          )}
        </div>
      </div>

      <div className="search-layout">
        <aside className="search-filters" aria-label={t('search.filters')}>
          {search.views.length > 0 && (
            <div className="search-group">
              <h2 className="detail-label">{t('search.views')}</h2>
              {search.views.map((view) => (
                <div key={view.query} className="search-view">
                  <button
                    type="button"
                    aria-pressed={view === search.currentView}
                    onClick={() => search.setQuery(view.query)}
                  >
                    <span>{view.name}</span>
                    <span className="muted tabular">{view.query}</span>
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={t('search.removeView', { name: view.name })}
                    onClick={async () => {
                      const undo = await search.removeView(view.query);
                      toast({
                        message: t('search.viewRemoved'),
                        action: { label: t('toast.undo'), run: undo },
                      });
                    }}
                  >
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="search-group">
            <h2 className="detail-label">{t('search.amount')}</h2>
            <div className="search-bins" role="group" aria-label={t('search.bins')}>
              {search.bins.map(({ bin, words, count, active }) => {
                const highest = Math.max(...search.bins.map((item) => item.count), 1);
                return (
                  <button
                    key={bin.min}
                    type="button"
                    aria-pressed={active}
                    aria-label={t(bin.max === null ? 'search.binAbove' : 'search.binRange', {
                      min: bin.min / 100,
                      max: (bin.max ?? 0) / 100,
                      count,
                    })}
                    onClick={() => search.setAmountBin(words)}
                  >
                    <span className="muted tabular">{count}</span>
                    <span
                      className="search-bin"
                      style={{ height: `${(count / highest) * 80}%` } as CSSProperties}
                    />
                    <span className="muted tabular">{binLabel(bin.min, bin.max)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <FacetGroup
            title={t('search.month')}
            facets={search.facets.months}
            onToggle={search.toggle}
          />
          <FacetGroup
            title={t('search.category')}
            facets={search.facets.categories}
            onToggle={search.toggle}
          />
          <FacetGroup
            title={t('search.account')}
            facets={search.facets.accounts}
            onToggle={search.toggle}
          />
        </aside>

        <main className="search-results">
          <div className="search-summary">
            <div>
              <p className="muted">{t('search.found')}</p>
              <p className="search-count tabular">{search.results.length}</p>
            </div>
            <div>
              <p className="muted">{t('search.wentOut')}</p>
              <p className="search-total tabular">{money(search.totals.outCents)}</p>
            </div>
            {search.totals.inCents > 0 && (
              <div>
                <p className="muted">{t('search.cameIn')}</p>
                <p className="search-total tabular" data-positive="true">
                  +{money(search.totals.inCents)}
                </p>
              </div>
            )}
            <div className="segmented push" role="radiogroup" aria-label={t('search.sort')}>
              {(['recent', 'largest'] as const).map((sort) => (
                <button
                  key={sort}
                  type="button"
                  role="radio"
                  aria-checked={search.sort === sort}
                  onClick={() => search.setSort(sort)}
                >
                  {t(`search.sort.${sort}`)}
                </button>
              ))}
            </div>
          </div>

          {search.suggestion && (
            <button
              type="button"
              className="search-suggestion"
              onClick={() => search.suggestion && search.setQuery(search.suggestion.query)}
            >
              <span>
                {t('search.didYouMean')} <strong>{search.suggestion.word}</strong>?
              </span>
              <span className="muted tabular">
                {t('search.suggestionCount', { count: search.suggestion.count })}
              </span>
            </button>
          )}

          {blocker && search.blocker && (
            <div className="search-blocker">
              <p>
                {t('search.blockerBefore')} <strong>{tokenLabel(blocker)}</strong>
                {t('search.blockerAfter', { count: search.blocker.count })}
              </p>
              <button
                className="button"
                data-variant="primary"
                type="button"
                onClick={() => search.blocker && search.removeWord(search.blocker.index)}
              >
                {t('search.removeBlocker', { label: tokenLabel(blocker) })}
              </button>
            </div>
          )}

          {slow ? (
            <ListSkeleton />
          ) : !search.loading && search.results.length === 0 && !blocker ? (
            <p className="panel empty muted">{t('search.empty')}</p>
          ) : (
            <VirtualList
              className="search-list"
              label={t('search.results')}
              items={search.results}
              rowHeight={rowHeight}
              getKey={(row) => row.transaction.id}
              renderRow={(row) => (
                <ResultRow
                  row={row}
                  onOpen={() => onOpenTransaction(row.transaction.id)}
                  onTag={(name) => search.toggle([`#${name}`])}
                />
              )}
            />
          )}
        </main>
      </div>
    </div>
  );
}

function FacetGroup({
  title,
  facets,
  onToggle,
}: {
  title: string;
  facets: readonly SearchFacet[];
  onToggle: (words: readonly string[]) => void;
}) {
  if (facets.length === 0) {
    return null;
  }
  return (
    <div className="search-group">
      <h2 className="detail-label">{title}</h2>
      <div className="detail-chips">
        {facets.map((facet) => (
          <button
            key={facet.word}
            type="button"
            className="search-facet"
            aria-pressed={facet.active}
            style={{ '--chip-color': facet.color ?? 'var(--color-accent)' } as CSSProperties}
            onClick={() => onToggle([facet.word])}
          >
            <span className="dot" aria-hidden="true" />
            {facet.label}
            <span className="muted tabular">{facet.count}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function ResultRow({
  row,
  onOpen,
  onTag,
}: {
  row: SearchRow;
  onOpen: () => void;
  onTag: (name: string) => void;
}) {
  const { t, settings } = useSettings();
  return (
    <div className="search-row">
      <button type="button" className="search-row-main" onClick={onOpen}>
        <span className="muted tabular search-row-date">
          {formatDate(row.occurredOn, settings.locale)}
        </span>
        <span
          className="dot"
          style={{ background: row.color ?? 'var(--color-border)' }}
          aria-hidden="true"
        />
        <span className="search-row-text">
          <span>{row.description || t('transactions.noDescription')}</span>
          <span className="muted">
            {[
              row.categoryName || t('home.reason.none'),
              row.accountName,
              ...(row.amountCents === row.transaction.amountCents
                ? []
                : [
                    t('search.partOf', {
                      amount: formatMoney(Math.abs(row.transaction.amountCents), {
                        locale: settings.locale,
                      }),
                    }),
                  ]),
            ].join(' · ')}
          </span>
        </span>
      </button>
      <span className="search-row-tags">
        {row.tagNames.map((name) => (
          <button key={name} type="button" className="tag" onClick={() => onTag(name)}>
            #{name}
          </button>
        ))}
      </span>
      <Money cents={row.amountCents} signed className="search-row-amount" />
    </div>
  );
}
