import { addDays, createUlid, summarizeMonth, type DateRange, type IsoDate } from '@lume/core';
import {
  createStore,
  ensureDeviceId,
  migrate,
  newBankAccount,
  type LumeStore,
  type SqlDriver,
} from '@lume/db';
import { pickAccount } from '@lume/ui';
import { detectParser, hashFile, toFileInput } from '../../../packages/importers/src';
import { afterEach, describe, expect, it } from 'vitest';
import { createNodeDriver } from '../../../packages/db/src/testing/nodeDriver';

const owner = 'Fulana de Teste';
const year: DateRange = { start: '2026-01-01', end: '2027-01-01' };
const today = '2026-12-20';
const months = ['2026-09', '2026-10', '2026-11', '2026-12'];

type Bank = 'nubank' | 'santander' | 'card';
type Line = { on: IsoDate; cents: number; text: string };
type Life = Record<Bank, Line[]> & {
  spentCents: number;
  earnedCents: number;
  toNubankCents: number;
  toSantanderCents: number;
  paidBillsCents: number;
};

function dice(seed: number) {
  let state = seed;
  return (from: number, to: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return from + (state % (to - from + 1));
  };
}

const shops = ['Padaria Exemplo', 'Mercado Modelo', 'Farmacia Ficticia', 'Livraria Teste'];

function livedBy(seed: number): Life {
  const roll = dice(seed);
  const life: Life = {
    nubank: [],
    santander: [],
    card: [],
    spentCents: 0,
    earnedCents: 0,
    toNubankCents: 0,
    toSantanderCents: 0,
    paidBillsCents: 0,
  };
  const spend = (bank: Bank, on: IsoDate, cents: number, text: string) => {
    life[bank].push({ on, cents: -cents, text });
    life.spentCents += cents;
  };
  for (const month of months) {
    const day = (value: number) => `${month}-${String(value).padStart(2, '0')}`;
    const salary = roll(300000, 700000);
    life.santander.push({ on: day(5), cents: salary, text: 'Pix recebido\nEmpresa ficticia sa' });
    life.earnedCents += salary;

    const moved = roll(100000, 200000);
    const movedDay = roll(6, 9);
    life.santander.push({ on: day(movedDay), cents: -moved, text: `Pix enviado\n${owner}` });
    life.nubank.push({
      on: addDays(day(movedDay), roll(0, 2)),
      cents: moved,
      text: `Transferência recebida pelo Pix - ${owner.toUpperCase()} - •••.111.222-•• - BCO SANTANDER (BRASIL) S.A. (0033) Agência: 1 Conta: 2-3`,
    });
    life.toNubankCents += moved;

    const back = roll(5000, 20000);
    life.nubank.push({
      on: day(14),
      cents: -back,
      text: `Transferência enviada pelo Pix - ${owner.toUpperCase()} - •••.111.222-•• - BCO SANTANDER (BRASIL) S.A. (0033) Agência: 1 Conta: 2-3`,
    });
    life.santander.push({ on: day(14), cents: back, text: `Pix recebido\n${owner}` });
    life.toSantanderCents += back;

    const bill = roll(30000, 90000);
    life.nubank.push({ on: day(10), cents: -bill, text: 'Pagamento de fatura' });
    life.card.push({ on: day(10), cents: bill, text: 'Pagamento recebido' });
    life.paidBillsCents += bill;

    for (let count = roll(4, 9); count > 0; count--) {
      const shop = shops[roll(0, shops.length - 1)] ?? '';
      spend('nubank', day(roll(1, 18)), roll(500, 9000), `Compra no débito - ${shop}`);
      spend('card', day(roll(1, 18)), roll(500, 9000), shop);
      const on = day(roll(1, 18));
      spend(
        'santander',
        on,
        roll(500, 9000),
        `Debito visa electron brasil\n${on.slice(8)}/${on.slice(5, 7)} ${shop.toLowerCase()}`,
      );
    }
    spend('nubank', day(3), 650, 'Compra no débito - Cafe Repetido');
    spend('nubank', day(3), 650, 'Compra no débito - Cafe Repetido');
  }
  return life;
}

const plain = (cents: number) => (cents / 100).toFixed(2);
const brazilian = (cents: number) =>
  (cents / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 });
const slashed = (on: IsoDate) => on.split('-').reverse().join('/');

function fileOf(bank: Bank, lines: readonly Line[], period: DateRange = year): Uint8Array {
  const kept = lines
    .map((line, index) => ({ ...line, id: `${bank}-${index}` }))
    .filter((line) => line.on >= period.start && line.on < period.end)
    .sort((a, b) => a.on.localeCompare(b.on));
  let balance = lines
    .filter((line) => line.on < period.start)
    .reduce((sum, line) => sum + line.cents, 0);
  const text = {
    nubank: () =>
      [
        'Data,Valor,Identificador,Descrição',
        ...kept.map((line) => [slashed(line.on), plain(line.cents), line.id, line.text].join(',')),
      ].join('\n'),
    card: () =>
      [
        'date,title,amount',
        ...kept.map((line) => [line.on, line.text, plain(-line.cents)].join(',')),
      ].join('\n'),
    santander: () =>
      [
        'Extrato de conta corrente',
        `Nome;${owner}`,
        'Agência;0001',
        'Conta;01.000000.1',
        `Período do extrato;${slashed(period.start)} a ${slashed(addDays(period.end, -1))}`,
        '',
        'Lançamentos:',
        'Data;Descrição;Valor;Saldo',
        ...kept
          .map((line) => {
            balance += line.cents;
            return `${slashed(line.on)};"${line.text}";${brazilian(line.cents)};${brazilian(balance)}`;
          })
          .reverse(),
      ].join('\r\n'),
  }[bank]();
  return new TextEncoder().encode(text);
}

let driver: (SqlDriver & { close(): void }) | undefined;

afterEach(() => driver?.close());

async function freshStore(now = Date.UTC(2026, 11, 20, 12)): Promise<LumeStore> {
  driver = createNodeDriver();
  await migrate(driver);
  let clock = now;
  const deviceId = await ensureDeviceId(driver, () => 'device-a');
  const store = createStore(driver, {
    deviceId,
    now: () => new Date(clock++).toISOString(),
    newId: () => createUlid(clock++),
  });
  await store.categories.seedDefaults({});
  return store;
}

async function importFile(store: LumeStore, bytes: Uint8Array) {
  const file = toFileInput('extrato', bytes);
  const parser = detectParser(file);
  if (!parser) {
    throw new Error('no parser');
  }
  const { transactions, issues, statement } = parser.parse(file);
  expect(issues).toEqual([]);
  const institution = parser.institution ?? null;
  const found = pickAccount(
    await store.accounts.list(),
    parser.accountKind,
    undefined,
    institution,
  );
  const accountId =
    found ??
    (await store.accounts.create({
      name: parser.accountKind,
      kind: parser.accountKind,
      institution,
    }));
  const batchId = await store.imports.stage({
    accountId,
    parserId: parser.id,
    fileName: 'extrato',
    fileHash: await hashFile(bytes),
    lines: transactions,
    issues,
    ...(statement ? { statement } : {}),
    ownNames: [owner],
  });
  return { batchId, accountId };
}

async function confirmTransfers(store: LumeStore) {
  for (const pair of await store.transfers.suggestions(today)) {
    await store.transfers.pair(pair.outgoingId, pair.incomingId, {
      feeCents: pair.feeCents,
      replacesId: pair.replacesId,
    });
  }
}

async function importAll(store: LumeStore, files: readonly Uint8Array[]) {
  const batches: string[] = [];
  for (const file of files) {
    const { batchId } = await importFile(store, file);
    await store.imports.commit(batchId);
    await confirmTransfers(store);
    batches.push(batchId);
  }
  return batches;
}

async function accountOf(store: LumeStore, bank: Bank) {
  const kind = bank === 'card' ? 'credit_card' : 'checking';
  const institution = bank === 'santander' ? 'Santander' : 'Nubank';
  const matches = (await store.accounts.list()).filter(
    (account) => account.kind === kind && account.institution === institution,
  );
  expect(matches).toHaveLength(1);
  return matches[0]?.id ?? '';
}

async function expectTruth(store: LumeStore, life: Life) {
  const all = await store.transactions.list();
  for (const bank of ['nubank', 'santander', 'card'] as const) {
    const id = await accountOf(store, bank);
    const own = all.filter((transaction) => transaction.accountId === id);
    expect({ bank, count: own.length }).toEqual({ bank, count: life[bank].length });
    expect(own.reduce((sum, transaction) => sum + transaction.amountCents, 0)).toBe(
      life[bank].reduce((sum, line) => sum + line.cents, 0),
    );
  }
  const summary = summarizeMonth(all, year);
  expect(summary.expenseCents).toBe(life.spentCents);
  expect(summary.incomeCents).toBe(life.earnedCents);

  const [nubank, santander, card] = [
    await accountOf(store, 'nubank'),
    await accountOf(store, 'santander'),
    await accountOf(store, 'card'),
  ];
  const flows = await store.transfers.flows(year);
  const moved = (fromId: string, toId: string) =>
    flows.find((flow) => flow.fromId === fromId && flow.toId === toId)?.totalCents;
  expect(flows).toHaveLength(3);
  expect(moved(santander, nubank)).toBe(life.toNubankCents);
  expect(moved(nubank, santander)).toBe(life.toSantanderCents);
  expect(moved(nubank, card)).toBe(life.paidBillsCents);
}

const orders: Bank[][] = [
  ['nubank', 'santander', 'card'],
  ['nubank', 'card', 'santander'],
  ['santander', 'nubank', 'card'],
  ['santander', 'card', 'nubank'],
  ['card', 'nubank', 'santander'],
  ['card', 'santander', 'nubank'],
];

describe('simulated lives', () => {
  it.each(
    orders.flatMap((order, index) =>
      [1, 2, 3].map((seed) => ({ name: order.join(' → '), order, seed: seed * 100 + index })),
    ),
  )('$name (seed $seed) ends with the real balances and spending', async ({ order, seed }) => {
    const store = await freshStore();
    const life = livedBy(seed);
    await importAll(
      store,
      order.map((bank) => fileOf(bank, life[bank])),
    );
    await expectTruth(store, life);
  });

  it.each(orders.map((order, index) => ({ name: order.join(' → '), order, seed: 31 + index })))(
    '$name opened together and confirmed later ends the same',
    async ({ order, seed }) => {
      const store = await freshStore();
      const life = livedBy(seed);
      const halves: DateRange[] = [
        { start: '2026-09-01', end: '2026-11-08' },
        { start: '2026-11-01', end: '2027-01-01' },
      ];
      const batches: string[] = [];
      for (const half of halves) {
        for (const bank of order) {
          batches.push((await importFile(store, fileOf(bank, life[bank], half))).batchId);
        }
      }
      for (const batchId of batches) {
        await store.imports.commit(batchId);
      }
      await confirmTransfers(store);
      await expectTruth(store, life);

      for (const batchId of batches.reverse()) {
        await store.imports.revert(batchId);
      }
      expect(await store.transactions.list()).toEqual([]);
    },
  );

  it('gives the same result from overlapping monthly files', async () => {
    const store = await freshStore();
    const life = livedBy(7);
    const windows: DateRange[] = [
      { start: '2026-09-01', end: '2026-10-12' },
      { start: '2026-10-01', end: '2026-11-15' },
      { start: '2026-11-01', end: '2027-01-01' },
    ];
    for (const window of windows) {
      await importAll(
        store,
        (['santander', 'nubank', 'card'] as const).map((bank) => fileOf(bank, life[bank], window)),
      );
    }
    await expectTruth(store, life);
  });

  it('finds nothing new when every file comes again', async () => {
    const store = await freshStore();
    const life = livedBy(11);
    const files = (['nubank', 'santander', 'card'] as const).map((bank) =>
      fileOf(bank, life[bank]),
    );
    await importAll(store, files);
    for (const file of files) {
      const { batchId } = await importFile(store, file);
      const rows = await store.imports.listRows(batchId);
      expect(rows.filter((row) => row.status !== 'duplicate')).toEqual([]);
      expect(await store.imports.commit(batchId)).toBe(0);
    }
    await expectTruth(store, life);
  });

  it('leaves nothing behind when every import is undone', async () => {
    const store = await freshStore();
    const life = livedBy(13);
    const batches = await importAll(
      store,
      (['nubank', 'santander', 'card'] as const).map((bank) => fileOf(bank, life[bank])),
    );
    for (const batchId of batches.reverse()) {
      await store.imports.revert(batchId);
    }
    expect(await store.transactions.list()).toEqual([]);
  });

  it('names the bank of a transfer whose account does not exist yet', async () => {
    const store = await freshStore();
    const { batchId } = await importFile(store, fileOf('nubank', livedBy(19).nubank));
    const targets = (await store.imports.listRows(batchId)).flatMap((row) =>
      row.ownTransfer ? [row.transferAccountId] : [],
    );
    expect(new Set(targets)).toEqual(new Set([newBankAccount('Santander')]));
  });

  it('puts the stand-in back when the real pair is undone', async () => {
    const store = await freshStore();
    const life = livedBy(23);
    for (const bank of ['santander', 'nubank'] as const) {
      const { batchId } = await importFile(store, fileOf(bank, life[bank]));
      await store.imports.commit(batchId);
    }
    const before = await store.transactions.list();
    const pairs = (await store.transfers.suggestions(today)).filter((pair) => pair.replacesId);
    expect(pairs).toHaveLength(months.length * 2);
    for (const pair of pairs) {
      const result = await store.transfers.pair(pair.outgoingId, pair.incomingId, {
        replacesId: pair.replacesId,
      });
      await store.transfers.undoPair(result);
    }
    expect(await store.transactions.list()).toEqual(before);
  });

  it('trades what was planned for what the bank says, and gives it back on undo', async () => {
    const store = await freshStore(Date.UTC(2026, 10, 25, 12));
    const life = livedBy(17);
    const accountId = await store.accounts.create({
      name: 'Conta',
      kind: 'checking',
      institution: 'Santander',
    });
    const [category] = (await store.categories.list()).filter((item) => item.kind === 'expense');
    const plannedIds = await Promise.all(
      [
        { day: '2026-12-10', cents: -20000, name: 'Energia' },
        { day: '2026-12-12', cents: -9900, name: 'Academia' },
      ].map((entry) =>
        store.transactions.create({
          accountId,
          categoryId: category?.id ?? null,
          occurredOn: entry.day,
          amountCents: entry.cents,
          description: entry.name,
          notes: 'planejado em novembro',
        }),
      ),
    );
    life.santander.push(
      { on: '2026-12-11', cents: -18742, text: 'Pagamento de boleto\nEnergia exemplo sa' },
      { on: '2026-12-15', cents: -9900, text: 'Pagamento de boleto\nAcademia modelo' },
    );
    const { batchId } = await importFile(store, fileOf('santander', life.santander));
    const rows = await store.imports.listRows(batchId);
    expect(rows.flatMap((row) => (row.planned ? [row.planned] : []))).toHaveLength(2);
    await store.imports.commit(batchId);

    const all = (await store.transactions.list()).filter((item) => item.accountId === accountId);
    expect(all).toHaveLength(life.santander.length);
    expect(all.reduce((sum, transaction) => sum + transaction.amountCents, 0)).toBe(
      life.santander.reduce((sum, line) => sum + line.cents, 0),
    );
    expect(all.find((transaction) => transaction.description === 'Energia')).toMatchObject({
      amountCents: -18742,
      occurredOn: '2026-12-11',
      categoryId: category?.id,
      notes: 'planejado em novembro',
    });

    await store.imports.revert(batchId);
    const restored = await store.transactions.list();
    expect(restored.map((transaction) => transaction.id).sort()).toEqual([...plannedIds].sort());
  });

  function stageLines(
    store: LumeStore,
    accountId: string,
    lines: Line[],
    more: { period?: DateRange; joinsTotal?: boolean } = {},
  ) {
    return store.imports.stage({
      accountId,
      parserId: 'test',
      fileName: 'extrato',
      fileHash: createUlid(),
      lines: lines.map((line, index) => ({
        line: index + 1,
        occurredOn: line.on,
        amountCents: line.cents,
        rawDescription: line.text,
        externalId: null,
      })),
      issues: [],
      statement: { period: more.period ?? null, balance: null, openingCents: null },
      ownNames: [owner],
      joinsTotal: more.joinsTotal ?? false,
    });
  }

  it('uses a planned entry for one line only', async () => {
    const store = await freshStore(Date.UTC(2026, 10, 25, 12));
    const accountId = await store.accounts.create({ name: 'Conta', kind: 'checking' });
    await store.transactions.create({
      accountId,
      categoryId: null,
      occurredOn: '2026-12-10',
      amountCents: -5000,
      description: 'Mercado Modelo',
    });
    const batchId = await stageLines(store, accountId, [
      { on: '2026-12-10', cents: -5000, text: 'Compra - Mercado Modelo' },
      { on: '2026-12-12', cents: -5000, text: 'Compra - Mercado Modelo' },
    ]);
    await store.imports.commit(batchId);
    const days = (await store.transactions.list()).map((transaction) => transaction.occurredOn);
    expect(days.sort()).toEqual(['2026-12-10', '2026-12-12']);
  });

  it('keeps what was corrected when a planned entry is declined', async () => {
    const store = await freshStore(Date.UTC(2026, 10, 25, 12));
    const accountId = await store.accounts.create({ name: 'Conta', kind: 'checking' });
    const [first, second] = (await store.categories.list())
      .filter((item) => item.kind === 'expense')
      .slice(-2);
    await store.transactions.create({
      accountId,
      categoryId: first?.id ?? null,
      occurredOn: '2026-12-10',
      amountCents: -20000,
      description: 'Energia',
    });
    const batchId = await stageLines(store, accountId, [
      { on: '2026-12-11', cents: -18742, text: 'Pagamento de boleto Energia exemplo sa' },
    ]);
    const only = async () => (await store.imports.listRows(batchId))[0];
    const accepted = await only();
    expect(accepted).toMatchObject({ categoryId: first?.id, description: 'Energia' });
    const id = accepted?.id ?? '';
    await store.imports.setPlanned(id, false);
    const declined = await only();
    expect(declined?.categoryId).toBe(declined?.suggestion?.categoryId ?? null);
    expect(declined?.description).not.toBe('Energia');

    await store.imports.setPlanned(id, true);
    await store.imports.updateRows([id], { categoryId: second?.id ?? null });
    await store.imports.setPlanned(id, false);
    expect(await only()).toMatchObject({
      categoryId: second?.id,
      description: declined?.description,
      planned: { accepted: false },
    });
  });

  it('holds an unnamed own transfer until the other statement says the bank', async () => {
    const store = await freshStore();
    const nubank = await store.accounts.create({
      name: 'Conta',
      kind: 'checking',
      institution: 'Nubank',
    });
    const caixa = await store.accounts.create({
      name: 'Conta',
      kind: 'checking',
      institution: 'Caixa',
    });
    await store.accounts.create({
      name: 'Conta',
      kind: 'checking',
      institution: 'Santander',
      includeInTotal: false,
    });
    const period = { start: '2026-12-01', end: '2027-01-01' };
    await store.imports.commit(
      await stageLines(
        store,
        caixa,
        [{ on: '2026-12-05', cents: -7000, text: `Pix enviado ${owner}` }],
        { period },
      ),
    );
    await store.imports.commit(
      await stageLines(
        store,
        nubank,
        [
          {
            on: '2026-12-05',
            cents: 7000,
            text: `Transferência recebida pelo Pix - ${owner} - CAIXA ECONOMICA FEDERAL (0104)`,
          },
        ],
        { period },
      ),
    );
    await confirmTransfers(store);
    expect(await store.transfers.flows(period)).toEqual([
      { fromId: caixa, toId: nubank, totalCents: 7000, count: 1 },
    ]);
    expect(await store.transactions.list()).toHaveLength(2);
  });

  it('adds an account to the total only while its import is confirmed', async () => {
    const store = await freshStore();
    const accountId = await store.accounts.create({
      name: 'Conta',
      kind: 'checking',
      includeInTotal: false,
    });
    const counts = async () =>
      (await store.accounts.list()).find((account) => account.id === accountId)?.includeInTotal;
    const lines = [{ on: '2026-12-05', cents: -7000, text: 'Compra - Mercado Modelo' }];
    await store.imports.discard(await stageLines(store, accountId, lines, { joinsTotal: true }));
    expect(await counts()).toBe(false);
    const batchId = await stageLines(store, accountId, lines, { joinsTotal: true });
    expect(await counts()).toBe(false);
    await store.imports.commit(batchId);
    expect(await counts()).toBe(true);
    await store.imports.revert(batchId);
    expect(await counts()).toBe(false);
  });

  it('frees the line another open statement had matched to a planned entry', async () => {
    const store = await freshStore(Date.UTC(2026, 10, 25, 12));
    const accountId = await store.accounts.create({ name: 'Conta', kind: 'checking' });
    await store.transactions.create({
      accountId,
      categoryId: null,
      occurredOn: '2026-12-10',
      amountCents: -5000,
      description: 'Mercado Modelo',
    });
    const text = 'Compra - Mercado Modelo';
    const first = await stageLines(store, accountId, [{ on: '2026-12-10', cents: -5000, text }]);
    const second = await stageLines(store, accountId, [{ on: '2026-12-12', cents: -5000, text }]);
    await store.imports.commit(second);
    expect(await store.imports.listRows(first)).toMatchObject([
      { status: 'new', duplicateOf: null, planned: null },
    ]);
    await store.imports.revert(second);
    expect(await store.imports.listRows(first)).toMatchObject([
      { status: 'new', planned: { accepted: false, description: 'Mercado Modelo' } },
    ]);
    await store.imports.commit(second);
    await store.imports.commit(first);
    const days = (await store.transactions.list()).map((transaction) => transaction.occurredOn);
    expect(days.sort()).toEqual(['2026-12-10', '2026-12-12']);
  });

  it('keeps the chosen category and tags when the planned entry has none', async () => {
    const store = await freshStore(Date.UTC(2026, 10, 25, 12));
    const accountId = await store.accounts.create({ name: 'Conta', kind: 'checking' });
    const chosen = (await store.categories.list()).filter((item) => item.kind === 'expense').at(-1);
    await store.transactions.create({
      accountId,
      categoryId: null,
      occurredOn: '2026-12-10',
      amountCents: -5000,
      description: 'Presente',
    });
    const batchId = await stageLines(store, accountId, [
      { on: '2026-12-12', cents: -5000, text: 'Compra - Loja Xyz' },
    ]);
    const id = (await store.imports.listRows(batchId))[0]?.id ?? '';
    await store.imports.updateRows([id], { categoryId: chosen?.id ?? null });
    await store.imports.addTag([id], 'tag');
    const kept = { categoryId: chosen?.id, tagIds: ['tag'] };
    await store.imports.setPlanned(id, true);
    expect(await store.imports.listRows(batchId)).toMatchObject([
      { ...kept, description: 'Presente' },
    ]);
    await store.imports.setPlanned(id, false);
    expect(await store.imports.listRows(batchId)).toMatchObject([kept]);
  });

  it('takes the place in the total along when a statement moves', async () => {
    const store = await freshStore();
    const make = (name: string, includeInTotal: boolean) =>
      store.accounts.create({ name, kind: 'checking', includeInTotal });
    const from = await make('A', false);
    const outside = await make('B', false);
    const inside = await make('C', true);
    const counted = async () =>
      (await store.accounts.list())
        .filter((account) => account.includeInTotal)
        .map((account) => account.name)
        .sort();
    const batchId = await stageLines(
      store,
      from,
      [{ on: '2026-12-05', cents: -7000, text: 'Compra - Mercado Modelo' }],
      { joinsTotal: true },
    );
    await store.imports.commit(batchId);
    expect(await counted()).toEqual(['A', 'C']);
    await store.imports.moveBatch(batchId, outside);
    expect(await counted()).toEqual(['B', 'C']);
    await store.imports.moveBatch(batchId, inside);
    expect(await counted()).toEqual(['C']);
    await store.imports.moveBatch(batchId, from);
    expect(await counted()).toEqual(['A', 'C']);
    await store.imports.revert(batchId);
    expect(await counted()).toEqual(['C']);
  });

  it('brings back lines matched to an import that was undone', async () => {
    const store = await freshStore();
    const life = livedBy(41);
    const nubank = await importFile(store, fileOf('nubank', life.nubank));
    const santander = await importFile(store, fileOf('santander', life.santander));
    await store.imports.commit(nubank.batchId);
    const states = async () =>
      new Set((await store.imports.listRows(santander.batchId)).map((row) => row.status));
    expect(await states()).toEqual(new Set(['new', 'duplicate']));
    await store.imports.revert(nubank.batchId);
    expect(await states()).toEqual(new Set(['new']));
  });

  it('creates one savings account for two statements opened together', async () => {
    const store = await freshStore();
    const accountId = await store.accounts.create({ name: 'Conta', kind: 'checking' });
    const batches = [];
    for (const on of ['2026-11-06', '2026-12-06']) {
      batches.push(
        await stageLines(store, accountId, [{ on, cents: -1000, text: 'Aplicação RDB' }]),
      );
    }
    for (const batchId of batches) {
      await store.imports.commit(batchId);
    }
    const kinds = (await store.accounts.list()).map((account) => account.kind);
    expect(kinds).toEqual(['checking', 'savings']);
  });

  it('does not bring a planned entry back next to the line it stood for', async () => {
    const store = await freshStore(Date.UTC(2026, 10, 25, 12));
    const accountId = await store.accounts.create({ name: 'Conta', kind: 'checking' });
    await store.transactions.create({
      accountId,
      categoryId: null,
      occurredOn: '2026-12-10',
      amountCents: -5000,
      description: 'Mercado Modelo',
    });
    const text = 'Compra - Mercado Modelo';
    const first = await stageLines(store, accountId, [{ on: '2026-12-10', cents: -5000, text }]);
    const second = await stageLines(store, accountId, [{ on: '2026-12-12', cents: -5000, text }]);
    await store.imports.commit(second);
    await store.imports.commit(first);
    await store.imports.revert(second);
    expect(await store.transactions.list()).toMatchObject([
      { occurredOn: '2026-12-10', source: 'import' },
    ]);
  });

  const december = { start: '2026-12-01', end: '2026-12-21' };
  const toSantander = `Transferência enviada pelo Pix - ${owner} - BCO SANTANDER (BRASIL) S.A. (0033)`;
  async function twoBanks(store: LumeStore) {
    const make = (institution: string) =>
      store.accounts.create({ name: 'Conta', kind: 'checking', institution });
    return { nubank: await make('Nubank'), santander: await make('Santander') };
  }

  it.each([true, false])(
    'does not take another line of the same value for the transfer (opened together: %s)',
    async (together) => {
      const store = await freshStore();
      const { nubank, santander } = await twoBanks(store);
      const open = () =>
        stageLines(
          store,
          santander,
          [
            { on: '2026-12-15', cents: 15000, text: 'Pix recebido Empresa Ficticia' },
            { on: '2026-12-14', cents: 15000, text: `Pix recebido ${owner}` },
          ],
          { period: december },
        );
      const sent = await stageLines(
        store,
        nubank,
        [{ on: '2026-12-14', cents: -15000, text: toSantander }],
        { period: december },
      );
      const early = together ? await open() : null;
      await store.imports.commit(sent);
      await store.imports.commit(early ?? (await open()));
      const all = await store.transactions.list();
      expect(all).toHaveLength(3);
      expect(summarizeMonth(all, year)).toMatchObject({ incomeCents: 15000, expenseCents: 0 });
    },
  );

  it.each([true, false])(
    'does not take money from someone else for the other side (opened first: %s)',
    async (openedFirst) => {
      const store = await freshStore();
      const { nubank, santander } = await twoBanks(store);
      const open = () => stageLines(store, nubank, [sentLine], own);
      const early = openedFirst ? await open() : null;
      const company = { on: '2026-12-11', cents: 15000, text: 'Pix recebido Empresa Ficticia' };
      await store.imports.commit(
        await stageLines(store, santander, [company], {
          period: { start: '2026-12-01', end: '2026-12-13' },
        }),
      );
      await store.imports.commit(early ?? (await open()));
      expect(await store.transfers.suggestions(today)).toEqual([]);
      expect(await brief(store)).toEqual([
        [nubank, -15000, true],
        [santander, 15000, false],
        [santander, 15000, true],
      ]);
    },
  );

  it('asks about the transfer again when the suggested pair is refused', async () => {
    const store = await freshStore();
    const { nubank, santander } = await twoBanks(store);
    const company = { on: '2026-12-14', cents: 15000, text: 'Pix recebido Empresa Ficticia' };
    await store.imports.commit(await stageLines(store, santander, [company], own));
    await store.imports.commit(await stageLines(store, nubank, [sentLine], own));
    expect(await store.transfers.knownMoves([owner])).toEqual([]);
    for (const pair of await store.transfers.suggestions(today)) {
      await store.transfers.dismiss(pair);
    }
    expect(await store.transfers.knownMoves([owner])).toMatchObject([{ accountId: nubank }]);
  });

  it('keeps shared lines in both accounts when one statement moves, and once when it returns', async () => {
    const store = await freshStore();
    const make = (name: string) => store.accounts.create({ name, kind: 'checking' });
    const right = await make('Conta');
    const wrong = await make('Outra');
    const [category] = await store.categories.list();
    const lines = [
      { on: '2026-12-10', cents: -5000, text: 'Compra - Mercado Modelo' },
      { on: '2026-12-11', cents: -700, text: 'Compra - Padaria Exemplo' },
    ];
    const first = await stageLines(store, right, lines, own);
    await store.imports.commit(first);
    const second = await stageLines(store, right, lines.slice(0, 1), own);
    await store.imports.commit(second);
    const market = (await store.transactions.list()).find((item) => item.amountCents === -5000);
    await store.transactions.update(market?.id ?? '', {
      categoryId: category?.id ?? null,
      description: 'Feira',
    });
    const start = await brief(store);
    for (const [batchId, moved] of [
      [first, lines],
      [second, lines.slice(0, 1)],
    ] as const) {
      await store.imports.moveBatch(batchId, wrong);
      const all = await store.transactions.list();
      const inAccount = (id: string) =>
        all
          .filter((item) => item.accountId === id)
          .map((item) => item.amountCents)
          .sort((a, b) => a - b);
      expect(inAccount(wrong)).toEqual(moved.map((line) => line.cents));
      expect(inAccount(right)).toEqual(
        (batchId === first ? lines.slice(0, 1) : lines).map((line) => line.cents),
      );
      expect(
        all
          .filter((item) => item.amountCents === -5000)
          .every((item) => item.description === 'Feira' && item.categoryId === category?.id),
      ).toBe(true);
      await store.imports.moveBatch(batchId, right);
      expect(await brief(store)).toEqual(start);
    }
  });

  it('brings an edited line back when its statement returns from an account that had it', async () => {
    const store = await freshStore();
    const make = (name: string) => store.accounts.create({ name, kind: 'checking' });
    const right = await make('Conta');
    const wrong = await make('Outra');
    const [category] = await store.categories.list();
    const tagId = await store.tags.create('casa');
    const line = { on: '2026-12-10', cents: -5000, text: 'Compra - Mercado Modelo' };
    await store.imports.commit(await stageLines(store, wrong, [line], own));
    const batchId = await stageLines(store, right, [line], own);
    await store.imports.commit(batchId);
    const mine = async () =>
      (await store.transactions.list()).filter((item) => item.accountId === right);
    const [saved] = await mine();
    await store.transactions.update(saved?.id ?? '', {
      categoryId: category?.id ?? null,
      description: 'Feira',
      notes: 'da semana',
    });
    await store.tags.setForTransaction(saved?.id ?? '', [tagId ?? '']);
    const edited = await mine();
    expect(edited).toMatchObject([{ description: 'Feira', notes: 'da semana' }]);
    await store.imports.moveBatch(batchId, wrong);
    expect(await brief(store)).toEqual([[wrong, -5000, false]]);
    await store.imports.moveBatch(batchId, right);
    expect(await mine()).toEqual(edited);
    expect(await store.tags.forTransaction(saved?.id ?? '')).toEqual([tagId]);
  });

  it('uses an entry typed by hand when a statement moves to its account', async () => {
    const store = await freshStore();
    const make = (name: string) => store.accounts.create({ name, kind: 'checking' });
    const right = await make('Conta');
    const wrong = await make('Outra');
    const typed = await store.transactions.create({
      accountId: right,
      categoryId: null,
      occurredOn: '2026-12-11',
      amountCents: -5000,
      description: 'Mercado',
    });
    const line = { on: '2026-12-10', cents: -5000, text: 'Compra - Mercado Modelo' };
    const batchId = await stageLines(store, wrong, [line], own);
    await store.imports.commit(batchId);
    await store.imports.moveBatch(batchId, right);
    expect((await store.transactions.list()).map((item) => item.id)).toEqual([typed]);
    await store.imports.moveBatch(batchId, wrong);
    expect(await store.transactions.list()).toHaveLength(2);
    await store.imports.moveBatch(batchId, right);
    await store.imports.revert(batchId);
    expect((await store.transactions.list()).map((item) => item.id)).toEqual([typed]);
  });

  it('leaves no other side behind when a statement moves to the account of its transfer', async () => {
    const store = await freshStore();
    const { nubank, santander } = await twoBanks(store);
    const batchId = await stageLines(store, nubank, [sentLine], own);
    await store.imports.commit(batchId);
    expect(await brief(store)).toHaveLength(2);
    await store.imports.moveBatch(batchId, santander);
    expect(await brief(store)).toEqual([[santander, -15000, false]]);
    await store.imports.moveBatch(batchId, nubank);
    expect(await store.transfers.knownMoves([owner])).toHaveLength(1);
  });

  it('keeps the edited line through an undo made in the other account', async () => {
    const store = await freshStore();
    const make = (name: string) => store.accounts.create({ name, kind: 'checking' });
    const right = await make('Conta');
    const wrong = await make('Outra');
    const line = { on: '2026-12-10', cents: -5000, text: 'Compra - Mercado Modelo' };
    await store.imports.commit(await stageLines(store, wrong, [line], own));
    const batchId = await stageLines(store, right, [line], own);
    await store.imports.commit(batchId);
    const mine = async () =>
      (await store.transactions.list()).filter((item) => item.accountId === right);
    await store.transactions.update((await mine())[0]?.id ?? '', { description: 'Feira' });
    const edited = await mine();
    await store.imports.moveBatch(batchId, wrong);
    await store.imports.revert(batchId);
    await store.imports.commit(batchId);
    await store.imports.moveBatch(batchId, right);
    expect(await mine()).toEqual(edited);
  });

  it('keeps what an account shows when one of two statements with the line leaves', async () => {
    const store = await freshStore();
    const make = (name: string) => store.accounts.create({ name, kind: 'checking' });
    const right = await make('Conta');
    const wrong = await make('Outra');
    const line = { on: '2026-12-10', cents: -5000, text: 'Compra - Mercado Modelo' };
    const first = await stageLines(store, right, [line], own);
    await store.imports.commit(first);
    const second = await stageLines(store, wrong, [line], own);
    await store.imports.commit(second);
    await store.imports.moveBatch(second, right);
    const [shown] = await store.transactions.list();
    await store.transactions.update(shown?.id ?? '', { description: 'Feira' });
    await store.imports.moveBatch(first, wrong);
    expect((await store.transactions.list()).map((item) => item.description)).toEqual([
      'Feira',
      'Feira',
    ]);
  });

  it('gives a transfer one other side while its statement is in two accounts', async () => {
    const store = await freshStore();
    const { nubank, santander } = await twoBanks(store);
    const elsewhere = await store.accounts.create({ name: 'Outra', kind: 'checking' });
    await store.imports.commit(await stageLines(store, nubank, [sentLine], own));
    const twice = await stageLines(store, elsewhere, [sentLine], own);
    await store.imports.commit(twice);
    const both = [
      [elsewhere, -15000, false],
      [nubank, -15000, true],
      [santander, 15000, true],
    ];
    expect(await brief(store)).toEqual(both);
    expect(await store.transfers.knownMoves([owner])).toEqual([]);
    expect(await store.transfers.suggestions(today)).toEqual([]);
    await store.imports.moveBatch(twice, nubank);
    expect(await brief(store)).toEqual(both.slice(1));
    await store.imports.moveBatch(twice, elsewhere);
    expect(await brief(store)).toEqual(both);
  });

  it('returns a transfer to the line that had it when its statement comes back', async () => {
    const store = await freshStore();
    const { nubank, santander } = await twoBanks(store);
    const elsewhere = await store.accounts.create({ name: 'Outra', kind: 'checking' });
    const first = await stageLines(store, nubank, [sentLine], own);
    await store.imports.commit(first);
    await store.imports.commit(await stageLines(store, elsewhere, [sentLine], own));
    const start = await brief(store);
    await store.imports.moveBatch(first, elsewhere);
    expect(await brief(store)).toEqual([
      [elsewhere, -15000, true],
      [santander, 15000, true],
    ]);
    await store.imports.moveBatch(first, nubank);
    expect(await brief(store)).toEqual(start);
    await store.imports.revert(first);
    expect(await brief(store)).toEqual([[elsewhere, -15000, false]]);
    expect(await store.transfers.knownMoves([owner])).toHaveLength(1);
  });

  it('asks if an entry typed days apart is the same purchase after a statement moves', async () => {
    const store = await freshStore();
    const make = (name: string) => store.accounts.create({ name, kind: 'checking' });
    const right = await make('Conta');
    const wrong = await make('Outra');
    const [food, home] = (await store.categories.list()).filter((item) => item.kind === 'expense');
    const typed = await store.transactions.create({
      accountId: right,
      categoryId: null,
      occurredOn: '2026-12-08',
      amountCents: -5000,
      description: 'Mercado do mês',
      notes: 'com a Ana',
    });
    const parts = [
      { categoryId: food?.id ?? '', amountCents: -3000 },
      { categoryId: home?.id ?? '', amountCents: -2000 },
    ];
    await store.transactions.setSplits(typed, parts);
    const line = { on: '2026-12-11', cents: -5500, text: 'Compra - Mercado Modelo' };
    const batchId = await stageLines(store, wrong, [line], own);
    await store.imports.commit(batchId);
    expect(await store.imports.samePurchases()).toEqual([]);
    await store.imports.moveBatch(batchId, right);
    const [asked] = await store.imports.samePurchases();
    expect(asked).toMatchObject({
      amountCents: -5500,
      planned: { description: 'Mercado do mês', amountCents: -5000 },
    });
    const rowId = asked?.rowId ?? '';
    const before = await store.transactions.list();

    await store.imports.keepPurchasesApart(rowId);
    expect(await store.imports.samePurchases()).toEqual([]);
    await store.imports.keepPurchasesApart(rowId, false);

    const joined = await store.imports.joinPurchase(rowId);
    const kept = await store.transactions.list();
    expect(kept).toMatchObject([
      {
        accountId: right,
        occurredOn: '2026-12-11',
        amountCents: -5500,
        description: 'Mercado do mês',
        notes: 'com a Ana',
      },
    ]);
    expect(kept[0]?.splits.map((part) => part.amountCents).sort()).toEqual([-2200, -3300]);
    if (joined) {
      await store.imports.undoJoinPurchase(joined);
    }
    expect(await store.transactions.list()).toEqual(before);
    expect(await store.imports.samePurchases()).toHaveLength(1);

    await store.imports.joinPurchase(rowId);
    await store.imports.moveBatch(batchId, wrong);
    expect(await brief(store)).toEqual([
      [wrong, -5500, false],
      [right, -5000, false],
    ]);
    await store.imports.moveBatch(batchId, right);
    expect(await brief(store)).toEqual([[right, -5500, false]]);
    await store.imports.revert(batchId);
    expect((await store.transactions.list()).map((item) => item.id)).toEqual([typed]);
  });

  it.each([false, true])(
    'moves the fee of a transfer with its statement (line already there: %s)',
    async (isThere) => {
      const store = await freshStore();
      const { nubank, santander } = await twoBanks(store);
      const elsewhere = await store.accounts.create({ name: 'Outra', kind: 'checking' });
      const pix = { on: '2026-12-10', cents: -10400, text: 'Pix no Crédito' };
      const credit = { on: '2026-12-10', cents: 10000, text: 'Crédito em conta' };
      if (isThere) {
        await store.imports.commit(await stageLines(store, elsewhere, [pix], own));
      }
      const batchId = await stageLines(store, nubank, [pix], own);
      await store.imports.commit(batchId);
      await store.imports.commit(await stageLines(store, santander, [credit], own));
      const all = await store.transactions.list();
      const idOf = (accountId: string) => all.find((item) => item.accountId === accountId)?.id;
      await store.transfers.pair(idOf(nubank) ?? '', idOf(santander) ?? '', { feeCents: 400 });
      const totals = async () => {
        const list = await store.transactions.list();
        return [nubank, elsewhere, santander].map((accountId) =>
          list
            .filter((item) => item.accountId === accountId)
            .reduce((sum, item) => sum + item.amountCents, 0),
        );
      };
      const start = [-10400, isThere ? -10400 : 0, 10000];
      expect(await totals()).toEqual(start);
      await store.imports.moveBatch(batchId, elsewhere);
      expect(await totals()).toEqual([0, -10400, 10000]);
      await store.imports.moveBatch(batchId, nubank);
      expect(await totals()).toEqual(start);
    },
  );

  it('keeps the amount and date corrected by hand in the copy another statement gets', async () => {
    const store = await freshStore();
    const make = (name: string) => store.accounts.create({ name, kind: 'checking' });
    const right = await make('Conta');
    const wrong = await make('Outra');
    const line = { on: '2026-12-10', cents: -5000, text: 'Compra - Mercado Modelo' };
    const first = await stageLines(store, right, [line], own);
    await store.imports.commit(first);
    await store.imports.commit(await stageLines(store, right, [line], own));
    const [shown] = await store.transactions.list();
    const fixed = { amountCents: -6000, occurredOn: '2026-12-11' };
    await store.transactions.update(shown?.id ?? '', fixed);
    await store.imports.moveBatch(first, wrong);
    expect(await store.transactions.list()).toMatchObject([fixed, fixed]);
  });

  it('keeps a corrected and ignored line that way when it is the same purchase', async () => {
    const store = await freshStore();
    const make = (name: string) => store.accounts.create({ name, kind: 'checking' });
    const right = await make('Conta');
    const wrong = await make('Outra');
    await store.transactions.create({
      accountId: right,
      categoryId: null,
      occurredOn: '2026-12-08',
      amountCents: -5000,
      description: 'Mercado do mês',
    });
    const line = { on: '2026-12-11', cents: -5500, text: 'Compra - Mercado Modelo' };
    const batchId = await stageLines(store, wrong, [line], own);
    await store.imports.commit(batchId);
    const saved = (await store.transactions.list()).find((item) => item.accountId === wrong);
    const fixed = { amountCents: -6000, occurredOn: '2026-12-12' };
    await store.transactions.update(saved?.id ?? '', fixed);
    await store.transactions.setExcluded(saved?.id ?? '', true);
    await store.imports.moveBatch(batchId, right);
    const [asked] = await store.imports.samePurchases();
    await store.imports.joinPurchase(asked?.rowId ?? '');
    expect(await store.transactions.list()).toMatchObject([
      { ...fixed, description: 'Mercado do mês', excluded: true },
    ]);
  });

  it('keeps the corrected amount of a transfer in the copy another statement gets', async () => {
    const store = await freshStore();
    const { nubank, santander } = await twoBanks(store);
    const elsewhere = await store.accounts.create({ name: 'Outra', kind: 'checking' });
    const first = await stageLines(store, nubank, [sentLine], own);
    await store.imports.commit(first);
    await store.imports.commit(await stageLines(store, nubank, [sentLine], own));
    const sent = (await store.transactions.list()).find((item) => item.accountId === nubank);
    await store.transactions.update(sent?.id ?? '', { amountCents: -16000 });
    await store.imports.moveBatch(first, elsewhere);
    expect(await brief(store)).toEqual([
      [nubank, -16000, false],
      [elsewhere, -16000, true],
      [santander, 15000, true],
    ]);
  });

  it.each(['paired', 'alone'])(
    'gives a transfer one other side after the %s copy is corrected by hand',
    async (corrected) => {
      const store = await freshStore();
      const { nubank } = await twoBanks(store);
      const elsewhere = await store.accounts.create({ name: 'Outra', kind: 'checking' });
      const first = await stageLines(store, nubank, [sentLine], own);
      await store.imports.commit(first);
      await store.imports.commit(await stageLines(store, elsewhere, [sentLine], own));
      const copy = (await store.transactions.list()).find(
        (item) => item.accountId === (corrected === 'paired' ? nubank : elsewhere),
      );
      const fixed = { occurredOn: '2026-12-12', amountCents: -15100 };
      await store.transactions.update(copy?.id ?? '', fixed);
      expect(await store.transfers.knownMoves([owner])).toEqual([]);
      expect(await store.transfers.suggestions(today)).toEqual([]);
    },
  );

  it('gives a transfer one other side in a device that did not import the statements', async () => {
    const store = await freshStore();
    const { nubank } = await twoBanks(store);
    const elsewhere = await store.accounts.create({ name: 'Outra', kind: 'checking' });
    await store.imports.commit(await stageLines(store, nubank, [sentLine], own));
    await store.imports.commit(await stageLines(store, elsewhere, [sentLine], own));
    await driver?.batch([
      { sql: 'DELETE FROM import_rows' },
      { sql: 'DELETE FROM import_batches' },
    ]);
    expect(await store.transfers.knownMoves([owner])).toEqual([]);
    const third = await store.accounts.create({ name: 'Terceira', kind: 'checking' });
    await store.imports.commit(await stageLines(store, third, [sentLine], own));
    expect((await store.transactions.list()).filter((item) => item.amountCents > 0)).toHaveLength(
      1,
    );
  });

  it('moves the fee of a transfer when its line changes account by hand', async () => {
    const store = await freshStore();
    const { nubank, santander } = await twoBanks(store);
    const elsewhere = await store.accounts.create({ name: 'Outra', kind: 'checking' });
    const pix = { on: '2026-12-10', cents: -10400, text: 'Pix no Crédito' };
    const credit = { on: '2026-12-10', cents: 10000, text: 'Crédito em conta' };
    await store.imports.commit(await stageLines(store, nubank, [pix], own));
    await store.imports.commit(await stageLines(store, santander, [credit], own));
    await confirmTransfers(store);
    const sent = (await store.transactions.list()).find((item) => item.amountCents === -10000);
    await store.transactions.update(sent?.id ?? '', { accountId: elsewhere });
    expect(await brief(store)).toEqual([
      [elsewhere, -10000, true],
      [elsewhere, -400, false],
      [santander, 10000, true],
    ]);
  });

  it('imports a purchase of the same value as the fee of a transfer', async () => {
    const store = await freshStore();
    const { nubank, santander } = await twoBanks(store);
    const pix = { on: '2026-12-10', cents: -10400, text: 'Pix no Crédito' };
    const credit = { on: '2026-12-10', cents: 10000, text: 'Crédito em conta' };
    await store.imports.commit(await stageLines(store, nubank, [pix], own));
    await store.imports.commit(await stageLines(store, santander, [credit], own));
    await confirmTransfers(store);
    const coffee = { on: '2026-12-11', cents: -400, text: 'Compra - Cafe Modelo' };
    await store.imports.commit(await stageLines(store, nubank, [coffee], own));
    const small = (await store.transactions.list()).filter((item) => item.amountCents === -400);
    expect(small).toHaveLength(2);
  });

  it('leaves the fee alone when a transfer is saved in the same account', async () => {
    const store = await freshStore();
    const { nubank, santander } = await twoBanks(store);
    const pix = { on: '2026-12-10', cents: -10400, text: 'Pix no Crédito' };
    const credit = { on: '2026-12-10', cents: 10000, text: 'Crédito em conta' };
    await store.imports.commit(await stageLines(store, nubank, [pix], own));
    await store.imports.commit(await stageLines(store, santander, [credit], own));
    await confirmTransfers(store);
    const all = await store.transactions.list();
    const idOf = (cents: number) => all.find((item) => item.amountCents === cents)?.id ?? '';
    const written = async () =>
      (await driver?.select('SELECT updated_at FROM transactions WHERE id = ?', [idOf(-400)])) ??
      [];
    const before = await written();
    await store.transactions.update(idOf(-10000), { description: 'Oi', accountId: nubank });
    expect(await written()).toEqual(before);
  });

  it('is no transfer when a line goes by hand to the account of its other side', async () => {
    const store = await freshStore();
    const { nubank, santander } = await twoBanks(store);
    const pix = { on: '2026-12-10', cents: -10400, text: 'Pix no Crédito' };
    const credit = { on: '2026-12-10', cents: 10000, text: 'Crédito em conta' };
    await store.imports.commit(await stageLines(store, nubank, [pix, sentLine], own));
    await store.imports.commit(await stageLines(store, santander, [credit], own));
    await confirmTransfers(store);
    for (const amountCents of [-10000, -15000]) {
      const line = (await store.transactions.list()).find(
        (item) => item.amountCents === amountCents,
      );
      await store.transactions.update(line?.id ?? '', { amountCents, accountId: santander });
    }
    expect(await brief(store)).toEqual([
      [santander, -15000, false],
      [santander, -10400, false],
      [santander, 10000, false],
    ]);
  });

  it('keeps both sides typed by hand when one goes to the account of the other', async () => {
    const store = await freshStore();
    const { nubank, santander } = await twoBanks(store);
    const type = (accountId: string, amountCents: number) =>
      store.transactions.create({
        accountId,
        categoryId: null,
        occurredOn: '2026-12-10',
        amountCents,
        description: 'Reserva',
      });
    const out = await type(nubank, -7000);
    await store.transfers.pair(out, await type(santander, 7000));
    await store.transactions.update(out, { accountId: santander });
    expect(await brief(store)).toEqual([
      [santander, -7000, false],
      [santander, 7000, false],
    ]);
  });

  describe('the other side made from the inbox', () => {
    const paid = { on: '2026-12-10', cents: -90000, text: 'Pagamento de fatura' };
    const payBill = async (store: LumeStore) => {
      const { nubank } = await twoBanks(store);
      const card = await store.accounts.create({ name: 'Cartão', kind: 'credit_card' });
      const statement = await stageLines(store, nubank, [paid], own);
      await store.imports.commit(statement);
      const [bill] = await store.transfers.billPayments(today);
      await store.transfers.payBill(bill?.transactionId ?? '', card);
      expect(await brief(store)).toEqual([
        [nubank, -90000, true],
        [card, 90000, true],
      ]);
      return { nubank, card, statement, lineId: bill?.transactionId ?? '' };
    };

    it('goes away with the statement and the bill is asked about again', async () => {
      const store = await freshStore();
      const { nubank, statement } = await payBill(store);
      await store.imports.revert(statement);
      expect(await brief(store)).toEqual([]);
      await store.imports.commit(statement);
      expect(await brief(store)).toEqual([[nubank, -90000, false]]);
      expect(await store.transfers.billPayments(today)).toHaveLength(1);
    });

    it.each([true, false])(
      'goes away when the statement moves to its account (line already there: %s)',
      async (isThere) => {
        const store = await freshStore();
        const { card, statement } = await payBill(store);
        if (isThere) {
          await store.imports.commit(await stageLines(store, card, [paid], own));
        }
        await store.imports.moveBatch(statement, card);
        expect(await brief(store)).toEqual([[card, -90000, false]]);
      },
    );

    it.each(['by hand', 'with the statement', 'with the statement, line already there'])(
      'stays when the statement of the card has it and the line moves %s',
      async (how) => {
        const store = await freshStore();
        const { card, statement, lineId } = await payBill(store);
        const received = { on: paid.on, cents: 90000, text: 'Pagamento recebido' };
        const isThere = how.endsWith('there');
        const lines = isThere ? [received, paid] : [received];
        await store.imports.commit(await stageLines(store, card, lines, own));
        if (how === 'by hand') {
          await store.transactions.update(lineId, { accountId: card });
        } else {
          await store.imports.moveBatch(statement, card);
        }
        expect(await brief(store)).toEqual([
          [card, -90000, false],
          [card, 90000, false],
        ]);
      },
    );

    it('goes away when the imported line moves by hand', async () => {
      const store = await freshStore();
      const { card, lineId } = await payBill(store);
      await store.transactions.update(lineId, { accountId: card });
      expect(await brief(store)).toEqual([[card, -90000, false]]);
    });

    it('goes away when a line typed by hand moves', async () => {
      const store = await freshStore();
      const { nubank } = await twoBanks(store);
      const lineId = await store.transactions.create({
        accountId: nubank,
        categoryId: null,
        occurredOn: '2026-12-10',
        amountCents: -7000,
        description: 'Aplicação RDB',
      });
      const names = { savings: 'Guardado', creditCard: 'Cartão' };
      const applied = await store.transfers.applyMoves([lineId], names, [owner]);
      const savings = applied.accountIds[0] ?? '';
      expect(await brief(store)).toEqual([
        [nubank, -7000, true],
        [savings, 7000, true],
      ]);
      await store.transactions.update(lineId, { accountId: savings });
      expect(await brief(store)).toEqual([[savings, -7000, false]]);
    });
  });

  it('keeps the category of a line while the other statement with it comes and goes', async () => {
    const store = await freshStore();
    const { nubank } = await twoBanks(store);
    const elsewhere = await store.accounts.create({ name: 'Outra', kind: 'checking' });
    const [category] = await store.categories.list();
    const first = await stageLines(store, nubank, [sentLine], own);
    await store.imports.commit(first);
    await store.imports.commit(await stageLines(store, elsewhere, [sentLine], own));
    const copy = async () =>
      (await store.transactions.list()).find((item) => item.accountId === elsewhere);
    const categoryId = category?.id ?? '';
    await store.transactions.update((await copy())?.id ?? '', { categoryId });
    await store.imports.moveBatch(first, elsewhere);
    expect(await copy()).toMatchObject({ isTransfer: true });
    await store.imports.moveBatch(first, nubank);
    expect(await copy()).toMatchObject({ isTransfer: false, categoryId });
  });

  it('gives a planned entry back while its statement is in another account', async () => {
    const store = await freshStore(Date.UTC(2026, 10, 25, 12));
    const make = (name: string) => store.accounts.create({ name, kind: 'checking' });
    const right = await make('Conta');
    const wrong = await make('Outra');
    await store.transactions.create({
      accountId: right,
      categoryId: null,
      occurredOn: '2026-12-10',
      amountCents: -5000,
      description: 'Mercado Modelo',
    });
    const line = { on: '2026-12-12', cents: -5000, text: 'Compra - Mercado Modelo' };
    const batchId = await stageLines(store, right, [line], own);
    await store.imports.commit(batchId);
    const sources = async () =>
      (await store.transactions.list()).map((item) => [item.accountId, item.source]).sort();
    await store.imports.moveBatch(batchId, wrong);
    expect(await sources()).toEqual(
      [
        [right, 'manual'],
        [wrong, 'import'],
      ].sort(),
    );
    await store.imports.moveBatch(batchId, right);
    expect(await sources()).toEqual([[right, 'import']]);
    await store.imports.revert(batchId);
    expect(await sources()).toEqual([[right, 'manual']]);
  });

  it('offers the transfer, not another expense of the same value, to replace the stand-in', async () => {
    const store = await freshStore();
    const { nubank, santander } = await twoBanks(store);
    const sent = await stageLines(
      store,
      santander,
      [
        { on: '2026-12-14', cents: -15000, text: 'Pix enviado Empresa Ficticia' },
        { on: '2026-12-14', cents: -15000, text: `Pix enviado ${owner}` },
      ],
      { period: december },
    );
    await store.imports.commit(sent);
    const received = await stageLines(
      store,
      nubank,
      [{ on: '2026-12-14', cents: 15000, text: `Transferência recebida pelo Pix - ${owner}` }],
      { period: december },
    );
    await store.imports.commit(received);
    await confirmTransfers(store);
    const all = await store.transactions.list();
    expect(all).toHaveLength(3);
    expect(all.filter((item) => !item.isTransfer)).toMatchObject([
      { accountId: santander, description: expect.stringContaining('Empresa') as string },
    ]);
  });

  it.each([true, false])(
    'keeps a transfer a transfer when the other statement is undone (opened together: %s)',
    async (together) => {
      const store = await freshStore();
      const { nubank, santander } = await twoBanks(store);
      const open = () =>
        stageLines(store, nubank, [{ on: '2026-12-14', cents: -15000, text: toSantander }], {
          period: december,
        });
      const early = together ? await open() : null;
      const received = await stageLines(
        store,
        santander,
        [{ on: '2026-12-14', cents: 15000, text: `Pix recebido ${owner}` }],
        { period: december },
      );
      await store.imports.commit(received);
      const sent = early ?? (await open());
      expect(await store.imports.listRows(sent)).toMatchObject([{ transferAccountId: null }]);
      await store.imports.revert(received);
      await store.imports.discard(received);
      expect(await store.imports.listRows(sent)).toMatchObject([{ transferAccountId: santander }]);
      await store.imports.commit(sent);
      expect(summarizeMonth(await store.transactions.list(), year).expenseCents).toBe(0);
    },
  );

  it.each([
    [0, 1],
    [1, 0],
  ])('gives a planned entry back once both statements are undone (%i, %i)', async (...undone) => {
    const store = await freshStore(Date.UTC(2026, 10, 25, 12));
    const accountId = await store.accounts.create({ name: 'Conta', kind: 'checking' });
    const plannedId = await store.transactions.create({
      accountId,
      categoryId: null,
      occurredOn: '2026-12-10',
      amountCents: -5000,
      description: 'Mercado Modelo',
    });
    const text = 'Compra - Mercado Modelo';
    const batches = [
      await stageLines(store, accountId, [{ on: '2026-12-10', cents: -5000, text }]),
      await stageLines(store, accountId, [{ on: '2026-12-12', cents: -5000, text }]),
    ];
    await store.imports.commit(batches[1] ?? '');
    await store.imports.commit(batches[0] ?? '');
    for (const index of undone) {
      await store.imports.revert(batches[index] ?? '');
    }
    expect((await store.transactions.list()).map((item) => item.id)).toEqual([plannedId]);
  });

  it.each(['savings', 'checking', 'together'])(
    'counts money put aside once when %s comes first',
    async (first) => {
      const store = await freshStore();
      const accountId = await store.accounts.create({ name: 'Conta', kind: 'checking' });
      const savingsId = await store.accounts.create({ name: 'Guardado', kind: 'savings' });
      const openSavings = () =>
        stageLines(store, savingsId, [{ on: '2026-12-14', cents: 1000, text: 'Aplicação RDB' }], {
          period: december,
        });
      const openChecking = () =>
        stageLines(store, accountId, [{ on: '2026-12-14', cents: -1000, text: 'Aplicação RDB' }], {
          period: december,
        });
      if (first === 'checking') {
        await store.imports.commit(await openChecking());
        await store.imports.commit(await openSavings());
      } else {
        const early = first === 'together' ? await openChecking() : null;
        await store.imports.commit(await openSavings());
        await store.imports.commit(early ?? (await openChecking()));
      }
      await confirmTransfers(store);
      const all = await store.transactions.list();
      expect(all.map((item) => item.amountCents).sort()).toEqual([-1000, 1000]);
      expect(all.every((item) => item.isTransfer)).toBe(true);
    },
  );

  const received = { on: '2026-12-14', cents: 15000, text: `Pix recebido ${owner}` };
  const sentLine = { on: '2026-12-14', cents: -15000, text: toSantander };
  const own = { period: december };
  const brief = async (store: LumeStore) =>
    (await store.transactions.list())
      .map((item) => [item.accountId, item.amountCents, item.isTransfer] as const)
      .sort((a, b) => a[1] - b[1] || Number(a[2]) - Number(b[2]));

  it('keeps the line of a confirmed statement when the one that brought it is undone', async () => {
    const store = await freshStore();
    const { nubank, santander } = await twoBanks(store);
    const both = [
      [nubank, -15000, true],
      [santander, 15000, true],
    ];
    const sent = await stageLines(store, nubank, [sentLine], own);
    await store.imports.commit(sent);
    const other = await stageLines(store, santander, [received], own);
    await store.imports.commit(other);
    expect(await brief(store)).toEqual(both);

    await store.imports.revert(sent);
    expect(await brief(store)).toEqual([[santander, 15000, false]]);
    await store.imports.commit(sent);
    await confirmTransfers(store);
    expect(await brief(store)).toEqual(both);

    await store.imports.revert(sent);
    await store.imports.discard(sent);
    await store.imports.commit(await stageLines(store, nubank, [sentLine], own));
    await confirmTransfers(store);
    expect(await brief(store)).toEqual(both);

    await store.imports.revert(other);
    expect(await brief(store)).toEqual([[nubank, -15000, false]]);
  });

  it('pairs again a statement undone and imported anew', async () => {
    const store = await freshStore();
    const { nubank, santander } = await twoBanks(store);
    const other = await stageLines(store, santander, [received], own);
    await store.imports.commit(other);
    await store.imports.commit(await stageLines(store, nubank, [sentLine], own));
    await confirmTransfers(store);
    await store.imports.revert(other);
    await store.imports.discard(other);
    expect(await store.transfers.knownMoves([owner])).toHaveLength(1);

    await store.imports.commit(await stageLines(store, santander, [received], own));
    await confirmTransfers(store);
    expect(await brief(store)).toEqual([
      [nubank, -15000, true],
      [santander, 15000, true],
    ]);
  });

  it('keeps lines and transfers that an overlapping statement also has', async () => {
    const store = await freshStore();
    const { nubank, santander } = await twoBanks(store);
    const market = { on: '2026-12-10', cents: -5000, text: 'Compra - Mercado Modelo' };
    const lines = [market, sentLine];
    const first = await stageLines(store, nubank, lines, own);
    await store.imports.commit(first);
    const second = await stageLines(store, nubank, lines, own);
    await store.imports.commit(second);
    const all = [
      [nubank, -15000, true],
      [nubank, -5000, false],
      [santander, 15000, true],
    ];
    await store.imports.revert(first);
    expect(await brief(store)).toEqual(all);
    await store.imports.commit(first);
    expect(await brief(store)).toEqual(all);
    await store.imports.revert(second);
    expect(await brief(store)).toEqual(all);
    await store.imports.revert(first);
    expect(await store.transactions.list()).toEqual([]);
  });

  it('keeps income of the same value when the own transfer is not in the file', async () => {
    const store = await freshStore();
    const { nubank, santander } = await twoBanks(store);
    await store.imports.commit(
      await stageLines(store, nubank, [{ ...sentLine, on: '2026-11-30' }], {
        period: { start: '2026-11-01', end: '2026-12-01' },
      }),
    );
    const company = { on: '2026-12-02', cents: 15000, text: 'Pix recebido Empresa Ficticia' };
    await store.imports.commit(await stageLines(store, santander, [company], own));
    expect(await brief(store)).toEqual([
      [nubank, -15000, true],
      [santander, 15000, false],
      [santander, 15000, true],
    ]);
  });

  it('gives a planned entry back only when no confirmed statement has its line', async () => {
    const store = await freshStore(Date.UTC(2026, 10, 25, 12));
    const accountId = await store.accounts.create({ name: 'Conta', kind: 'checking' });
    const plannedId = await store.transactions.create({
      accountId,
      categoryId: null,
      occurredOn: '2026-12-10',
      amountCents: -5000,
      description: 'Mercado Modelo',
    });
    const line = { on: '2026-12-12', cents: -5000, text: 'Compra - Mercado Modelo' };
    const first = await stageLines(store, accountId, [line], own);
    await store.imports.commit(first);
    const second = await stageLines(store, accountId, [line], own);
    await store.imports.commit(second);
    await store.imports.revert(first);
    expect(await store.transactions.list()).toMatchObject([{ source: 'import' }]);
    await store.imports.revert(second);
    expect((await store.transactions.list()).map((item) => item.id)).toEqual([plannedId]);
  });

  it.each([true, false])(
    'asks again about money put aside when the savings statement is undone (paired: %s)',
    async (paired) => {
      const store = await freshStore();
      const accountId = await store.accounts.create({ name: 'Conta', kind: 'checking' });
      const savingsId = await store.accounts.create({ name: 'Guardado', kind: 'savings' });
      const text = 'Aplicação RDB';
      const put = (id: string, cents: number) =>
        stageLines(store, id, [{ on: '2026-12-14', cents, text }], own);
      const savings = await put(savingsId, 1000);
      await store.imports.commit(savings);
      await store.imports.commit(await put(accountId, -1000));
      expect(await store.transfers.knownMoves([owner])).toEqual([]);
      if (paired) {
        await confirmTransfers(store);
      }
      await store.imports.revert(savings);
      const moves = await store.transfers.knownMoves([owner]);
      expect(moves).toMatchObject([{ accountId, move: 'savings' }]);
      await store.transfers.applyMoves(
        moves.map((move) => move.transactionId),
        { savings: 'Guardado', creditCard: 'Cartão' },
        [owner],
      );
      expect(await brief(store)).toEqual([
        [accountId, -1000, true],
        [savingsId, 1000, true],
      ]);
    },
  );

  it('puts a kept line in the account of the statement that keeps it', async () => {
    const store = await freshStore();
    const right = await store.accounts.create({ name: 'Conta', kind: 'checking' });
    const wrong = await store.accounts.create({ name: 'Outra', kind: 'checking' });
    const line = { on: '2026-12-10', cents: -5000, text: 'Compra - Mercado Modelo' };
    const first = await stageLines(store, right, [line], own);
    await store.imports.commit(first);
    await store.imports.commit(await stageLines(store, right, [line], own));
    await store.imports.moveBatch(first, wrong);
    await store.imports.revert(first);
    expect(await brief(store)).toEqual([[right, -5000, false]]);
  });

  it('counts a rule once for a line that two statements have', async () => {
    const store = await freshStore();
    const accountId = await store.accounts.create({ name: 'Conta', kind: 'checking' });
    const [category] = await store.categories.list();
    await store.rules.create({
      categoryId: category?.id ?? '',
      matchField: 'description',
      matchType: 'contains',
      pattern: 'mercado modelo',
    });
    const hits = async () => (await store.rules.list()).map((rule) => rule.hits);
    const buy = (on: string) => ({ on, cents: -5000, text: 'Compra - Mercado Modelo' });
    await store.imports.commit(await stageLines(store, accountId, [buy('2026-12-01')], own));
    const first = await stageLines(store, accountId, [buy('2026-12-10')], own);
    await store.imports.commit(first);
    const second = await stageLines(store, accountId, [buy('2026-12-10')], own);
    await store.imports.commit(second);
    expect(await hits()).toEqual([2]);
    await store.imports.revert(first);
    expect(await hits()).toEqual([2]);
    await store.imports.revert(second);
    expect(await hits()).toEqual([1]);
  });

  it('does not make the other side again for a line freed by an undone statement', async () => {
    const store = await freshStore();
    const { nubank, santander } = await twoBanks(store);
    const first = await stageLines(store, nubank, [sentLine], own);
    await store.imports.commit(first);
    const second = await stageLines(store, nubank, [sentLine], own);
    await store.imports.commit(await stageLines(store, santander, [received], own));
    await store.imports.revert(first);
    await store.imports.commit(second);
    await confirmTransfers(store);
    expect(await brief(store)).toEqual([
      [nubank, -15000, true],
      [santander, 15000, true],
    ]);
  });

  describe('any order of opening, confirming and undoing', () => {
    const fromSantander = `Transferência recebida pelo Pix - ${owner} - BCO SANTANDER (BRASIL) S.A. (0033)`;
    const nubankLines: Line[] = [
      { on: '2026-12-03', cents: -2000, text: 'Compra - Padaria Exemplo' },
      { on: '2026-12-05', cents: -7000, text: 'Aplicação RDB' },
      { on: '2026-12-09', cents: -15000, text: toSantander },
      { on: '2026-12-11', cents: -10400, text: 'Pix no Crédito' },
      { on: '2026-12-12', cents: -5000, text: 'Compra - Mercado Modelo' },
      { on: '2026-12-13', cents: 30000, text: fromSantander },
      { on: '2026-12-18', cents: -9000, text: 'Compra - Farmacia Ficticia' },
      { on: '2026-12-19', cents: -4000, text: 'Aplicação RDB' },
    ];
    const santanderLines: Line[] = [
      { on: '2026-12-09', cents: 15000, text: `Pix recebido ${owner}` },
      { on: '2026-12-10', cents: 15000, text: 'Pix recebido Empresa Ficticia' },
      { on: '2026-12-11', cents: 10000, text: 'Crédito em conta' },
      { on: '2026-12-13', cents: -30000, text: `Pix enviado ${owner}` },
      { on: '2026-12-17', cents: -1100, text: 'Compra Livraria Teste' },
    ];
    const savingsLines: Line[] = [
      { on: '2026-12-05', cents: 7000, text: 'Aplicação RDB' },
      { on: '2026-12-19', cents: 4000, text: 'Aplicação RDB' },
    ];
    const ownAmounts = new Set([7000, 15000, 30000, 4000]);
    const withFee = new Set([-10400, -10000, -400, 10000]);
    const within = (on: IsoDate, range: DateRange) => on >= range.start && on < range.end;
    const amounts = (items: readonly { amountCents: number }[]) =>
      items.map((item) => item.amountCents).sort((a, b) => a - b);

    // The first ones, plus those that found a bug.
    const seeds = [
      ...Array.from({ length: 60 }, (_, index) => index + 1),
      ...[68, 86, 166, 205, 374, 521, 562, 693],
    ];

    async function live(seed: number, planned: boolean) {
      const roll = dice(seed);
      const pick = (count: number) => Math.floor((roll(0, 999999) * count) / 1000000);
      const store = await freshStore(Date.UTC(2026, 10, 25, 12));
      const { nubank, santander } = await twoBanks(store);
      const savings = await store.accounts.create({ name: 'Guardado', kind: 'savings' });
      if (planned) {
        await store.transactions.create({
          accountId: nubank,
          categoryId: null,
          occurredOn: '2026-12-10',
          amountCents: -5000,
          description: 'Mercado Modelo',
        });
      }
      const elsewhere = await store.accounts.create({ name: 'Outra', kind: 'checking' });
      await store.transactions.create({
        accountId: elsewhere,
        categoryId: null,
        occurredOn: '2026-12-04',
        amountCents: -2000,
        description: 'Padaria',
      });
      await store.transactions.create({
        accountId: elsewhere,
        categoryId: null,
        occurredOn: '2026-12-15',
        amountCents: -8800,
        description: 'Farmacia',
      });
      const start = await store.transactions.list();
      const early = { start: '2026-12-01', end: '2026-12-16' };
      const late = { start: '2026-12-08', end: '2026-12-22' };
      const file = (accountId: string, lines: Line[], period: DateRange) => ({
        accountId,
        period,
        lines: lines.filter((line) => within(line.on, period)),
        batchId: null as string | null,
        confirmed: false,
      });
      const files = [
        file(nubank, nubankLines, early),
        file(nubank, nubankLines, late),
        file(santander, santanderLines, december),
        file(savings, savingsLines, december),
      ];
      const steps: string[] = [];

      const kept = async () =>
        (await store.transactions.list())
          .filter((item) => !ownAmounts.has(Math.abs(item.amountCents)))
          .filter((item) => !withFee.has(item.amountCents))
          .map((item) =>
            [item.accountId, item.occurredOn, item.amountCents, item.description].join('|'),
          )
          .sort();

      const check = async () => {
        const trail = `seed ${seed}: ${steps.join(', ')}`;
        const all = await store.transactions.list();
        for (const accountId of [nubank, elsewhere, santander, savings]) {
          const confirmed = files.filter((item) => item.confirmed && item.accountId === accountId);
          const lines = new Set(
            confirmed.flatMap((item) => item.lines.map((line) => JSON.stringify(line))),
          );
          const wanted = [...lines].map((line) => ({
            amountCents: (JSON.parse(line) as Line).cents,
          }));
          const saved = all.filter(
            (item) =>
              item.accountId === accountId &&
              confirmed.some((statement) => within(item.occurredOn, statement.period)) &&
              !start.some((entry) => entry.id === item.id && !lines.size),
          );
          const waiting = saved.filter(
            (item) =>
              start.some((entry) => entry.id === item.id) &&
              !wanted.some((line) => line.amountCents === item.amountCents),
          );
          // A fee split from its transfer counts as the one line the bank has.
          const fee = saved.find((item) => item.amountCents === -400);
          const whole = saved.flatMap((item) => {
            const isCharged = fee && item.amountCents === -10000;
            return waiting.includes(item) || item === fee
              ? []
              : [{ amountCents: isCharged ? -10400 : item.amountCents }];
          });
          expect(amounts(fee && !whole.length ? [fee] : whole), trail).toEqual(amounts(wanted));
        }
        const asked = new Set([
          ...(await store.transfers.suggestions(today)).flatMap((pair) => [
            pair.outgoingId,
            pair.incomingId,
          ]),
          ...(await store.transfers.knownMoves([owner])).map((move) => move.transactionId),
        ]);
        const forgotten = all.filter(
          (item) =>
            item.accountId !== savings &&
            !item.isTransfer &&
            ownAmounts.has(Math.abs(item.amountCents)) &&
            !item.description.includes('Empresa') &&
            !asked.has(item.id) &&
            // In two accounts at once, only one of them has or waits for the other side.
            !all.some(
              (twin) =>
                (twin.isTransfer || asked.has(twin.id)) &&
                twin.accountId !== item.accountId &&
                twin.amountCents === item.amountCents,
            ),
        );
        expect(forgotten, trail).toEqual([]);
      };

      for (let step = 0; step < 9; step += 1) {
        const index = pick(files.length);
        const item = files[index];
        if (!item) {
          continue;
        }
        if (item.confirmed && item.batchId && index < 2 && pick(3) === 0) {
          const home = item.accountId;
          item.accountId = home === nubank ? elsewhere : nubank;
          const mine = (await store.transactions.list()).find(
            (line) => line.accountId === home && line.amountCents === -9000,
          );
          if (mine) {
            await store.transactions.update(mine.id, { description: `Editado ${step}` });
          }
          const market = (await store.transactions.list()).find(
            (line) =>
              line.accountId === home && line.amountCents === -5000 && line.source === 'import',
          );
          if (market) {
            await store.transactions.update(market.id, { occurredOn: '2026-12-13' });
          }
          const sent = (await store.transactions.list()).find(
            (line) => line.accountId === home && line.amountCents === -15000,
          );
          if (sent && pick(2) === 0) {
            await store.transactions.update(sent.id, { occurredOn: '2026-12-10' });
          }
          const before = await kept();
          await store.imports.moveBatch(item.batchId, item.accountId);
          await store.imports.moveBatch(item.batchId, home);
          expect(await kept(), `seed ${seed}: ${steps.join(', ')}, move ${index} and back`).toEqual(
            before,
          );
          await store.imports.moveBatch(item.batchId, item.accountId);
          steps.push(`move ${index}`);
        } else if (item.confirmed && item.batchId) {
          await store.imports.revert(item.batchId);
          item.confirmed = false;
          steps.push(`undo ${index}`);
          if (pick(3) === 0) {
            await store.imports.discard(item.batchId);
            item.batchId = null;
            item.accountId = index < 2 ? nubank : item.accountId;
            steps.push(`discard ${index}`);
          }
        } else {
          if (!item.batchId) {
            item.batchId = await stageLines(store, item.accountId, item.lines, item);
            steps.push(`open ${index}`);
          }
          if (pick(4) > 0) {
            await store.imports.commit(item.batchId);
            item.confirmed = true;
            steps.push(`confirm ${index}`);
          }
        }
        for (const same of await store.imports.samePurchases()) {
          const answer = pick(3);
          if (answer === 0) {
            await store.imports.joinPurchase(same.rowId);
          } else if (answer === 1) {
            await store.imports.keepPurchasesApart(same.rowId);
          }
          steps.push(`same ${answer}`);
        }
        if (pick(2) === 0) {
          await confirmTransfers(store);
          steps.push('pair');
        }
        await check();
      }
      for (const item of files) {
        if (item.confirmed && item.batchId) {
          await store.imports.revert(item.batchId);
        }
      }
      expect(
        (await store.transactions.list()).map((item) => item.id),
        `seed ${seed}: ${steps.join(', ')}, undo all`,
      ).toEqual(start.map((item) => item.id));
    }

    it.each([false, true])(
      'keeps every account true (planned entry: %s)',
      async (planned) => {
        for (const seed of seeds) {
          await live(seed, planned);
        }
      },
      30000,
    );
  });
});
