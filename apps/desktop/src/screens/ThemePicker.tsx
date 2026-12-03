import { formatMoney } from '@lume/core';
import { themePresets, useSettings, type ThemePreset } from '@lume/ui';

const sampleCents = 374410;

export function ThemePicker({
  selectedId,
  glow,
  onSelect,
  presets = themePresets,
}: {
  selectedId: string;
  glow: boolean;
  onSelect: (preset: ThemePreset) => void;
  presets?: readonly ThemePreset[];
}) {
  const { t, settings } = useSettings();
  return (
    <div className="theme-grid">
      {presets.map((preset) => (
        <button
          key={preset.id}
          type="button"
          className="theme-card"
          aria-pressed={preset.id === selectedId}
          onClick={() => onSelect(preset)}
        >
          <span
            className="theme-sample"
            style={{
              background: glow
                ? `${preset.glow}, ${preset.colors.background}`
                : preset.colors.background,
              color: preset.colors.text,
              outline: `1px solid ${preset.colors.border}`,
            }}
          >
            <span style={{ color: preset.colors.textMuted, fontSize: 12 }}>
              {t('onboarding.preview.month')}
            </span>
            <span className="theme-sample-amount money">
              {formatMoney(sampleCents, { locale: settings.locale })}
            </span>
            <span style={{ color: preset.colors.textMuted, fontSize: 12 }}>
              {t('onboarding.preview.left')}
            </span>
            <span className="theme-sample-line" style={{ background: preset.colors.accent }} />
          </span>
          {preset.name}
        </button>
      ))}
    </div>
  );
}
