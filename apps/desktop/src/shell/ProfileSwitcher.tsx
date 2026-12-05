import { initialsOf } from '@lume/core';
import { avatarColors, avatarGradient, useSettings } from '@lume/ui';
import { Check, Plus } from 'lucide-react';
import { useState } from 'react';
import { profileColor, useProfiles, type ProfileEntry } from '../data/profiles';
import { LumeMark } from './LumeMark';
import { Overlay } from './Overlay';

export function ProfileBadge({ entry, size = 32 }: { entry: ProfileEntry; size?: number }) {
  const initials = initialsOf(entry.name);
  return (
    <span
      className="avatar"
      style={{ width: size, height: size, background: avatarGradient(profileColor(entry)) }}
      aria-hidden="true"
    >
      {entry.photo ? (
        <img src={entry.photo} alt="" />
      ) : initials ? (
        <span className="avatar-initials">{initials}</span>
      ) : (
        <LumeMark size={size * 0.6} plain />
      )}
    </span>
  );
}

export function ProfileList({ onDone }: { onDone?: () => void }) {
  const { t, settings } = useSettings();
  const live = settings.profile;
  const { index, switching, switchTo, create } = useProfiles();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [failed, setFailed] = useState(false);

  if (!index) {
    return null;
  }

  async function run(action: () => Promise<void>) {
    try {
      setFailed(false);
      await action();
    } catch (error) {
      console.error(error);
      setFailed(true);
    }
  }

  const nextColor = index.profiles.length % avatarColors.length;

  return (
    <div className="profile-switch">
      <ul className="profile-switch-list">
        {index.profiles.map((entry) => {
          const current = entry.id === index.active;
          const shown = current
            ? {
                ...entry,
                name: live.name.trim() || entry.name,
                color: String(live.avatarColor),
                photo: live.photo,
              }
            : entry;
          return (
            <li key={entry.id}>
              <button
                type="button"
                className="profile-switch-item"
                aria-current={current ? 'true' : undefined}
                disabled={switching}
                onClick={() => {
                  if (current) {
                    onDone?.();
                  } else {
                    void run(() => switchTo(entry.id));
                  }
                }}
              >
                <ProfileBadge entry={shown} />
                <span className="profile-switch-name">{shown.name || t('profiles.unnamed')}</span>
                {current ? (
                  <span className="profile-switch-current">
                    <Check size={14} aria-hidden="true" />
                    {t('profiles.current')}
                  </span>
                ) : (
                  <span className="muted">{t('profiles.open')}</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {adding ? (
        <form
          className="profile-switch-new"
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim()) {
              void run(() => create(name.trim(), nextColor));
            }
          }}
        >
          <input
            className="input"
            aria-label={t('profiles.newName')}
            placeholder={t('profiles.newName')}
            maxLength={40}
            value={name}
            autoFocus
            onChange={(event) => setName(event.target.value)}
          />
          <button
            className="button"
            data-variant="primary"
            type="submit"
            disabled={!name.trim() || switching}
          >
            {t('profiles.create')}
          </button>
        </form>
      ) : (
        <button
          type="button"
          className="button profile-switch-add"
          data-variant="ghost-border"
          onClick={() => setAdding(true)}
        >
          <Plus size={16} aria-hidden="true" />
          {t('profiles.add')}
        </button>
      )}
      <p className="muted profile-switch-note">{t('profiles.note')}</p>
      {failed && <p className="error-text">{t('profiles.failed')}</p>}
    </div>
  );
}

export function ProfileSwitcher({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useSettings();
  return (
    <Overlay open={open} onClose={onClose} label={t('profiles.title')}>
      <div className="overlay-body">
        <h2 className="detail-label">{t('profiles.title')}</h2>
        <ProfileList onDone={onClose} />
      </div>
    </Overlay>
  );
}
