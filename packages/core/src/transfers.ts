import { daysBetween, type IsoDate } from './dates';
import type { Cents } from './money';

export type TransferSample = {
  id: string;
  accountId: string;
  occurredOn: IsoDate;
  amountCents: Cents;
};

export type TransferPair = {
  outgoingId: string;
  incomingId: string;
  amountCents: Cents;
  daysApart: number;
};

export const transferWindowDays = 3;

export function transferPairKey(pair: Pick<TransferPair, 'outgoingId' | 'incomingId'>): string {
  return `${pair.outgoingId}|${pair.incomingId}`;
}

export function findTransferPairs(
  samples: readonly TransferSample[],
  ignored: ReadonlySet<string> = new Set(),
): TransferPair[] {
  const outgoing = samples.filter((sample) => sample.amountCents < 0);
  const incoming = samples.filter((sample) => sample.amountCents > 0);
  const options: TransferPair[] = [];
  for (const out of outgoing) {
    for (const into of incoming) {
      if (into.accountId === out.accountId || into.amountCents !== -out.amountCents) {
        continue;
      }
      const daysApart = Math.abs(daysBetween(out.occurredOn, into.occurredOn));
      const pair = {
        outgoingId: out.id,
        incomingId: into.id,
        amountCents: into.amountCents,
        daysApart,
      };
      if (daysApart <= transferWindowDays && !ignored.has(transferPairKey(pair))) {
        options.push(pair);
      }
    }
  }
  options.sort((a, b) => a.daysApart - b.daysApart || b.amountCents - a.amountCents);
  const used = new Set<string>();
  const pairs: TransferPair[] = [];
  for (const option of options) {
    if (!used.has(option.outgoingId) && !used.has(option.incomingId)) {
      used.add(option.outgoingId);
      used.add(option.incomingId);
      pairs.push(option);
    }
  }
  return pairs;
}
