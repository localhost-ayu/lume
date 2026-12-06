import { formatMoney, moneyParts } from '@lume/core';
import type { ClipboardEvent } from 'react';
import { useAnimatedNumber } from '../hooks/useAnimatedNumber';
import { useReducedMotion } from '../hooks/data';
import { useSettings } from '../hooks/settings';
import { RollingNumber } from './RollingNumber';

type MoneyProps = {
  cents: number;
  className?: string;
  animate?: boolean;
  signed?: boolean;
  currency?: string;
};

export function Money({ cents, className, animate = false, signed = false, currency }: MoneyProps) {
  const { settings } = useSettings();
  const reduced = useReducedMotion();
  const shown = useAnimatedNumber(cents, animate && !reduced);
  const formatted = formatMoney(shown, {
    locale: settings.locale,
    ...(currency ? { currency } : {}),
  });
  const text = signed && shown > 0 ? `+${formatted}` : formatted;
  return (
    <span className={['money', className].filter(Boolean).join(' ')} data-sign={Math.sign(cents)}>
      {text}
    </span>
  );
}

export function HeroMoney({ cents, className }: { cents: number; className?: string }) {
  const { settings } = useSettings();
  const parts = moneyParts(cents, { locale: settings.locale });
  const label = formatMoney(cents, { locale: settings.locale });
  const copyValue = (event: ClipboardEvent<HTMLSpanElement>) => {
    const selection = window.getSelection();
    if (selection && event.currentTarget.contains(selection.focusNode)) {
      event.preventDefault();
      event.clipboardData.setData('text/plain', label);
    }
  };
  return (
    <span
      className={['hero-money', className].filter(Boolean).join(' ')}
      aria-label={label}
      data-sign={Math.sign(cents)}
      onCopy={copyValue}
    >
      <span className="hero-money-symbol" aria-hidden="true">
        {parts.sign}
        {parts.symbol}
      </span>
      <RollingNumber className="hero-money-whole" text={parts.whole} />
      <RollingNumber className="hero-money-fraction" text={parts.fraction} />
    </span>
  );
}
