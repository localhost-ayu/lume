import { openStatementRange, statementDueDate } from './cards';
import { addMonths, type IsoDate } from './dates';
import type { Cents } from './money';

export type Installment = { current: number; total: number };

const labelled = /\b(?:parcela|parc)\.?\s*(\d{1,2})\s*\/\s*(\d{1,2})\b/i;
const trailing = /(?:^|\s)(\d{1,2})\/(\d{1,2})\s*$/;

export function installmentOf(description: string, isCard: boolean): Installment | null {
  const match = labelled.exec(description) ?? (isCard ? trailing.exec(description) : null);
  const current = Number(match?.[1]);
  const total = Number(match?.[2]);
  return current >= 1 && total >= 2 && current <= total ? { current, total } : null;
}

export type CardLine = {
  id: string;
  accountId: string;
  merchantKey: string;
  description: string;
  rawDescription: string;
  occurredOn: IsoDate;
  amountCents: Cents;
  categoryId?: string | null;
};

export type InstallmentPurchase = {
  id: string;
  accountId: string;
  description: string;
  installmentCents: Cents;
  current: number;
  total: number;
  upcoming: IsoDate[];
  categoryId?: string | null;
};

type Tracked = Installment & { line: CardLine };

const missedBills = 2;

function sameInstallment(a: Cents, b: Cents): boolean {
  return Math.abs(a - b) <= Math.max(100, Math.abs(a) * 0.02);
}

function trackPurchases(lines: readonly CardLine[]): Tracked[] {
  const numbered = lines
    .flatMap((line) => {
      const installment = line.amountCents < 0 ? installmentOf(line.rawDescription, true) : null;
      return installment ? [{ ...installment, line }] : [];
    })
    .sort((a, b) => a.line.occurredOn.localeCompare(b.line.occurredOn) || a.current - b.current);
  const purchases: Tracked[] = [];
  for (const next of numbered) {
    const earlier = purchases
      .filter(
        (purchase) =>
          purchase.line.accountId === next.line.accountId &&
          purchase.line.merchantKey === next.line.merchantKey &&
          purchase.total === next.total &&
          purchase.current < next.current &&
          sameInstallment(purchase.line.amountCents, next.line.amountCents),
      )
      .sort((a, b) => b.current - a.current)[0];
    if (earlier) {
      Object.assign(earlier, next);
    } else {
      purchases.push({ ...next });
    }
  }
  return purchases;
}

export function openInstallments(
  lines: readonly CardLine[],
  latestByAccount: ReadonlyMap<string, IsoDate>,
  today: IsoDate,
): InstallmentPurchase[] {
  return trackPurchases(lines).flatMap(({ current, total, line }) => {
    const left = total - current;
    const installmentCents = Math.abs(line.amountCents);
    const refunded = lines.some(
      (other) =>
        other.accountId === line.accountId &&
        other.occurredOn >= line.occurredOn &&
        other.amountCents >= installmentCents * left &&
        line.merchantKey !== '' &&
        ` ${other.merchantKey} `.includes(` ${line.merchantKey} `),
    );
    const latest = latestByAccount.get(line.accountId) ?? line.occurredOn;
    const upcoming = Array.from({ length: left }, (_, index) =>
      addMonths(line.occurredOn, index + 1),
    ).filter((date) => date > today);
    if (upcoming.length === 0 || refunded || addMonths(line.occurredOn, missedBills) < latest) {
      return [];
    }
    return [
      {
        id: line.id,
        accountId: line.accountId,
        description: line.description,
        installmentCents,
        current,
        total,
        upcoming,
        ...(line.categoryId ? { categoryId: line.categoryId } : {}),
      },
    ];
  });
}

export type InstallmentBill = { on: IsoDate; totalCents: Cents };

export function installmentBills(
  purchases: readonly InstallmentPurchase[],
  closingDay: number | null,
  dueDay: number | null,
): InstallmentBill[] {
  const totals = new Map<IsoDate, Cents>();
  for (const purchase of purchases) {
    for (const date of purchase.upcoming) {
      const range = openStatementRange(date, closingDay ?? 1);
      const on =
        closingDay === null
          ? range.start
          : dueDay === null
            ? range.end
            : statementDueDate(range, dueDay);
      totals.set(on, (totals.get(on) ?? 0) + purchase.installmentCents);
    }
  }
  return [...totals]
    .map(([on, totalCents]) => ({ on, totalCents }))
    .sort((a, b) => a.on.localeCompare(b.on));
}
