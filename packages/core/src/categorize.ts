import { suggestCategory, type CategoryHeuristic, type CategoryKind } from './categories';
import { withoutBankDetails } from './merchant';
import type { Cents } from './money';
import { normalizeText } from './text';

export type RuleMatchField = 'merchant_key' | 'description' | 'amount';
export type RuleMatchType = 'equals' | 'contains' | 'starts_with' | 'regex' | 'range';
export type RuleOrigin = 'user' | 'learned';

export type CategoryRule = {
  id: string;
  categoryId: string;
  matchField: RuleMatchField;
  matchType: RuleMatchType;
  pattern: string;
  priority: number;
  origin: RuleOrigin;
  enabled: boolean;
};

export type MerchantMemoryEntry = {
  merchantKey: string;
  categoryId: string;
  count: number;
};

export type CategorizableRow = {
  description: string;
  merchantKey: string;
  amountCents: Cents;
};

export type SuggestionSource = 'rule' | 'learned' | 'memory' | 'heuristic';

export type RowSuggestion = {
  categoryId: string;
  source: SuggestionSource;
  detail: string;
  ruleId?: string;
};

export type CategorizeContext = {
  rules: readonly CategoryRule[];
  memory: readonly MerchantMemoryEntry[];
  categoryKind: (categoryId: string) => CategoryKind | undefined;
  categoryIdByKey: (key: string) => string | undefined;
  heuristics?: readonly CategoryHeuristic[];
};

export const memoryMinimumCount = 2;

export function parseAmountRange(pattern: string): { min: Cents; max: Cents } | null {
  const match = /^(\d+)\.\.(\d+)$/.exec(pattern.trim());
  if (!match) {
    return null;
  }
  const min = Number(match[1]);
  const max = Number(match[2]);
  return min <= max ? { min, max } : null;
}

function safeRegex(pattern: string): RegExp | null {
  try {
    return new RegExp(pattern, 'i');
  } catch {
    return null;
  }
}

export function ruleMatches(rule: CategoryRule, row: CategorizableRow): boolean {
  if (rule.matchField === 'amount') {
    const range = rule.matchType === 'range' ? parseAmountRange(rule.pattern) : null;
    const amount = Math.abs(row.amountCents);
    return range !== null && amount >= range.min && amount <= range.max;
  }
  const value =
    rule.matchField === 'merchant_key' ? row.merchantKey : normalizeText(row.description);
  const pattern = rule.matchType === 'regex' ? rule.pattern : normalizeText(rule.pattern);
  if (!pattern) {
    return false;
  }
  switch (rule.matchType) {
    case 'equals':
      return value === pattern;
    case 'contains':
      return value.includes(pattern);
    case 'starts_with':
      return value.startsWith(pattern);
    case 'regex':
      return safeRegex(pattern)?.test(value) ?? false;
    case 'range':
      return false;
  }
}

export function kindOfAmount(amountCents: Cents): CategoryKind {
  return amountCents < 0 ? 'expense' : 'income';
}

function bestFromMemory(
  merchantKey: string,
  memory: readonly MerchantMemoryEntry[],
  fits: (categoryId: string) => boolean,
): MerchantMemoryEntry | null {
  const entries = memory
    .filter((entry) => entry.merchantKey === merchantKey && fits(entry.categoryId))
    .sort((a, b) => b.count - a.count);
  const [first, second] = entries;
  if (!first || first.count < memoryMinimumCount) {
    return null;
  }
  return !second || first.count >= second.count * 2 ? first : null;
}

export function suggestForRow(
  row: CategorizableRow,
  context: CategorizeContext,
): RowSuggestion | null {
  const kind = kindOfAmount(row.amountCents);
  const fits = (categoryId: string) => context.categoryKind(categoryId) === kind;
  const enabledRules = context.rules
    .filter((rule) => rule.enabled && fits(rule.categoryId))
    .sort((a, b) => b.priority - a.priority);

  for (const origin of ['user', 'learned'] as const) {
    const rule = enabledRules.find(
      (candidate) => candidate.origin === origin && ruleMatches(candidate, row),
    );
    if (rule) {
      return {
        categoryId: rule.categoryId,
        source: origin === 'user' ? 'rule' : 'learned',
        detail: rule.pattern,
        ruleId: rule.id,
      };
    }
  }

  if (row.merchantKey) {
    const remembered = bestFromMemory(row.merchantKey, context.memory, fits);
    if (remembered) {
      return {
        categoryId: remembered.categoryId,
        source: 'memory',
        detail: String(remembered.count),
      };
    }
  }

  const heuristic = suggestCategory(withoutBankDetails(row.description), kind, context.heuristics);
  const categoryId = heuristic ? context.categoryIdByKey(heuristic.categoryKey) : undefined;
  if (heuristic && categoryId && fits(categoryId)) {
    return { categoryId, source: 'heuristic', detail: heuristic.keyword };
  }
  return null;
}

export type CategoryCorrection = {
  merchantKey: string;
  suggestedCategoryId: string | null;
  finalCategoryId: string | null;
};

export const correctionsBeforeRule = 2;

export type RuleProposal = {
  merchantKey: string;
  categoryId: string;
  corrections: number;
};

export function proposeLearnedRules(
  corrections: readonly CategoryCorrection[],
  rules: readonly CategoryRule[],
): RuleProposal[] {
  const counts = new Map<string, RuleProposal>();
  for (const correction of corrections) {
    const { merchantKey, finalCategoryId, suggestedCategoryId } = correction;
    if (!merchantKey || !finalCategoryId || finalCategoryId === suggestedCategoryId) {
      continue;
    }
    const key = `${merchantKey}\u0000${finalCategoryId}`;
    const current = counts.get(key) ?? { merchantKey, categoryId: finalCategoryId, corrections: 0 };
    current.corrections += 1;
    counts.set(key, current);
  }
  const covered = new Set(
    rules
      .filter((rule) => rule.matchField === 'merchant_key' && rule.matchType === 'equals')
      .map((rule) => normalizeText(rule.pattern)),
  );
  return [...counts.values()].filter(
    (proposal) =>
      proposal.corrections >= correctionsBeforeRule && !covered.has(proposal.merchantKey),
  );
}

export type CategoryReason = SuggestionSource | 'manual' | 'chosen';

export function categoryReason(
  categoryId: string | null,
  origin: 'manual' | 'import' | 'recurring',
  suggestion: RowSuggestion | null,
): CategoryReason | null {
  if (!categoryId) {
    return null;
  }
  if (suggestion?.categoryId === categoryId) {
    return suggestion.source;
  }
  return origin === 'manual' ? 'manual' : 'chosen';
}
