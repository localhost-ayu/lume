import { formatMoney, toIsoDate } from '@lume/core';
import {
  colorKeys,
  densities,
  resolvePreset,
  defaultThemeFont,
  themeFonts,
  themeFontVariables,
  themeGrounds,
  themePresets,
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
import { formatMonthName } from '../../format';
import { useToast } from '../../shell/useToast';

const fonts = Object.keys(themeFonts) as ThemeFont[];
const radii = Object.keys(themeRadii) as ThemeRadius[];

function swatchOf(preset: ThemePreset): string {
  const { accent, background } = preset.colors;
  return `radial-gradient(circle at 75% 25%, ${accent}, ${preset.accent2 ?? accent} 45%, transparent 70%), ${background}`;
}

function Preview({ preset }: { preset: ThemePreset }) {
  const { t, settings } = useSettings();
  const style = Object.fromEntries(
    Object.entries(themeVariables(preset, { glow: true, density: settings.theme.density })).filter(
      ([name]) => name.startsWith('--'),
    ),
  );
  const month = formatMonthName(toIsoDate(new Date()), settings.locale);
  const amount = formatMoney(218430, { locale: settings.locale });
  const cut = amount.lastIndexOf(settings.locale === 'en' ? '.' : ',');
  return (
    <div
      className="studio-preview"
      data-glass={settings.theme.glass || undefined}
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
      <div className="studio-preview-top">
        <span className="studio-brand">lume</span>
        <span className="studio-muted">{month}</span>
      </div>
      <span className="studio-muted">{t('themeEditor.preview.left', { month })}</span>
      <span className="studio-amount">
        {amount.slice(0, cut)}
        <span className="studio-muted">{amount.slice(cut)}</span>
      </span>
      <div className="studio-panels">
        <div className="studio-panel" data-wide>
          <span className="studio-muted">{t('dashboard.byCategory')}</span>
          <span className="studio-bar" aria-hidden="true">
            {preset.categoryColors.slice(0, 4).map((color, index) => (
              <span key={color} style={{ flex: [36, 25, 12, 27][index], background: color }} />
            ))}
          </span>
          <span className="studio-row">
            <span>{t('category.housing')}</span>
            <span className="money">{formatMoney(189000, { locale: settings.locale })}</span>
          </span>
          <span className="studio-row">
            <span>{t('category.food')}</span>
            <span className="money">{formatMoney(131240, { locale: settings.locale })}</span>
          </span>
        </div>
        <div className="studio-panel">
          <span className="studio-muted">{t('nav.inbox')}</span>
          <span className="studio-count">7</span>
          <span className="studio-button">{t('themeEditor.preview.review')}</span>
        </div>
      </div>
    </div>
  );
}

function Draft({ editor }: { editor: ReturnType<typeof useThemeEditor> }) {
  const { t, settings, update } = useSettings();
  const theme = settings.theme;
  const draft = editor.draft;
  const lights = editor.lights;
  if (!draft || !lights) {
    return null;
  }
  const densityIndex = densities.indexOf(theme.density);
  const radiusIndex = radii.indexOf(draft.radius ?? 'soft');
  return (
    <form
      className="theme-studio"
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
      <div className="studio-controls" role="group" aria-label={t('themeEditor.controls')}>
        <label className="studio-field">
          <span>{t('themeEditor.name')}</span>
          <input
            className="input"
            autoFocus
            required
            maxLength={40}
            value={draft.name}
            onChange={(event) => editor.setName(event.target.value)}
          />
        </label>

        <div className="studio-field">
          <span>{t('themeEditor.startFrom')}</span>
          <div className="studio-presets">
            {themePresets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                aria-label={preset.name}
                title={preset.name}
                style={{ background: swatchOf(preset) }}
                onClick={() => editor.restartFrom(preset)}
              />
            ))}
          </div>
        </div>

        <div className="studio-field">
          <span>{t('themeEditor.ground')}</span>
          <div className="studio-grounds">
            {themeGrounds.map((ground) => (
              <button
                key={ground.id}
                type="button"
                aria-label={t(`themeEditor.ground.${ground.id}`)}
                title={t(`themeEditor.ground.${ground.id}`)}
                aria-pressed={lights.ground.toUpperCase() === ground.hex}
                style={{ background: ground.hex }}
                onClick={() => editor.setLights({ ground: ground.hex })}
              />
            ))}
          </div>
        </div>

        <div className="studio-field">
          <label className="studio-label" htmlFor="studio-hue">
            <span>{t('themeEditor.light')}</span>
            <span className="money">{lights.hue}°</span>
          </label>
          <span className="studio-hues" aria-hidden="true" />
          <input
            id="studio-hue"
            className="studio-range"
            type="range"
            min={0}
            max={359}
            value={lights.hue}
            onChange={(event) => editor.setLights({ hue: Number(event.target.value) })}
          />
          <label className="studio-label" htmlFor="studio-hue2">
            <span>{t('themeEditor.light2')}</span>
            <span className="money">{lights.hue2}°</span>
          </label>
          <input
            id="studio-hue2"
            className="studio-range"
            type="range"
            min={0}
            max={359}
            value={lights.hue2}
            onChange={(event) => editor.setLights({ hue2: Number(event.target.value) })}
          />
        </div>

        <div className="studio-field">
          <span>{t('themeEditor.surface')}</span>
          <div className="studio-choices" role="radiogroup" aria-label={t('themeEditor.surface')}>
            {[true, false].map((gradient) => (
              <button
                key={String(gradient)}
                type="button"
                role="radio"
                aria-checked={lights.gradient === gradient}
                onClick={() => editor.setLights({ gradient })}
              >
                {t(gradient ? 'themeEditor.surface.gradient' : 'themeEditor.surface.flat')}
              </button>
            ))}
          </div>
          <label className="setting-row studio-switch">
            <span>{t('settings.glass')}</span>
            <span className="switch">
              <input
                type="checkbox"
                checked={theme.glass}
                onChange={(event) =>
                  void update('theme', { ...theme, glass: event.target.checked })
                }
              />
            </span>
          </label>
        </div>

        <div className="studio-field">
          <span>{t('themeEditor.font')}</span>
          <div className="studio-fonts" role="radiogroup" aria-label={t('themeEditor.font')}>
            {fonts.map((font) => (
              <button
                key={font}
                type="button"
                role="radio"
                aria-checked={(draft.font ?? defaultThemeFont) === font}
                onClick={() => editor.setFont(font)}
              >
                <span
                  className="studio-font-sample"
                  style={{ fontFamily: themeFontVariables(font)['--font-display'] }}
                >
                  Aa 1.234
                </span>
                <span className="studio-muted">{t(`font.${font}`)}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="studio-field">
          <label className="studio-label" htmlFor="studio-radius">
            <span>{t('themeEditor.radius')}</span>
            <span>{t(`radius.${radii[radiusIndex] ?? 'soft'}`)}</span>
          </label>
          <input
            id="studio-radius"
            className="studio-range"
            type="range"
            min={0}
            max={radii.length - 1}
            step={1}
            value={radiusIndex}
            onChange={(event) => editor.setRadius(radii[Number(event.target.value)] ?? 'soft')}
          />
          <label className="studio-label" htmlFor="studio-density">
            <span>{t('settings.density')}</span>
            <span>{t(`settings.density.${theme.density}`)}</span>
          </label>
          <input
            id="studio-density"
            className="studio-range"
            type="range"
            min={0}
            max={densities.length - 1}
            step={1}
            value={densityIndex}
            onChange={(event) =>
              void update('theme', {
                ...theme,
                density: densities[Number(event.target.value)] ?? theme.density,
              })
            }
          />
        </div>

        <details className="studio-fine">
          <summary>{t('themeEditor.fineTune')}</summary>
          <div className="theme-colors">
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
          </div>
        </details>
      </div>

      <div className="studio-main">
        <div className="studio-checks">
          <span className="studio-muted">{t('themeEditor.live')}</span>
          {editor.checks.map((check) => (
            <span key={check.id} className="studio-check" data-passes={check.passes || undefined}>
              <span className="money">{check.ratio.toFixed(1)}:1</span>
              {t(check.passes ? 'themeEditor.check.pass' : 'themeEditor.check.fail', {
                label: t(`themeEditor.check.${check.id}`),
              })}
            </span>
          ))}
        </div>
        <Preview preset={draft} />
        {editor.issues.length > 0 && (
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
        <details className="studio-json">
          <summary>{t('themeEditor.json')}</summary>
          <pre className="money">{editor.json}</pre>
        </details>
        <div className="data-actions">
          <button className="button" data-variant="primary" type="submit">
            {t('themeEditor.saveAs', { name: draft.name.trim() || t('themeEditor.untitled') })}
          </button>
          <button className="button" data-variant="ghost" type="button" onClick={editor.cancel}>
            {t('themeEditor.cancel')}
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
