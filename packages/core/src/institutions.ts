import { normalizeText } from './text';

export const institutions = [
  'Nubank',
  'Santander',
  'Itaú',
  'Bradesco',
  'Banco do Brasil',
  'Caixa',
  'Inter',
  'C6',
  'PicPay',
  'Mercado Pago',
] as const;

const bankCodes: Record<string, string> = {
  '1': 'Banco do Brasil',
  '33': 'Santander',
  '77': 'Inter',
  '104': 'Caixa',
  '237': 'Bradesco',
  '260': 'Nubank',
  '323': 'Mercado Pago',
  '336': 'C6',
  '341': 'Itaú',
  '380': 'PicPay',
};

export function institutionByBankCode(code: string): string | null {
  const digits = code.replace(/\D/g, '').replace(/^0+/, '');
  return bankCodes[digits] ?? null;
}

export function sameInstitution(a: string | null, b: string | null): boolean {
  return a !== null && b !== null && normalizeText(a) === normalizeText(b);
}

const nameAliases: readonly [string, string][] = [
  ['nu pagamentos', 'Nubank'],
  ['nubank', 'Nubank'],
  ['santander', 'Santander'],
  ['itau', 'Itaú'],
  ['bradesco', 'Bradesco'],
  ['banco do brasil', 'Banco do Brasil'],
  ['caixa economica', 'Caixa'],
  ['banco inter', 'Inter'],
  ['c6 bank', 'C6'],
  ['banco c6', 'C6'],
  ['picpay', 'PicPay'],
  ['mercado pago', 'Mercado Pago'],
  ['mercadopago', 'Mercado Pago'],
];

export function institutionByName(text: string): string | null {
  const normalized = normalizeText(text);
  return nameAliases.find(([alias]) => normalized.includes(alias))?.[1] ?? null;
}
