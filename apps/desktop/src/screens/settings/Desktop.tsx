import {
  fixedDayRule,
  latestRelease,
  maxBusinessDay,
  monthStartBar,
  monthStartDays,
  toIsoDate,
  type MonthStartRule,
} from '@lume/core';
import {
  categoryColor,
  densities,
  describeMonthStart,
  locales,
  matchSettingsSections,
  Money,
  settingsSections,
  themePresets,
  useActivePreset,
  useMonthStart,
  useSettings,
  useSettingsOverview,
  withGlow,
  type SettingsSection,
  type ThemeMode,
  type WeekStart,
} from '@lume/ui';
import { ChevronRight, Search } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import changelog from '../../../../../CHANGELOG.md?raw';
import { version } from '../../../package.json';
import { formatDate, formatMonthName } from '../../format';
import { ThemePicker } from '../ThemePicker';
import { ColumnsSection } from './ColumnsSection';
import { CustomFieldsSection } from './CustomFieldsSection';
import { SecuritySection } from './SecuritySection';
import { ShortcutsSection } from './ShortcutsSection';
import { SubscriptionsSection } from './SubscriptionsSection';
import { ThemeEditorSection } from './ThemeEditor';

const modes: ThemeMode[] = ['light', 'dark', 'system'];
const weekStarts: WeekStart[] = ['sunday', 'monday'];
const localeNames = { 'pt-BR': 'Português', en: 'English' } as const;
const sectionColorIndex: Record<SettingsSection, number> = {
  month: 4,
  appearance: 0,
  language: 1,
  shortcuts: 2,
  organize: 3,
  privacy: 5,
  about: -1,
};
const release = latestRelease(changelog);

type Props = {
  onBack: () => void;
  onOpenAccounts: () => void;
  onOpenTags: () => void;
  onOpenRules: () => void;
  onOpenBackup: () => void;
  onOpenSync: () => void;
  onOpenRecurrences: () => void;
  onOpenProfile: () => void;
};

function Segmented<T extends string>({
  value,
  options,
  label,
  onChange,
}: {
  value: T;
  options: readonly { value: T; label: string }[];
  label: string;
  onChange: (value: T) => void;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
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

function Toggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="settings-row">
      <span>
        <span className="settings-row-label">{label}</span>
        <span className="settings-row-hint">{hint}</span>
      </span>
      <button
        className="settings-switch"
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
      >
        <span />
      </button>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="settings-row">
      <span>{label}</span>
      {children}
    </div>
  );
}

function LinkRow({ label, hint, onClick }: { label: string; hint: string; onClick: () => void }) {
  return (
    <button className="settings-row settings-link" type="button" onClick={onClick}>
      <span>
        <span className="settings-row-label">{label}</span>
        <span className="settings-row-hint">{hint}</span>
      </span>
      <ChevronRight size={16} aria-hidden="true" />
    </button>
  );
}

const nonBankingChoices = ['keep', 'before', 'after'] as const;

function MonthSection() {
  const { t, settings, update } = useSettings();
  const { data: overview } = useSettingsOverview();
  const monthStart = useMonthStart();
  const locale = settings.locale;
  const today = toIsoDate(new Date());
  const rule = settings.monthStart;
  const bar = monthStartBar(today, monthStart);
  const salary = overview?.salaryDay ?? null;
  const isCalendar = rule.kind === 'day' && rule.day === 1 && rule.nonBankingDay === 'keep';
  const fixedDay = rule.kind === 'day' ? rule.day : null;

  function setRule(next: MonthStartRule) {
    void update('monthStart', next);
  }

  return (
    <>
      <div className="settings-month-head">
        <div>
          <h2 className="settings-card-title">{t('settings.section.month')}</h2>
          <p className="settings-month-title">
            {isCalendar
              ? t('settings.month.calendar')
              : t('settings.month.startsOn', { start: describeMonthStart(rule, t) })}
          </p>
        </div>
        {rule.kind === 'day' && salary !== null && salary !== fixedDay && (
          <button
            className="button settings-salary"
            type="button"
            onClick={() => setRule({ ...rule, day: salary })}
          >
            {t('settings.month.useSalary', { day: salary })}
          </button>
        )}
      </div>
      <p className="settings-month-hint muted">
        {isCalendar
          ? t('settings.month.calendarHint')
          : t('settings.month.customHint', {
              month: formatMonthName(bar.start, locale),
              from: formatDate(bar.start, locale),
              to: formatDate(bar.lastDay, locale),
            })}
      </p>
      <div className="settings-month-mode">
        <span className="muted">{t('settings.month.mode')}</span>
        <div className="segmented" role="radiogroup" aria-label={t('settings.month.mode')}>
          <button
            type="button"
            role="radio"
            aria-checked={rule.kind === 'day'}
            onClick={() => rule.kind !== 'day' && setRule(fixedDayRule(salary ?? 5))}
          >
            {t('settings.month.mode.day')}
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={rule.kind === 'businessDay'}
            onClick={() =>
              rule.kind !== 'businessDay' &&
              setRule({ kind: 'businessDay', nth: 5, saturday: 'before' })
            }
          >
            {t('settings.month.mode.businessDay')}
          </button>
        </div>
      </div>
      {rule.kind === 'day' ? (
        <>
          <div className="settings-days" role="radiogroup" aria-label={t('settings.monthStartDay')}>
            {Array.from({ length: monthStartDays }, (_, index) => index + 1).map((day) => (
              <button
                key={day}
                className="settings-day"
                type="button"
                role="radio"
                aria-checked={day === rule.day}
                aria-label={
                  day === salary
                    ? t('settings.month.salaryDay', { day })
                    : t('settings.month.day', { day })
                }
                data-salary={day === salary || undefined}
                onClick={() => setRule({ ...rule, day })}
              >
                {day}
              </button>
            ))}
          </div>
          <div className="settings-month-mode">
            <span className="muted">{t('settings.month.nonBankingDay')}</span>
            <div
              className="segmented"
              role="radiogroup"
              aria-label={t('settings.month.nonBankingDay')}
            >
              {nonBankingChoices.map((choice) => (
                <button
                  key={choice}
                  type="button"
                  role="radio"
                  aria-checked={rule.nonBankingDay === choice}
                  onClick={() => setRule({ ...rule, nonBankingDay: choice })}
                >
                  {t(`settings.month.nonBankingDay.${choice}`)}
                </button>
              ))}
            </div>
          </div>
        </>
      ) : (
        <>
          <div
            className="settings-days"
            data-size="business"
            role="radiogroup"
            aria-label={t('settings.month.nth')}
          >
            {Array.from({ length: maxBusinessDay }, (_, index) => index + 1).map((nth) => (
              <button
                key={nth}
                className="settings-day"
                type="button"
                role="radio"
                aria-checked={nth === rule.nth}
                aria-label={t('monthStart.businessDay', { nth })}
                onClick={() => setRule({ ...rule, nth })}
              >
                {t('settings.month.nthOption', { nth })}
              </button>
            ))}
          </div>
          <label className="switch settings-month-saturday">
            <input
              type="checkbox"
              checked={rule.saturday === 'before'}
              onChange={(event) =>
                setRule({ ...rule, saturday: event.target.checked ? 'before' : 'keep' })
              }
            />
            <span>{t('settings.month.saturdayBefore')}</span>
          </label>
          <p className="settings-month-note muted">{t('settings.month.businessDayHint')}</p>
        </>
      )}
      <p className="settings-month-note muted">{t('settings.month.paydayHint')}</p>
      <div className="settings-period" aria-hidden="true">
        <div className="settings-period-months">
          <span>{formatMonthName(bar.firstMonth, locale)}</span>
          <span>{formatMonthName(bar.secondMonth, locale)}</span>
        </div>
        <div className="settings-period-track">
          <span />
          <span />
        </div>
        <div
          className="settings-period-bracket"
          style={{ left: `${bar.offsetPercent}%`, width: `${bar.widthPercent}%` }}
        />
        <div
          className="settings-period-dates"
          style={{ left: `${bar.offsetPercent}%`, width: `${bar.widthPercent}%` }}
        >
          <span>{formatDate(bar.start, locale)}</span>
          <span>{formatDate(bar.lastDay, locale)}</span>
        </div>
      </div>
    </>
  );
}

function AppearanceSection() {
  const { t, settings, update } = useSettings();
  const preset = useActivePreset();
  const theme = settings.theme;
  const [editing, setEditing] = useState(false);
  const allPresets = [...themePresets, ...theme.customThemes];
  const previewRows = [
    { name: 'iFood', cents: -3290 },
    { name: 'Uber', cents: -1840 },
    { name: t('settings.previewRent'), cents: -44000 },
  ];

  return (
    <>
      <div className="settings-card-head">
        <h2 className="settings-card-title">{t('settings.section.appearance')}</h2>
        <button
          className="link-button settings-card-link"
          type="button"
          aria-expanded={editing}
          onClick={() => setEditing(!editing)}
        >
          {editing
            ? t('settings.closeThemeEditor')
            : t('settings.editTheme', { name: preset.name })}
        </button>
      </div>
      <div className="settings-appearance">
        <div className="settings-appearance-controls">
          <Row label={t('settings.mode')}>
            <Segmented
              label={t('settings.mode')}
              value={theme.mode}
              options={modes.map((mode) => ({ value: mode, label: t(`settings.mode.${mode}`) }))}
              onChange={(mode) => void update('theme', { ...theme, mode })}
            />
          </Row>
          <Row label={t('settings.density')}>
            <Segmented
              label={t('settings.density')}
              value={theme.density}
              options={densities.map((density) => ({
                value: density,
                label: t(`settings.density.${density}`),
              }))}
              onChange={(density) => void update('theme', { ...theme, density })}
            />
          </Row>
          <Toggle
            label={t('settings.glass')}
            hint={t('settings.glass.hint')}
            checked={theme.glass}
            onChange={(glass) => void update('theme', { ...theme, glass })}
          />
          <Toggle
            label={t('settings.glow')}
            hint={t('settings.glow.hint')}
            checked={theme.glow}
            onChange={(glow) => void update('theme', withGlow(theme, glow))}
          />
          <Toggle
            label={t('settings.reduceMotion')}
            hint={t('settings.reduceMotion.hint')}
            checked={theme.motion === 'reduced'}
            onChange={(reduced) =>
              void update('theme', { ...theme, motion: reduced ? 'reduced' : 'system' })
            }
          />
        </div>
        <div className="settings-preview">
          <p className="settings-preview-label">{t('settings.preview')}</p>
          {previewRows.map((row, index) => (
            <div key={row.name} className="settings-preview-row">
              <span className="category-dot" style={{ background: categoryColor(preset, index) }} />
              <span>{row.name}</span>
              <Money cents={row.cents} />
            </div>
          ))}
        </div>
      </div>
      {editing && (
        <div className="settings-theme-editor">
          <h3 className="panel-title">{t('settings.lightTheme')}</h3>
          <ThemePicker
            presets={allPresets.filter((item) => item.scheme === 'light')}
            selectedId={theme.lightPresetId}
            glow={theme.glow}
            onSelect={(item) => void update('theme', { ...theme, lightPresetId: item.id })}
          />
          <h3 className="panel-title">{t('settings.darkTheme')}</h3>
          <ThemePicker
            presets={allPresets.filter((item) => item.scheme === 'dark')}
            selectedId={theme.darkPresetId}
            glow={theme.glow}
            onSelect={(item) => void update('theme', { ...theme, darkPresetId: item.id })}
          />
          <ThemeEditorSection />
        </div>
      )}
    </>
  );
}

function LanguageSection() {
  const { t, settings, update } = useSettings();
  return (
    <>
      <h2 className="settings-card-title">{t('settings.section.language')}</h2>
      <Row label={t('settings.language')}>
        <Segmented
          label={t('settings.language')}
          value={settings.locale}
          options={locales.map((locale) => ({ value: locale, label: localeNames[locale] }))}
          onChange={(locale) => void update('locale', locale)}
        />
      </Row>
      <Row label={t('settings.weekStart')}>
        <Segmented
          label={t('settings.weekStart')}
          value={settings.weekStart}
          options={weekStarts.map((day) => ({ value: day, label: t(`settings.weekStart.${day}`) }))}
          onChange={(weekStart) => void update('weekStart', weekStart)}
        />
      </Row>
      <Row label={t('settings.currency')}>
        <span className="muted">{t('settings.currency.value')}</span>
      </Row>
      <Row label={t('settings.moneySample')}>
        <Money className="settings-money-sample" cents={123456} />
      </Row>
    </>
  );
}

function OrganizeSection({
  onOpenAccounts,
  onOpenTags,
  onOpenRules,
  onOpenBackup,
  onOpenSync,
  onOpenRecurrences,
  onOpenProfile,
}: Omit<Props, 'onBack'>) {
  const { t, settings } = useSettings();
  const { data: overview } = useSettingsOverview();
  const locale = settings.locale;
  const accountNames = overview?.accountNames ?? [];
  const lastBackup = overview?.lastBackupAt ?? null;

  return (
    <>
      <h2 className="settings-card-title">{t('settings.section.organize')}</h2>
      <LinkRow
        label={t('settings.organize.profile')}
        hint={t('settings.organize.profileHint')}
        onClick={onOpenProfile}
      />
      <LinkRow
        label={t('settings.accounts')}
        hint={accountNames.length > 0 ? accountNames.join(', ') : t('settings.organize.noAccounts')}
        onClick={onOpenAccounts}
      />
      <LinkRow
        label={t('settings.organize.categories')}
        hint={t('settings.organize.categoriesHint', {
          categories: overview?.categoryCount ?? 0,
          rules: overview?.ruleCount ?? 0,
        })}
        onClick={onOpenRules}
      />
      <LinkRow label={t('settings.tags')} hint={t('settings.tagsLink')} onClick={onOpenTags} />
      <LinkRow
        label={t('settings.organize.recurrences')}
        hint={t('settings.organize.recurrencesHint', { count: overview?.recurrenceCount ?? 0 })}
        onClick={onOpenRecurrences}
      />
      <LinkRow
        label={t('settings.organize.backup')}
        hint={
          lastBackup
            ? t('settings.organize.backupHint', {
                when: new Date(lastBackup).toLocaleString(locale, {
                  day: '2-digit',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                }),
              })
            : t('settings.organize.noBackup')
        }
        onClick={onOpenBackup}
      />
      <LinkRow
        label={t('settings.organize.sync')}
        hint={t('settings.organize.syncHint')}
        onClick={onOpenSync}
      />
      <details className="settings-more">
        <summary>{t('settings.organize.more')}</summary>
        <div className="settings-more-body">
          <CustomFieldsSection />
          <ColumnsSection />
          <SubscriptionsSection />
        </div>
      </details>
    </>
  );
}

function PrivacySection() {
  const { t, settings, update } = useSettings();
  return (
    <>
      <h2 className="settings-card-title">{t('settings.section.privacy')}</h2>
      <Toggle
        label={t('settings.updates.check')}
        hint={t('settings.updates.hint')}
        checked={settings.checkForUpdates}
        onChange={(checked) => void update('checkForUpdates', checked)}
      />
      <div className="settings-nested">
        <SecuritySection />
      </div>
    </>
  );
}

function AboutSection() {
  const { t, settings } = useSettings();
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="settings-about">
        <span className="settings-about-name">Lume</span>
        <span className="num">{t('settings.about.version', { version })}</span>
        <span>
          {settings.checkForUpdates ? t('settings.about.updates') : t('settings.about.offline')}
        </span>
        {release && (
          <button
            className="link-button settings-card-link"
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? t('settings.about.hideChanges') : t('settings.about.changes')}
          </button>
        )}
      </div>
      {open && release && (
        <div className="settings-changes" lang="en">
          {release.groups.map((group) => (
            <div key={group.title}>
              <h3 className="panel-title">{group.title}</h3>
              <ul>
                {group.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

export function SettingsDesktop(props: Props) {
  const { t } = useSettings();
  const preset = useActivePreset();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState<SettingsSection>('month');
  const mainRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const cards = mainRef.current?.querySelectorAll<HTMLElement>('.settings-card') ?? [];
    const observer = new IntersectionObserver(
      (entries) => {
        const first = entries.find((entry) => entry.isIntersecting);
        const section = first?.target.getAttribute('data-section');
        if (section) {
          setActive(section as SettingsSection);
        }
      },
      { rootMargin: '0px 0px -70% 0px' },
    );
    cards.forEach((card) => observer.observe(card));
    return () => observer.disconnect();
  }, [query]);
  const visible = matchSettingsSections(
    query,
    (section) => `${t(`settings.section.${section}`)} ${t(`settings.section.${section}.words`)}`,
  );

  function sectionColor(section: SettingsSection): string {
    const index = sectionColorIndex[section];
    return index < 0 ? 'var(--color-text-muted)' : categoryColor(preset, index);
  }

  function go(section: SettingsSection) {
    setActive(section);
    document
      .getElementById(`settings-${section}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  const content: Record<SettingsSection, ReactNode> = {
    month: <MonthSection />,
    appearance: <AppearanceSection />,
    language: <LanguageSection />,
    shortcuts: <ShortcutsSection />,
    organize: <OrganizeSection {...props} />,
    privacy: <PrivacySection />,
    about: <AboutSection />,
  };

  return (
    <div className="page settings-page">
      <div className="settings-layout">
        <aside className="settings-aside">
          <div>
            <p className="crumbs muted">
              <button className="link-button" type="button" onClick={props.onBack}>
                {t('nav.home')}
              </button>{' '}
              / {t('settings.title')}
            </p>
            <h1 className="screen-heading settings-heading">{t('settings.heading')}</h1>
          </div>
          <label className="settings-search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              value={query}
              placeholder={t('settings.search')}
              aria-label={t('settings.search')}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <nav className="settings-nav" aria-label={t('settings.sections')}>
            {settingsSections.map((section) => (
              <button
                key={section}
                type="button"
                aria-current={active === section || undefined}
                data-dim={!visible.has(section) || undefined}
                onClick={() => go(section)}
              >
                <span className="category-dot" style={{ background: sectionColor(section) }} />
                {t(`settings.section.${section}`)}
              </button>
            ))}
          </nav>
          {visible.size === 0 && (
            <p className="muted settings-empty">{t('settings.search.empty', { query })}</p>
          )}
        </aside>
        <div ref={mainRef} className="settings-main">
          {settingsSections
            .filter((section) => visible.has(section))
            .map((section) => (
              <section
                key={section}
                id={`settings-${section}`}
                className="settings-card"
                data-section={section}
                style={{ '--section-color': sectionColor(section) } as CSSProperties}
                aria-label={t(`settings.section.${section}`)}
              >
                {content[section]}
              </section>
            ))}
        </div>
      </div>
    </div>
  );
}
