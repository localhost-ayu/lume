import { keepEverythingElse, type EraseCounts, type EraseScope } from '@lume/db';
import { useEraseData, useSettings } from '@lume/ui';
import { useState } from 'react';
import { useProfiles } from '../../data/profiles';
import { Overlay } from '../../shell/Overlay';
import { useToast } from '../../shell/useToast';

type Extra = keyof EraseScope;

const extras: { key: Extra; count: keyof EraseCounts }[] = [
  { key: 'rules', count: 'rules' },
  { key: 'recurrences', count: 'recurrences' },
  { key: 'tags', count: 'tags' },
  { key: 'customFields', count: 'customFields' },
];

function EraseForm({ onClose }: { onClose: () => void }) {
  const { t } = useSettings();
  const toast = useToast();
  const data = useEraseData();
  const profiles = useProfiles();
  const [scope, setScope] = useState<EraseScope>(keepEverythingElse);
  const [clearBackups, setClearBackups] = useState(false);
  const [wholeProfile, setWholeProfile] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const counts = data.counts;
  const active = profiles.index?.profiles.find((entry) => entry.id === profiles.index?.active);
  const isPrimary = active !== undefined && active.id === profiles.index?.primary;
  const undoable = !clearBackups && !wholeProfile;
  const word = t('erase.word');
  const confirmed = undoable || typed.trim().toLocaleLowerCase() === word.toLocaleLowerCase();

  async function run() {
    setBusy(true);
    setFailed(false);
    try {
      if (wholeProfile && isPrimary) {
        await data.erase(keepEverythingElse, { clearBackups: false });
        await profiles.retirePrimary();
        return;
      }
      if (wholeProfile && active) {
        await profiles.remove(active.id);
        return;
      }
      const undo = await data.erase(scope, { clearBackups });
      onClose();
      toast({
        message: t('erase.done'),
        ...(undo ? { action: { label: t('toast.undo'), run: undo } } : {}),
      });
    } catch (error) {
      console.error(error);
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <form
      className="overlay-body erase"
      onSubmit={(event) => {
        event.preventDefault();
        if (confirmed && !busy) {
          void run();
        }
      }}
    >
      <h2 className="detail-label">{t('erase.title')}</h2>
      <p className="erase-always">
        {t('erase.always', {
          transactions: counts?.transactions ?? 0,
          imports: counts?.imports ?? 0,
        })}
      </p>
      <p className="muted erase-kept">{t('erase.kept')}</p>

      <fieldset className="erase-options" disabled={wholeProfile}>
        <legend className="profile-row-title">{t('erase.alsoLegend')}</legend>
        {extras.map(({ key, count }) => (
          <label key={key} className="erase-option">
            <input
              type="checkbox"
              checked={scope[key]}
              onChange={(event) => setScope({ ...scope, [key]: event.target.checked })}
            />
            <span>{t(`erase.extra.${key}`)}</span>
            <span className="muted money">{counts?.[count] ?? 0}</span>
          </label>
        ))}
        <label className="erase-option">
          <input
            type="checkbox"
            checked={clearBackups}
            onChange={(event) => setClearBackups(event.target.checked)}
          />
          <span>{t('erase.extra.backups')}</span>
        </label>
      </fieldset>

      {active && (
        <label className="erase-option erase-profile">
          <input
            type="checkbox"
            checked={wholeProfile}
            onChange={(event) => setWholeProfile(event.target.checked)}
          />
          <span>
            {t(isPrimary ? 'erase.primary' : 'erase.profile', {
              name: active.name || t('profiles.unnamed'),
            })}
            <span className="muted erase-hint">
              {t(isPrimary ? 'erase.primaryHint' : 'erase.profileHint')}
            </span>
          </span>
        </label>
      )}

      <p className="muted erase-hint">{t(undoable ? 'erase.undoable' : 'erase.final')}</p>
      <p className="muted erase-hint">{t('erase.sync')}</p>

      {!undoable && (
        <label className="erase-type">
          <span>{t('erase.typeToConfirm', { word })}</span>
          <input
            className="input"
            value={typed}
            autoComplete="off"
            onChange={(event) => setTyped(event.target.value)}
          />
        </label>
      )}

      {failed && (
        <p className="error-text" role="alert">
          {t('erase.failed')}
        </p>
      )}

      <div className="overlay-footer">
        <button className="button push" data-variant="ghost" type="button" onClick={onClose}>
          {t('settings.data.cancel')}
        </button>
        <button
          className="button"
          data-variant="danger"
          type="submit"
          disabled={!confirmed || busy}
        >
          {wholeProfile ? t('erase.confirmProfile') : t('erase.confirm')}
        </button>
      </div>
    </form>
  );
}

export function EraseData() {
  const { t } = useSettings();
  const [open, setOpen] = useState(false);

  return (
    <section className="backup-erase" aria-label={t('erase.title')}>
      <h2>{t('erase.title')}</h2>
      <p className="muted">{t('erase.explain')}</p>
      <button
        className="button"
        data-variant="ghost-border"
        type="button"
        onClick={() => setOpen(true)}
      >
        {t('erase.open')}
      </button>
      <Overlay open={open} onClose={() => setOpen(false)} label={t('erase.title')}>
        <EraseForm onClose={() => setOpen(false)} />
      </Overlay>
    </section>
  );
}
