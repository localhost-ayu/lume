import { addDays, daysBetween, type IsoDate } from './dates';
import { installmentOf } from './installments';
import type { Cents } from './money';
import { median } from './recurrence';

export type AlertSample = {
  id: string;
  accountId: string;
  merchantKey: string;
  description: string;
  rawDescription: string;
  occurredOn: IsoDate;
  amountCents: Cents;
  recurrenceId: string | null;
};

export type AlertRecurrence = { id: string; accountId: string; merchantKey: string };

export type SpendingAlert = {
  id: string;
  kind: 'repeated' | 'pricier' | 'unusual';
  transactionId: string;
  description: string;
  occurredOn: IsoDate;
  amountCents: Cents;
  usualCents: Cents;
  count: number;
};

const recentDays = 60;
const refundDays = 7;
const repeatedFloor = 2000;
const pricierRatio = 1.03;
const pricierFloor = 100;
const unusualHistory = 5;
const unusualRatio = 3;
const unusualFloor = 5000;
const sentToSomeone = /^(?:pix|transferencia|boleto|pagamento)\b/;

function alertOf(
  kind: SpendingAlert['kind'],
  sample: AlertSample,
  usualCents: Cents,
  count: number,
): SpendingAlert {
  return {
    id: `${kind}:${sample.id}`,
    kind,
    transactionId: sample.id,
    description: sample.description,
    occurredOn: sample.occurredOn,
    amountCents: sample.amountCents,
    usualCents,
    count,
  };
}

function groupBy(samples: readonly AlertSample[], keyOf: (sample: AlertSample) => string) {
  const groups = new Map<string, AlertSample[]>();
  for (const sample of samples) {
    const key = keyOf(sample);
    groups.set(key, [...(groups.get(key) ?? []), sample]);
  }
  return [...groups.values()];
}

function repeatedCharges(samples: readonly AlertSample[], since: IsoDate): SpendingAlert[] {
  const charges = samples.filter(
    (sample) =>
      sample.occurredOn >= since &&
      sample.amountCents <= -repeatedFloor &&
      (installmentOf(sample.rawDescription, true)?.current ?? 1) === 1,
  );
  const sameCharge = (sample: AlertSample) =>
    [sample.accountId, sample.occurredOn, sample.merchantKey, sample.amountCents].join('|');
  return groupBy(charges, sameCharge).flatMap((group) => {
    const latest = group.at(-1);
    if (!latest || group.length < 2) {
      return [];
    }
    const refunded = samples.some((sample) => {
      const days = daysBetween(latest.occurredOn, sample.occurredOn);
      return (
        sample.accountId === latest.accountId &&
        sample.amountCents === -latest.amountCents &&
        days >= 0 &&
        days <= refundDays
      );
    });
    return refunded ? [] : [alertOf('repeated', latest, latest.amountCents, group.length)];
  });
}

function pricierRecurrences(
  samples: readonly AlertSample[],
  recurrences: readonly AlertRecurrence[],
  since: IsoDate,
): SpendingAlert[] {
  return recurrences.flatMap((recurrence) => {
    const own = samples.filter(
      (sample) =>
        sample.amountCents < 0 &&
        (sample.recurrenceId === recurrence.id ||
          (sample.recurrenceId === null &&
            sample.accountId === recurrence.accountId &&
            sample.merchantKey === recurrence.merchantKey)),
    );
    const latest = own.at(-1);
    const previous = own.slice(-4, -1).map((sample) => -sample.amountCents);
    if (!latest || previous.length < 3 || latest.occurredOn < since) {
      return [];
    }
    const highest = Math.max(...previous);
    const fixed = highest <= Math.min(...previous) * pricierRatio;
    const now = -latest.amountCents;
    const pricier = now > highest * pricierRatio && now - highest >= pricierFloor;
    return fixed && pricier && now <= highest * 2 ? [alertOf('pricier', latest, -highest, 1)] : [];
  });
}

function unusualPurchases(samples: readonly AlertSample[], since: IsoDate): SpendingAlert[] {
  const outgoing = samples.filter(
    (sample) => sample.amountCents < 0 && !sentToSomeone.test(sample.merchantKey),
  );
  return groupBy(outgoing, (sample) => sample.merchantKey).flatMap((visits) =>
    visits.flatMap((visit, index) => {
      if (index < unusualHistory || visit.occurredOn < since || visit.recurrenceId !== null) {
        return [];
      }
      const usual = median(visits.slice(0, index).map((sample) => -sample.amountCents));
      const now = -visit.amountCents;
      return now > unusualFloor && now > usual * unusualRatio
        ? [alertOf('unusual', visit, -usual, index)]
        : [];
    }),
  );
}

export function spendingAlerts(
  samples: readonly AlertSample[],
  recurrences: readonly AlertRecurrence[],
  today: IsoDate,
): SpendingAlert[] {
  const since = addDays(today, -recentDays);
  const known = samples
    .filter((sample) => sample.merchantKey !== '' && sample.occurredOn <= today)
    .sort((a, b) => a.occurredOn.localeCompare(b.occurredOn) || a.id.localeCompare(b.id));
  const alerts = [
    ...repeatedCharges(known, since),
    ...pricierRecurrences(known, recurrences, since),
    ...unusualPurchases(known, since),
  ];
  const seen = new Set<string>();
  return alerts.filter((alert) => {
    const first = !seen.has(alert.transactionId);
    seen.add(alert.transactionId);
    return first;
  });
}
