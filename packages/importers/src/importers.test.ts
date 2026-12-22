import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  decodeText,
  detectParser,
  hashFile,
  nubankAccountCsv,
  nubankCardCsv,
  ofx,
  closestStatementAmount,
  parseCsv,
  parseStatementAmount,
  repairBrokenText,
  santanderAccountCsv,
  parseStatementDate,
  toFileInput,
} from './index';

function fixture(name: string) {
  const bytes = new Uint8Array(readFileSync(new URL(`../fixtures/${name}`, import.meta.url)));
  return toFileInput(name, bytes);
}

describe('parseStatementAmount', () => {
  it.each([
    ['-32.90', -3290],
    ['32,90', 3290],
    ['1.234,56', 123456],
    ['1,234.56', 123456],
    ['R$ 1.234', 123400],
    ['1200', 120000],
    ['(45,10)', -4510],
    ['45,10-', -4510],
    ['+0.5', 50],
    ['0', 0],
  ])('%s → %d', (raw, expected) => {
    expect(parseStatementAmount(raw)).toBe(expected);
  });

  it.each(['', 'abc', '1,2345', '12.', '--'])('rejects %j', (raw) => {
    expect(parseStatementAmount(raw)).toBeNull();
  });
});

describe('closestStatementAmount', () => {
  it.each([
    ['R$ 12,90 BRL', 1290],
    ['45,9O', 4590],
    ['32,90 D', -3290],
    ['32,90 C', 3290],
    ['US$ -7.50', -750],
    ['abc', null],
    ['', null],
  ])('reads %s as %s', (raw, expected) => {
    expect(closestStatementAmount(raw)).toBe(expected);
  });
});

describe('repairBrokenText', () => {
  it('repairs utf-8 text that was read as windows-1252', () => {
    expect(repairBrokenText('PADARIA SÃƒO JOÃƒO')).toBe('PADARIA SÃO JOÃO');
    expect(repairBrokenText('Compra no dÃ©bito')).toBe('Compra no débito');
    expect(repairBrokenText('CAFÃ‰ â€“ CENTRO')).toBe('CAFÉ – CENTRO');
  });

  it('leaves clean text alone', () => {
    expect(repairBrokenText('PADARIA SÃO JOÃO')).toBeNull();
    expect(repairBrokenText('Compra no débito')).toBeNull();
  });
});

describe('suggested fixes', () => {
  const csv = (text: string) => toFileInput('x.csv', new TextEncoder().encode(text));
  const header = 'Data,Valor,Identificador,Descrição\n';

  it('suggests a readable amount for a messy one', () => {
    const result = nubankAccountCsv.parse(csv(`${header}06/11/2026,R$ 12.9O,id-1,LOJA`));
    expect(result.transactions).toEqual([]);
    expect(result.issues[0]).toMatchObject({
      reason: 'invalid-amount',
      fix: { occurredOn: '2026-11-06', amountCents: 1290, rawDescription: 'LOJA' },
    });
  });

  it('keeps a line with broken accents and suggests the repaired text', () => {
    const clean = nubankAccountCsv.parse(csv(`${header}06/11/2026,-6.50,id-1,PADARIA SÃO`));
    expect(clean.issues).toEqual([]);
    const broken = nubankAccountCsv.parse(csv(`${header}06/11/2026,-6.50,id-1,CAFÃ‰ CENTRO`));
    expect(broken.transactions).toHaveLength(1);
    expect(broken.issues[0]).toMatchObject({
      reason: 'broken-text',
      fix: { rawDescription: 'CAFÉ CENTRO', amountCents: -650 },
    });
  });
});

describe('parseStatementDate', () => {
  it.each([
    ['02/11/2026', '2026-11-02'],
    ['2/1/26', '2026-01-02'],
    ['2026-11-03', '2026-11-03'],
    ['20261103120000[-3:BRT]', '2026-11-03'],
  ])('%s → %s', (raw, expected) => {
    expect(parseStatementDate(raw)).toBe(expected);
  });

  it.each(['31/11/2026', '2026-02-30', 'ontem', ''])('rejects %j', (raw) => {
    expect(parseStatementDate(raw)).toBeNull();
  });
});

describe('parseCsv', () => {
  it('handles quotes, escaped quotes, semicolons and line numbers', () => {
    expect(parseCsv('a;b\r\n"x;1";"say ""hi"""\n\n"multi\nline";2\n')).toEqual([
      { line: 1, cells: ['a', 'b'] },
      { line: 2, cells: ['x;1', 'say "hi"'] },
      { line: 4, cells: ['multi\nline', '2'] },
    ]);
  });
});

describe('decodeText', () => {
  it('falls back to windows-1252 and strips the BOM', () => {
    expect(decodeText(new Uint8Array([0x50, 0x41, 0xc7, 0xc3, 0x4f]))).toBe('PAÇÃO');
    expect(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, 0x61]))).toBe('a');
  });
});

describe('detectParser', () => {
  it.each([
    ['nubank-account.csv', 'nubank-account-csv'],
    ['nubank-card.csv', 'nubank-card-csv'],
    ['bank.ofx', 'ofx'],
  ])('%s → %s', (name, id) => {
    expect(detectParser(fixture(name))?.id).toBe(id);
  });

  it('returns null for unknown files', () => {
    expect(detectParser(toFileInput('x.csv', new TextEncoder().encode('foo,bar\n1,2')))).toBeNull();
  });
});

describe('nubank account csv', () => {
  const result = nubankAccountCsv.parse(fixture('nubank-account.csv'));

  it('reads signed amounts, ids and descriptions', () => {
    expect(result.transactions).toHaveLength(6);
    expect(result.transactions[0]).toEqual({
      line: 2,
      occurredOn: '2026-11-01',
      amountCents: 480000,
      rawDescription: expect.stringContaining('EMPRESA FICTICIA LTDA'),
      externalId: '6a1f0c2e-0001-4000-8000-000000000001',
    });
    expect(result.transactions[1]).toMatchObject({ amountCents: -3290 });
    expect(result.transactions[5]).toMatchObject({
      rawDescription: 'Compra no débito - POSTO EXEMPLO, LOJA 2',
      amountCents: -4510,
    });
  });

  it('reports invalid lines instead of throwing', () => {
    expect(result.issues).toEqual([
      expect.objectContaining({ line: 7, reason: 'invalid-date' }),
      expect.objectContaining({ line: 8, reason: 'invalid-amount' }),
    ]);
  });

  it('reports a wrong header', () => {
    const input = toFileInput('x.csv', new TextEncoder().encode('a,b\n1,2'));
    expect(nubankAccountCsv.parse(input).issues[0]?.reason).toBe('missing-columns');
  });
});

describe('nubank card csv', () => {
  const result = nubankCardCsv.parse(fixture('nubank-card.csv'));

  it('turns purchases into expenses and payments into income', () => {
    expect(result.transactions.map((row) => row.amountCents)).toEqual([
      -2345, -5590, -12000, 85000, 2345,
    ]);
    expect(result.transactions[0]).toMatchObject({
      occurredOn: '2026-11-03',
      rawDescription: 'Uber *Trip',
      externalId: null,
    });
  });

  it('reports rows without description', () => {
    expect(result.issues).toEqual([
      expect.objectContaining({ line: 7, reason: 'missing-description' }),
    ]);
  });
});

describe('ofx', () => {
  const result = ofx.parse(fixture('bank.ofx'));

  it('reads transactions with fitid, name fallback and entities', () => {
    expect(result.transactions).toEqual([
      {
        line: 17,
        occurredOn: '2026-11-03',
        amountCents: -8990,
        rawDescription: 'SUPERMERCADO EXEMPLO',
        externalId: 'OFX0001',
      },
      {
        line: 24,
        occurredOn: '2026-11-05',
        amountCents: 150000,
        rawDescription: 'FREELA CLIENTE & CIA',
        externalId: 'OFX0002',
      },
      {
        line: 38,
        occurredOn: '2026-11-10',
        amountCents: -1250,
        rawDescription: 'CAFE DA ESQUINA',
        externalId: 'OFX0004',
      },
    ]);
    expect(result.issues).toEqual([expect.objectContaining({ line: 31, reason: 'invalid-date' })]);
  });

  it('describes a checking statement without a printed balance', () => {
    expect(result.statement).toEqual({
      accountKind: 'checking',
      period: { start: '2026-11-01', end: '2026-12-01' },
      balance: null,
      openingCents: null,
      institution: null,
    });
  });

  it('names the bank from its code or its name', () => {
    const coded = fixture('bank.ofx');
    const withCode = { ...coded, text: coded.text.replace('<BANKID>0000', '<BANKID>0260') };
    expect(ofx.parse(withCode).statement?.institution).toBe('Nubank');
    const named = { ...coded, text: coded.text.replace('<OFX>', '<OFX><ORG>Banco Inter S.A.') };
    expect(ofx.parse(named).statement?.institution).toBe('Inter');
  });

  it('recognises a card bill and keeps a purchase and its tax that share an id', () => {
    const card = ofx.parse(fixture('card.ofx'));
    expect(card.statement).toEqual({
      accountKind: 'credit_card',
      period: { start: '2026-11-03', end: '2026-12-04' },
      balance: { cents: -6320, on: '2026-12-03' },
      openingCents: null,
      institution: null,
    });
    expect(card.transactions.map((row) => [row.externalId, row.amountCents])).toEqual([
      ['card-0001', 15000],
      ['card-0002', -4250],
      ['card-0003', -2000],
      ['card-0003', -70],
    ]);
  });
});

describe('hashFile', () => {
  it('returns the sha-256 of the bytes', async () => {
    expect(await hashFile(new TextEncoder().encode('abc'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});

describe('santanderAccountCsv', () => {
  const input = fixture('santander-account.csv');

  it('is recognized by the lines above the table', () => {
    expect(detectParser(input)?.id).toBe('santander-account-csv');
    const bare = input.text.slice(input.text.indexOf('Data;'));
    expect(detectParser(toFileInput('x.csv', new TextEncoder().encode(bare)))).toBeNull();
  });

  it('reads two-line descriptions, the printed period and the balances', () => {
    const { transactions, issues, statement } = santanderAccountCsv.parse(input);
    expect(issues).toEqual([]);
    expect(
      transactions.map((row) => [row.occurredOn, row.amountCents, row.rawDescription]),
    ).toEqual([
      ['2026-11-28', -30000, 'Pagamento cartao credito bce 28/11 06:50 cartao visa'],
      ['2026-11-20', -5000, 'Debito visa electron brasil 19/11 padaria exemplo'],
      ['2026-11-05', 100000, 'Pix recebido Fulana de tal'],
    ]);
    expect(statement).toEqual({
      period: { start: '2026-11-01', end: '2026-12-01' },
      balance: { cents: 115000, on: '2026-11-28' },
      openingCents: 50000,
    });
  });

  it('gives way to a format the person taught for the same file', () => {
    const taught = { ...santanderAccountCsv, id: 'custom:1' };
    expect(detectParser(input, [], [taught])?.id).toBe('custom:1');
  });
});
