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

const moneyPattern =
  /^(?:R\$\s?)?(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$|^(?:R\$\s?)?(\d+)\.(\d{1,2})$/;

export function parseMoney(text: string): Cents | null {
  const match = moneyPattern.exec(text.trim());
  if (!match) {
    return null;
  }
  const [, commaInteger, commaDecimals, dotInteger, dotDecimals] = match;
  const integerPart = (commaInteger ?? dotInteger ?? '').replaceAll('.', '');
  const decimalPart = (commaDecimals ?? dotDecimals ?? '').padEnd(2, '0');
  const cents = Number(integerPart) * 100 + Number(decimalPart);
  return isCents(cents) ? cents : null;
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

export type MoneyParts = {
  sign: '' | '-';
  symbol: string;
  whole: string;
  fraction: string;
};

export function moneyParts(
  amountCents: Cents,
  { currency = 'BRL', locale = 'pt-BR' }: FormatMoneyOptions = {},
): MoneyParts {
  const parts = getFormatter(locale, currency).formatToParts(Math.abs(amountCents) / 100);
  const pick = (types: readonly string[]) =>
    parts
      .filter((part) => types.includes(part.type))
      .map((part) => part.value)
      .join('');
  return {
    sign: amountCents < 0 ? '-' : '',
    symbol: pick(['currency']),
    whole: pick(['integer', 'group']),
    fraction: pick(['decimal', 'fraction']),
  };
}

export function formatCompactMoney(amountCents: Cents, locale = 'pt-BR'): string {
  const reais = Math.round(Math.abs(amountCents) / 100);
  const text = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(reais);
  return `${amountCents < 0 ? '−' : '+'}${text}`;
}
