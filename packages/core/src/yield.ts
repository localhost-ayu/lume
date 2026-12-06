import type { BalanceAnchor, DayMoves } from './balances';
import { addDays, type IsoDate } from './dates';
import { isBankingDay } from './holidays';
import type { Cents } from './money';

export type CdiRate = { annualPercent: number; asOf: IsoDate };

export const embeddedCdi: CdiRate = { annualPercent: 13.65, asOf: '2026-12-03' };

export type YieldProductId =
  | 'nubank-account'
  | 'nubank-box'
  | 'nubank-turbo'
  | 'nubank-turbo-plus'
  | 'nubank-guaranteed-limit';

export type YieldProduct = { id: YieldProductId; cdiPercent: number };

export const yieldProducts: readonly YieldProduct[] = [
  { id: 'nubank-account', cdiPercent: 100 },
  { id: 'nubank-box', cdiPercent: 100 },
  { id: 'nubank-turbo', cdiPercent: 115 },
  { id: 'nubank-turbo-plus', cdiPercent: 120 },
  { id: 'nubank-guaranteed-limit', cdiPercent: 100 },
];

export function findYieldProduct(id: string | null): YieldProduct | null {
  return yieldProducts.find((product) => product.id === id) ?? null;
}

export function isValidCdiPercent(value: number): boolean {
  return Number.isFinite(value) && value > 0 && value <= 100;
}

export function dailyCdiRate(annualPercent: number): number {
  return (1 + annualPercent / 100) ** (1 / 252) - 1;
}

export function estimateYield(
  anchor: BalanceAnchor,
  moves: readonly DayMoves[],
  until: IsoDate,
  accountCdiPercent: number,
  annualCdiPercent: number,
): Cents {
  const daily = dailyCdiRate(annualCdiPercent) * (accountCdiPercent / 100);
  const movesByDay = new Map<IsoDate, Cents>();
  for (const move of moves) {
    movesByDay.set(move.on, (movesByDay.get(move.on) ?? 0) + move.cents);
  }
  let balance = anchor.amountCents;
  let earned = 0;
  for (let day = addDays(anchor.checkedOn, 1); day <= until; day = addDays(day, 1)) {
    if (balance > 0 && isBankingDay(day)) {
      const interest = balance * daily;
      earned += interest;
      balance += interest;
    }
    balance += movesByDay.get(day) ?? 0;
  }
  return Math.round(earned);
}
