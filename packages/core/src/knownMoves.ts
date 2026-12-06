import { normalizeText } from './text';

export type KnownMove = 'savings' | 'cardTopUp' | 'loan';

const patterns: readonly [KnownMove, RegExp][] = [
  ['savings', /^(aplicacao|resgate) (rdb|cdb)\b/],
  ['savings', /\b(caixinha|dinheiro guardado)\b/],
  ['savings', /^(aplicacao|resgate|transferencia)\b.*\bpoupanca\b/],
  ['cardTopUp', /\bvalor adicionado na conta por cartao de credito\b/],
  ['loan', /\b(deposito|credito|liberacao) de emprestimo\b/],
];

export function knownMove(description: string): KnownMove | null {
  const text = normalizeText(description);
  return patterns.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}

const cardToAccountPatterns = [/\blimite convertido em saldo\b/, /^pix no credito\b/];
const accountFromCardPatterns = [
  /^credito em conta$/,
  /\bvalor adicionado na conta por cartao de credito\b/,
];

export function isCardToAccount(description: string): boolean {
  const text = normalizeText(description);
  return cardToAccountPatterns.some((pattern) => pattern.test(text));
}

export function isAccountFromCard(description: string): boolean {
  const text = normalizeText(description);
  return accountFromCardPatterns.some((pattern) => pattern.test(text));
}

export function movesToAnotherAccount(move: KnownMove | null): move is 'savings' | 'cardTopUp' {
  return move === 'savings' || move === 'cardTopUp';
}
