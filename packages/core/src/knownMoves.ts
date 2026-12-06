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

export function movesToAnotherAccount(move: KnownMove | null): move is 'savings' | 'cardTopUp' {
  return move === 'savings' || move === 'cardTopUp';
}
