import { parseStatementAmount, parseStatementDate } from '../values';
import type { ParseIssue, RawTransaction, StatementParser } from '../types';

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
      const amountCents = parseStatementAmount(field(block, 'TRNAMT'));
      if (amountCents === null) {
        issues.push({ line, reason: 'invalid-amount', content });
        continue;
      }
      const rawDescription = decodeEntities(field(block, 'MEMO') || field(block, 'NAME'))
        .replace(/\s+/g, ' ')
        .trim();
      if (!rawDescription) {
        issues.push({ line, reason: 'missing-description', content });
        continue;
      }
      transactions.push({
        line,
        occurredOn,
        amountCents,
        rawDescription,
        externalId: field(block, 'FITID') || null,
      });
    }
    return { transactions, issues };
  },
};
