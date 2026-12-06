import { formatMoney, pillarHeights } from '@lume/core';
import { Icon, useSettings, type AccountView } from '@lume/ui';
import type { CSSProperties, KeyboardEvent } from 'react';

const baseline = 250;
const up = 200;
const down = 60;

type Props = {
  views: AccountView[];
  selectedId: string | null;
  onPick: (id: string) => void;
};

export function AccountPillars({ views, selectedId, onPick }: Props) {
  const { t, settings } = useSettings();
  const pillars = pillarHeights(
    views.map((view) => view.valueCents),
    up,
    down,
  );

  function move(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
      return;
    }
    const index = views.findIndex((view) => view.account.id === selectedId);
    const next = views[index + (event.key === 'ArrowRight' ? 1 : -1)];
    if (next) {
      event.preventDefault();
      onPick(next.account.id);
      event.currentTarget
        .querySelector<HTMLButtonElement>(`[data-account="${next.account.id}"]`)
        ?.focus();
    }
  }

  return (
    <div className="pillars">
      <div className="pillars-baseline" aria-hidden="true" />
      <span className="pillars-zero money" aria-hidden="true">
        0
      </span>
      <div className="pillars-row" onKeyDown={move}>
        {views.map((view, index) => {
          const pillar = pillars[index] ?? { height: 0, negative: false };
          const value = formatMoney(view.valueCents, { locale: settings.locale });
          const style = {
            '--pillar-color': view.color,
            '--pillar-top': `${pillar.negative ? baseline + 1 : baseline - pillar.height}px`,
            '--pillar-height': `${pillar.height}px`,
            '--pillar-label': `${pillar.negative ? baseline + pillar.height + 8 : baseline - pillar.height - 26}px`,
          } as CSSProperties;
          return (
            <button
              key={view.account.id}
              type="button"
              className="pillar-col"
              data-account={view.account.id}
              aria-pressed={view.account.id === selectedId}
              aria-label={
                view.account.includeInTotal
                  ? `${view.account.name}, ${value}`
                  : t('accounts.pillarOutside', { name: view.account.name, value })
              }
              onClick={() => onPick(view.account.id)}
              style={style}
            >
              <span className="pillar-value money" data-negative={pillar.negative || undefined}>
                {value}
              </span>
              <span
                className="pillar"
                data-negative={pillar.negative || undefined}
                data-outside={!view.account.includeInTotal || undefined}
              />
              <span className="pillar-name">
                <span className="pillar-icon">
                  <Icon name={view.account.icon ?? view.account.kind} />
                </span>
                <span className="pillar-text">{view.account.name}</span>
                {view.account.institution && (
                  <span className="pillar-text pillar-bank muted">{view.account.institution}</span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
