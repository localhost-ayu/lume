import { addDays, isInRange, type DateRange, type IsoDate } from './dates';
import type { Cents } from './money';
import { expectedEntries, type PlannedRecurrence } from './monthOutlook';
import { isBillPayment } from './transfers';

export type PlanMonth = { incomeCents: Cents | null; amounts: Record<string, Cents> };
export type PlanMonths = Record<IsoDate, PlanMonth>;

export function planFor(
  months: PlanMonths,
  start: IsoDate,
): PlanMonth & { inheritedFrom: IsoDate | null } {
  const from = Object.keys(months)
    .filter((month) => month <= start)
    .sort()
    .at(-1);
  const plan = from === undefined ? undefined : months[from];
  return {
    incomeCents: plan?.incomeCents ?? null,
    amounts: plan?.amounts ?? {},
    inheritedFrom: from === undefined || from === start ? null : from,
  };
}

export type PlanChange = { incomeCents?: Cents | null; amounts?: Record<string, Cents | null> };

function samePlan(a: PlanMonth, b: PlanMonth): boolean {
  const ids = Object.keys(a.amounts);
  return (
    a.incomeCents === b.incomeCents &&
    ids.length === Object.keys(b.amounts).length &&
    ids.every((id) => a.amounts[id] === b.amounts[id])
  );
}

function applyPlanChange(months: PlanMonths, start: IsoDate, change: PlanChange): PlanMonths {
  const current = planFor(months, start);
  const amounts = Object.entries({ ...current.amounts, ...change.amounts }).filter(
    (entry): entry is [string, Cents] => entry[1] !== null,
  );
  return {
    ...months,
    [start]: {
      incomeCents: change.incomeCents === undefined ? current.incomeCents : change.incomeCents,
      amounts: Object.fromEntries(amounts),
    },
  };
}

export function changePlan(
  months: PlanMonths,
  start: IsoDate,
  change: PlanChange,
): { months: PlanMonths; undo: (latest: PlanMonths) => PlanMonths } {
  const before = planFor(months, start);
  return {
    months: applyPlanChange(months, start, change),
    undo: (latest) => {
      const current = planFor(latest, start);
      const undone = applyPlanChange(latest, start, {
        ...(change.incomeCents !== undefined && change.incomeCents === current.incomeCents
          ? { incomeCents: before.incomeCents }
          : {}),
        amounts: Object.fromEntries(
          Object.entries(change.amounts ?? {})
            .filter(([id, cents]) => cents === (current.amounts[id] ?? null))
            .map(([id]) => [id, before.amounts[id] ?? null]),
        ),
      });
      const { [start]: own, ...others } = undone;
      return !(start in months) && own && samePlan(own, planFor(others, start)) ? others : undone;
    },
  };
}

export function guessedIncome(expectedCents: Cents, usualCents: Cents, isOver: boolean): Cents {
  return isOver ? expectedCents : Math.max(expectedCents, usualCents);
}

export type ComingEntry = {
  on: IsoDate;
  amountCents: Cents;
  categoryId: string | null;
  description: string;
};

export function comingRecurrences(
  recurrences: readonly (PlannedRecurrence & {
    description: string;
    categoryId: string | null;
  })[],
  range: DateRange,
  today: IsoDate,
): ComingEntry[] {
  if (range.end <= today) {
    return [];
  }
  const isCurrent = isInRange(today, range);
  const counted = recurrences.filter((recurrence) => !isBillPayment(recurrence.description));
  const late = counted.filter((recurrence) => isCurrent && recurrence.nextExpectedOn < today);
  return [
    ...late.map((source) => ({
      date: source.nextExpectedOn,
      amountCents: source.expectedAmountCents,
      source,
    })),
    ...expectedEntries(counted, addDays(isCurrent ? today : range.start, -1), range.end),
  ].map(({ date, amountCents, source }) => ({
    on: date,
    amountCents,
    categoryId: source.categoryId,
    description: source.description,
  }));
}

export type PlanRow = {
  categoryId: string;
  plannedCents: Cents | null;
  spentCents: Cents;
  comingCents: Cents;
  averageCents: Cents;
  leftCents: Cents;
};

export type MonthPlan = {
  rows: PlanRow[];
  plannedCents: Cents;
  outsideCents: Cents;
  freeCents: Cents;
};

type Totals = ReadonlyMap<string | null, Cents>;

export function buildPlan(input: {
  amounts: Readonly<Record<string, Cents>>;
  spent: Totals;
  coming: Totals;
  averages: Totals;
  incomeCents: Cents;
}): MonthPlan {
  const { amounts, spent, coming, averages } = input;
  const ids = new Set(
    [...Object.keys(amounts), ...spent.keys(), ...coming.keys(), ...averages.keys()].filter(
      (id) => id !== null,
    ),
  );
  const rows = [...ids]
    .map((categoryId) => {
      const plannedCents = amounts[categoryId] ?? null;
      const spentCents = spent.get(categoryId) ?? 0;
      const comingCents = coming.get(categoryId) ?? 0;
      return {
        categoryId,
        plannedCents,
        spentCents,
        comingCents,
        averageCents: averages.get(categoryId) ?? 0,
        leftCents: (plannedCents ?? 0) - spentCents - comingCents,
      };
    })
    .sort(
      (a, b) =>
        (b.plannedCents ?? -1) - (a.plannedCents ?? -1) ||
        b.spentCents + b.comingCents - a.spentCents - a.comingCents ||
        b.averageCents - a.averageCents,
    );
  const plannedCents = rows.reduce((sum, row) => sum + (row.plannedCents ?? 0), 0);
  const outsideCents = rows.reduce(
    (sum, row) => sum + Math.max(0, -row.leftCents),
    (spent.get(null) ?? 0) + (coming.get(null) ?? 0),
  );
  return {
    rows,
    plannedCents,
    outsideCents,
    freeCents: input.incomeCents - plannedCents - outsideCents,
  };
}

const suggestionStep = 1000;

export function suggestedAmount(
  row: Pick<PlanRow, 'averageCents' | 'spentCents' | 'comingCents'>,
): Cents {
  const needed = Math.max(row.averageCents, row.spentCents + row.comingCents);
  return Math.ceil(needed / suggestionStep) * suggestionStep;
}
