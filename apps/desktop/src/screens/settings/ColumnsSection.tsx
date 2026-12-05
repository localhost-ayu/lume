import {
  fieldColumn,
  fieldIdOf,
  isRequiredColumn,
  moveColumn,
  toggleColumn,
  transactionColumns,
  useCustomFields,
  useSettings,
  type BaseColumn,
  type TransactionColumn,
} from '@lume/ui';
import { ArrowDown, ArrowUp } from 'lucide-react';

export function ColumnsSection() {
  const { t, settings, update } = useSettings();
  const { data: fields = [] } = useCustomFields();
  const fieldNames = new Map(fields.map((field) => [field.id, field.name]));
  const visible = settings.transactionColumns.filter((column) => {
    const fieldId = fieldIdOf(column);
    return fieldId === null || fieldNames.has(fieldId);
  });
  const available: TransactionColumn[] = [
    ...transactionColumns,
    ...fields.map((field) => fieldColumn(field.id)),
  ];
  const hidden = available.filter((column) => !visible.includes(column));

  function columnName(column: TransactionColumn): string {
    const fieldId = fieldIdOf(column);
    return fieldId === null
      ? t(`transactions.${column as BaseColumn}`)
      : (fieldNames.get(fieldId) ?? '');
  }

  return (
    <div className="settings-sub">
      <h3 className="settings-sub-title">{t('settings.columns')}</h3>
      <p className="muted">{t('settings.columns.hint')}</p>
      <ul className="list-editor">
        {[...visible, ...hidden].map((column) => {
          const shown = visible.includes(column);
          const index = visible.indexOf(column);
          const name = columnName(column);
          return (
            <li key={column} data-enabled={shown}>
              <label className="switch">
                <input
                  type="checkbox"
                  aria-label={t('settings.columns.show', { name })}
                  checked={shown}
                  disabled={isRequiredColumn(column)}
                  onChange={() => void update('transactionColumns', toggleColumn(visible, column))}
                />
              </label>
              <span className="theme-name">{name}</span>
              {shown && (
                <>
                  <button
                    className="icon-button"
                    type="button"
                    aria-label={t('settings.columns.left', { name })}
                    disabled={index === 0}
                    onClick={() =>
                      void update('transactionColumns', moveColumn(visible, column, -1))
                    }
                  >
                    <ArrowUp size={15} aria-hidden="true" />
                  </button>
                  <button
                    className="icon-button"
                    type="button"
                    aria-label={t('settings.columns.right', { name })}
                    disabled={index === visible.length - 1}
                    onClick={() =>
                      void update('transactionColumns', moveColumn(visible, column, 1))
                    }
                  >
                    <ArrowDown size={15} aria-hidden="true" />
                  </button>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
