import { createUlid } from '@lume/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SqlDriver } from './driver';
import { migrate } from './migrations';
import { createStore, ensureDeviceId, type LumeStore } from './store';
import { createNodeDriver } from './testing/nodeDriver';

let driver: SqlDriver & { close(): void };
let store: LumeStore;
let clock: number;
let checking: string;
let card: string;

beforeEach(async () => {
  driver = createNodeDriver();
  await migrate(driver);
  clock = Date.UTC(2026, 11, 3, 12);
  const deviceId = await ensureDeviceId(driver, () => 'device-a');
  store = createStore(driver, {
    deviceId,
    now: () => new Date(clock++).toISOString(),
    newId: () => createUlid(clock++),
  });
  await store.categories.seedDefaults({});
  checking = await store.accounts.create({ name: 'Conta', kind: 'checking' });
  card = await store.accounts.create({ name: 'Cartão', kind: 'credit_card' });
});

afterEach(() => driver.close());

async function add(
  accountId: string,
  occurredOn: string,
  amountCents: number,
  description: string,
) {
  const [category] = await store.categories.list();
  return store.transactions.create({
    accountId,
    categoryId: category?.id ?? null,
    occurredOn,
    amountCents,
    description,
  });
}

describe('bill payments', () => {
  async function uncategorized(accountId: string, amountCents: number, description: string) {
    return store.transactions.create({
      accountId,
      amountCents,
      description,
      occurredOn: '2026-12-01',
      categoryId: null,
    });
  }

  it('suggests a lone bill payment and creates the card side', async () => {
    const paymentId = await uncategorized(checking, -50000, 'Pagamento de fatura');
    await uncategorized(checking, -1000, 'Padaria');
    const [bill, ...rest] = await store.transfers.billPayments('2026-12-03');
    expect(rest).toEqual([]);
    expect(bill).toMatchObject({ transactionId: paymentId, targetAccountIds: [card] });

    const counterpartId = await store.transfers.payBill(paymentId, card);
    expect(await store.transfers.counterpart(paymentId)).toEqual({
      id: counterpartId,
      accountId: card,
    });
    const cardSide = (await store.transactions.list()).find((tx) => tx.id === counterpartId);
    expect(cardSide).toMatchObject({ amountCents: 50000, isTransfer: true });
    expect(await store.transfers.billPayments('2026-12-03')).toEqual([]);

    await store.transfers.undoBill(paymentId, counterpartId);
    expect(await store.transfers.counterpart(paymentId)).toBeNull();
    expect((await store.transactions.list()).map((tx) => tx.id)).not.toContain(counterpartId);
  });

  it('links the card credit to a debit already in an account, a few days apart', async () => {
    await store.accounts.create({ name: 'Aaa vazia', kind: 'checking' });
    const debitId = await add(checking, '2026-11-26', -479421, 'Pagamento de fatura');
    const creditId = await uncategorized(card, 479421, 'Pagamento Recebido');
    const [bill, ...rest] = await store.transfers.billPayments('2026-12-03');
    expect(rest).toEqual([]);
    expect(bill).toMatchObject({ transactionId: creditId, matches: { [checking]: debitId } });
    expect(bill?.targetAccountIds[0]).toBe(checking);

    const credit = (await store.transactions.list()).find((tx) => tx.id === creditId);
    expect(credit?.pendingBillPayment).toBe(true);

    await store.transfers.pair(debitId, creditId);
    expect(await store.transfers.billPayments('2026-12-03')).toEqual([]);
    const linked = (await store.transactions.list()).filter((tx) => tx.isTransfer);
    expect(linked.map((tx) => tx.id).sort()).toEqual([creditId, debitId].sort());
  });

  it('never takes an ordinary expense of the same amount as the bill payment', async () => {
    await add(checking, '2026-11-26', -15000, 'Mercado');
    const creditId = await uncategorized(card, 15000, 'Pagamento recebido');
    const [bill] = await store.transfers.billPayments('2026-12-03');
    expect(bill?.transactionId).toBe(creditId);
    expect(bill?.matches).toEqual({});
  });

  it('links the debit closest in date when there are two', async () => {
    await add(checking, '2026-12-08', -479421, 'Pagamento de fatura');
    const closer = await add(checking, '2026-11-27', -479421, 'Pagamento de fatura');
    const creditId = await uncategorized(card, 479421, 'Pagamento recebido');
    const bills = await store.transfers.billPayments('2026-12-10');
    expect(bills.find((bill) => bill.transactionId === creditId)?.matches).toEqual({
      [checking]: closer,
    });
  });

  it('puts the account of the same bank first and empty accounts last', async () => {
    await store.accounts.update(card, { institution: 'nubank' });
    const empty = await store.accounts.create({ name: 'Aaa vazia', kind: 'checking' });
    const nubank = await store.accounts.create({
      name: 'Zzz Nubank',
      kind: 'checking',
      institution: 'nubank',
    });
    await add(nubank, '2026-11-01', -100, 'Padaria');
    await add(checking, '2026-11-01', -100, 'Padaria');
    await uncategorized(card, 479421, 'Pagamento Recebido');
    const [bill] = await store.transfers.billPayments('2026-12-03');
    expect(bill?.targetAccountIds).toEqual([nubank, checking, empty]);
  });

  it('leaves payments that already have a matching side or were dismissed', async () => {
    await uncategorized(checking, -50000, 'Pagamento de fatura');
    await uncategorized(card, 50000, 'Pagamento recebido');
    expect(await store.transfers.billPayments('2026-12-03')).toEqual([]);

    const otherId = await uncategorized(checking, -100, 'Pgto fatura antiga');
    await store.transfers.dismissBill(otherId);
    expect(await store.transfers.billPayments('2026-12-03')).toEqual([]);
  });
});

describe('transfers', () => {
  it('suggests, pairs and unpairs a card bill payment', async () => {
    const bill = await add(checking, '2026-11-10', -85000, 'Pagamento de fatura');
    const payment = await add(card, '2026-11-11', 85000, 'Pagamento recebido');
    await add(card, '2026-11-11', 85000, 'Outra coisa no mesmo cartão');

    const [suggestion, ...rest] = await store.transfers.suggestions('2026-12-01');
    expect(suggestion).toMatchObject({
      outgoingId: bill,
      outgoing: { accountId: checking, description: 'Pagamento de fatura' },
      incoming: { accountId: card },
    });
    expect(rest).toEqual([]);

    await store.transfers.pair(bill, suggestion!.incomingId);
    const transactions = await store.transactions.list();
    const paired = transactions.filter((transaction) => transaction.isTransfer);
    expect(paired.map((transaction) => transaction.id).sort()).toEqual(
      [bill, suggestion!.incomingId].sort(),
    );
    expect(paired.every((transaction) => transaction.categoryId === null)).toBe(true);
    expect((await store.transfers.counterpart(bill))?.accountId).toBe(card);
    expect(await store.transactions.listUncategorized()).toHaveLength(0);

    await store.transfers.unpair(bill);
    expect((await store.transactions.list()).some((transaction) => transaction.isTransfer)).toBe(
      false,
    );
    expect(await store.transfers.counterpart(bill)).toBeNull();
    expect(payment).toBeTruthy();
  });

  it('hides dismissed suggestions and old transactions', async () => {
    const bill = await add(checking, '2026-11-10', -85000, 'Pagamento de fatura');
    const payment = await add(card, '2026-11-10', 85000, 'Pagamento recebido');
    await store.transfers.dismiss({ outgoingId: bill, incomingId: payment });
    expect(await store.transfers.suggestions('2026-12-01')).toEqual([]);
    await store.transfers.undismiss({ outgoingId: bill, incomingId: payment });
    expect(await store.transfers.suggestions('2026-12-01')).toMatchObject([
      { outgoingId: bill, outgoing: { categoryId: expect.any(String) } },
    ]);
    await store.transfers.dismiss({ outgoingId: bill, incomingId: payment });

    await add(checking, '2026-01-10', -100, 'Antiga');
    await add(card, '2026-01-10', 100, 'Antiga');
    expect(await store.transfers.suggestions('2026-12-01')).toEqual([]);
  });
});

describe('known moves already saved', () => {
  const names = { savings: 'Guardado', creditCard: 'Cartão novo' };

  it('turns old savings, card top-ups and loans into transfers, and undoes it', async () => {
    const saved = await add(checking, '2026-11-02', -100000, 'Aplicação RDB');
    const topUp = await add(
      checking,
      '2026-11-03',
      8000,
      'Valor adicionado na conta por cartão de crédito',
    );
    const loan = await add(checking, '2026-11-04', 136842, 'Depósito de empréstimo');
    await add(checking, '2026-11-05', -2000, 'Padaria');

    const moves = await store.transfers.knownMoves();
    expect(moves.map((row) => [row.transactionId, row.move])).toEqual([
      [loan, 'loan'],
      [topUp, 'cardTopUp'],
      [saved, 'savings'],
    ]);

    const applied = await store.transfers.applyMoves(
      moves.map((row) => row.transactionId),
      names,
    );
    expect(applied.accountIds).toHaveLength(1);
    const accounts = await store.accounts.list();
    const savings = accounts.find((account) => account.kind === 'savings');
    expect(savings?.name).toBe('Guardado');
    const balances = await store.accounts.balances('2026-12-31');
    expect(balances.get(savings?.id ?? '')).toBe(100000);
    expect(balances.get(card)).toBe(-8000);
    const transactions = await store.transactions.list();
    expect(transactions.find((item) => item.id === loan)?.excluded).toBe(true);
    expect(transactions.find((item) => item.id === saved)?.isTransfer).toBe(true);
    expect(await store.transfers.knownMoves()).toEqual([]);

    await store.transfers.undoMoves(applied);
    expect((await store.accounts.list()).some((account) => account.kind === 'savings')).toBe(false);
    expect(await store.transfers.knownMoves()).toHaveLength(3);
    expect((await store.accounts.balances('2026-12-31')).get(card)).toBe(0);
  });

  it('turns an old pix to yourself into a transfer to another account of yours', async () => {
    const sent = await add(
      checking,
      '2026-11-06',
      -50000,
      'Transferência enviada pelo Pix - ANA EXEMPLO COSTA - •••.123.456-••',
    );
    await add(checking, '2026-11-07', -3000, 'Transferência enviada pelo Pix - OUTRA PESSOA');
    const paired = await add(checking, '2026-11-08', -7000, 'Pix enviado ANA EXEMPLO COSTA');
    await add(card, '2026-11-08', 7000, 'Pix recebido');

    expect(await store.transfers.knownMoves()).toEqual([]);
    const moves = await store.transfers.knownMoves(['Ana Exemplo Costa']);
    expect(moves.map((row) => [row.transactionId, row.move])).toEqual([[sent, 'own']]);
    expect(moves.some((row) => row.transactionId === paired)).toBe(false);

    const applied = await store.transfers.applyMoves(
      [sent],
      { ...names, otherOwn: 'Minha outra' },
      ['Ana Exemplo Costa'],
    );
    const other = (await store.accounts.list()).find((account) => account.name === 'Minha outra');
    expect(other).toMatchObject({ kind: 'checking', includeInTotal: false });
    expect((await store.accounts.balances('2026-12-31')).get(other?.id ?? '')).toBe(50000);
    expect(await store.transfers.knownMoves(['Ana Exemplo Costa'])).toEqual([]);

    await store.transfers.undoMoves(applied);
    expect(await store.transfers.knownMoves(['Ana Exemplo Costa'])).toHaveLength(1);
  });

  it('forgets moves the user says are not transfers', async () => {
    const saved = await add(checking, '2026-11-02', -100000, 'Aplicação RDB');
    await store.transfers.dismissMoves([saved]);
    expect(await store.transfers.knownMoves()).toEqual([]);
  });
});

describe('pix on credit', () => {
  const fees = async () => (await store.categories.list()).find((item) => item.key === 'fees');

  it('pairs the card charge with the credit in the account and books the fee', async () => {
    const charge = await add(card, '2026-12-05', -1634, 'Limite convertido em saldo na sua conta');
    const credit = await add(checking, '2026-12-04', 1500, 'Crédito em conta');

    const [suggestion] = await store.transfers.suggestions('2026-12-06');
    expect(suggestion).toMatchObject({
      outgoingId: charge,
      incomingId: credit,
      feeCents: 134,
      replacesId: null,
    });

    const result = await store.transfers.pair(charge, credit, {
      feeCents: 134,
      feeDescription: 'Tarifa do Pix no crédito',
    });
    const after = await store.transactions.list();
    expect(after.find((item) => item.id === charge)).toMatchObject({
      amountCents: -1500,
      isTransfer: true,
    });
    const fee = after.find((item) => item.id === result.feeId);
    expect(fee).toMatchObject({ amountCents: -134, categoryId: (await fees())?.id });
    expect((await store.accounts.balances('2026-12-31')).get(card)).toBe(-1634);

    await store.transfers.undoPair(result);
    const undone = await store.transactions.list();
    expect(undone.find((item) => item.id === charge)).toMatchObject({
      amountCents: -1634,
      isTransfer: false,
    });
    expect(undone.some((item) => item.id === result.feeId)).toBe(false);
  });

  it('replaces the card side Lume made up when the bill brings the real one', async () => {
    const added = await add(
      checking,
      '2026-12-04',
      500,
      'Valor adicionado na conta por cartão de crédito',
    );
    const applied = await store.transfers.applyMoves([added], {
      savings: 'Guardado',
      creditCard: 'Cartão',
    });
    const made = applied.counterparts[0]?.counterpartId ?? '';
    const real = await add(card, '2026-12-04', -568, 'Pix no crédito Amanda Exemplo');

    const suggestion = (await store.transfers.suggestions('2026-12-06')).find(
      (item) => item.outgoingId === real,
    );
    expect(suggestion).toMatchObject({ incomingId: added, feeCents: 68, replacesId: made });

    const result = await store.transfers.pair(real, added, {
      feeCents: 68,
      replacesId: made,
    });
    expect((await store.accounts.balances('2026-12-31')).get(card)).toBe(-568);
    expect((await store.transactions.list()).some((item) => item.id === made)).toBe(false);

    await store.transfers.undoPair(result);
    const list = await store.transactions.list();
    expect(list.find((item) => item.id === made)?.isTransfer).toBe(true);
    expect(list.find((item) => item.id === added)?.isTransfer).toBe(true);
    expect((await store.accounts.balances('2026-12-31')).get(card)).toBe(-1068);
  });

  it('adds the fees category to profiles made before it existed, once', async () => {
    await driver.batch([{ sql: "DELETE FROM categories WHERE key = 'fees'" }]);
    expect(await store.categories.seedMissing({ fees: 'Tarifas' })).toEqual(['fees']);
    expect(await fees()).toMatchObject({ id: 'default-fees', name: 'Tarifas', kind: 'expense' });
    expect(await store.categories.seedMissing({ fees: 'Tarifas' })).toEqual([]);
  });
});
