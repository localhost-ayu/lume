import { createUlid, dedupeHashes } from '@lume/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SqlDriver } from './driver';
import { migrate } from './migrations';
import type { StageInput, StatementLine } from './repositories/imports';
import { createStore, ensureDeviceId, type LumeStore } from './store';
import { createNodeDriver } from './testing/nodeDriver';

let driver: SqlDriver & { close(): void };
let store: LumeStore;
let clock: number;
let accountId: string;
let categoryIds: Record<string, string>;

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
  accountId = await store.accounts.create({ name: 'Conta', kind: 'checking' });
  const categories = await store.categories.list();
  categoryIds = Object.fromEntries(categories.map((category) => [category.key, category.id]));
});

afterEach(() => driver.close());

function line(overrides: Partial<StatementLine> = {}): StatementLine {
  return {
    line: 2,
    occurredOn: '2026-11-02',
    amountCents: -3290,
    rawDescription: 'Compra no débito - IFOOD *IFD*RESTAURANTE 12',
    externalId: null,
    ...overrides,
  };
}

function input(lines: StatementLine[], overrides: Partial<StageInput> = {}): StageInput {
  return {
    accountId,
    parserId: 'nubank-account-csv',
    fileName: 'extrato.csv',
    fileHash: 'hash-1',
    lines,
    issues: [],
    ...overrides,
  };
}

async function transactionCount() {
  const [row] = await driver.select<{ total: number }>(
    'SELECT COUNT(*) AS total FROM transactions WHERE deleted_at IS NULL',
  );
  return row?.total ?? 0;
}

describe('imports', () => {
  it('reports the last committed file and the month count per account', async () => {
    const batchId = await store.imports.stage(input([line(), line({ amountCents: -100 })]));
    await store.imports.commit(batchId);
    const activity = await store.accounts.activity({ start: '2026-11-01', end: '2026-12-01' });
    expect(activity.get(accountId)).toMatchObject({ lastImportFile: 'extrato.csv', monthCount: 2 });
    expect(
      (await store.accounts.activity({ start: '2026-12-01', end: '2027-01-01' })).get(accountId),
    ).toMatchObject({ monthCount: 0 });
  });

  it('stages rows with merchant key, friendly description and suggestion', async () => {
    const batchId = await store.imports.stage(
      input([line()], { issues: [{ line: 3, reason: 'invalid-date', content: 'x' }] }),
    );
    const [row] = await store.imports.listRows(batchId);
    expect(row).toMatchObject({
      merchantKey: 'ifood restaurante',
      description: 'Ifood Restaurante',
      status: 'new',
      categoryId: categoryIds.food,
      suggestion: { categoryId: categoryIds.food, source: 'heuristic', detail: 'ifood' },
    });
    const batch = await store.imports.getBatch(batchId);
    expect(batch).toMatchObject({ status: 'staged', rowCount: 1 });
    expect(batch?.issues).toHaveLength(1);
    expect(await transactionCount()).toBe(0);
  });

  it('commits a row into another account when it was moved', async () => {
    const savings = await store.accounts.create({ name: 'Reserva', kind: 'savings' });
    const batchId = await store.imports.stage(
      input([line(), line({ line: 3, rawDescription: 'Aplicação', amountCents: -50000 })]),
    );
    const rows = await store.imports.listRows(batchId);
    const moved = rows.find((row) => row.rawDescription === 'Aplicação');
    await store.imports.updateRows([moved?.id ?? ''], { accountId: savings });
    expect(
      (await store.imports.listRows(batchId)).find((row) => row.id === moved?.id),
    ).toMatchObject({ accountId: savings });
    expect(await store.imports.commit(batchId)).toBe(2);
    const transactions = await store.transactions.list();
    expect(transactions.find((row) => row.amountCents === -50000)?.accountId).toBe(savings);
    expect(transactions.find((row) => row.amountCents === -3290)?.accountId).toBe(accountId);
  });

  it('skips a moved row that is already in the account it moved to', async () => {
    const savings = await store.accounts.create({ name: 'Reserva', kind: 'savings' });
    const first = await store.imports.stage(input([line()], { accountId: savings }));
    await store.imports.commit(first);
    const second = await store.imports.stage(input([line()], { fileHash: 'hash-2' }));
    const [row] = await store.imports.listRows(second);
    await store.imports.updateRows([row?.id ?? ''], { accountId: savings });
    expect(await store.imports.commit(second)).toBe(0);
  });

  it('commits new rows as transactions in one step and logs changes', async () => {
    const batchId = await store.imports.stage(
      input([line(), line({ rawDescription: 'Lugar qualquer', amountCents: -100 })]),
    );
    expect(await store.imports.commit(batchId)).toBe(2);
    const transactions = await store.transactions.list();
    expect(transactions).toHaveLength(2);
    expect(transactions.every((transaction) => transaction.source === 'import')).toBe(true);
    const [batch] = await store.imports.listBatches('committed');
    expect(batch?.id).toBe(batchId);
    const changes = await driver.select<{ entity: string }>(
      "SELECT entity FROM changes WHERE entity = 'transactions'",
    );
    expect(changes.length).toBeGreaterThanOrEqual(2);
    await expect(store.imports.commit(batchId)).rejects.toThrow();
  });

  it('marks rows already imported as duplicates, by external id or hash', async () => {
    const first = await store.imports.stage(
      input([line({ externalId: 'a' }), line({ amountCents: -650, rawDescription: 'Café' })]),
    );
    await store.imports.commit(first);
    const second = await store.imports.stage(
      input([
        line({ externalId: 'a', amountCents: -1 }),
        line({ amountCents: -650, rawDescription: 'Café' }),
        line({ amountCents: -650, rawDescription: 'Café' }),
      ]),
    );
    const rows = await store.imports.listRows(second);
    expect(rows.map((row) => row.status).sort()).toEqual(['duplicate', 'duplicate', 'new']);
    expect(rows.find((row) => row.status === 'duplicate')?.duplicateOf).toBeTruthy();
    expect(await store.imports.commit(second)).toBe(1);
  });

  it('imports the IOF that comes later with the id of its purchase', async () => {
    const purchase = line({ externalId: 'a', rawDescription: 'Loja Exemplo' });
    const iof = line({
      line: 3,
      externalId: 'a',
      amountCents: -111,
      rawDescription: 'IOF de "Loja Exemplo"',
    });
    await store.imports.commit(await store.imports.stage(input([purchase])));
    const second = await store.imports.stage(input([purchase, iof], { fileHash: 'hash-2' }));
    const rows = await store.imports.listRows(second);
    expect(rows.map((row) => row.status)).toEqual(['duplicate', 'new']);
    expect(await store.imports.commit(second)).toBe(1);
    const third = await store.imports.stage(input([purchase, iof], { fileHash: 'hash-3' }));
    expect((await store.imports.listRows(third)).map((row) => row.status)).toEqual([
      'duplicate',
      'duplicate',
    ]);
  });

  it('still knows a line saved under the old name of a lone gateway', async () => {
    const pix = line({ rawDescription: 'Pix enviado Ebanx' });
    await store.imports.commit(await store.imports.stage(input([pix])));
    const [saved] = await driver.select<{ dedupe_hash: string }>(
      'SELECT dedupe_hash FROM transactions',
    );
    expect(saved?.dedupe_hash).toBe(
      dedupeHashes([
        {
          accountId,
          occurredOn: pix.occurredOn,
          amountCents: pix.amountCents,
          merchantKey: 'pix para',
        },
      ])[0],
    );
  });

  it('marks a line already typed by hand as a duplicate', async () => {
    const manualId = await store.transactions.create({
      accountId,
      amountCents: -3290,
      description: 'ifood',
      occurredOn: '2026-11-01',
      categoryId: null,
      source: 'manual',
    });
    const batchId = await store.imports.stage(
      input([line(), line({ line: 3, rawDescription: 'Outra loja' })]),
    );
    const rows = await store.imports.listRows(batchId);
    expect(rows.map((row) => [row.status, row.duplicateOf])).toEqual([
      ['duplicate', manualId],
      ['new', null],
    ]);
  });

  it('skips rows committed meanwhile by another staged batch', async () => {
    const first = await store.imports.stage(input([line()]));
    const second = await store.imports.stage(input([line()]));
    await store.imports.commit(first);
    expect(await store.imports.commit(second)).toBe(0);
    expect(await transactionCount()).toBe(1);
  });

  it('applies edits, ignores rows and finds a committed file by hash', async () => {
    const batchId = await store.imports.stage(
      input([line(), line({ rawDescription: 'Outra', amountCents: -10 })]),
    );
    const [first, second] = await store.imports.listRows(batchId);
    await store.imports.updateRows([first?.id ?? ''], {
      categoryId: categoryIds.leisure ?? null,
      description: '  Jantar  ',
    });
    await store.imports.updateRows([second?.id ?? ''], { status: 'ignored' });
    expect(await store.imports.commit(batchId)).toBe(1);
    const [transaction] = await store.transactions.list();
    expect(transaction).toMatchObject({ description: 'Jantar', categoryId: categoryIds.leisure });
    expect((await store.imports.findCommittedByHash('hash-1'))?.id).toBe(batchId);
    expect(await store.imports.findCommittedByHash('other')).toBeNull();
  });

  it('splits a staged row and commits the split', async () => {
    const batchId = await store.imports.stage(input([line({ amountCents: -10000 })]));
    const [row] = await store.imports.listRows(batchId);
    const rowId = row?.id ?? '';
    await expect(
      store.imports.setSplits(rowId, [{ categoryId: null, amountCents: -100 }]),
    ).rejects.toThrow(RangeError);
    const parts = [
      { categoryId: categoryIds.food ?? null, amountCents: -7000 },
      { categoryId: categoryIds.leisure ?? null, amountCents: -3000 },
    ];
    await store.imports.setSplits(rowId, parts);
    const [split] = await store.imports.listRows(batchId);
    expect(split).toMatchObject({ categoryId: null, splits: parts });
    expect(await store.imports.commit(batchId)).toBe(1);
    const [transaction] = await store.transactions.list();
    expect(transaction?.categoryId).toBeNull();
    expect(
      transaction?.splits.map(({ categoryId, amountCents }) => ({ categoryId, amountCents })),
    ).toEqual(parts);
  });

  it('tags staged rows and links the tags on commit', async () => {
    const batchId = await store.imports.stage(
      input([line(), line({ line: 3, rawDescription: 'Outra', amountCents: -10 })]),
    );
    const [first, second] = await store.imports.listRows(batchId);
    const trip = (await store.tags.create('Viagem')) ?? '';
    const gone = (await store.tags.create('Antiga')) ?? '';
    await store.imports.addTag([first?.id ?? '', second?.id ?? ''], trip);
    await store.imports.addTag([first?.id ?? ''], gone);
    await store.imports.removeTag([second?.id ?? ''], trip);
    await store.tags.remove(gone);
    expect((await store.imports.listRows(batchId)).map((row) => row.tagIds)).toEqual([
      [trip, gone],
      [],
    ]);
    await store.imports.commit(batchId);
    const tagged = await store.tags.byTransaction();
    expect([...tagged.values()]).toEqual([[trip]]);
  });

  it('drops the split when a category is chosen', async () => {
    const batchId = await store.imports.stage(input([line({ amountCents: -10000 })]));
    const [row] = await store.imports.listRows(batchId);
    await store.imports.setSplits(row?.id ?? '', [
      { categoryId: categoryIds.food ?? null, amountCents: -5000 },
      { categoryId: categoryIds.leisure ?? null, amountCents: -5000 },
    ]);
    await store.imports.updateRows([row?.id ?? ''], { categoryId: categoryIds.food ?? null });
    const [updated] = await store.imports.listRows(batchId);
    expect(updated).toMatchObject({ categoryId: categoryIds.food, splits: [] });
  });

  it('learns merchants on commit and forgets them on revert', async () => {
    const stageAndCommit = async (amountCents: number) => {
      const batchId = await store.imports.stage(
        input([line({ rawDescription: 'Loja Nova', amountCents })]),
      );
      const [row] = await store.imports.listRows(batchId);
      await store.imports.updateRows([row?.id ?? ''], { categoryId: categoryIds.leisure ?? null });
      await store.imports.commit(batchId);
      return batchId;
    };
    await stageAndCommit(-500);
    const last = await stageAndCommit(-600);
    expect(await store.rules.memory()).toEqual([
      { merchantKey: 'loja nova', categoryId: categoryIds.leisure, count: 2 },
    ]);
    const next = await store.imports.stage(
      input([line({ rawDescription: 'LOJA NOVA', amountCents: -900, line: 9 })]),
    );
    const [suggested] = await store.imports.listRows(next);
    expect(suggested?.suggestion).toMatchObject({ source: 'memory', detail: '2' });

    await store.imports.revert(last);
    expect(await store.rules.memory()).toEqual([
      { merchantKey: 'loja nova', categoryId: categoryIds.leisure, count: 1 },
    ]);
    expect((await store.imports.getBatch(last))?.status).toBe('staged');
    expect(await transactionCount()).toBe(1);
  });

  it('proposes a learned rule after two corrections and counts its hits', async () => {
    for (const fileHash of ['h1', 'h2']) {
      const batchId = await store.imports.stage(
        input([line({ amountCents: fileHash === 'h1' ? -100 : -200 })], { fileHash }),
      );
      const [row] = await store.imports.listRows(batchId);
      await store.imports.updateRows([row?.id ?? ''], { categoryId: categoryIds.leisure ?? null });
      await store.imports.commit(batchId);
    }
    const [proposal] = await store.imports.ruleProposals();
    expect(proposal).toEqual({
      merchantKey: 'ifood restaurante',
      categoryId: categoryIds.leisure,
      corrections: 2,
    });
    const ruleId = await store.imports.acceptProposal(proposal!);
    expect(await store.imports.ruleProposals()).toEqual([]);

    const batchId = await store.imports.stage(input([line({ amountCents: -300 })]));
    const [row] = await store.imports.listRows(batchId);
    expect(row?.suggestion).toMatchObject({ source: 'learned', categoryId: categoryIds.leisure });
    await store.imports.commit(batchId);
    const rule = (await store.rules.list()).find((candidate) => candidate.id === ruleId);
    expect(rule?.hits).toBe(1);
    await store.imports.revert(batchId);
    const reverted = (await store.rules.list()).find((candidate) => candidate.id === ruleId);
    expect(reverted?.hits).toBe(0);
  });

  it('hides dismissed proposals', async () => {
    for (const fileHash of ['h1', 'h2']) {
      const batchId = await store.imports.stage(
        input([line({ amountCents: fileHash === 'h1' ? -100 : -200 })], { fileHash }),
      );
      const [row] = await store.imports.listRows(batchId);
      await store.imports.updateRows([row?.id ?? ''], { categoryId: categoryIds.leisure ?? null });
      await store.imports.commit(batchId);
    }
    const [proposal] = await store.imports.ruleProposals();
    await store.imports.dismissProposal(proposal!);
    expect(await store.imports.ruleProposals()).toEqual([]);
  });

  it('discards a staged batch and its rows', async () => {
    const batchId = await store.imports.stage(input([line()]));
    await store.imports.discard(batchId);
    expect(await store.imports.listRows(batchId)).toEqual([]);
    expect((await store.imports.getBatch(batchId))?.status).toBe('discarded');
  });
});

describe('rules', () => {
  it('uses edited default keywords and can restore them', async () => {
    await store.rules.setHeuristicKeywords('food', ['Feira']);
    const batchId = await store.imports.stage(
      input([
        line({ rawDescription: 'FEIRA DO BAIRRO' }),
        line({ line: 3, rawDescription: 'Padaria' }),
      ]),
    );
    const rows = await store.imports.listRows(batchId);
    expect(rows.map((row) => row.suggestion?.source ?? null)).toEqual(['heuristic', null]);
    await store.rules.setHeuristicKeywords('food', null);
    expect(await store.rules.heuristicOverrides()).toEqual({});
  });

  it('creates, updates and removes user rules', async () => {
    const id = await store.rules.create({
      categoryId: categoryIds.leisure ?? '',
      matchField: 'description',
      matchType: 'contains',
      pattern: ' ifood ',
    });
    await store.rules.update(id, { enabled: false, priority: 3 });
    expect(await store.rules.list()).toEqual([
      expect.objectContaining({
        id,
        pattern: 'ifood',
        enabled: false,
        priority: 3,
        origin: 'user',
      }),
    ]);
    await store.rules.remove(id);
    expect(await store.rules.list()).toEqual([]);
  });

  it('hides rules whose category was removed', async () => {
    await store.rules.create({
      categoryId: categoryIds.leisure ?? '',
      matchField: 'merchant_key',
      matchType: 'equals',
      pattern: 'x',
    });
    await store.categories.remove(categoryIds.leisure ?? '');
    expect(await store.rules.list()).toEqual([]);
  });
});

describe('statements, moves and one-sided transfers', () => {
  it('keeps the statement period and bank balance with the batch', async () => {
    const batchId = await store.imports.stage(
      input([line({ externalId: 'x1' })], {
        statement: {
          period: { start: '2026-11-01', end: '2026-12-01' },
          balance: { cents: 6632, on: '2026-11-30' },
          openingCents: null,
        },
      }),
    );
    await store.imports.commit(batchId);
    expect(await store.imports.getBatch(batchId)).toMatchObject({
      period: { start: '2026-11-01', end: '2026-12-01' },
      bank: { cents: 6632, on: '2026-11-30' },
    });
    expect(await store.imports.accountStatements()).toEqual([
      {
        accountId,
        periods: [{ start: '2026-11-01', end: '2026-12-01' }],
        bank: { cents: 6632, on: '2026-11-30' },
        statementOpeningCents: null,
        earlierBillPaymentCents: null,
      },
    ]);
  });

  it('covers each statement by its period, or by its first and last day without one', async () => {
    const dated = await store.imports.stage(
      input([line({ externalId: 'x1' })], {
        statement: {
          period: { start: '2026-11-01', end: '2026-12-01' },
          balance: null,
          openingCents: null,
        },
      }),
    );
    await store.imports.commit(dated);
    const undated = await store.imports.stage(
      input(
        [
          line({ externalId: 'y1', occurredOn: '2026-12-02' }),
          line({ externalId: 'y2', occurredOn: '2026-12-05' }),
        ],
        { fileHash: 'hash-2' },
      ),
    );
    await store.imports.commit(undated);
    expect(await store.imports.coverage(accountId)).toEqual(
      expect.arrayContaining([
        { start: '2026-11-01', end: '2026-12-01' },
        { start: '2026-12-02', end: '2026-12-06' },
      ]),
    );
  });

  it('records the statement balance as a check that follows the import', async () => {
    const statement = {
      period: { start: '2026-11-01', end: '2026-12-01' },
      balance: { cents: 10000, on: '2026-11-30' },
      openingCents: null,
    };
    const batchId = await store.imports.stage(
      input([line({ externalId: 'x1', amountCents: -3290 })], { statement }),
    );
    await store.imports.commit(batchId);
    expect(await store.balanceChecks.list(accountId)).toMatchObject([
      {
        id: `statement-${batchId}`,
        checkedOn: '2026-11-30',
        amountCents: 10000,
        computedCents: -3290,
        source: 'statement',
      },
    ]);
    expect((await store.accounts.balances('2026-12-06')).get(accountId)).toBe(10000);

    const other = await store.accounts.create({ name: 'Outra', kind: 'checking' });
    await store.imports.moveBatch(batchId, other);
    expect(await store.balanceChecks.list(accountId)).toEqual([]);
    expect((await store.balanceChecks.list(other))[0]?.accountId).toBe(other);

    await store.imports.revert(batchId);
    expect(await store.balanceChecks.list()).toEqual([]);
    await store.imports.commit(batchId);
    expect(await store.balanceChecks.list()).toHaveLength(1);
  });

  it('does not ask again about a move the user said is not a transfer', async () => {
    const batchId = await store.imports.stage(
      input([line({ rawDescription: 'Aplicação RDB', amountCents: -50000 })]),
    );
    const [row] = await store.imports.listRows(batchId);
    await store.imports.updateRows([row?.id ?? ''], { transferAccountId: null });
    await store.imports.commit(batchId);
    expect(await store.transfers.knownMoves()).toEqual([]);
  });

  it('turns savings moves into transfers to a savings account and loans into uncounted rows', async () => {
    const batchId = await store.imports.stage(
      input([
        line({ rawDescription: 'Aplicação RDB', amountCents: -50000 }),
        line({ line: 3, rawDescription: 'Resgate RDB', amountCents: 20000 }),
        line({ line: 4, rawDescription: 'Depósito de empréstimo', amountCents: 136842 }),
      ]),
    );
    const rows = await store.imports.listRows(batchId);
    expect(rows.map((row) => [row.move, row.transferAccountId, row.excluded])).toEqual(
      expect.arrayContaining([
        ['savings', 'new:savings', false],
        ['savings', 'new:savings', false],
        ['loan', null, true],
      ]),
    );
    await store.imports.commit(batchId, { savings: 'Guardado', creditCard: 'Cartão' });
    const accounts = await store.accounts.list();
    const saved = accounts.find((account) => account.kind === 'savings');
    expect(saved?.name).toBe('Guardado');
    const balances = await store.accounts.balances('2026-12-31');
    expect(balances.get(saved?.id ?? '')).toBe(30000);
    expect(balances.get(accountId)).toBe(-30000 + 136842);
    const transactions = await store.transactions.list();
    expect(transactions.filter((item) => item.isTransfer)).toHaveLength(4);
    expect(transactions.find((item) => item.amountCents === 136842)?.excluded).toBe(true);
    expect(await store.transactions.listUncategorized()).toEqual([]);
  });

  it('moves a whole import to another account, keeping edits and allowing it back', async () => {
    const batchId = await store.imports.stage(
      input([line({ externalId: 'c1' }), line({ line: 3, externalId: 'c2', amountCents: -100 })]),
    );
    await store.imports.commit(batchId);
    const [first] = await store.transactions.list();
    await store.transactions.update(first?.id ?? '', { description: 'Editada' });
    const cardId = await store.accounts.create({ name: 'Cartão', kind: 'credit_card' });
    expect(await store.imports.moveBatch(batchId, cardId)).toBe(accountId);
    const moved = await store.transactions.list();
    expect(moved.every((item) => item.accountId === cardId)).toBe(true);
    expect(moved.some((item) => item.description === 'Editada')).toBe(true);
    expect((await store.imports.getBatch(batchId))?.accountId).toBe(cardId);
    const again = await store.imports.stage(
      input([line({ externalId: 'c1' })], { accountId: cardId, fileHash: 'hash-2' }),
    );
    expect((await store.imports.listRows(again)).map((row) => row.status)).toEqual(['duplicate']);
    await store.imports.moveBatch(batchId, accountId);
    expect((await store.transactions.list()).every((item) => item.accountId === accountId)).toBe(
      true,
    );
  });
});

describe('pix to yourself', () => {
  const ownNames = ['Ana Beatriz Costa Lima'];

  it('sends a pix to yourself to another account of yours outside the total', async () => {
    const batchId = await store.imports.stage(
      input(
        [
          line({
            rawDescription: 'Pix enviado open finance Ana Beatriz Costa Lima',
            amountCents: -50000,
          }),
          line({ line: 3, rawDescription: 'Pix enviado Joana Exemplo', amountCents: -1000 }),
        ],
        { ownNames },
      ),
    );
    const rows = await store.imports.listRows(batchId);
    expect(rows.map((row) => [row.ownTransfer, row.transferAccountId])).toEqual([
      ['out', 'new:other'],
      [null, null],
    ]);
    expect(rows[0]?.suggestion).toBeNull();

    await store.imports.commit(batchId, {
      savings: 'Guardado',
      creditCard: 'Cartão',
      otherOwn: 'Outra conta minha',
    });
    const other = (await store.accounts.list()).find(
      (account) => account.name === 'Outra conta minha',
    );
    expect(other?.includeInTotal).toBe(false);
    expect((await store.accounts.balances('2026-12-31')).get(other?.id ?? '')).toBe(50000);
  });

  it('leaves the pairing to the other side when it is already in Lume', async () => {
    const other = await store.accounts.create({ name: 'Outro banco', kind: 'checking' });
    await store.transactions.create({
      accountId: other,
      occurredOn: '2026-11-03',
      amountCents: 50000,
      description: 'Pix recebido',
      categoryId: null,
    });
    const batchId = await store.imports.stage(
      input([line({ rawDescription: 'Pix enviado Ana Beatriz Costa Lima', amountCents: -50000 })], {
        ownNames,
      }),
    );
    const [row] = await store.imports.listRows(batchId);
    expect([row?.ownTransfer, row?.transferAccountId]).toEqual(['out', null]);
  });

  it('reuses the account outside the total next time', async () => {
    const kept = await store.accounts.create({
      name: 'Outra conta minha',
      kind: 'checking',
      includeInTotal: false,
    });
    const batchId = await store.imports.stage(
      input([line({ rawDescription: 'Pix recebido Ana Beatriz Costa Lima', amountCents: 2000 })], {
        ownNames,
      }),
    );
    const [row] = await store.imports.listRows(batchId);
    expect([row?.ownTransfer, row?.transferAccountId]).toEqual(['in', kept]);
  });
});

describe('pix to yourself declined in the review', () => {
  const ownNames = ['Ana Beatriz Costa Lima'];
  const names = { savings: 'Guardado', creditCard: 'Cartão', otherOwn: 'Outra conta minha' };

  it('stops suggesting it only when the review said no', async () => {
    const batchId = await store.imports.stage(
      input(
        [
          line({ rawDescription: 'Pix recebido Ana Beatriz Costa Lima', amountCents: 2000 }),
          line({
            line: 3,
            rawDescription: 'Pix recebido Ana Beatriz Costa Lima',
            amountCents: 3000,
          }),
        ],
        { ownNames },
      ),
    );
    const [declined] = await store.imports.listRows(batchId);
    await store.imports.updateRows([declined?.id ?? ''], { transferAccountId: null });
    await store.imports.commit(batchId, names);

    expect(await store.transfers.knownMoves(ownNames)).toEqual([]);
  });

  it('suggests it later when the names arrive after the import', async () => {
    const batchId = await store.imports.stage(
      input([line({ rawDescription: 'Pix recebido Ana Beatriz Costa Lima', amountCents: 2000 })]),
    );
    await store.imports.commit(batchId, names);

    const moves = await store.transfers.knownMoves(ownNames);
    expect(moves.map((row) => row.move)).toEqual(['own']);
  });
});

describe('fingerprints', () => {
  it('lists the lines of every account in a range', async () => {
    const batchId = await store.imports.stage(input([line({ externalId: 'F1' })]));
    await store.imports.commit(batchId);
    expect(await store.imports.fingerprints({ start: '2026-11-01', end: '2026-12-01' })).toEqual([
      {
        accountId,
        occurredOn: '2026-11-02',
        amountCents: -3290,
        merchantKey: 'ifood restaurante',
        externalId: 'F1',
      },
    ]);
    expect(await store.imports.fingerprints({ start: '2026-12-01', end: '2027-01-01' })).toEqual(
      [],
    );
  });
});
