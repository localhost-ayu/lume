import type { RuleMatchField, RuleMatchType } from '@lume/core';
import { useCategoryLookup, useRules, useSettings, useStore } from '@lume/ui';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';

const fields: readonly RuleMatchField[] = ['merchant_key', 'description'];
const types: readonly RuleMatchType[] = ['contains', 'equals', 'starts_with'];

export function RulesSection() {
  const { t } = useSettings();
  const store = useStore();
  const { data: rules = [] } = useRules();
  const { categories, byId } = useCategoryLookup();
  const [field, setField] = useState<RuleMatchField>('merchant_key');
  const [type, setType] = useState<RuleMatchType>('contains');
  const [pattern, setPattern] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const target = categoryId || categories[0]?.id || '';

  return (
    <section>
      <h2>{t('settings.rules')}</h2>
      {rules.length === 0 ? (
        <p className="muted">{t('settings.rules.empty')}</p>
      ) : (
        <ul className="list-editor rule-list">
          {rules.map((rule) => {
            const category = byId.get(rule.categoryId);
            return (
              <li key={rule.id} data-enabled={rule.enabled}>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={rule.enabled}
                    aria-label={t('settings.rules.enabled')}
                    onChange={() => void store.rules.update(rule.id, { enabled: !rule.enabled })}
                  />
                </label>
                <span className="rule-text">
                  <span className="muted">
                    {t(`settings.rules.field.${rule.matchField}`)}{' '}
                    {t(`settings.rules.type.${rule.matchType}`)}
                  </span>{' '}
                  <strong>{rule.pattern}</strong>
                </span>
                <span className="tx-category">
                  {category && (
                    <span className="category-dot" style={{ background: category.color }} />
                  )}
                  {category?.name}
                </span>
                <span className="muted">
                  {rule.origin === 'learned' && `${t('settings.rules.learned')} · `}
                  {t('settings.rules.hits', { count: rule.hits })}
                </span>
                <button
                  className="icon-button"
                  type="button"
                  aria-label={t('settings.rules.remove')}
                  onClick={() => void store.rules.remove(rule.id)}
                >
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <form
        className="inline-form rule-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (pattern.trim() && target) {
            void store.rules
              .create({ categoryId: target, matchField: field, matchType: type, pattern })
              .then(() => setPattern(''));
          }
        }}
      >
        <span className="muted">{t('settings.rules.when')}</span>
        <select
          className="select"
          aria-label={t('settings.rules.when')}
          value={field}
          onChange={(event) => setField(event.target.value as RuleMatchField)}
        >
          {fields.map((option) => (
            <option key={option} value={option}>
              {t(`settings.rules.field.${option}`)}
            </option>
          ))}
        </select>
        <select
          className="select"
          aria-label={t('settings.rules.when')}
          value={type}
          onChange={(event) => setType(event.target.value as RuleMatchType)}
        >
          {types.map((option) => (
            <option key={option} value={option}>
              {t(`settings.rules.type.${option}`)}
            </option>
          ))}
        </select>
        <input
          className="input"
          aria-label={t('settings.rules.pattern')}
          placeholder={t('settings.rules.pattern')}
          value={pattern}
          onChange={(event) => setPattern(event.target.value)}
        />
        <select
          className="select"
          aria-label={t('settings.rules.category')}
          value={target}
          onChange={(event) => setCategoryId(event.target.value)}
        >
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name} · {t(category.kind === 'income' ? 'kind.income' : 'kind.expense')}
            </option>
          ))}
        </select>
        <button className="button" type="submit">
          {t('settings.rules.add')}
        </button>
      </form>
    </section>
  );
}
