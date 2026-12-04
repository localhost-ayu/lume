import {
  checkKeywords,
  checkRule,
  defaultHeuristics,
  financialMonth,
  merchantKey,
  needsReview,
  previewRule,
  ruleConfidence,
  summarizeMonth,
  toIsoDate,
  type CategorizedRow,
  type CategoryKind,
  type Confidence,
  type RuleCheck,
  type RuleMatchField,
  type RuleMatchType,
} from '@lume/core';
import { useCallback, useMemo } from 'react';
import {
  categoryColorIndex,
  useActivePreset,
  useCategories,
  useCategoryLookup,
  useHeuristicOverrides,
  useRules,
  useTransactions,
  type CategoryView,
} from './data';
import { useSettings } from './settings';
import { useStore } from './store';

export type RuleOriginView = 'user' | 'learned' | 'builtin';

export type RuleNote =
  | { kind: 'review'; count: number }
  | { kind: 'unused' }
  | { kind: 'builtin' }
  | { kind: 'corrected'; count: number }
  | { kind: 'neverCorrected' };

export type RuleView = {
  id: string;
  origin: RuleOriginView;
  matchField: RuleMatchField;
  matchType: RuleMatchType;
  pattern: string;
  keywords: readonly string[];
  enabled: boolean;
  check: RuleCheck;
  confidence: Confidence;
  review: boolean;
  note: RuleNote;
};

export type CategoryRulesView = {
  category: CategoryView;
  colorIndex: number;
  pinned: boolean;
  monthCents: number;
  rules: RuleView[];
};

export type NewRuleDraft = {
  categoryId: string;
  matchType: Extract<RuleMatchType, 'contains' | 'starts_with' | 'equals'>;
  pattern: string;
};

type Undo = () => Promise<void>;

function noteFor(origin: RuleOriginView, check: RuleCheck, review: boolean): RuleNote {
  if (review) {
    return { kind: 'review', count: check.corrected };
  }
  if (check.matched === 0) {
    return { kind: 'unused' };
  }
  if (origin === 'builtin') {
    return { kind: 'builtin' };
  }
  return check.corrected > 0
    ? { kind: 'corrected', count: check.corrected }
    : { kind: 'neverCorrected' };
}

function describe(
  base: Omit<RuleView, 'confidence' | 'review' | 'note' | 'check'>,
  check: RuleCheck,
): RuleView {
  const review = needsReview(check);
  return {
    ...base,
    check,
    confidence: ruleConfidence(check),
    review,
    note: noteFor(base.origin, check, review),
  };
}

export function useCategoryRules(kind: CategoryKind, today: string = toIsoDate(new Date())) {
  const store = useStore();
  const { settings } = useSettings();
  const preset = useActivePreset();
  const { categories } = useCategoryLookup();
  const stored = useCategories();
  const rules = useRules();
  const overrides = useHeuristicOverrides();
  const transactions = useTransactions();

  const rows: CategorizedRow[] = useMemo(
    () =>
      (transactions.data ?? [])
        .filter((transaction) => !transaction.isTransfer)
        .filter((transaction) => transaction.amountCents < 0 === (kind === 'expense'))
        .map((transaction) => ({
          id: transaction.id,
          description: transaction.description,
          merchantKey: transaction.merchantKey ?? merchantKey(transaction.description),
          amountCents: transaction.amountCents,
          categoryId: transaction.splits.length > 0 ? null : transaction.categoryId,
        })),
    [kind, transactions.data],
  );

  const month = useMemo(
    () => financialMonth(today, settings.monthStartDay),
    [settings.monthStartDay, today],
  );

  const views: CategoryRulesView[] = useMemo(() => {
    const summary = summarizeMonth(transactions.data ?? [], month);
    const totals = kind === 'expense' ? summary.expensesByCategory : summary.incomeByCategory;
    const storedById = new Map((stored.data ?? []).map((item) => [item.id, item]));
    const all = categories.map((category, position) => ({ category, position }));
    return all
      .filter(({ category }) => category.kind === kind)
      .map(({ category, position }) => {
        const own = (rules.data ?? [])
          .filter((rule) => rule.categoryId === category.id)
          .map((rule) =>
            describe(
              {
                id: rule.id,
                origin: rule.origin,
                matchField: rule.matchField,
                matchType: rule.matchType,
                pattern: rule.pattern,
                keywords: [],
                enabled: rule.enabled,
              },
              checkRule(rule, rows),
            ),
          );
        const builtin = defaultHeuristics.find(
          (heuristic) => heuristic.categoryKey === category.key,
        );
        const keywords = builtin ? (overrides.data?.[builtin.categoryKey] ?? builtin.keywords) : [];
        const builtinView = builtin
          ? [
              describe(
                {
                  id: `builtin:${builtin.categoryKey}`,
                  origin: 'builtin' as const,
                  matchField: 'description' as const,
                  matchType: 'contains' as const,
                  pattern: (keywords.length > 0 ? keywords : builtin.keywords).join(', '),
                  keywords: keywords.length > 0 ? keywords : builtin.keywords,
                  enabled: keywords.length > 0,
                },
                checkKeywords(keywords, category.id, rows),
              ),
            ]
          : [];
        const monthCents = Math.abs(
          totals.find((total) => total.categoryId === category.id)?.totalCents ?? 0,
        );
        return {
          category,
          colorIndex: categoryColorIndex(storedById.get(category.id) ?? category, position),
          pinned: storedById.get(category.id)?.color != null,
          monthCents,
          rules: [...own, ...builtinView],
        };
      });
  }, [categories, kind, month, overrides.data, rows, rules.data, stored.data, transactions.data]);

  const palette = preset.categoryColors;

  const preview = useCallback(
    (draft: NewRuleDraft) =>
      previewRule({ ...draft, matchField: 'description' }, draft.pattern.trim() ? rows : []),
    [rows],
  );

  const toggle = useCallback(
    async (view: CategoryRulesView, rule: RuleView) => {
      if (rule.origin !== 'builtin') {
        await store.rules.update(rule.id, { enabled: !rule.enabled });
        return;
      }
      const key = view.category.key as string;
      await store.rules.setHeuristicKeywords(key, rule.enabled ? [] : null);
    },
    [store],
  );

  const setKeywords = useCallback(
    (view: CategoryRulesView, keywords: readonly string[]) =>
      store.rules.setHeuristicKeywords(view.category.key as string, keywords),
    [store],
  );

  const resetKeywords = useCallback(
    (view: CategoryRulesView) =>
      store.rules.setHeuristicKeywords(view.category.key as string, null),
    [store],
  );

  const removeRule = useCallback(
    async (rule: RuleView): Promise<Undo> => {
      await store.rules.remove(rule.id);
      return () => store.rules.restore(rule.id);
    },
    [store],
  );

  const createRule = useCallback(
    async (draft: NewRuleDraft, applyToOld: boolean): Promise<Undo> => {
      const id = await store.rules.create({
        categoryId: draft.categoryId,
        matchField: 'description',
        matchType: draft.matchType,
        pattern: draft.pattern,
      });
      const moved = applyToOld ? preview(draft).toChange : [];
      if (moved.length > 0) {
        await store.transactions.setCategories(
          moved.map((row) => ({ id: row.id, categoryId: draft.categoryId })),
        );
      }
      return async () => {
        await store.rules.remove(id);
        if (moved.length > 0) {
          await store.transactions.setCategories(
            moved.map((row) => ({ id: row.id, categoryId: row.categoryId })),
          );
        }
      };
    },
    [preview, store],
  );

  const setColor = useCallback(
    (categoryId: string, colorIndex: number) =>
      store.categories.setColor(categoryId, String(colorIndex)),
    [store],
  );

  const reorder = useCallback(
    async (ids: readonly string[]) => {
      const unpinned = views.filter((view) => !view.pinned);
      for (const view of unpinned) {
        await store.categories.setColor(view.category.id, String(view.colorIndex));
      }
      await store.categories.reorder(ids);
    },
    [store, views],
  );

  const createCategory = useCallback(
    (name: string) => store.categories.create({ name, kind }),
    [kind, store],
  );

  const rename = useCallback(
    (id: string, name: string) => store.categories.rename(id, name),
    [store],
  );

  const removeCategory = useCallback(
    async (id: string): Promise<Undo> => {
      await store.categories.remove(id);
      return () => store.categories.restore(id);
    },
    [store],
  );

  return {
    views,
    palette,
    month,
    rows,
    sampleSize: rows.length,
    loading: transactions.loading || rules.loading,
    error: transactions.error ?? rules.error,
    preview,
    toggle,
    setKeywords,
    resetKeywords,
    removeRule,
    createRule,
    setColor,
    reorder,
    createCategory,
    rename,
    removeCategory,
  };
}
