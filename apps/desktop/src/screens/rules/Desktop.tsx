import { formatMoney, type CategoryKind } from '@lume/core';
import {
  Icon,
  useCategoryRules,
  useSettings,
  type CategoryRulesView,
  type NewRuleDraft,
  type RuleView,
} from '@lume/ui';
import { GripVertical, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState, type CSSProperties, type KeyboardEvent } from 'react';
import { formatMonthName } from '../../format';
import { useToast } from '../../shell/useToast';

type Props = { onBack: () => void };

const matchTypes: readonly NewRuleDraft['matchType'][] = ['contains', 'starts_with', 'equals'];
const visibleHits = 10;
const shownKeywords = 4;

function NameField({ value, onRename }: { value: string; onRename: (name: string) => void }) {
  const { t } = useSettings();
  const [name, setName] = useState(value);
  return (
    <input
      className="rules-name-input"
      aria-label={t('rules.categoryName')}
      value={name}
      maxLength={40}
      onChange={(event) => setName(event.target.value)}
      onBlur={() => (name.trim() && name.trim() !== value ? onRename(name) : setName(value))}
      onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
    />
  );
}

function KeywordsEditor({
  rule,
  onSave,
  onReset,
  onClose,
}: {
  rule: RuleView;
  onSave: (keywords: string[]) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const { t } = useSettings();
  const [text, setText] = useState(rule.keywords.join(', '));
  return (
    <form
      className="rules-keywords rise"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(text.split(','));
        onClose();
      }}
    >
      <input
        className="input money"
        aria-label={t('rules.keywords')}
        placeholder={t('rules.keywords')}
        value={text}
        onChange={(event) => setText(event.target.value)}
        autoFocus
      />
      <button className="button" data-variant="ink" type="submit">
        {t('rules.saveKeywords')}
      </button>
      <button
        className="button"
        data-variant="ghost-border"
        type="button"
        onClick={() => {
          onReset();
          onClose();
        }}
      >
        {t('rules.resetKeywords')}
      </button>
    </form>
  );
}

export function RulesDesktop({ onBack }: Props) {
  const { t, settings } = useSettings();
  const toast = useToast();
  const [kind, setKind] = useState<CategoryKind>('expense');
  const rules = useCategoryRules(kind);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [matchType, setMatchType] = useState<NewRuleDraft['matchType']>('contains');
  const [pattern, setPattern] = useState('');
  const [newCategory, setNewCategory] = useState<string | null>(null);
  const [editingKeywords, setEditingKeywords] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const locale = settings.locale;
  const money = (cents: number) => formatMoney(cents, { locale });
  const monthName = formatMonthName(rules.month.start, locale);

  const selected =
    rules.views.find((view) => view.category.id === selectedId) ?? rules.views[0] ?? null;
  const colorOf = (view: CategoryRulesView) =>
    rules.palette[view.colorIndex % rules.palette.length];

  const draft: NewRuleDraft | null = selected
    ? { categoryId: selected.category.id, matchType, pattern }
    : null;
  const preview = draft ? rules.preview(draft) : { matches: [], toChange: [] };
  const matchedIds = new Set(preview.matches.map((row) => row.id));

  const hitDescriptions = (() => {
    if (!pattern.trim()) {
      return [];
    }
    const seen = new Set<string>();
    const unique = (list: typeof preview.matches) =>
      list.filter((row) => {
        const key = row.description.toLowerCase();
        return seen.has(key) ? false : (seen.add(key), true);
      });
    const hits = unique(preview.matches).map((row) => ({ text: row.description, hit: true }));
    const others = unique(rules.rows.filter((row) => !matchedIds.has(row.id)))
      .slice(0, Math.max(0, visibleHits - hits.length))
      .map((row) => ({ text: row.description, hit: false }));
    return [...hits.slice(0, visibleHits), ...others];
  })();

  function ruleCount(count: number) {
    return count === 0
      ? t('rules.count.none')
      : count === 1
        ? t('rules.count.one')
        : t('rules.count.many', { count });
  }

  function pickKind(next: CategoryKind) {
    setKind(next);
    setSelectedId(null);
    setEditingKeywords(null);
  }

  function move(view: CategoryRulesView, offset: number) {
    const ids = rules.views.map((item) => item.category.id);
    const from = ids.indexOf(view.category.id);
    const to = from + offset;
    if (to < 0 || to >= ids.length) {
      return;
    }
    ids.splice(from, 1);
    ids.splice(to, 0, view.category.id);
    void rules.reorder(ids);
  }

  function dropOn(target: CategoryRulesView) {
    if (!dragId || dragId === target.category.id) {
      return;
    }
    const ids = rules.views.map((item) => item.category.id).filter((id) => id !== dragId);
    ids.splice(ids.indexOf(target.category.id), 0, dragId);
    setDragId(null);
    void rules.reorder(ids);
  }

  function onCategoryKey(event: KeyboardEvent, view: CategoryRulesView) {
    if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault();
      move(view, event.key === 'ArrowUp' ? -1 : 1);
    }
  }

  async function createRule(view: CategoryRulesView) {
    if (!draft || !pattern.trim()) {
      return;
    }
    const count = preview.toChange.length;
    const undo = await rules.createRule(draft, true);
    setPattern('');
    toast({
      message:
        count > 0
          ? t('rules.createdApplied', { count, name: view.category.name })
          : t('rules.created', { name: view.category.name }),
      action: { label: t('toast.undo'), run: undo },
    });
  }

  async function removeRule(rule: RuleView) {
    const undo = await rules.removeRule(rule);
    toast({
      message: t('rules.removedRule', { pattern: rule.pattern }),
      action: { label: t('toast.undo'), run: undo },
    });
  }

  async function removeCategory(view: CategoryRulesView) {
    const undo = await rules.removeCategory(view.category.id);
    setSelectedId(null);
    toast({
      message: t('rules.removedCategory', { name: view.category.name }),
      action: {
        label: t('toast.undo'),
        run: async () => {
          await undo();
          setSelectedId(view.category.id);
        },
      },
    });
  }

  function verb(rule: RuleView) {
    if (rule.origin === 'builtin') {
      return t('rules.verb.builtin');
    }
    const key =
      rule.matchField === 'amount'
        ? 'rules.verb.amount.range'
        : (`rules.verb.${rule.matchField}.${rule.matchType === 'range' ? 'contains' : rule.matchType}` as const);
    return t(key);
  }

  function shownPattern(rule: RuleView) {
    if (rule.origin !== 'builtin' || rule.keywords.length <= shownKeywords) {
      return rule.pattern;
    }
    const rest = rule.keywords.length - shownKeywords;
    return `${rule.keywords.slice(0, shownKeywords).join(', ')} ${t('rules.moreKeywords', { count: rest })}`;
  }

  function note(rule: RuleView) {
    switch (rule.note.kind) {
      case 'review':
        return t('rules.note.review', { count: rule.note.count });
      case 'corrected':
        return t('rules.note.corrected', { count: rule.note.count });
      case 'unused':
        return t('rules.note.unused');
      case 'builtin':
        return t('rules.note.builtin');
      case 'neverCorrected':
        return t('rules.note.neverCorrected');
    }
  }

  return (
    <div className="page rules-screen">
      <header className="screen-hero">
        <div>
          <p className="crumbs muted">
            <button className="link-button" type="button" onClick={onBack}>
              {t('nav.home')}
            </button>{' '}
            / {t('rules.crumb')}
          </p>
          <h1 className="screen-heading">{t('rules.heading')}</h1>
        </div>
        <p className="muted screen-lede">{t('rules.lede')}</p>
      </header>

      {rules.error ? (
        <p className="muted">{t('rules.error')}</p>
      ) : (
        <div className="rules-layout">
          <nav className="rules-nav" aria-label={t('rules.categories')}>
            <div className="rules-kinds" role="group" aria-label={t('rules.kinds')}>
              {(['expense', 'income'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={kind === option}
                  onClick={() => pickKind(option)}
                >
                  {t(option === 'expense' ? 'rules.kind.expense' : 'rules.kind.income')}
                </button>
              ))}
            </div>
            <ul className="rules-categories">
              {rules.views.map((view) => (
                <li
                  key={view.category.id}
                  draggable
                  data-dragging={dragId === view.category.id || undefined}
                  onDragStart={() => setDragId(view.category.id)}
                  onDragEnd={() => setDragId(null)}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={() => dropOn(view)}
                >
                  <button
                    type="button"
                    className="rules-category"
                    aria-current={view.category.id === selected?.category.id}
                    aria-describedby={`move-${view.category.id}`}
                    onClick={() => {
                      setSelectedId(view.category.id);
                      setEditingKeywords(null);
                    }}
                    onKeyDown={(event) => onCategoryKey(event, view)}
                  >
                    <GripVertical className="rules-grip" size={16} aria-hidden="true" />
                    <span className="rules-icon" style={{ background: colorOf(view) }}>
                      <Icon name={view.category.icon} size={19} />
                    </span>
                    <span className="rules-category-text">
                      <span>{view.category.name}</span>
                      <span className="muted">{ruleCount(view.rules.length)}</span>
                    </span>
                    <span className="money rules-category-month">{money(view.monthCents)}</span>
                  </button>
                  <span id={`move-${view.category.id}`} className="visually-hidden">
                    {t('rules.move', { name: view.category.name })}
                  </span>
                </li>
              ))}
            </ul>
            {newCategory === null ? (
              <button className="rules-new" type="button" onClick={() => setNewCategory('')}>
                <Plus size={16} aria-hidden="true" />
                {t('rules.newCategory')}
              </button>
            ) : (
              <form
                className="rules-new-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (newCategory.trim()) {
                    void rules.createCategory(newCategory).then((id) => {
                      setSelectedId(id);
                      setNewCategory(null);
                    });
                  }
                }}
              >
                <input
                  className="input"
                  aria-label={t('rules.newCategoryName')}
                  placeholder={t('rules.newCategoryName')}
                  value={newCategory}
                  maxLength={40}
                  autoFocus
                  onChange={(event) => setNewCategory(event.target.value)}
                  onKeyDown={(event) => event.key === 'Escape' && setNewCategory(null)}
                />
                <button className="button" data-variant="ink" type="submit">
                  {t('rules.createCategory')}
                </button>
              </form>
            )}
          </nav>

          {selected && (
            <section
              key={selected.category.id}
              className="rules-detail rise"
              aria-label={t('rules.selected')}
            >
              <div className="rules-head">
                <span
                  className="rules-icon rules-icon-large"
                  style={{ background: colorOf(selected) }}
                >
                  <Icon name={selected.category.icon} size={34} />
                </span>
                <div className="rules-head-text">
                  <NameField
                    value={selected.category.name}
                    onRename={(name) => void rules.rename(selected.category.id, name)}
                  />
                  <p className="muted">
                    {t('rules.monthLine', {
                      amount: money(selected.monthCents),
                      month: monthName,
                      rules: ruleCount(selected.rules.length),
                    })}
                  </p>
                </div>
                <div className="swatches" role="radiogroup" aria-label={t('rules.color')}>
                  {rules.palette.map((color, index) => (
                    <button
                      key={color + index}
                      type="button"
                      role="radio"
                      className="swatch"
                      aria-checked={selected.colorIndex % rules.palette.length === index}
                      aria-label={t('rules.colorOption', { number: index + 1 })}
                      style={{ background: color }}
                      onClick={() => void rules.setColor(selected.category.id, index)}
                    />
                  ))}
                </div>
              </div>

              <div className="rules-panel">
                <div className="rules-panel-head muted">
                  <span>{t('rules.listTitle')}</span>
                  <span>{t('rules.listColumns')}</span>
                </div>
                {selected.rules.length === 0 ? (
                  <p className="rules-empty muted">{t('rules.empty')}</p>
                ) : (
                  <ol className="rules-list">
                    {selected.rules.map((rule, index) => (
                      <li
                        key={rule.id}
                        data-enabled={rule.enabled}
                        data-review={rule.review || undefined}
                      >
                        <div className="rules-row">
                          <span className="money muted rules-number">{index + 1}</span>
                          <span className="rules-text">
                            <span className="rules-line">
                              {verb(rule)} <code className="money">{shownPattern(rule)}</code>
                              <span className="rules-origin" data-origin={rule.origin}>
                                {t(`rules.origin.${rule.origin}`)}
                              </span>
                            </span>
                            <span className="rules-note">{note(rule)}</span>
                          </span>
                          <span className="money rules-hits">{rule.check.agreed}</span>
                          <span
                            className="rules-confidence"
                            role="img"
                            aria-label={t('rules.confidence', { level: rule.confidence })}
                            style={{ '--rule-color': colorOf(selected) } as CSSProperties}
                          >
                            {[1, 2, 3, 4].map((level) => (
                              <span key={level} data-on={level <= rule.confidence || undefined} />
                            ))}
                          </span>
                          <label className="switch">
                            <input
                              type="checkbox"
                              checked={rule.enabled}
                              aria-label={t(rule.enabled ? 'rules.switchOn' : 'rules.switchOff', {
                                pattern: rule.pattern,
                              })}
                              onChange={() => void rules.toggle(selected, rule)}
                            />
                          </label>
                          {rule.origin === 'builtin' ? (
                            <button
                              className="icon-button"
                              type="button"
                              aria-label={t('rules.editKeywords')}
                              aria-expanded={editingKeywords === rule.id}
                              onClick={() =>
                                setEditingKeywords(editingKeywords === rule.id ? null : rule.id)
                              }
                            >
                              <Pencil size={15} aria-hidden="true" />
                            </button>
                          ) : (
                            <button
                              className="icon-button"
                              type="button"
                              aria-label={t('rules.removeRule', { pattern: rule.pattern })}
                              onClick={() => void removeRule(rule)}
                            >
                              <Trash2 size={15} aria-hidden="true" />
                            </button>
                          )}
                        </div>
                        {editingKeywords === rule.id && (
                          <KeywordsEditor
                            rule={rule}
                            onSave={(keywords) => void rules.setKeywords(selected, keywords)}
                            onReset={() => void rules.resetKeywords(selected)}
                            onClose={() => setEditingKeywords(null)}
                          />
                        )}
                      </li>
                    ))}
                  </ol>
                )}
              </div>

              <form
                className="rules-create"
                onSubmit={(event) => {
                  event.preventDefault();
                  void createRule(selected);
                }}
              >
                <h2>{t('rules.newRule', { name: selected.category.name })}</h2>
                <div className="rules-create-row">
                  {matchTypes.map((type) => (
                    <button
                      key={type}
                      type="button"
                      className="rules-match"
                      aria-pressed={matchType === type}
                      onClick={() => setMatchType(type)}
                    >
                      {t(`rules.match.${type}`)}
                    </button>
                  ))}
                  <input
                    className="input money rules-pattern"
                    aria-label={t('rules.pattern')}
                    placeholder={t('rules.patternPlaceholder')}
                    value={pattern}
                    maxLength={80}
                    onChange={(event) => setPattern(event.target.value)}
                  />
                </div>
                <p className="muted rules-test" aria-live="polite">
                  {pattern.trim()
                    ? t('rules.testLine', {
                        count: preview.matches.length,
                        total: rules.sampleSize,
                        name: selected.category.name,
                      })
                    : t('rules.testIdle')}
                </p>
                {hitDescriptions.length > 0 && (
                  <ul
                    className="rules-test-hits"
                    aria-label={t('rules.testHits')}
                    style={{ '--rule-color': colorOf(selected) } as CSSProperties}
                  >
                    {hitDescriptions.map((item) => (
                      <li key={item.text} className="money" data-hit={item.hit || undefined}>
                        {item.text}
                      </li>
                    ))}
                  </ul>
                )}
                <button
                  className="button"
                  data-variant="ink"
                  type="submit"
                  disabled={!pattern.trim()}
                >
                  {preview.toChange.length > 0
                    ? t('rules.createApply', { count: preview.toChange.length })
                    : t('rules.create')}
                </button>
              </form>

              <button
                className="button rules-remove-category"
                data-variant="ghost-border"
                type="button"
                onClick={() => void removeCategory(selected)}
              >
                {t('rules.removeCategory')}
              </button>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
