import { formatMoney, moneyParts } from '@lume/core';
import { useAnimatedNumber } from '../hooks/useAnimatedNumber';
import { useReducedMotion } from '../hooks/data';
import { useSettings } from '../hooks/settings';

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
  const reduced = useReducedMotion();
  const shown = useAnimatedNumber(cents, !reduced);
  const parts = moneyParts(shown, { locale: settings.locale });
  return (
    <span
      className={['hero-money', className].filter(Boolean).join(' ')}
      aria-label={formatMoney(cents, { locale: settings.locale })}
      data-sign={Math.sign(cents)}
    >
      <span className="hero-money-symbol" aria-hidden="true">
        {parts.sign}
        {parts.symbol}
      </span>
      <span className="hero-money-whole" aria-hidden="true">
        {parts.whole}
      </span>
      <span className="hero-money-fraction" aria-hidden="true">
        {parts.fraction}
      </span>
    </span>
  );
}
