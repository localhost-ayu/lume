import { useSettings } from '@lume/ui';
import { ImagePlus, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { resizePhoto } from '../../data/resizePhoto';
import { Avatar } from '../Avatar';

export function ProfileSection() {
  const { t, settings, update } = useSettings();
  const profile = settings.profile;
  const [name, setName] = useState(profile.name);
  const [photoFailed, setPhotoFailed] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function pickPhoto(file: File | undefined) {
    if (!file) {
      return;
    }
    try {
      const photo = await resizePhoto(file);
      setPhotoFailed(false);
      await update('profile', { ...profile, photo });
    } catch (error) {
      console.error(error);
      setPhotoFailed(true);
    }
  }

  return (
    <section>
      <h2>{t('settings.profile')}</h2>
      <div className="profile-editor">
        <Avatar profile={profile} size={64} />
        <div className="profile-fields">
          <label className="field">
            <span>{t('settings.profile.name')}</span>
            <input
              className="input"
              maxLength={60}
              value={name}
              placeholder={t('settings.profile.namePlaceholder')}
              onChange={(event) => setName(event.target.value)}
              onBlur={() => void update('profile', { ...profile, name: name.trim() })}
            />
          </label>
          <div className="profile-actions">
            <button className="button" type="button" onClick={() => fileRef.current?.click()}>
              <ImagePlus size={16} aria-hidden="true" />
              {profile.photo ? t('settings.profile.changePhoto') : t('settings.profile.addPhoto')}
            </button>
            {profile.photo && (
              <button
                className="button"
                type="button"
                onClick={() => void update('profile', { ...profile, photo: null })}
              >
                <X size={16} aria-hidden="true" />
                {t('settings.profile.removePhoto')}
              </button>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              hidden
              onChange={(event) => {
                void pickPhoto(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
          </div>
          {photoFailed && <p className="error-text">{t('settings.profile.photoFailed')}</p>}
        </div>
      </div>
    </section>
  );
}
