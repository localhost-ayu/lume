import { addDays, type DateRange, type IsoDate } from './dates';
import type { Cents } from './money';

export const balanceTolerance = 2;

export type BalanceCheckInput = {
  bankCents: Cents;
  lumeCents: Cents;
  openingCents: Cents;
  isCard: boolean;
  periods: readonly DateRange[];
  statementOpeningCents: Cents | null;
  earlierBillPaymentCents: Cents | null;
};

export type GapCause =
  | { kind: 'missing-period'; range: DateRange }
  | { kind: 'opening-balance'; suggestedOpeningCents: Cents; fromStatement: boolean }
  | { kind: 'earlier-bill'; suggestedOpeningCents: Cents; paymentCents: Cents };

export type BalanceCheck = { differenceCents: Cents; matches: boolean; causes: GapCause[] };

function close(a: Cents, b: Cents): boolean {
  return Math.abs(a - b) <= balanceTolerance;
}

export function periodGaps(periods: readonly DateRange[]): DateRange[] {
  const sorted = [...periods].sort((a, b) => a.start.localeCompare(b.start));
  const gaps: DateRange[] = [];
  let coveredUntil: IsoDate | null = null;
  for (const period of sorted) {
    if (coveredUntil !== null && period.start > coveredUntil) {
      gaps.push({ start: coveredUntil, end: period.start });
    }
    if (coveredUntil === null || period.end > coveredUntil) {
      coveredUntil = period.end;
    }
  }
  return gaps;
}

export type StatementCoverage = { start: IsoDate; end: IsoDate; gaps: DateRange[] };

export function statementCoverage(
  periods: readonly DateRange[],
  minGapDays = 7,
): StatementCoverage | null {
  if (periods.length === 0) {
    return null;
  }
  const start = periods.map((period) => period.start).sort()[0] ?? '';
  const end =
    periods
      .map((period) => period.end)
      .sort()
      .at(-1) ?? '';
  const gaps = periodGaps(periods).filter((gap) => addDays(gap.start, minGapDays) <= gap.end);
  return { start, end, gaps };
}

export function checkBalance(input: BalanceCheckInput): BalanceCheck {
  const differenceCents = input.bankCents - input.lumeCents;
  if (close(input.bankCents, input.lumeCents)) {
    return { differenceCents, matches: true, causes: [] };
  }
  const gaps = periodGaps(input.periods);
  const causes: GapCause[] = gaps.map((range) => ({ kind: 'missing-period', range }));
  if (gaps.length > 0) {
    return { differenceCents, matches: false, causes };
  }
  const payment = input.earlierBillPaymentCents;
  if (input.isCard && payment !== null && close(differenceCents, -payment)) {
    causes.push({
      kind: 'earlier-bill',
      suggestedOpeningCents: input.openingCents - payment,
      paymentCents: payment,
    });
    return { differenceCents, matches: false, causes };
  }
  const fromStatement =
    input.statementOpeningCents !== null &&
    close(input.statementOpeningCents, input.openingCents + differenceCents);
  causes.push({
    kind: 'opening-balance',
    suggestedOpeningCents: fromStatement
      ? (input.statementOpeningCents ?? 0)
      : input.openingCents + differenceCents,
    fromStatement,
  });
  return { differenceCents, matches: false, causes };
}

export function statementPeriod(dates: readonly IsoDate[]): DateRange | null {
  const sorted = [...dates].sort();
  const first = sorted[0];
  const last = sorted.at(-1);
  return first && last ? { start: first, end: addDays(last, 1) } : null;
}
