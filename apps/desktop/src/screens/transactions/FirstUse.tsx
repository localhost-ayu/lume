import { useSettings } from '@lume/ui';
import { Plus, Upload } from 'lucide-react';

export function FirstUse({
  quickAddShortcut,
  onImport,
  onQuickAdd,
}: {
  quickAddShortcut: string;
  onImport: () => void;
  onQuickAdd: () => void;
}) {
  const { t } = useSettings();
  return (
    <section className="first-use" aria-labelledby="first-use-title">
      <svg
        className="first-use-art"
        aria-hidden="true"
        width="300"
        height="300"
        viewBox="0 0 300 300"
      >
        <defs>
          <radialGradient id="first-use-glow" cx="50%" cy="45%" r="50%">
            <stop offset="0" stopColor="currentColor" stopOpacity="0.9" />
            <stop offset="0.5" stopColor="currentColor" stopOpacity="0.55" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle className="first-use-orb" cx="150" cy="118" r="78" fill="url(#first-use-glow)" />
        <circle cx="150" cy="118" r="104" fill="none" stroke="currentColor" strokeOpacity="0.12" />
        {[
          [44, 214, 212, 0.3],
          [64, 242, 172, 0.2],
          [84, 270, 132, 0.12],
        ].map(([x, y, width, opacity]) => (
          <rect
            key={y}
            x={x}
            y={y}
            width={width}
            height="18"
            rx="9"
            fill="none"
            stroke="currentColor"
            strokeOpacity={opacity}
            strokeDasharray="4 6"
          />
        ))}
      </svg>
      <div className="first-use-text">
        <h2 id="first-use-title">{t('transactions.empty.title')}</h2>
        <p className="muted">{t('transactions.empty.body')}</p>
        <div className="first-use-actions">
          <button className="button" data-variant="primary" type="button" onClick={onImport}>
            <Upload size={16} aria-hidden="true" />
            {t('transactions.empty.import')}
          </button>
          <button className="button" type="button" onClick={onQuickAdd}>
            <Plus size={16} aria-hidden="true" />
            {t('transactions.empty.manual')}
            <span className="kbd-inline">{quickAddShortcut}</span>
          </button>
        </div>
        <button className="first-use-drop" type="button" onClick={onImport}>
          {t('transactions.empty.drop')}
        </button>
      </div>
    </section>
  );
}
