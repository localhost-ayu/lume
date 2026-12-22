import { daysBetween, type IsoDate } from './dates';
import { isAccountFromCard, isCardToAccount } from './knownMoves';
import { institutionByBankCode, institutionByName } from './institutions';
import { normalizeText } from './text';
import type { Cents } from './money';

export type TransferSample = {
  id: string;
  accountId: string;
  occurredOn: IsoDate;
  amountCents: Cents;
  description?: string;
  isOwnTransfer?: boolean;
  standInAccountId?: string;
};

export type TransferPair = {
  outgoingId: string;
  incomingId: string;
  amountCents: Cents;
  daysApart: number;
  feeCents: Cents;
};

export const transferWindowDays = 3;
export const cardPixWindowDays = 2;
export const cardPixMaxFee = 0.15;

export function cardPixFee(out: TransferSample, into: TransferSample): Cents | null {
  if (!isCardToAccount(out.description ?? '') || !isAccountFromCard(into.description ?? '')) {
    return null;
  }
  const fee = -out.amountCents - into.amountCents;
  const withinWindow = Math.abs(daysBetween(out.occurredOn, into.occurredOn)) <= cardPixWindowDays;
  return withinWindow && fee > 0 && fee <= Math.round(into.amountCents * cardPixMaxFee)
    ? fee
    : null;
}

// A line that already has a stand-in only trades it for the same amount in another account.
function keepsStandIn(out: TransferSample, into: TransferSample): boolean {
  if (!out.standInAccountId && !into.standInAccountId) {
    return false;
  }
  return (
    (!!out.standInAccountId && !!into.standInAccountId) ||
    out.standInAccountId === into.accountId ||
    into.standInAccountId === out.accountId ||
    out.amountCents !== -into.amountCents
  );
}

export function transferPairKey(pair: Pick<TransferPair, 'outgoingId' | 'incomingId'>): string {
  return `${pair.outgoingId}|${pair.incomingId}`;
}

export function findTransferPairs(
  samples: readonly TransferSample[],
  ignored: ReadonlySet<string> = new Set(),
): TransferPair[] {
  const outgoing = samples.filter((sample) => sample.amountCents < 0);
  const incoming = samples.filter((sample) => sample.amountCents > 0);
  const options: { pair: TransferPair; ownSides: number }[] = [];
  for (const out of outgoing) {
    for (const into of incoming) {
      if (into.accountId === out.accountId || keepsStandIn(out, into)) {
        continue;
      }
      const feeCents = into.amountCents === -out.amountCents ? 0 : cardPixFee(out, into);
      if (feeCents === null) {
        continue;
      }
      const daysApart = Math.abs(daysBetween(out.occurredOn, into.occurredOn));
      const pair = {
        outgoingId: out.id,
        incomingId: into.id,
        amountCents: into.amountCents,
        daysApart,
        feeCents,
      };
      if (daysApart <= transferWindowDays && !ignored.has(transferPairKey(pair))) {
        options.push({
          pair,
          ownSides: Number(!!out.isOwnTransfer) + Number(!!into.isOwnTransfer),
        });
      }
    }
  }
  options.sort(
    (a, b) =>
      a.pair.feeCents - b.pair.feeCents ||
      b.ownSides - a.ownSides ||
      a.pair.daysApart - b.pair.daysApart ||
      b.pair.amountCents - a.pair.amountCents,
  );
  const used = new Set<string>();
  const pairs: TransferPair[] = [];
  for (const { pair } of options) {
    if (!used.has(pair.outgoingId) && !used.has(pair.incomingId)) {
      used.add(pair.outgoingId);
      used.add(pair.incomingId);
      pairs.push(pair);
    }
  }
  return pairs;
}

const billPaymentPatterns = [
  /\b(pagamento|pagto|pgto|pag) (de |da |do )?(fatura|fat|cartao)\b/,
  /\bpagamento recebido\b/,
];

export function isBillPayment(description: string): boolean {
  const text = normalizeText(description);
  return billPaymentPatterns.some((pattern) => pattern.test(text));
}

export type OwnTransferDirection = 'out' | 'in';

const ownTransferPrefixes: readonly [RegExp, OwnTransferDirection][] = [
  [/^transferencia enviada pelo pix\s*-?\s*/, 'out'],
  [/^transferencia recebida pelo pix(?: via open banking)?\s*-?\s*/, 'in'],
  [/^transferencia enviada\s*-?\s*/, 'out'],
  [/^transferencia recebida\s*-?\s*/, 'in'],
  [/^pix enviado open finance\s*-?\s*/, 'out'],
  [/^pix enviado\s*-?\s*/, 'out'],
  [/^pix recebido\s*-?\s*/, 'in'],
  [/^pix para\s+/, 'out'],
  [/^pix de\s+/, 'in'],
  [/^ted enviada\s*-?\s*/, 'out'],
  [/^ted recebida\s*-?\s*/, 'in'],
];

const truncatedNameMinLength = 18;

function nameWords(text: string): string {
  return text
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function counterpartName(rest: string): string {
  return nameWords(rest.split(/\s+-\s+|[•*]|\d/)[0] ?? '');
}

function sameOwner(name: string, own: string): boolean {
  if (!name || !own) {
    return false;
  }
  if (name === own) {
    return true;
  }
  if (name.startsWith(`${own} `)) {
    return true;
  }
  return name.length >= truncatedNameMinLength && own.startsWith(name);
}

export function counterpartBank(description: string): string | null {
  const code = /\((\d{3,4})\)/.exec(description)?.[1];
  return (code ? institutionByBankCode(code) : null) ?? institutionByName(description);
}

export function ownTransferDirection(
  description: string,
  ownNames: readonly string[],
): OwnTransferDirection | null {
  const text = normalizeText(description);
  const match = ownTransferPrefixes.find(([pattern]) => pattern.test(text));
  if (!match) {
    return null;
  }
  const [pattern, direction] = match;
  const name = counterpartName(text.replace(pattern, ''));
  const owns = ownNames.map((own) => nameWords(normalizeText(own))).filter(Boolean);
  return owns.some((own) => sameOwner(name, own)) ? direction : null;
}
