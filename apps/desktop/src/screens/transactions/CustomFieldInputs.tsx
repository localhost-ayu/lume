import type { CustomField } from '@lume/db';
import { useSettings } from '@lume/ui';

export function CustomFieldInputs({
  fields,
  values,
  invalidFieldId,
  onChange,
}: {
  fields: readonly CustomField[];
  values: Record<string, string>;
  invalidFieldId: string | null;
  onChange: (fieldId: string, value: string) => void;
}) {
  const { t } = useSettings();
  return (
    <>
      {fields.map((field) => {
        const value = values[field.id] ?? '';
        const invalid = invalidFieldId === field.id;
        return (
          <label key={field.id} className="field">
            <span>{field.name}</span>
            {field.type === 'select' ? (
              <select
                className="select"
                value={value}
                onChange={(event) => onChange(field.id, event.target.value)}
              >
                <option value="">{t('fields.empty')}</option>
                {field.options.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            ) : (
              <input
                className={field.type === 'number' ? 'input money' : 'input'}
                type={field.type === 'date' ? 'date' : 'text'}
                inputMode={field.type === 'number' ? 'decimal' : undefined}
                maxLength={field.type === 'text' ? 200 : undefined}
                aria-invalid={invalid}
                value={value}
                onChange={(event) => onChange(field.id, event.target.value)}
              />
            )}
            {invalid && <span className="error-text">{t('fields.invalid')}</span>}
          </label>
        );
      })}
    </>
  );
}
