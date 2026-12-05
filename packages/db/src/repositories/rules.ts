import {
  cleanKeywords,
  mergeHeuristics,
  type CategoryHeuristic,
  type HeuristicOverrides,
  type CategoryRule,
  type MerchantMemoryEntry,
  type RuleMatchField,
  type RuleMatchType,
  type RuleOrigin,
} from '@lume/core';
import type { SqlValue } from '../driver';
import type { RepositoryDeps } from '../store';
import { insertRow, merchantMemoryStatements, restoreRow, softDeleteRow, updateRow } from '../sync';
import { settingsRepository } from './settings';

const heuristicsKey = 'categorize.heuristics';

export type StoredCategoryRule = CategoryRule & {
  hits: number;
  lastHitAt: string | null;
};

export type NewCategoryRule = {
  categoryId: string;
  matchField: RuleMatchField;
  matchType: RuleMatchType;
  pattern: string;
  priority?: number;
  origin?: RuleOrigin;
};

export type CategoryRulePatch = Partial<
  Pick<CategoryRule, 'categoryId' | 'matchField' | 'matchType' | 'pattern' | 'priority' | 'enabled'>
>;

type RuleRow = {
  id: string;
  category_id: string;
  match_field: RuleMatchField;
  match_type: RuleMatchType;
  pattern: string;
  priority: number;
  origin: RuleOrigin;
  hits: number;
  last_hit_at: string | null;
  enabled: number;
};

function toRule(row: RuleRow): StoredCategoryRule {
  return {
    id: row.id,
    categoryId: row.category_id,
    matchField: row.match_field,
    matchType: row.match_type,
    pattern: row.pattern,
    priority: row.priority,
    origin: row.origin,
    hits: row.hits,
    lastHitAt: row.last_hit_at,
    enabled: row.enabled === 1,
  };
}

const patchColumns: Record<keyof CategoryRulePatch, string> = {
  categoryId: 'category_id',
  matchField: 'match_field',
  matchType: 'match_type',
  pattern: 'pattern',
  priority: 'priority',
  enabled: 'enabled',
};

export function rulesRepository(deps: RepositoryDeps) {
  const { driver, context, write } = deps;
  const settings = settingsRepository(deps);
  async function heuristicOverrides(): Promise<HeuristicOverrides> {
    return (await settings.get<HeuristicOverrides>(heuristicsKey)) ?? {};
  }
  return {
    heuristicOverrides,

    async heuristics(): Promise<CategoryHeuristic[]> {
      return mergeHeuristics(await heuristicOverrides());
    },

    async setHeuristicKeywords(categoryKey: string, keywords: readonly string[] | null) {
      const others = Object.entries(await heuristicOverrides()).filter(
        ([key]) => key !== categoryKey,
      );
      await settings.set(
        heuristicsKey,
        Object.fromEntries(
          keywords === null ? others : [...others, [categoryKey, cleanKeywords(keywords)]],
        ),
      );
    },

    async list(): Promise<StoredCategoryRule[]> {
      const rows = await driver.select<RuleRow>(
        `SELECT r.id, r.category_id, r.match_field, r.match_type, r.pattern, r.priority, r.origin,
                r.hits, r.last_hit_at, r.enabled
         FROM category_rules r
         JOIN categories c ON c.id = r.category_id AND c.deleted_at IS NULL
         WHERE r.deleted_at IS NULL
         ORDER BY r.origin DESC, r.priority DESC, r.created_at`,
      );
      return rows.map(toRule);
    },

    async create(rule: NewCategoryRule): Promise<string> {
      const id = context.newId();
      await write(
        insertRow(
          'category_rules',
          {
            id,
            category_id: rule.categoryId,
            match_field: rule.matchField,
            match_type: rule.matchType,
            pattern: rule.pattern.trim(),
            priority: rule.priority ?? 0,
            origin: rule.origin ?? 'user',
            hits: 0,
            last_hit_at: null,
            enabled: 1,
          },
          context,
        ),
      );
      return id;
    },

    async update(id: string, patch: CategoryRulePatch): Promise<void> {
      const values: Record<string, SqlValue> = {};
      for (const [field, value] of Object.entries(patch)) {
        const column = patchColumns[field as keyof CategoryRulePatch];
        if (column && value !== undefined) {
          values[column] = typeof value === 'boolean' ? Number(value) : value;
        }
      }
      if (Object.keys(values).length > 0) {
        await write(updateRow('category_rules', id, values, context));
      }
    },

    async remove(id: string): Promise<void> {
      await write(softDeleteRow('category_rules', id, context));
    },

    async restore(id: string): Promise<void> {
      await write(restoreRow('category_rules', id, context));
    },

    async remember(merchantKey: string, categoryId: string): Promise<void> {
      if (merchantKey) {
        await write(merchantMemoryStatements(merchantKey, categoryId, 1, context));
      }
    },

    async forget(merchantKey: string, categoryId: string): Promise<void> {
      if (merchantKey) {
        await write(merchantMemoryStatements(merchantKey, categoryId, -1, context));
      }
    },

    async memory(): Promise<MerchantMemoryEntry[]> {
      const rows = await driver.select<{
        merchant_key: string;
        category_id: string;
        count: number;
      }>('SELECT merchant_key, category_id, count FROM merchant_memory WHERE count > 0');
      return rows.map((row) => ({
        merchantKey: row.merchant_key,
        categoryId: row.category_id,
        count: row.count,
      }));
    },
  };
}
