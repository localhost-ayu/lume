import { describe, expect, it } from 'vitest';
import { comparePlace, transactionHistory, type ChangeRecord } from './transactionDetail';

describe('comparePlace', () => {
  it('has nothing to compare on the first visit', () => {
    expect(comparePlace([], -5000)).toBeNull();
  });

  it('calls small differences normal', () => {
    expect(comparePlace([-5000, -5200], -5300)).toEqual({
      count: 3,
      averageCents: 5100,
      trend: 'within',
      percent: 4,
    });
  });

  it('says how far above or below the usual amount it was', () => {
    expect(comparePlace([-4000, -4000], -5000)).toMatchObject({ trend: 'above', percent: 25 });
    expect(comparePlace([-4000], -3000)).toMatchObject({ trend: 'below', percent: 25 });
  });
});

function record(
  partial: Partial<ChangeRecord> & Pick<ChangeRecord, 'op' | 'payload'>,
): ChangeRecord {
  return {
    entity: 'transactions',
    entityId: 'tx',
    changedAt: '2026-12-01T10:00:00.000Z',
    deviceId: 'pc',
    ...partial,
  };
}

describe('transactionHistory', () => {
  it('turns the change log into readable events', () => {
    const events = transactionHistory([
      record({
        op: 'insert',
        payload: {
          description: 'Ifood',
          category_id: 'food',
          amount_cents: -4590,
          source: 'import',
        },
      }),
      record({ op: 'update', payload: { description: 'Ifood', notes: '' } }),
      record({ op: 'update', payload: { description: 'Jantar', category_id: 'leisure' } }),
      record({ op: 'update', payload: { excluded: 1 } }),
      record({ op: 'delete', payload: { deleted_at: '2026-12-02' } }),
      record({ op: 'update', payload: { deleted_at: null } }),
    ]);
    expect(events.map((event) => event.kind)).toEqual([
      'created',
      'changed',
      'changed',
      'changed',
      'deleted',
      'restored',
    ]);
    expect(events[1]).toMatchObject({ field: 'description', from: 'Ifood', to: 'Jantar' });
    expect(events[2]).toMatchObject({ field: 'category', from: 'food', to: 'leisure' });
  });

  it('follows tags added, removed and added back', () => {
    const link = { entity: 'transaction_tags', entityId: 'link' };
    const events = transactionHistory([
      record({ ...link, op: 'insert', payload: { tag_id: 'trip', transaction_id: 'tx' } }),
      record({ ...link, op: 'delete', payload: { deleted_at: 'x' } }),
      record({ ...link, op: 'update', payload: { deleted_at: null } }),
    ]);
    expect(events).toMatchObject([
      { kind: 'tagAdded', tagId: 'trip' },
      { kind: 'tagRemoved', tagId: 'trip' },
      { kind: 'tagAdded', tagId: 'trip' },
    ]);
  });
});
