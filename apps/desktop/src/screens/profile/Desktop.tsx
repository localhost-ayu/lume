import { financialMonth, formatMoney, toIsoDate, type CropRect } from '@lume/core';
import {
  avatarColors,
  avatarGradient,
  backdrops,
  densities,
  HeroMoney,
  motionPreferences,
  photoBlurPixels,
  resolvePreset,
  selectPreset,
  themePresets,
  useAccounts,
  useCategoryLookup,
  useMonthSummary,
  useSettings,
  useSystemDark,
  withBackdrop,
  type Backdrop,
  useMonthStart,
  describeMonthStart,
} from '@lume/ui';
import { X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { blurPhoto } from '../../data/blurPhoto';
import { loadPicture, renderCrop } from '../../data/cropImage';
import { CropDialog, type CropRequest } from '../../shell/CropDialog';
import { LumeMark } from '../../shell/LumeMark';
import { ProfileList } from '../../shell/ProfileSwitcher';
import { formatDate, formatMonthName } from '../../format';
import { Avatar } from '../Avatar';

const pictureSize = 160;
const markSize = 256;
const backdropMaxWidth = 1600;

const avatarLabels = [
  'profile.avatar.0',
  'profile.avatar.1',
  'profile.avatar.2',
  'profile.avatar.3',
  'profile.avatar.4',
] as const;

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="profile-choice" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="profile-section">
      <h2 className="detail-label">{title}</h2>
      {children}
    </section>
  );
}

export function ProfileDesktop({
  onBack,
  onOpenSettings,
}: {
  onBack: () => void;
  onOpenSettings: () => void;
}) {
  const { t, settings, update } = useSettings();
  const monthStart = useMonthStart();
  const { theme, profile, locale } = settings;
  const systemDark = useSystemDark();
  const active = resolvePreset(theme, systemDark);
  const [name, setName] = useState(profile.name);
  const [ownNames, setOwnNames] = useState(profile.statementNames.join('\n'));
  const [photoFailed, setPhotoFailed] = useState(false);
  const [markFailed, setMarkFailed] = useState(false);
  const [pictureFailed, setPictureFailed] = useState(false);
  const [cropping, setCropping] = useState<CropRequest | null>(null);
  const [focus, setFocus] = useState(theme.backdropFocus);
  const fileRef = useRef<HTMLInputElement>(null);
  const markRef = useRef<HTMLInputElement>(null);
  const pictureRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const source = theme.backdropPhotoSource;
    if (focus === theme.backdropFocus || !source) {
      return;
    }
    const timer = window.setTimeout(() => {
      void blurPhoto(source, photoBlurPixels(focus)).then((photo) =>
        update('theme', { ...theme, backdropPhoto: photo, backdropFocus: focus }),
      );
    }, 120);
    return () => window.clearTimeout(timer);
  }, [focus, theme, update]);
  const { data: accounts = [] } = useAccounts();
  const { byId } = useCategoryLookup();
  const today = toIsoDate(new Date());
  const range = useMemo(() => financialMonth(today, monthStart), [today, monthStart]);
  const { summary, transactions } = useMonthSummary(range);
  const recent = [...transactions]
    .sort((a, b) => b.occurredOn.localeCompare(a.occurredOn))
    .slice(0, 5);
  const presets = [...themePresets, ...theme.customThemes];
  const todayLabel = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());

  async function cropThen(
    file: File | undefined,
    shape: { aspect: number; round: boolean; title: string },
    setFailed: (failed: boolean) => void,
    apply: (image: ImageBitmap, rect: CropRect) => Promise<void>,
  ) {
    if (!file) {
      return;
    }
    try {
      const image = await loadPicture(file);
      setFailed(false);
      setCropping({
        ...shape,
        image,
        onConfirm: (rect) => {
          apply(image, rect)
            .catch((error: unknown) => {
              console.error(error);
              setFailed(true);
            })
            .finally(() => image.close());
        },
      });
    } catch (error) {
      console.error(error);
      setFailed(true);
    }
  }

  function pickBackdropPhoto(file: File | undefined) {
    const aspect = window.innerWidth / window.innerHeight;
    void cropThen(
      file,
      { aspect, round: false, title: t('crop.title.backdrop') },
      setPhotoFailed,
      async (image, rect) => {
        const width = Math.min(backdropMaxWidth, rect.width);
        const source = renderCrop(image, rect, width, width / aspect);
        const photo = await blurPhoto(source, photoBlurPixels(theme.backdropFocus));
        await update('theme', {
          ...withBackdrop(theme, 'photo'),
          backdropPhoto: photo,
          backdropPhotoSource: source,
        });
      },
    );
  }

  function pickPicture(file: File | undefined) {
    void cropThen(
      file,
      { aspect: 1, round: true, title: t('crop.title.picture') },
      setPictureFailed,
      async (image, rect) => {
        const photo = renderCrop(image, rect, pictureSize, pictureSize);
        await update('profile', { ...profile, photo });
      },
    );
  }

  function pickMark(file: File | undefined) {
    void cropThen(
      file,
      { aspect: 1, round: false, title: t('crop.title.mark') },
      setMarkFailed,
      async (image, rect) => {
        const mark = renderCrop(image, rect, markSize, markSize, 'image/png');
        await update('profile', { ...profile, mark });
      },
    );
  }

  function pickBackdrop(backdrop: Backdrop) {
    void update('theme', withBackdrop(theme, backdrop));
  }

  return (
    <div className="page profile-screen">
      <header className="profile-top">
        <p className="crumbs muted">
          <button className="link-button" type="button" onClick={onBack}>
            {t('nav.home')}
          </button>{' '}
          / {t('profile.title')}
        </p>
        <h1 className="visually-hidden">{t('profile.title')}</h1>
      </header>

      <div className="profile-layout">
        <section className="profile-preview-wrap" aria-label={t('profile.preview')}>
          <div className="profile-preview" data-backdrop={theme.backdrop}>
            <div className="profile-preview-hello">
              <span className="profile-halo-wrap">
                <span className="profile-halo" aria-hidden="true" />
                <Avatar profile={profile} size={72} />
              </span>
              <span>
                <span className="profile-preview-name">
                  {profile.name.trim()
                    ? t('profile.hello', { name: profile.name.trim() })
                    : t('profile.helloAnonymous')}
                </span>
                <span className="muted">{todayLabel}</span>
              </span>
            </div>
            <div className="profile-preview-panel profile-preview-month">
              <span className="muted">
                {range.start.endsWith('-01')
                  ? t('profile.previewLeft', { month: formatMonthName(range.start, locale) })
                  : t('profile.previewLeftSince', { date: formatDate(range.start, locale) })}
              </span>
              <HeroMoney cents={summary.netCents} className="profile-preview-money" />
              <span className="profile-preview-bar" aria-hidden="true">
                <span
                  style={{
                    width: `${summary.incomeCents > 0 ? Math.max(0, Math.min(100, (summary.netCents / summary.incomeCents) * 100)) : 0}%`,
                  }}
                />
              </span>
            </div>
            <div className="profile-preview-panel profile-preview-rows">
              {recent.length === 0 ? (
                <p className="muted">{t('profile.previewEmpty')}</p>
              ) : (
                recent.map((transaction) => (
                  <div key={transaction.id} className="profile-preview-row">
                    <span
                      className="profile-preview-dot"
                      style={{
                        background:
                          (transaction.categoryId && byId.get(transaction.categoryId)?.color) ||
                          'var(--color-text-muted)',
                      }}
                    />
                    <span className="profile-preview-desc">{transaction.description}</span>
                    <span className="tabular">
                      {formatMoney(transaction.amountCents, { locale })}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
          <p className="muted profile-preview-note">{t('profile.previewNote')}</p>
        </section>

        <div className="profile-controls">
          <section className="profile-card" aria-labelledby="profile-you">
            <h2 id="profile-you" className="detail-label">
              {t('profile.you')}
            </h2>
            <input
              className="input profile-name"
              aria-label={t('settings.profile.name')}
              placeholder={t('settings.profile.namePlaceholder')}
              maxLength={60}
              value={name}
              onChange={(event) => setName(event.target.value)}
              onBlur={() => void update('profile', { ...profile, name: name.trim() })}
            />
            <div className="profile-avatars" role="radiogroup" aria-label={t('profile.avatar')}>
              {avatarColors.map((_, index) => (
                <button
                  key={index}
                  type="button"
                  role="radio"
                  aria-checked={profile.avatarColor === index}
                  aria-label={t(avatarLabels[index] ?? 'profile.avatar')}
                  onClick={() => void update('profile', { ...profile, avatarColor: index })}
                >
                  <span style={{ background: avatarGradient(index) }} />
                </button>
              ))}
            </div>
            <div className="profile-mark">
              <span className="profile-row-title">{t('profile.picture')}</span>
              <div className="profile-mark-options">
                <button
                  className="button"
                  data-variant="ghost-border"
                  type="button"
                  onClick={() => pictureRef.current?.click()}
                >
                  {profile.photo
                    ? t('settings.profile.changePhoto')
                    : t('settings.profile.addPhoto')}
                </button>
                {profile.photo && (
                  <button
                    className="icon-button"
                    type="button"
                    aria-label={t('settings.profile.removePhoto')}
                    title={t('settings.profile.removePhoto')}
                    onClick={() => void update('profile', { ...profile, photo: null })}
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                )}
                <input
                  ref={pictureRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  hidden
                  onChange={(event) => {
                    pickPicture(event.target.files?.[0]);
                    event.target.value = '';
                  }}
                />
              </div>
              {pictureFailed && <p className="error-text">{t('settings.profile.photoFailed')}</p>}
            </div>
            <div className="profile-mark">
              <span className="profile-row-title">{t('profile.mark')}</span>
              <div
                className="profile-mark-options"
                role="radiogroup"
                aria-label={t('profile.mark')}
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={!profile.mark}
                  aria-label={t('profile.mark.bunny')}
                  onClick={() => void update('profile', { ...profile, mark: null })}
                >
                  <LumeMark size={28} />
                </button>
                {profile.mark && (
                  <button
                    type="button"
                    role="radio"
                    aria-checked="true"
                    aria-label={t('profile.mark.photo')}
                  >
                    <img src={profile.mark} alt="" />
                  </button>
                )}
                <button
                  className="button"
                  data-variant="ghost-border"
                  type="button"
                  onClick={() => markRef.current?.click()}
                >
                  {profile.mark ? t('profile.mark.change') : t('profile.mark.use')}
                </button>
                <input
                  ref={markRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  hidden
                  onChange={(event) => {
                    pickMark(event.target.files?.[0]);
                    event.target.value = '';
                  }}
                />
              </div>
              {markFailed && <p className="error-text">{t('settings.profile.photoFailed')}</p>}
            </div>
            <label className="profile-mark">
              <span className="profile-row-title">{t('profile.statementNames')}</span>
              <textarea
                className="input profile-statement-names"
                rows={2}
                placeholder={profile.name.trim() || t('profile.statementNamesPlaceholder')}
                value={ownNames}
                onChange={(event) => setOwnNames(event.target.value)}
                onBlur={() =>
                  void update('profile', {
                    ...profile,
                    statementNames: ownNames
                      .split('\n')
                      .map((item) => item.trim())
                      .filter(Boolean),
                  })
                }
              />
              <span className="muted profile-hint">{t('profile.statementNamesHint')}</span>
            </label>
            <p className="muted profile-facts">
              {t('profile.facts', {
                start: describeMonthStart(settings.monthStart, t),
                count: accounts.length,
              })}{' '}
              ·{' '}
              <button className="link-button" type="button" onClick={onOpenSettings}>
                {t('nav.settings')}
              </button>
            </p>
          </section>

          <Section title={t('profile.theme')}>
            <div className="profile-themes" role="radiogroup" aria-label={t('profile.theme')}>
              {presets.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  role="radio"
                  aria-checked={preset.id === active.id}
                  onClick={() => void update('theme', selectPreset(theme, preset))}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      background: `linear-gradient(135deg, ${preset.colors.background} 45%, ${preset.colors.accent} 45% 72%, ${preset.accent2 ?? preset.categoryColors[1] ?? preset.colors.accent} 72%)`,
                    }}
                  />
                  {preset.name}
                </button>
              ))}
            </div>
            <button className="link-button profile-link" type="button" onClick={onOpenSettings}>
              {t('profile.editTheme')}
            </button>
          </Section>

          <Section title={t('profile.backdrop')}>
            <div className="profile-backdrops" role="radiogroup" aria-label={t('profile.backdrop')}>
              {[...backdrops, ...(theme.backdropPhoto ? (['photo'] as const) : [])].map(
                (backdrop) => (
                  <button
                    key={backdrop}
                    type="button"
                    role="radio"
                    data-backdrop={backdrop}
                    aria-checked={theme.backdrop === backdrop}
                    onClick={() => pickBackdrop(backdrop)}
                  >
                    {t(`profile.backdrop.${backdrop}`)}
                  </button>
                ),
              )}
            </div>
            <div className="profile-photo-actions">
              <button
                className="button profile-photo"
                type="button"
                onClick={() => fileRef.current?.click()}
              >
                {theme.backdropPhoto ? t('profile.photo.change') : t('profile.photo.use')}
              </button>
              {theme.backdropPhoto && (
                <button
                  className="button"
                  type="button"
                  aria-label={t('profile.photo.remove')}
                  onClick={() =>
                    void update('theme', {
                      ...withBackdrop(theme, theme.backdrop === 'photo' ? 'orb' : theme.backdrop),
                      backdropPhoto: null,
                      backdropPhotoSource: null,
                    })
                  }
                >
                  <X size={16} aria-hidden="true" />
                </button>
              )}
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                hidden
                onChange={(event) => {
                  pickBackdropPhoto(event.target.files?.[0]);
                  event.target.value = '';
                }}
              />
            </div>
            {theme.backdrop === 'photo' && theme.backdropPhotoSource && (
              <label className="profile-focus">
                <span className="profile-row-title">{t('profile.photo.focus')}</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={focus}
                  aria-valuetext={t('profile.photo.focusValue', { value: focus })}
                  onChange={(event) => setFocus(Number(event.target.value))}
                />
                <span className="muted">{t('profile.photo.focusHint')}</span>
              </label>
            )}
            {photoFailed && <p className="error-text">{t('settings.profile.photoFailed')}</p>}
          </Section>

          <section className="profile-card profile-appearance" aria-label={t('profile.appearance')}>
            <div className="profile-row">
              <span>
                <span className="profile-row-title">{t('settings.glass')}</span>
                <span className="muted">{t('profile.glassHint')}</span>
              </span>
              <label className="switch">
                <input
                  type="checkbox"
                  aria-label={t('settings.glass')}
                  checked={theme.glass}
                  onChange={(event) =>
                    void update('theme', { ...theme, glass: event.target.checked })
                  }
                />
              </label>
            </div>
            <div className="profile-row profile-row-stack">
              <span className="profile-row-title">{t('settings.density')}</span>
              <Choice
                label={t('settings.density')}
                value={theme.density}
                options={densities.map((density) => ({
                  value: density,
                  label: t(`settings.density.${density}`),
                }))}
                onChange={(density) => void update('theme', { ...theme, density })}
              />
            </div>
            <div className="profile-row profile-row-stack">
              <span>
                <span className="profile-row-title">{t('settings.motion')}</span>
                <span className="muted">{t(`profile.motionHint.${theme.motion}`)}</span>
              </span>
              <Choice
                label={t('settings.motion')}
                value={theme.motion}
                options={motionPreferences.map((motion) => ({
                  value: motion,
                  label: t(`settings.motion.${motion}`),
                }))}
                onChange={(motion) => void update('theme', { ...theme, motion })}
              />
            </div>
          </section>
          <Section title={t('profiles.title')}>
            <ProfileList />
          </Section>
          <p className="muted profile-local">{t('profile.local')}</p>
        </div>
      </div>
      <CropDialog request={cropping} onClose={() => setCropping(null)} />
    </div>
  );
}
