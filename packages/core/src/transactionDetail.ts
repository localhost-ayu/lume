import type { Cents } from './money';

export const placeHistoryLimit = 10;
const normalBand = 0.08;

export type PlaceComparison = {
  count: number;
  averageCents: Cents;
  trend: 'within' | 'above' | 'below';
  percent: number;
};

export function comparePlace(previous: readonly Cents[], current: Cents): PlaceComparison | null {
  const amounts = previous.map(Math.abs);
  if (amounts.length === 0) {
    return null;
  }
  const averageCents = Math.round(amounts.reduce((sum, value) => sum + value, 0) / amounts.length);
  const difference = averageCents === 0 ? 0 : (Math.abs(current) - averageCents) / averageCents;
  const trend = Math.abs(difference) < normalBand ? 'within' : difference > 0 ? 'above' : 'below';
  return {
    count: amounts.length + 1,
    averageCents,
    trend,
    percent: Math.round(Math.abs(difference) * 100),
  };
}

export type ChangeRecord = {
  entity: string;
  entityId: string;
  op: 'insert' | 'update' | 'delete';
  payload: Record<string, unknown>;
  changedAt: string;
  deviceId: string;
};

export type HistoryField =
  'description' | 'category' | 'amount' | 'date' | 'account' | 'notes' | 'excluded';

export type HistoryEvent =
  | { kind: 'created'; at: string; deviceId: string; source: string | null }
  | {
      kind: 'changed';
      at: string;
      deviceId: string;
      field: HistoryField;
      from: string | number | null;
      to: string | number | null;
    }
  | { kind: 'deleted' | 'restored'; at: string; deviceId: string }
  | { kind: 'tagAdded' | 'tagRemoved'; at: string; deviceId: string; tagId: string };

const trackedColumns: [string, HistoryField][] = [
  ['description', 'description'],
  ['category_id', 'category'],
  ['amount_cents', 'amount'],
  ['occurred_on', 'date'],
  ['account_id', 'account'],
  ['notes', 'notes'],
  ['excluded', 'excluded'],
];

type Scalar = string | number | null;

function scalar(value: unknown): Scalar {
  return typeof value === 'string' || typeof value === 'number' ? value : null;
}

function transactionEvents(record: ChangeRecord, state: Map<string, Scalar>): HistoryEvent[] {
  const { changedAt: at, deviceId, payload } = record;
  const events: HistoryEvent[] = [];
  if (record.op === 'insert') {
    for (const [column] of trackedColumns) {
      state.set(column, scalar(payload[column]));
    }
    return [{ kind: 'created', at, deviceId, source: scalar(payload.source) as string | null }];
  }
  for (const [column, field] of trackedColumns) {
    if (!(column in payload)) {
      continue;
    }
    const to = scalar(payload[column]);
    const from = state.get(column) ?? null;
    state.set(column, to);
    if ((from ?? '') !== (to ?? '')) {
      events.push({ kind: 'changed', at, deviceId, field, from, to });
    }
  }
  if ('deleted_at' in payload) {
    events.push({ kind: payload.deleted_at ? 'deleted' : 'restored', at, deviceId });
  }
  return events;
}

function tagEvent(record: ChangeRecord, tagByLink: Map<string, string>): HistoryEvent | null {
  const { changedAt: at, deviceId, payload } = record;
  if (record.op === 'insert') {
    const tagId = scalar(payload.tag_id);
    if (typeof tagId !== 'string') {
      return null;
    }
    tagByLink.set(record.entityId, tagId);
    return { kind: 'tagAdded', at, deviceId, tagId };
  }
  const tagId = tagByLink.get(record.entityId);
  if (!tagId || !('deleted_at' in payload)) {
    return null;
  }
  return { kind: payload.deleted_at ? 'tagRemoved' : 'tagAdded', at, deviceId, tagId };
}

export function transactionHistory(records: readonly ChangeRecord[]): HistoryEvent[] {
  const state = new Map<string, Scalar>();
  const tagByLink = new Map<string, string>();
  const events: HistoryEvent[] = [];
  for (const record of records) {
    if (record.entity === 'transactions') {
      events.push(...transactionEvents(record, state));
    } else if (record.entity === 'transaction_tags') {
      const event = tagEvent(record, tagByLink);
      if (event) {
        events.push(event);
      }
    }
  }
  return events;
}
