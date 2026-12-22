import { describe, expect, it } from 'vitest';
import {
  closedStatementRange,
  dueBill,
  limitUsage,
  openStatement,
  openStatementRange,
  statementDueDate,
} from './cards';

describe('openStatementRange', () => {
  it('starts on the closing day when it has passed this month', () => {
    expect(openStatementRange('2026-12-10', 3)).toEqual({ start: '2026-12-03', end: '2027-01-03' });
  });

  it('starts on the previous closing day before it comes', () => {
    expect(openStatementRange('2026-12-02', 3)).toEqual({ start: '2026-11-03', end: '2026-12-03' });
  });

  it('puts a purchase made on the closing day in the new statement', () => {
    expect(openStatementRange('2026-12-03', 3).start).toBe('2026-12-03');
  });

  it('clamps closing days past the end of short months', () => {
    expect(openStatementRange('2027-02-15', 31)).toEqual({
      start: '2027-01-31',
      end: '2027-02-28',
    });
  });
});

describe('statementDueDate', () => {
  it('is in the month the statement closes when the due day comes later', () => {
    expect(statementDueDate({ start: '2026-11-03', end: '2026-12-03' }, 10)).toBe('2026-12-10');
  });

  it('moves to the next month when the due day comes before the closing day', () => {
    expect(statementDueDate({ start: '2026-11-25', end: '2026-12-25' }, 5)).toBe('2027-01-05');
  });
});

describe('openStatement', () => {
  const transactions = [
    { occurredOn: '2026-11-30', amountCents: -10_000, isTransfer: false, description: 'Loja' },
    { occurredOn: '2026-12-03', amountCents: -2_500, isTransfer: false, description: 'Loja' },
    { occurredOn: '2026-12-05', amountCents: -1_500, isTransfer: false, description: 'Loja' },
    { occurredOn: '2026-12-06', amountCents: 500, isTransfer: false, description: 'Loja' },
    { occurredOn: '2026-12-07', amountCents: 12_000, isTransfer: true, description: 'Pix' },
    {
      occurredOn: '2026-12-08',
      amountCents: 9_000,
      isTransfer: false,
      description: 'Pagamento recebido',
    },
  ];

  it('adds what was spent in the cycle, minus refunds, ignoring bill payments', () => {
    const statement = openStatement(transactions, '2026-12-10', 3, 10);
    expect(statement.totalCents).toBe(3_500);
    expect(statement.dueOn).toBe('2027-01-10');
  });

  it('takes out what was paid beyond the closed statement', () => {
    const line = (occurredOn: string, amountCents: number, description = 'Loja') => ({
      occurredOn,
      amountCents,
      description,
      isTransfer: false,
    });
    const lines = [
      line('2026-10-20', -700),
      line('2026-11-10', -100_000),
      line('2026-12-04', 150_000, 'Pagamento recebido'),
      line('2026-12-05', -200_000),
    ];
    expect(openStatement(lines, '2026-12-10', 3, 10).totalCents).toBe(150_000);
  });

  it('has no due date without a due day', () => {
    expect(openStatement([], '2026-12-10', 3, null).dueOn).toBeNull();
  });
});

describe('limitUsage', () => {
  it('is the share of the limit in use', () => {
    expect(limitUsage(2_500, 10_000)).toBe(0.25);
    expect(limitUsage(-500, 10_000)).toBe(0);
    expect(limitUsage(500, 0)).toBe(0);
  });
});

describe('dueBill', () => {
  const charge = (occurredOn: string, amountCents: number, description = 'Loja') => ({
    occurredOn,
    amountCents,
    description,
    isTransfer: false,
  });

  it('takes the statement that closed before today', () => {
    expect(closedStatementRange('2026-12-05', 3)).toEqual({
      start: '2026-11-03',
      end: '2026-12-03',
    });
  });

  it('sums the closed statement, ignoring the payment of the bill before it', () => {
    const bill = dueBill(
      [
        charge('2026-11-04', -10000),
        charge('2026-11-05', 237931, 'Pagamento recebido'),
        charge('2026-12-01', -3197),
        charge('2026-12-01', -111, 'IOF de compra'),
        charge('2026-12-04', -5000),
      ],
      '2026-12-05',
      3,
      10,
    );
    expect(bill).toEqual({
      range: { start: '2026-11-03', end: '2026-12-03' },
      dueOn: '2026-12-10',
      owedCents: 13308,
      paidAheadCents: 0,
    });
  });

  it('subtracts payments made after the statement closed', () => {
    const bill = dueBill(
      [
        charge('2026-11-10', -20000),
        { occurredOn: '2026-12-08', amountCents: 15000, description: 'Pix', isTransfer: true },
      ],
      '2026-12-09',
      3,
      10,
    );
    expect(bill.owedCents).toBe(5000);
  });

  it('never owes less than zero', () => {
    const bill = dueBill(
      [charge('2026-11-10', -100), charge('2026-12-04', 900, 'Pagamento de fatura')],
      '2026-12-09',
      3,
      null,
    );
    expect(bill).toMatchObject({ owedCents: 0, dueOn: null });
  });

  it('knows what was paid ahead only when the closed statement is all there', () => {
    const lines = [
      charge('2026-11-10', -10000),
      charge('2026-12-04', 15000, 'Pagamento recebido'),
      charge('2026-12-05', -20000),
    ];
    const ahead = (items: typeof lines) => dueBill(items, '2026-12-09', 3, 10).paidAheadCents;
    expect(ahead([charge('2026-10-20', -700), ...lines])).toBe(5000);
    expect(ahead(lines)).toBe(0);
    expect(ahead([charge('2026-10-20', -700), ...lines.slice(1)])).toBe(0);
  });
});
