import { formatMoney } from '@lume/core';
import type { ImportRow } from '@lume/db';
import {
  onboardingAccountKinds,
  onboardingStartDays,
  onboardingSteps,
  resolvePreset,
  selectPreset,
  themePresets,
  useCategoryLookup,
  useOnboarding,
  useSettings,
  useSystemDark,
  type ThemePreset,
} from '@lume/ui';
import { Download } from 'lucide-react';
import { useRef, useState, type DragEvent } from 'react';
import { formatDate } from '../../format';

const sparkWidth = 400;
const sparkHeight = 110;
const placeholderPath = 'M0 100 L40 102 L60 20 L120 32 L160 58 L220 66 L260 60 L300 74 L340 80';
const categoryBarLimit = 4;

function themeSwatch(preset: ThemePreset): string {
  const { accent, background } = preset.colors;
  return `radial-gradient(circle at 75% 25%, ${accent}, ${preset.accent2 ?? accent} 40%, transparent 62%), ${background}`;
}

function balancePath(rows: readonly ImportRow[]): string {
  const sorted = [...rows].sort((a, b) => a.occurredOn.localeCompare(b.occurredOn));
  let running = 0;
  const points = [0, ...sorted.map((row) => (running += row.amountCents))];
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  return points
    .map((value, index) => {
      const x = (index / Math.max(points.length - 1, 1)) * sparkWidth;
      const y = 100 - ((value - min) / span) * 90;
      return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');
}

export function OnboardingDesktop({
  onFinish,
}: {
  onFinish: (reviewBatchId: string | null) => void;
}) {
  const { t, settings, update } = useSettings();
  const systemDark = useSystemDark();
  const onboarding = useOnboarding();
  const { byId } = useCategoryLookup();
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const theme = settings.theme;
  const locale = settings.locale;
  const activePreset = resolvePreset(theme, systemDark);
  const { step, index, statement } = onboarding;
  const done = statement.state === 'done' ? statement : null;
  const kindName = t(`account.kind.${onboarding.accountKind}`);
  const accountName = onboarding.accountName.trim() || kindName;
  const accountLine = accountName === kindName ? kindName : `${accountName} · ${kindName}`;

  const rows = done ? done.rows.filter((row) => row.status === 'new') : [];
  const categoryTotals = new Map<string, number>();
  for (const row of rows) {
    const categoryId = row.categoryId ?? row.suggestion?.categoryId;
    if (row.amountCents < 0 && categoryId) {
      categoryTotals.set(categoryId, (categoryTotals.get(categoryId) ?? 0) - row.amountCents);
    }
  }
  const categoryBar = [...categoryTotals.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, categoryBarLimit)
    .map(([id, cents]) => ({ id, cents, color: byId.get(id)?.color ?? 'var(--color-accent)' }));

  const amount = formatMoney(done ? done.netCents : 0, { locale });
  const separator = locale === 'en' ? '.' : ',';
  const cut = amount.lastIndexOf(separator);
  const [whole, cents] = cut > 0 ? [amount.slice(0, cut), amount.slice(cut)] : [amount, ''];

  async function finish(review: boolean) {
    onFinish(review && done ? done.batchId : null);
    await onboarding.finish();
  }

  function pickFile(file: File | undefined) {
    if (file) {
      void file
        .arrayBuffer()
        .then((buffer) => onboarding.importStatement(file.name, new Uint8Array(buffer)));
    }
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    pickFile(event.dataTransfer.files[0]);
  }

  return (
    <main className="onboarding">
      <div className="onboarding-orb" aria-hidden="true" />
      <div className="onboarding-frame">
        <header className="onboarding-header">
          <span className="onboarding-brand">lume</span>
          <ol className="onboarding-steps" aria-label={t('onboarding.stepsLabel')}>
            {onboardingSteps.map((name, position) => (
              <li
                key={name}
                data-reached={position <= index || undefined}
                aria-current={position === index ? 'step' : undefined}
              >
                <span aria-hidden="true" />
                {t(`onboarding.stepName.${name}`)}
              </li>
            ))}
          </ol>
          <span className="onboarding-time muted">{t('onboarding.time')}</span>
        </header>

        <div className="onboarding-body">
          <form
            className="onboarding-step"
            key={step}
            onSubmit={(event) => {
              event.preventDefault();
              if (onboarding.canNext) {
                void onboarding.next();
              }
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && index > 0) {
                onboarding.back();
              }
            }}
          >
            <h1 className="onboarding-title">{t(`onboarding.${step}.title`)}</h1>
            <p className="onboarding-lead">
              {step === 'review' && done
                ? t('onboarding.review.bodyImported', {
                    categorized: done.categorized,
                    needYou: done.needYou,
                  })
                : t(`onboarding.${step}.body`)}
            </p>

            {step === 'theme' && (
              <div className="onboarding-themes">
                {themePresets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="onboarding-theme"
                    aria-pressed={preset.id === activePreset.id}
                    onClick={() => void update('theme', selectPreset(theme, preset))}
                  >
                    <span
                      className="onboarding-swatch"
                      aria-hidden="true"
                      style={{ background: themeSwatch(preset) }}
                    />
                    <span className="onboarding-theme-name">{preset.name}</span>
                    <span className="muted">{t(`onboarding.scheme.${preset.scheme}`)}</span>
                  </button>
                ))}
              </div>
            )}

            {step === 'account' && (
              <div className="onboarding-account">
                <label className="onboarding-field">
                  <span className="muted">{t('onboarding.account.name')}</span>
                  <input
                    className="onboarding-input"
                    autoFocus
                    value={onboarding.accountName}
                    onChange={(event) => onboarding.setAccountName(event.target.value)}
                  />
                </label>
                <div role="group" aria-labelledby="onboarding-kind">
                  <p className="muted" id="onboarding-kind">
                    {t('onboarding.account.kind')}
                  </p>
                  <div className="onboarding-chips">
                    {onboardingAccountKinds.map((kind) => (
                      <button
                        key={kind}
                        type="button"
                        className="onboarding-chip"
                        aria-pressed={kind === onboarding.accountKind}
                        onClick={() => onboarding.setAccountKind(kind)}
                      >
                        {t(`account.kind.${kind}`)}
                      </button>
                    ))}
                  </div>
                </div>
                <div role="group" aria-labelledby="onboarding-start">
                  <p className="muted" id="onboarding-start">
                    {t('onboarding.account.startDay')}
                  </p>
                  <div className="onboarding-chips">
                    {onboardingStartDays.map((day) => (
                      <button
                        key={day}
                        type="button"
                        className="onboarding-chip"
                        data-shape="day"
                        aria-pressed={day === onboarding.startDay}
                        onClick={() => onboarding.setStartDay(day)}
                      >
                        {day}
                      </button>
                    ))}
                    <span className="muted onboarding-hint">
                      {t('onboarding.account.startHint')}
                    </span>
                  </div>
                </div>
                {onboarding.failed && <p className="error-text">{t('app.loadError')}</p>}
              </div>
            )}

            {step === 'statement' && (
              <div className="onboarding-statement">
                {(statement.state === 'idle' || statement.state === 'failed') && (
                  <button
                    type="button"
                    className="onboarding-drop"
                    data-dragging={dragging || undefined}
                    onClick={() => fileRef.current?.click()}
                    onDragOver={(event) => {
                      event.preventDefault();
                      setDragging(true);
                    }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={onDrop}
                  >
                    <Download size={34} strokeWidth={1.7} aria-hidden="true" />
                    <span className="onboarding-drop-title">{t('onboarding.statement.drop')}</span>
                    <span className="muted">{t('onboarding.statement.formats')}</span>
                  </button>
                )}
                {statement.state === 'failed' && (
                  <p className="error-text" role="alert">
                    {t(`onboarding.statement.failed.${statement.reason}`)}
                  </p>
                )}
                {statement.state === 'reading' && (
                  <div className="onboarding-reading" role="status">
                    <span className="onboarding-drop-title">
                      {t('onboarding.statement.reading', { file: statement.fileName })}
                    </span>
                    <span className="onboarding-bar" aria-hidden="true">
                      <span />
                    </span>
                    <span className="muted">{t('onboarding.statement.readingHint')}</span>
                  </div>
                )}
                {done && (
                  <div className="onboarding-result" role="status">
                    <span className="muted">
                      {done.parserLabel} · {formatDate(done.from, locale)} –{' '}
                      {formatDate(done.to, locale)}
                    </span>
                    <div className="onboarding-counts">
                      <span>
                        <b>{done.categorized}</b>
                        {t('onboarding.statement.categorized')}
                      </span>
                      <span>
                        <b>{done.needYou}</b>
                        {t('onboarding.statement.needYou')}
                      </span>
                      <span>
                        <b>{done.duplicates}</b>
                        {t('onboarding.statement.duplicates')}
                      </span>
                    </div>
                  </div>
                )}
                <input
                  ref={fileRef}
                  className="visually-hidden"
                  type="file"
                  accept=".csv,.ofx,.txt"
                  tabIndex={-1}
                  aria-hidden="true"
                  onChange={(event) => {
                    pickFile(event.target.files?.[0]);
                    event.target.value = '';
                  }}
                />
                {!done && (
                  <p className="onboarding-skip muted">
                    {t('onboarding.statement.noFile')}{' '}
                    <button
                      type="button"
                      className="link-button"
                      onClick={onboarding.skipStatement}
                    >
                      {t('onboarding.statement.skip')}
                    </button>
                  </p>
                )}
              </div>
            )}

            {step === 'review' && (
              <div className="onboarding-finish">
                {done && done.rows.length > 0 ? (
                  <>
                    <button
                      type="button"
                      className="onboarding-primary"
                      autoFocus
                      onClick={() => void finish(true)}
                    >
                      {t('onboarding.review.start')}
                    </button>
                    <button
                      type="button"
                      className="onboarding-secondary"
                      onClick={() => void finish(false)}
                    >
                      {t('onboarding.review.month')}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="onboarding-primary"
                    autoFocus
                    onClick={() => void finish(false)}
                  >
                    {t('onboarding.review.open')}
                  </button>
                )}
              </div>
            )}

            <div className="onboarding-nav">
              {index > 0 && (
                <button type="button" className="onboarding-secondary" onClick={onboarding.back}>
                  {t('onboarding.back')}
                </button>
              )}
              {step !== 'review' && (step !== 'statement' || done) && (
                <button
                  type="submit"
                  className="onboarding-next"
                  disabled={!onboarding.canNext}
                  autoFocus={step !== 'account'}
                >
                  {t(`onboarding.next.${step}`)}
                  <span className="kbd">Enter</span>
                </button>
              )}
            </div>
          </form>

          <aside className="onboarding-preview" aria-label={t('onboarding.previewLabel')}>
            <div className="onboarding-preview-head muted">
              <span>{done?.isCard ? t('account.kind.credit_card') : accountLine}</span>
              <span>{t('onboarding.previewTag')}</span>
            </div>
            <p className="onboarding-preview-label muted">
              {t(done ? 'onboarding.preview.statement' : 'onboarding.preview.empty')}
            </p>
            <p className="onboarding-preview-amount">
              {whole}
              <span>{cents}</span>
            </p>
            <svg
              className="onboarding-spark"
              viewBox={`0 0 ${sparkWidth} ${sparkHeight}`}
              aria-hidden="true"
              data-empty={!done || undefined}
            >
              <path d={done && rows.length > 0 ? balancePath(rows) : placeholderPath} />
            </svg>
            <div
              className="onboarding-categories"
              data-empty={categoryBar.length === 0 || undefined}
            >
              {categoryBar.length > 0
                ? categoryBar.map((item) => (
                    <span key={item.id} style={{ flex: item.cents, background: item.color }} />
                  ))
                : [34, 24, 12, 10].map((flex, position) => (
                    <span key={position} style={{ flex }} />
                  ))}
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}
