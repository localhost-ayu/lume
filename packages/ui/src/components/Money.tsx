import { formatMoney } from '@lume/core';
import { useAnimatedNumber } from '../hooks/useAnimatedNumber';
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
  const shown = useAnimatedNumber(cents, animate && !settings.theme.reduceMotion);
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
