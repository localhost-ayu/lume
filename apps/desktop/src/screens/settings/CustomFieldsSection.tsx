import { customFieldTypes, type CustomFieldType } from '@lume/core';
import { useCustomFields, useSettings, useStore } from '@lume/ui';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useToast } from '../../shell/useToast';

function splitOptions(text: string): string[] {
  return text.split(',');
}

export function CustomFieldsSection() {
  const { t } = useSettings();
  const store = useStore();
  const toast = useToast();
  const { data: fields = [] } = useCustomFields();
  const [name, setName] = useState('');
  const [type, setType] = useState<CustomFieldType>('text');
  const [options, setOptions] = useState('');

  return (
    <div className="settings-sub">
      <h3 className="settings-sub-title">{t('settings.fields')}</h3>
      <p className="muted">{t('settings.fields.hint')}</p>
      {fields.length > 0 && (
        <ul className="list-editor">
          {fields.map((field) => (
            <li key={field.id}>
              <span className="theme-name">{field.name}</span>
              {field.type === 'select' ? (
                <input
                  className="input field-options"
                  aria-label={t('settings.fields.options', { name: field.name })}
                  defaultValue={field.options.join(', ')}
                  onBlur={(event) =>
                    void store.customFields.setOptions(field.id, splitOptions(event.target.value))
                  }
                />
              ) : null}
              <span className="muted">{t(`fieldType.${field.type}`)}</span>
              <button
                className="icon-button"
                type="button"
                aria-label={t('settings.fields.remove', { name: field.name })}
                onClick={async () => {
                  await store.customFields.remove(field.id);
                  toast({
                    message: t('settings.fields.removed', { name: field.name }),
                    action: {
                      label: t('toast.undo'),
                      run: () => store.customFields.restore(field.id),
                    },
                  });
                }}
              >
                <Trash2 size={16} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="inline-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim()) {
            return;
          }
          void store.customFields
            .create({ entity: 'transaction', name, type, options: splitOptions(options) })
            .then(() => {
              setName('');
              setOptions('');
            });
        }}
      >
        <input
          className="input"
          aria-label={t('settings.fields.name')}
          placeholder={t('settings.fields.name')}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <select
          className="select"
          aria-label={t('settings.fields.type')}
          value={type}
          onChange={(event) => setType(event.target.value as CustomFieldType)}
        >
          {customFieldTypes.map((option) => (
            <option key={option} value={option}>
              {t(`fieldType.${option}`)}
            </option>
          ))}
        </select>
        {type === 'select' && (
          <input
            className="input"
            aria-label={t('settings.fields.newOptions')}
            placeholder={t('settings.fields.newOptions')}
            value={options}
            onChange={(event) => setOptions(event.target.value)}
          />
        )}
        <button className="button" type="submit">
          {t('settings.fields.add')}
        </button>
      </form>
    </div>
  );
}
