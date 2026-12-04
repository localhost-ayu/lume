import { formatMoney } from '@lume/core';
import {
  colorKeys,
  resolvePreset,
  defaultThemeFont,
  themeFonts,
  themeRadii,
  themeVariables,
  useSettings,
  useSystemDark,
  useThemeEditor,
  type ThemeFont,
  type ThemePreset,
  type ThemeRadius,
} from '@lume/ui';
import { Download, Palette, Pencil, Trash2, Upload } from 'lucide-react';
import { useRef, useState, type CSSProperties } from 'react';
import { useSaveExport } from '../../data/useSaveExport';
import { useToast } from '../../shell/useToast';

const fonts = Object.keys(themeFonts) as ThemeFont[];
const radii = Object.keys(themeRadii) as ThemeRadius[];

function Preview({ preset }: { preset: ThemePreset }) {
  const { t, settings } = useSettings();
  const style = Object.fromEntries(
    Object.entries(themeVariables(preset, { glow: true, density: settings.theme.density })).filter(
      ([name]) => name.startsWith('--'),
    ),
  );
  return (
    <div
      className="theme-preview"
      style={
        {
          ...style,
          background:
            preset.glow === 'none'
              ? preset.colors.background
              : `${preset.glow}, ${preset.colors.background}`,
          color: preset.colors.text,
          fontFamily: style['--font-sans'],
        } as CSSProperties
      }
      aria-label={t('themeEditor.preview')}
    >
      <span className="muted">{t('onboarding.preview.month')}</span>
      <span className="theme-preview-amount money">
        {formatMoney(374410, { locale: settings.locale })}
      </span>
      <div className="theme-preview-panel">
        {preset.categoryColors.slice(0, 4).map((color, index) => (
          <span key={color} className="theme-preview-bar">
            <span className="category-dot" style={{ background: color }} />
            <span className="theme-preview-track">
              <span style={{ width: `${90 - index * 20}%`, background: color }} />
            </span>
          </span>
        ))}
      </div>
      <span className="theme-preview-actions">
        <span className="button" data-variant="primary">
          {t('themeEditor.save')}
        </span>
        <span className="theme-preview-positive">+ R$ 4.800,00</span>
      </span>
    </div>
  );
}

function Draft({ editor }: { editor: ReturnType<typeof useThemeEditor> }) {
  const { t } = useSettings();
  const draft = editor.draft;
  if (!draft) {
    return null;
  }
  return (
    <form
      className="theme-editor"
      aria-label={t('themeEditor.edit')}
      onSubmit={(event) => {
        event.preventDefault();
        void editor.save();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          editor.cancel();
        }
      }}
    >
      <div className="theme-editor-fields">
        <label className="field">
          <span>
            {t('themeEditor.name')} · {t(`themeEditor.scheme.${draft.scheme}`)}
          </span>
          <input
            className="input"
            autoFocus
            required
            maxLength={40}
            value={draft.name}
            onChange={(event) => editor.setName(event.target.value)}
          />
        </label>
        <fieldset className="field theme-colors">
          <legend>{t('themeEditor.colors')}</legend>
          {colorKeys.map((key) => (
            <label key={key} className="color-field">
              <input
                type="color"
                value={draft.colors[key]}
                onChange={(event) => editor.setColor(key, event.target.value.toUpperCase())}
              />
              <span>{t(`color.${key}`)}</span>
              <code>{draft.colors[key]}</code>
            </label>
          ))}
        </fieldset>
        <label className="field">
          <span>{t('themeEditor.font')}</span>
          <select
            className="select"
            value={draft.font ?? defaultThemeFont}
            onChange={(event) => editor.setFont(event.target.value as ThemeFont)}
          >
            {fonts.map((font) => (
              <option key={font} value={font} style={{ fontFamily: themeFonts[font] }}>
                {t(`font.${font}`)}
              </option>
            ))}
          </select>
        </label>
        <div className="field">
          <span>{t('themeEditor.radius')}</span>
          <div className="segmented" role="group" aria-label={t('themeEditor.radius')}>
            {radii.map((radius) => (
              <button
                key={radius}
                type="button"
                aria-pressed={(draft.radius ?? 'soft') === radius}
                onClick={() => editor.setRadius(radius)}
              >
                {t(`radius.${radius}`)}
              </button>
            ))}
          </div>
        </div>
        {editor.canHaveGradient && (
          <label className="setting-row">
            <span>{t('themeEditor.gradient')}</span>
            <span className="switch">
              <input
                type="checkbox"
                checked={editor.hasGradient}
                onChange={(event) => editor.setGradient(event.target.checked)}
              />
            </span>
          </label>
        )}
      </div>
      <div className="theme-editor-side">
        <Preview preset={draft} />
        {editor.issues.length === 0 ? (
          <p className="muted">{t('themeEditor.contrastOk')}</p>
        ) : (
          <div className="contrast-issues" role="status">
            <strong>{t('themeEditor.contrastTitle')}</strong>
            <ul>
              {editor.issues.map((issue) => (
                <li key={`${issue.foreground}-${issue.background}`}>
                  {t('themeEditor.contrastIssue', {
                    foreground: t(`color.${issue.foreground}`),
                    background: t(`color.${issue.background}`),
                    ratio: issue.ratio.toFixed(1),
                    minimum: issue.minimum,
                  })}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="data-actions">
          <button className="button" data-variant="ghost" type="button" onClick={editor.cancel}>
            {t('themeEditor.cancel')}
          </button>
          <button className="button" data-variant="primary" type="submit">
            {t('themeEditor.save')}
          </button>
        </div>
      </div>
    </form>
  );
}

export function ThemeEditorSection() {
  const { t, settings } = useSettings();
  const systemDark = useSystemDark();
  const toast = useToast();
  const editor = useThemeEditor();
  const saveExport = useSaveExport();
  const inputRef = useRef<HTMLInputElement>(null);
  const [importError, setImportError] = useState(false);

  return (
    <>
      <h3 className="panel-title">{t('themeEditor.title')}</h3>
      {editor.customThemes.length === 0 ? (
        <p className="muted">{t('themeEditor.empty')}</p>
      ) : (
        <ul className="list-editor">
          {editor.customThemes.map((theme) => (
            <li key={theme.id}>
              <span
                className="theme-swatch"
                style={{ background: theme.colors.background, borderColor: theme.colors.accent }}
              >
                <span style={{ background: theme.colors.accent }} />
              </span>
              <span className="theme-name">{theme.name}</span>
              <span className="muted">{t(`themeEditor.scheme.${theme.scheme}`)}</span>
              <button
                className="icon-button"
                type="button"
                aria-label={`${t('themeEditor.edit')} ${theme.name}`}
                onClick={() => editor.edit(theme)}
              >
                <Pencil size={15} aria-hidden="true" />
              </button>
              <button
                className="icon-button"
                type="button"
                aria-label={`${t('themeEditor.export')} ${theme.name}`}
                onClick={() => void saveExport(async () => editor.exportFile(theme))}
              >
                <Download size={15} aria-hidden="true" />
              </button>
              <button
                className="icon-button"
                type="button"
                aria-label={t('themeEditor.remove', { name: theme.name })}
                onClick={() => void editor.remove(theme.id)}
              >
                <Trash2 size={15} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {editor.draft ? (
        <Draft editor={editor} />
      ) : (
        <div className="data-actions">
          <button
            className="button"
            type="button"
            onClick={() => editor.startFrom(resolvePreset(settings.theme, systemDark))}
          >
            <Palette size={16} aria-hidden="true" />
            {t('themeEditor.create')}
          </button>
          <button
            className="button"
            data-variant="ghost"
            type="button"
            onClick={() => inputRef.current?.click()}
          >
            <Upload size={16} aria-hidden="true" />
            {t('themeEditor.import')}
          </button>
          <input
            ref={inputRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={async (event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (!file) {
                return;
              }
              const imported = await editor.importFile(await file.text());
              setImportError(!imported);
              if (imported) {
                toast({ message: t('themeEditor.imported', { name: imported.name }) });
              }
            }}
          />
        </div>
      )}
      {importError && (
        <p className="error-text" role="alert">
          {t('themeEditor.importError')}
        </p>
      )}
    </>
  );
}
