import { formatMoney, type MergeSuggestion } from '@lume/core';
import {
  tagFieldSize,
  useCategoryLookup,
  useSettings,
  useStore,
  useTagStories,
  type TagView,
  useDelayedFlag,
} from '@lume/ui';
import { Sparkles } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { formatDate } from '../../format';
import { ListSkeleton } from '../../shell/ListSkeleton';
import { useToast } from '../../shell/useToast';

type Props = {
  onBack: () => void;
  onSeeTransactions: (query: string) => void;
};

function compactAmount(cents: number, locale: string, thousand: string): string {
  if (cents >= 100000) {
    return `${(cents / 100000).toLocaleString(locale, { maximumFractionDigits: 1 })} ${thousand}`;
  }
  return Math.round(cents / 100).toLocaleString(locale);
}

function NameField({ view, onRename }: { view: TagView; onRename: (name: string) => void }) {
  const { t } = useSettings();
  const [name, setName] = useState(view.tag.name);
  return (
    <input
      className="tag-name-input"
      aria-label={t('tags.name')}
      value={name}
      maxLength={40}
      onChange={(event) => setName(event.target.value.replace(/^#/, ''))}
      onBlur={() => (name.trim() ? onRename(name) : setName(view.tag.name))}
      onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
    />
  );
}

export function TagsDesktop({ onBack, onSeeTransactions }: Props) {
  const store = useStore();
  const { t, settings } = useSettings();
  const toast = useToast();
  const stories = useTagStories();
  const slow = useDelayedFlag(stories.loading);
  const { byId: categories } = useCategoryLookup();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [merging, setMerging] = useState(false);
  const [draft, setDraft] = useState('');
  const locale = settings.locale;
  const money = (cents: number) => formatMoney(cents, { locale });
  const selected =
    stories.views.find((view) => view.tag.id === selectedId) ?? stories.views[0] ?? null;
  const nameOf = (id: string) => stories.views.find((view) => view.tag.id === id)?.tag.name ?? '';

  async function merge(sourceId: string, targetId: string) {
    const undo = await stories.merge(sourceId, targetId);
    setMerging(false);
    setSelectedId(targetId);
    toast({
      message: t('tags.mergedToast', { source: nameOf(sourceId), target: nameOf(targetId) }),
      action: {
        label: t('toast.undo'),
        run: async () => {
          await undo();
          setSelectedId(sourceId);
        },
      },
    });
  }

  async function remove(view: TagView) {
    const undo = await stories.remove(view.tag.id);
    setSelectedId(null);
    toast({
      message: t('tags.removedToast', { name: view.tag.name, count: view.story.count }),
      action: { label: t('toast.undo'), run: undo },
    });
  }

  function period(view: TagView): string {
    const { firstOn, lastOn } = view.story;
    if (!firstOn || !lastOn) {
      return t('tags.unused');
    }
    return firstOn === lastOn
      ? formatDate(firstOn, locale)
      : t('tags.period', { from: formatDate(firstOn, locale), to: formatDate(lastOn, locale) });
  }

  const suggestionText = (suggestion: MergeSuggestion) =>
    t('tags.suggestMerge', {
      source: nameOf(suggestion.sourceId),
      target: nameOf(suggestion.targetId),
      count: suggestion.together,
    });

  const create = (
    <form
      className="tag-create"
      onSubmit={(event) => {
        event.preventDefault();
        if (draft.trim()) {
          void store.tags.create(draft).then(() => setDraft(''));
        }
      }}
    >
      <input
        className="input"
        aria-label={t('tags.create')}
        placeholder={t('tags.createPlaceholder')}
        value={draft}
        maxLength={40}
        onChange={(event) => setDraft(event.target.value.replace(/^#/, ''))}
      />
      <button className="button" type="submit" disabled={!draft.trim()}>
        {t('tags.createButton')}
      </button>
    </form>
  );

  return (
    <div className="page tags-screen">
      <header className="screen-hero">
        <div>
          <p className="crumbs muted">
            <button className="link-button" type="button" onClick={onBack}>
              {t('nav.transactions')}
            </button>{' '}
            / {t('tags.title')}
          </p>
          <h1 className="screen-heading">{t('tags.heading')}</h1>
        </div>
        <p className="muted screen-lede">{t('tags.lede')}</p>
      </header>

      {stories.suggestions.slice(0, 2).map((suggestion) => (
        <div key={`${suggestion.sourceId}|${suggestion.targetId}`} className="tag-suggestion rise">
          <Sparkles size={18} aria-hidden="true" />
          <span>{suggestionText(suggestion)}</span>
          <button
            className="button"
            data-variant="ghost-border"
            type="button"
            onClick={() => void stories.dismiss(suggestion)}
          >
            {t('tags.keepApart')}
          </button>
          <button
            className="button"
            data-variant="ink"
            type="button"
            onClick={() => void merge(suggestion.sourceId, suggestion.targetId)}
          >
            {t('tags.mergeInto', { name: nameOf(suggestion.targetId) })}
          </button>
        </div>
      ))}

      {stories.error ? (
        <p className="muted">{t('tags.error')}</p>
      ) : slow ? (
        <ListSkeleton rows={4} height={72} />
      ) : stories.views.length === 0 && !stories.loading ? (
        <div className="panel empty">
          <p>{t('tags.empty')}</p>
          {create}
        </div>
      ) : (
        <div className="tags-layout">
          <section className="tags-field-wrap" aria-label={t('tags.field')}>
            {merging && selected && (
              <p className="tag-merging rise">
                {t('tags.pickTarget', { name: selected.tag.name })}{' '}
                <button className="link-button" type="button" onClick={() => setMerging(false)}>
                  {t('themeEditor.cancel')}
                </button>
              </p>
            )}
            <div
              className="tags-field"
              style={{ aspectRatio: `${tagFieldSize.width} / ${tagFieldSize.height}` }}
            >
              {stories.views.map((view, index) => {
                const { bubble } = view;
                const isSelected = view.tag.id === selected?.tag.id;
                const isTarget = merging && !isSelected;
                const style = {
                  left: `${((bubble.x - bubble.r) / tagFieldSize.width) * 100}%`,
                  top: `${((bubble.y - bubble.r) / tagFieldSize.height) * 100}%`,
                  width: `${((bubble.r * 2) / tagFieldSize.width) * 100}%`,
                  background: view.color,
                  animationDelay: `${(index * 0.7).toFixed(1)}s`,
                  '--bubble-font': bubble.r > 80 ? '18px' : bubble.r > 60 ? '15px' : '13px',
                } as CSSProperties;
                return (
                  <button
                    key={view.tag.id}
                    type="button"
                    className="tag-bubble"
                    data-target={isTarget || undefined}
                    aria-pressed={isSelected}
                    aria-label={
                      isTarget
                        ? t('tags.bubbleTarget', {
                            name: view.tag.name,
                            amount: money(view.story.spentCents),
                            count: view.story.count,
                          })
                        : t('tags.bubble', {
                            name: view.tag.name,
                            amount: money(view.story.spentCents),
                            count: view.story.count,
                          })
                    }
                    style={style}
                    onClick={() =>
                      isTarget && selected
                        ? void merge(selected.tag.id, view.tag.id)
                        : (setSelectedId(view.tag.id), setMerging(false))
                    }
                  >
                    <span className="tag-bubble-name">#{view.tag.name}</span>
                    <span className="tag-bubble-amount money">
                      {compactAmount(view.story.spentCents, locale, t('tags.thousand'))}
                    </span>
                  </button>
                );
              })}
            </div>
            {create}
          </section>

          {selected && (
            <aside
              key={selected.tag.id}
              className="tag-detail rise"
              aria-label={t('tags.detail')}
              style={{ borderColor: `color-mix(in srgb, ${selected.color} 40%, transparent)` }}
            >
              <div className="tag-detail-head">
                <span className="tag-hash" style={{ color: selected.color }}>
                  #
                </span>
                <NameField
                  view={selected}
                  onRename={(name) => void stories.rename(selected.tag.id, name)}
                />
              </div>
              <div className="tag-meta muted">
                <span>{period(selected)}</span>
                <span className="money">{t('tags.count', { count: selected.story.count })}</span>
              </div>
              <p className="tag-total money">{money(selected.story.spentCents)}</p>

              {selected.story.byCategory.length > 0 && (
                <div>
                  <div className="where-bar" aria-hidden="true">
                    {selected.story.byCategory.map((part) => (
                      <span
                        key={part.categoryId ?? 'none'}
                        style={{
                          flexGrow: part.cents,
                          background:
                            (part.categoryId && categories.get(part.categoryId)?.color) ||
                            'var(--color-text-muted)',
                        }}
                      />
                    ))}
                  </div>
                  <ul className="tag-categories">
                    {selected.story.byCategory.map((part) => (
                      <li key={part.categoryId ?? 'none'}>
                        <span
                          className="where-swatch"
                          style={{
                            background:
                              (part.categoryId && categories.get(part.categoryId)?.color) ||
                              'var(--color-text-muted)',
                          }}
                        />
                        <span>
                          {(part.categoryId && categories.get(part.categoryId)?.name) ||
                            t('category.none')}
                        </span>
                        <span className="money muted">
                          {Math.round((part.cents / selected.story.spentCents) * 100)}%
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {selected.story.latest.length > 0 && (
                <ul className="tag-latest">
                  {selected.story.latest.map((item) => (
                    <li key={item.transactionId}>
                      <span className="money muted">{formatDate(item.occurredOn, locale)}</span>
                      <span className="tag-latest-bar" style={{ background: selected.color }} />
                      <span className="tag-latest-name">{item.description}</span>
                      <span className="money">{money(Math.abs(item.amountCents))}</span>
                    </li>
                  ))}
                </ul>
              )}

              <div className="swatches" role="radiogroup" aria-label={t('tags.color')}>
                {stories.palette.map((color, index) => (
                  <button
                    key={color + index}
                    type="button"
                    role="radio"
                    className="swatch"
                    aria-checked={selected.colorIndex === index}
                    aria-label={t('accounts.colorOption', { number: index + 1 })}
                    style={{ background: color }}
                    onClick={() => void stories.setColor(selected.tag.id, index)}
                  />
                ))}
              </div>

              <div className="tag-actions">
                <button
                  className="link-button"
                  type="button"
                  disabled={selected.story.count === 0}
                  onClick={() => onSeeTransactions(selected.tag.name)}
                >
                  {t('tags.seeTransactions', { count: selected.story.count })}
                </button>
                <button
                  className="button"
                  data-variant="ghost-border"
                  type="button"
                  disabled={stories.views.length < 2}
                  onClick={() => setMerging(true)}
                >
                  {t('tags.merge')}
                </button>
                <button
                  className="button"
                  data-variant="ghost-border"
                  type="button"
                  onClick={() => void remove(selected)}
                >
                  {t('tags.remove')}
                </button>
              </div>
              <p className="muted tag-remove-hint">{t('tags.removeHint')}</p>
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
