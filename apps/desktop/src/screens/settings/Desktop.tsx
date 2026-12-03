import type { CategoryKind } from '@lume/core';
import type { AccountKind } from '@lume/db';
import {
  glassBlurRange,
  glassOpacityRange,
  Icon,
  locales,
  themePresets,
  useAccounts,
  useCategoryLookup,
  useSettings,
  useStore,
  type Density,
  type ThemeMode,
} from '@lume/ui';
import { Trash2 } from 'lucide-react';
import { Fragment, useState, type ReactNode } from 'react';
import { ThemePicker } from '../ThemePicker';
import { CardDetailsFields } from './CardDetailsFields';
import { ColumnsSection } from './ColumnsSection';
import { OpeningBalanceField } from './OpeningBalanceField';
import { CustomFieldsSection } from './CustomFieldsSection';
import { DataSection } from './DataSection';
import { ProfileSection } from './ProfileSection';
import { RecurrencesSection } from './RecurrencesSection';
import { SecuritySection } from './SecuritySection';
import { HeuristicsSection } from './HeuristicsSection';
import { RulesSection } from './RulesSection';
import { SubscriptionsSection } from './SubscriptionsSection';
import { TagsSection } from './TagsSection';
import { ThemeEditorSection } from './ThemeEditor';

const modes: ThemeMode[] = ['system', 'light', 'dark'];
const densities: Density[] = ['dense', 'comfortable'];
const localeNames = { 'pt-BR': 'Português (Brasil)', en: 'English' } as const;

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
    <div className="segmented" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="setting-row">
      <span>{label}</span>
      {children}
    </div>
  );
}

export function SettingsDesktop() {
  const { t, settings, update } = useSettings();
  const theme = settings.theme;

  return (
    <div className="page">
      <header className="page-header">
        <h1 className="page-title">{t('settings.title')}</h1>
      </header>
      <div className="settings">
        <ProfileSection />

        <section>
          <h2>{t('settings.appearance')}</h2>
          <Row label={t('settings.mode')}>
            <Segmented
              label={t('settings.mode')}
              value={theme.mode}
              options={modes.map((mode) => ({ value: mode, label: t(`settings.mode.${mode}`) }))}
              onChange={(mode) => void update('theme', { ...theme, mode })}
            />
          </Row>
          <h3 className="panel-title">{t('settings.lightTheme')}</h3>
          <ThemePicker
            presets={[...themePresets, ...theme.customThemes].filter(
              (preset) => preset.scheme === 'light',
            )}
            selectedId={theme.lightPresetId}
            glow={theme.glow}
            onSelect={(preset) => void update('theme', { ...theme, lightPresetId: preset.id })}
          />
          <h3 className="panel-title">{t('settings.darkTheme')}</h3>
          <ThemePicker
            presets={[...themePresets, ...theme.customThemes].filter(
              (preset) => preset.scheme === 'dark',
            )}
            selectedId={theme.darkPresetId}
            glow={theme.glow}
            onSelect={(preset) => void update('theme', { ...theme, darkPresetId: preset.id })}
          />
          <ThemeEditorSection />
          <Row label={t('settings.glow')}>
            <label className="switch">
              <input
                type="checkbox"
                aria-label={t('settings.glow')}
                checked={theme.glow}
                onChange={(event) => void update('theme', { ...theme, glow: event.target.checked })}
              />
            </label>
          </Row>
          <Row label={t('settings.glass')}>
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
          </Row>
          {theme.glass && (
            <>
              <Row label={t('settings.glassOpacity')}>
                <input
                  className="range"
                  type="range"
                  aria-label={t('settings.glassOpacity')}
                  min={glassOpacityRange.min}
                  max={glassOpacityRange.max}
                  value={theme.glassOpacity}
                  onChange={(event) =>
                    void update('theme', { ...theme, glassOpacity: Number(event.target.value) })
                  }
                />
              </Row>
              <Row label={t('settings.glassBlur')}>
                <input
                  className="range"
                  type="range"
                  aria-label={t('settings.glassBlur')}
                  min={glassBlurRange.min}
                  max={glassBlurRange.max}
                  value={theme.glassBlur}
                  onChange={(event) =>
                    void update('theme', { ...theme, glassBlur: Number(event.target.value) })
                  }
                />
              </Row>
            </>
          )}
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
          <Row label={t('settings.reduceMotion')}>
            <label className="switch">
              <input
                type="checkbox"
                aria-label={t('settings.reduceMotion')}
                checked={theme.reduceMotion}
                onChange={(event) =>
                  void update('theme', { ...theme, reduceMotion: event.target.checked })
                }
              />
            </label>
          </Row>
        </section>

        <section>
          <h2>{t('settings.language')}</h2>
          <Segmented
            label={t('settings.language')}
            value={settings.locale}
            options={locales.map((locale) => ({ value: locale, label: localeNames[locale] }))}
            onChange={(locale) => void update('locale', locale)}
          />
        </section>

        <section>
          <h2>{t('settings.month')}</h2>
          <Row label={t('settings.monthStartDay')}>
            <select
              className="select"
              aria-label={t('settings.monthStartDay')}
              value={settings.monthStartDay}
              onChange={(event) => void update('monthStartDay', Number(event.target.value))}
            >
              {Array.from({ length: 31 }, (_, index) => index + 1).map((day) => (
                <option key={day} value={day}>
                  {day}
                </option>
              ))}
            </select>
          </Row>
        </section>

        <section>
          <h2>{t('settings.updates')}</h2>
          <Row label={t('settings.updates.check')}>
            <label className="switch">
              <input
                type="checkbox"
                aria-label={t('settings.updates.check')}
                checked={settings.checkForUpdates}
                onChange={(event) => void update('checkForUpdates', event.target.checked)}
              />
            </label>
          </Row>
        </section>

        <AccountsSection />
        <CategoriesSection />
        <TagsSection />
        <CustomFieldsSection />
        <ColumnsSection />
        <RulesSection />
        <HeuristicsSection />
        <RecurrencesSection />
        <SubscriptionsSection />
        <SecuritySection />
        <DataSection />

        <section>
          <h2>{t('settings.shortcuts')}</h2>
          <dl className="shortcut-list">
            <dt>
              <span className="kbd">Ctrl+N</span>
            </dt>
            <dd>{t('shortcut.quickAdd')}</dd>
            <dt>
              <span className="kbd">Ctrl+K</span>
            </dt>
            <dd>{t('shortcut.palette')}</dd>
            <dt>
              <span className="kbd">Ctrl+O</span>
            </dt>
            <dd>{t('shortcut.import')}</dd>
            <dt>
              <span className="kbd">Ctrl+Enter</span>
            </dt>
            <dd>
              {t('shortcut.confirmImport')} / {t('shortcut.closeMonth')}
            </dd>
            <dt>
              <span className="kbd">[</span> <span className="kbd">]</span>
            </dt>
            <dd>
              {t('command.previousMonth')} / {t('command.nextMonth')}
            </dd>
            <dt>
              <span className="kbd">↑</span> <span className="kbd">↓</span>
            </dt>
            <dd>{t('shortcut.navigate')}</dd>
            <dt>
              <span className="kbd">Enter</span>
            </dt>
            <dd>{t('shortcut.edit')}</dd>
            <dt>
              <span className="kbd">Delete</span>
            </dt>
            <dd>{t('shortcut.delete')}</dd>
          </dl>
        </section>
      </div>
    </div>
  );
}

function RenameInput({
  value,
  label,
  onRename,
}: {
  value: string;
  label: string;
  onRename: (name: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  return (
    <input
      className="input"
      aria-label={label}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        if (draft.trim() && draft.trim() !== value) {
          onRename(draft);
        } else {
          setDraft(value);
        }
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.currentTarget.blur();
        }
      }}
    />
  );
}

function AccountsSection() {
  const { t } = useSettings();
  const store = useStore();
  const { data: accounts = [] } = useAccounts(true);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<AccountKind>('checking');

  return (
    <section>
      <h2>{t('settings.accounts')}</h2>
      <ul className="list-editor">
        {accounts.map((account) => (
          <Fragment key={account.id}>
            <li>
              <Icon name={account.kind} />
              <RenameInput
                value={account.name}
                label={t('settings.rename', { name: account.name })}
                onRename={(next) => void store.accounts.rename(account.id, next)}
              />
              <span className="muted">
                {account.archivedAt ? t('settings.archived') : t(`account.kind.${account.kind}`)}
              </span>
              <button
                className="button"
                data-variant="ghost"
                type="button"
                onClick={() => void store.accounts.setArchived(account.id, !account.archivedAt)}
              >
                {account.archivedAt ? t('settings.unarchive') : t('settings.archive')}
              </button>
            </li>
            {!account.archivedAt && (
              <li className="list-editor-detail">
                {account.kind === 'credit_card' ? (
                  <CardDetailsFields account={account} />
                ) : (
                  <OpeningBalanceField account={account} />
                )}
              </li>
            )}
          </Fragment>
        ))}
      </ul>
      <form
        className="inline-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim()) {
            void store.accounts.create({ name, kind }).then(() => setName(''));
          }
        }}
      >
        <input
          className="input"
          aria-label={t('onboarding.account.name')}
          placeholder={t('onboarding.account.name')}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <select
          className="select"
          aria-label={t('onboarding.account.kind')}
          value={kind}
          onChange={(event) => setKind(event.target.value as AccountKind)}
        >
          {(['checking', 'credit_card', 'cash', 'savings'] as const).map((option) => (
            <option key={option} value={option}>
              {t(`account.kind.${option}`)}
            </option>
          ))}
        </select>
        <button className="button" type="submit">
          {t('settings.addAccount')}
        </button>
      </form>
    </section>
  );
}

function CategoriesSection() {
  const { t } = useSettings();
  const store = useStore();
  const { categories } = useCategoryLookup();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<CategoryKind>('expense');

  return (
    <section>
      <h2>{t('settings.categories')}</h2>
      <ul className="list-editor">
        {categories.map((category) => (
          <li key={category.id}>
            <span className="category-dot" style={{ background: category.color }} />
            <Icon name={category.icon} />
            <RenameInput
              value={category.name}
              label={t('settings.rename', { name: category.name })}
              onRename={(next) => void store.categories.rename(category.id, next)}
            />
            <span className="muted">
              {t(category.kind === 'income' ? 'kind.income' : 'kind.expense')}
            </span>
            <button
              className="icon-button"
              type="button"
              aria-label={t('settings.removeCategory', { name: category.name })}
              onClick={() => void store.categories.remove(category.id)}
            >
              <Trash2 size={16} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <form
        className="inline-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim()) {
            void store.categories.create({ name, kind }).then(() => setName(''));
          }
        }}
      >
        <input
          className="input"
          aria-label={t('settings.newCategoryName')}
          placeholder={t('settings.newCategoryName')}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <select
          className="select"
          aria-label={t('editor.kind')}
          value={kind}
          onChange={(event) => setKind(event.target.value as CategoryKind)}
        >
          <option value="expense">{t('kind.expense')}</option>
          <option value="income">{t('kind.income')}</option>
        </select>
        <button className="button" type="submit">
          {t('settings.addCategory')}
        </button>
      </form>
    </section>
  );
}
