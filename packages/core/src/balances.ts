import type { IsoDate } from './dates';
import type { Cents } from './money';

export type BalanceAnchor = { checkedOn: IsoDate; amountCents: Cents };

export type DayMoves = { on: IsoDate; cents: Cents; count: number };

export type Balance = { cents: Cents; anchored: boolean };

export type CheckGap = {
  computedCents: Cents;
  differenceCents: Cents;
  since: IsoDate | null;
  transactionCount: number;
};

function sortedChecks(checks: readonly BalanceAnchor[]): BalanceAnchor[] {
  return [...checks].sort((a, b) => a.checkedOn.localeCompare(b.checkedOn));
}

function movesBetween(moves: readonly DayMoves[], after: IsoDate | null, until: IsoDate) {
  let cents = 0;
  let count = 0;
  for (const move of moves) {
    if ((after === null || move.on > after) && move.on <= until) {
      cents += move.cents;
      count += move.count;
    }
  }
  return { cents, count };
}

function latestUntil(checks: readonly BalanceAnchor[], date: IsoDate): BalanceAnchor | null {
  return sortedChecks(checks).findLast((check) => check.checkedOn <= date) ?? null;
}

export function balanceAt(
  checks: readonly BalanceAnchor[],
  moves: readonly DayMoves[],
  date: IsoDate,
  openingCents: Cents = 0,
): Balance {
  const before = latestUntil(checks, date);
  if (before) {
    return {
      cents: before.amountCents + movesBetween(moves, before.checkedOn, date).cents,
      anchored: true,
    };
  }
  const after = sortedChecks(checks)[0];
  if (after) {
    return {
      cents: after.amountCents - movesBetween(moves, date, after.checkedOn).cents,
      anchored: true,
    };
  }
  return { cents: openingCents + movesBetween(moves, null, date).cents, anchored: false };
}

export function checkGap(
  checks: readonly BalanceAnchor[],
  moves: readonly DayMoves[],
  checkedOn: IsoDate,
  amountCents: Cents,
  openingCents: Cents = 0,
): CheckGap {
  const computedCents = balanceAt(checks, moves, checkedOn, openingCents).cents;
  const previous = latestUntil(checks, checkedOn);
  const since = previous?.checkedOn ?? null;
  return {
    computedCents,
    differenceCents: amountCents - computedCents,
    since,
    transactionCount: movesBetween(moves, since, checkedOn).count,
  };
}
