import { containsWord } from './categories';
import { normalizeText } from './text';
import { ruleMatches, type CategorizableRow, type CategoryRule } from './categorize';

export type CategorizedRow = CategorizableRow & { id: string; categoryId: string | null };

export type RuleCheck = { matched: number; agreed: number; corrected: number };

export type RuleShape = Pick<CategoryRule, 'categoryId' | 'matchField' | 'matchType' | 'pattern'>;

function asRule(rule: RuleShape): CategoryRule {
  return { ...rule, id: '', priority: 0, origin: 'user', enabled: true };
}

export function matchingRows<T extends CategorizableRow>(rule: RuleShape, rows: readonly T[]): T[] {
  const full = asRule(rule);
  return rows.filter((row) => ruleMatches(full, row));
}

export function checkRule(rule: RuleShape, rows: readonly CategorizedRow[]): RuleCheck {
  const matched = matchingRows(rule, rows).filter((row) => row.categoryId !== null);
  const agreed = matched.filter((row) => row.categoryId === rule.categoryId).length;
  return { matched: matched.length, agreed, corrected: matched.length - agreed };
}

export function checkKeywords(
  keywords: readonly string[],
  categoryId: string,
  rows: readonly CategorizedRow[],
): RuleCheck {
  const matched = rows.filter(
    (row) =>
      row.categoryId !== null &&
      keywords.some((keyword) => containsWord(normalizeText(row.description), keyword)),
  );
  const agreed = matched.filter((row) => row.categoryId === categoryId).length;
  return { matched: matched.length, agreed, corrected: matched.length - agreed };
}

export function needsReview(check: RuleCheck): boolean {
  return check.corrected >= 2 && check.corrected / Math.max(check.matched, 1) >= 0.2;
}

export type Confidence = 1 | 2 | 3 | 4;

export function ruleConfidence(check: RuleCheck): Confidence {
  if (check.matched === 0) {
    return 1;
  }
  const ratio = check.agreed / check.matched;
  const level: Confidence =
    ratio >= 0.95 && check.agreed >= 10
      ? 4
      : ratio >= 0.85 && check.agreed >= 3
        ? 3
        : ratio >= 0.6
          ? 2
          : 1;
  return needsReview(check) ? (Math.min(level, 2) as Confidence) : level;
}

export type RulePreview<T> = { matches: T[]; toChange: T[] };

export function previewRule<T extends CategorizedRow>(
  rule: RuleShape,
  rows: readonly T[],
): RulePreview<T> {
  const matches = matchingRows(rule, rows);
  return { matches, toChange: matches.filter((row) => row.categoryId !== rule.categoryId) };
}
