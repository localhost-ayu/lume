export type Cents = number;

export type FormatMoneyOptions = {
  currency?: string;
  locale?: string;
};

const formatters = new Map<string, Intl.NumberFormat>();

function getFormatter(locale: string, currency: string): Intl.NumberFormat {
  const key = `${locale}:${currency}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, { style: 'currency', currency });
    formatters.set(key, formatter);
  }
  return formatter;
}

export function isCents(value: number): value is Cents {
  return Number.isSafeInteger(value);
}

export function formatMoney(
  amountCents: Cents,
  { currency = 'BRL', locale = 'pt-BR' }: FormatMoneyOptions = {},
): string {
  if (!isCents(amountCents)) {
    throw new RangeError(`Expected an integer amount in cents, got ${amountCents}`);
  }
  return getFormatter(locale, currency).format(amountCents / 100);
}
