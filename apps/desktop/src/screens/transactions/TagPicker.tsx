import type { Tag } from '@lume/db';
import { useSettings, useStore } from '@lume/ui';
import { Plus } from 'lucide-react';
import { useState } from 'react';

export function TagPicker({
  tags,
  selected,
  onChange,
}: {
  tags: readonly Tag[];
  selected: readonly string[];
  onChange: (tagIds: string[]) => void;
}) {
  const { t } = useSettings();
  const store = useStore();
  const [name, setName] = useState('');

  function toggle(tagId: string) {
    onChange(
      selected.includes(tagId) ? selected.filter((id) => id !== tagId) : [...selected, tagId],
    );
  }

  async function create() {
    const id = await store.tags.create(name);
    setName('');
    if (id && !selected.includes(id)) {
      onChange([...selected, id]);
    }
  }

  return (
    <div className="field">
      <span id="editor-tags">{t('editor.tags')}</span>
      <div className="chips tag-chips" role="group" aria-labelledby="editor-tags">
        {tags.map((tag) => (
          <button
            key={tag.id}
            className="chip"
            type="button"
            aria-pressed={selected.includes(tag.id)}
            onClick={() => toggle(tag.id)}
          >
            {tag.name}
          </button>
        ))}
      </div>
      <div className="tag-new">
        <input
          className="input"
          aria-label={t('editor.newTag')}
          placeholder={t('editor.newTag')}
          maxLength={40}
          value={name}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void create();
            }
          }}
        />
        <button
          className="icon-button"
          type="button"
          aria-label={t('editor.addTag')}
          disabled={!name.trim()}
          onClick={() => void create()}
        >
          <Plus size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
