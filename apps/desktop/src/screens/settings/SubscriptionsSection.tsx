import { knownSubscriptions, type Cadence } from '@lume/core';
import { useCustomSubscriptions, useSettings, useStore } from '@lume/ui';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useToast } from '../../shell/useToast';

const cadences: readonly Cadence[] = ['monthly', 'yearly', 'weekly'];

export function SubscriptionsSection() {
  const { t } = useSettings();
  const store = useStore();
  const toast = useToast();
  const { data: custom = [] } = useCustomSubscriptions();
  const [name, setName] = useState('');
  const [cadence, setCadence] = useState<Cadence>('monthly');
  const [rejected, setRejected] = useState(false);

  return (
    <div className="settings-sub">
      <h3 className="settings-sub-title">{t('settings.subscriptions')}</h3>
      <p className="muted">{t('settings.subscriptions.hint')}</p>
      {custom.length > 0 && (
        <ul className="list-editor">
          {custom.map((item) => (
            <li key={item.name}>
              <span className="theme-name">{item.name}</span>
              <span className="muted">{t(`cadence.${item.cadence}`)}</span>
              <button
                className="icon-button"
                type="button"
                aria-label={t('settings.subscriptions.remove', { name: item.name })}
                onClick={async () => {
                  await store.recurrences.removeCustomSubscription(item.name);
                  toast({
                    message: t('settings.subscriptions.removed', { name: item.name }),
                    action: {
                      label: t('toast.undo'),
                      run: async () => {
                        await store.recurrences.addCustomSubscription(item.name, item.cadence);
                      },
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
          void store.recurrences.addCustomSubscription(name, cadence).then((added) => {
            setRejected(!added);
            if (added) {
              setName('');
            }
          });
        }}
      >
        <input
          className="input"
          aria-label={t('settings.subscriptions.name')}
          placeholder={t('settings.subscriptions.name')}
          aria-invalid={rejected}
          maxLength={60}
          value={name}
          onChange={(event) => {
            setRejected(false);
            setName(event.target.value);
          }}
        />
        <select
          className="select"
          aria-label={t('settings.subscriptions.cadence')}
          value={cadence}
          onChange={(event) => setCadence(event.target.value as Cadence)}
        >
          {cadences.map((option) => (
            <option key={option} value={option}>
              {t(`cadence.${option}`)}
            </option>
          ))}
        </select>
        <button className="button" type="submit" disabled={!name.trim()}>
          {t('settings.subscriptions.add')}
        </button>
      </form>
      {rejected && <p className="error-text">{t('settings.subscriptions.rejected')}</p>}
      <details className="known-subscriptions">
        <summary className="muted">
          {t('settings.subscriptions.builtIn', { count: knownSubscriptions.length })}
        </summary>
        <p className="muted">{knownSubscriptions.map((item) => item.name).join(', ')}</p>
      </details>
    </div>
  );
}
