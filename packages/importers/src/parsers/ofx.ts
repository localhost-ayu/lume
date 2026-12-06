import { addDays, institutionByBankCode, institutionByName } from '@lume/core';
import {
  closestStatementAmount,
  parseStatementAmount,
  parseStatementDate,
  repairBrokenText,
} from '../values';
import type { ParseIssue, RawTransaction, StatementInfo, StatementParser } from '../types';

function lineAt(text: string, index: number): number {
  let line = 1;
  for (let position = 0; position < index; position++) {
    if (text.charCodeAt(position) === 10) {
      line++;
    }
  }
  return line;
}

function field(block: string, tag: string): string {
  const match = new RegExp(`<${tag}>([^<\\r\\n]*)`, 'i').exec(block);
  return (match?.[1] ?? '').trim();
}

function decodeEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function headerDate(text: string, tag: string) {
  return parseStatementDate(field(text, tag).slice(0, 8));
}

function statementInfo(text: string): StatementInfo {
  const start = headerDate(text, 'DTSTART');
  const end = headerDate(text, 'DTEND');
  const ledger = /<LEDGERBAL>([\s\S]*?)(?:<\/LEDGERBAL>|$)/i.exec(text)?.[1] ?? '';
  const balanceCents = parseStatementAmount(field(ledger, 'BALAMT'));
  const balanceOn = headerDate(ledger, 'DTASOF');
  return {
    accountKind: /<CCSTMTRS>/i.test(text) ? 'credit_card' : 'checking',
    period: start && end && start <= end ? { start, end: addDays(end, 1) } : null,
    balance: balanceCents !== null && balanceOn ? { cents: balanceCents, on: balanceOn } : null,
    openingCents: null,
    institution:
      institutionByBankCode(field(text, 'BANKID')) ?? institutionByName(field(text, 'ORG')),
  };
}

export const ofx: StatementParser = {
  id: 'ofx',
  label: 'OFX',
  accountKind: 'checking',
  detect: (input) => /OFXHEADER|<OFX>/i.test(input.text.slice(0, 2000)),
  parse(input) {
    const text = input.text;
    const transactions: RawTransaction[] = [];
    const issues: ParseIssue[] = [];
    const pattern = /<STMTTRN>([\s\S]*?)(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>|$)/gi;
    for (const match of text.matchAll(pattern)) {
      const block = match[1] ?? '';
      const line = lineAt(text, match.index);
      const content = block.replace(/\s+/g, ' ').trim().slice(0, 200);
      const occurredOn = parseStatementDate(field(block, 'DTPOSTED').slice(0, 8));
      if (!occurredOn) {
        issues.push({ line, reason: 'invalid-date', content });
        continue;
      }
      const rawDescription = decodeEntities(field(block, 'MEMO') || field(block, 'NAME'))
        .replace(/\s+/g, ' ')
        .trim();
      const externalId = field(block, 'FITID') || null;
      const build = (amountCents: number, description = rawDescription): RawTransaction => ({
        line,
        occurredOn,
        amountCents,
        rawDescription: description,
        externalId,
      });
      const amountCents = parseStatementAmount(field(block, 'TRNAMT'));
      if (amountCents === null) {
        const closest = closestStatementAmount(field(block, 'TRNAMT'));
        const fix = closest !== null && rawDescription ? build(closest) : undefined;
        issues.push({ line, reason: 'invalid-amount', content, ...(fix ? { fix } : {}) });
        continue;
      }
      if (!rawDescription) {
        issues.push({ line, reason: 'missing-description', content });
        continue;
      }
      transactions.push(build(amountCents));
      const repaired = repairBrokenText(rawDescription);
      if (repaired) {
        issues.push({ line, reason: 'broken-text', content, fix: build(amountCents, repaired) });
      }
    }
    return { transactions, issues, statement: statementInfo(text) };
  },
};
