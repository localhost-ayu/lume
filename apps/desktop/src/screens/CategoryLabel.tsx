import type { Transaction } from '@lume/db';
import { useSettings, type CategoryView } from '@lume/ui';

export function CategoryLabel({
  transaction,
  categories,
}: {
  transaction: Transaction;
  categories: ReadonlyMap<string, CategoryView>;
}) {
  const { t } = useSettings();
  if (transaction.isTransfer) {
    return <>{t('transfer.label')}</>;
  }
  if (transaction.splits.length > 0) {
    const parts = transaction.splits.map((split) =>
      split.categoryId ? categories.get(split.categoryId) : undefined,
    );
    return (
      <span
        className="split-label"
        title={parts.map((category) => category?.name ?? t('category.none')).join(' + ')}
      >
        <span className="split-dots" aria-hidden="true">
          {parts.map((category, index) => (
            <span
              key={index}
              className="category-dot"
              style={{ background: category?.color ?? 'var(--color-text-muted)' }}
            />
          ))}
        </span>
        {t('split.label', { count: parts.length })}
      </span>
    );
  }
  const category = transaction.categoryId ? categories.get(transaction.categoryId) : undefined;
  return (
    <>
      {category && <span className="category-dot" style={{ background: category.color }} />}
      {category?.name ?? t('category.none')}
    </>
  );
}
