import { useSettings, useStore, useTags } from '@lume/ui';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useToast } from '../../shell/useToast';

export function TagsSection() {
  const { t } = useSettings();
  const store = useStore();
  const toast = useToast();
  const { data: tags = [] } = useTags();
  const [name, setName] = useState('');

  return (
    <section>
      <h2>{t('settings.tags')}</h2>
      <p className="muted">{t('settings.tags.hint')}</p>
      {tags.length > 0 ? (
        <ul className="list-editor">
          {tags.map((tag) => (
            <li key={tag.id}>
              <input
                className="input"
                aria-label={t('settings.tags.rename', { name: tag.name })}
                defaultValue={tag.name}
                maxLength={40}
                onBlur={(event) => {
                  if (event.target.value.trim() && event.target.value !== tag.name) {
                    void store.tags.rename(tag.id, event.target.value);
                  }
                }}
              />
              <button
                className="icon-button"
                type="button"
                aria-label={t('settings.tags.remove', { name: tag.name })}
                onClick={async () => {
                  await store.tags.remove(tag.id);
                  toast({
                    message: t('settings.tags.removed', { name: tag.name }),
                    action: { label: t('toast.undo'), run: () => store.tags.restore(tag.id) },
                  });
                }}
              >
                <Trash2 size={16} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">{t('settings.tags.empty')}</p>
      )}
      <form
        className="inline-form"
        onSubmit={(event) => {
          event.preventDefault();
          void store.tags.create(name).then(() => setName(''));
        }}
      >
        <input
          className="input"
          aria-label={t('settings.tags.name')}
          placeholder={t('settings.tags.name')}
          maxLength={40}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <button className="button" type="submit" disabled={!name.trim()}>
          {t('settings.tags.add')}
        </button>
      </form>
    </section>
  );
}
