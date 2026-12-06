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
