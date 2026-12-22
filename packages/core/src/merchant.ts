import { normalizeText } from './text';

const statementPrefixes: readonly [RegExp, string][] = [
  [/^compra no d[eé]bito(?: via nupay)?\s*-\s*/i, ''],
  [/^compra no cr[eé]dito\s*-\s*/i, ''],
  [/^transfer[eê]ncia enviada pelo pix\s*-\s*/i, 'Pix para '],
  [/^transfer[eê]ncia recebida pelo pix(?: via open banking)?\s*-\s*/i, 'Pix de '],
  [/^transfer[eê]ncia enviada\s*-\s*/i, 'Transferência para '],
  [/^transfer[eê]ncia recebida\s*-\s*/i, 'Transferência de '],
  [/^pagamento de boleto efetuado\s*-\s*/i, 'Boleto '],
  [/^pagamento efetuado\s*-\s*/i, 'Pagamento '],
  [/^d[eé]bito visa electron brasil\s+/i, ''],
  [/^pix enviado open finance\s+/i, 'Pix para '],
  [/^pix enviado\s+/i, 'Pix para '],
  [/^pix recebido\s+/i, 'Pix de '],
  [/^pix devolvido\s+/i, 'Pix devolvido de '],
  [/^pagamento cart[aã]o cr[eé]dito\b.*$/i, 'Pagamento do cartão'],
];

const gateways = new Set([
  'dl',
  'dm',
  'ebanx',
  'ec',
  'ifd',
  'iz',
  'mercadopago',
  'mp',
  'pag',
  'pagseguro',
  'paypal',
  'pg',
  'pic',
  'picpay',
  'pp',
  'ppro',
  'sq',
  'sumup',
  'zp',
]);

const countries = new Set(['br', 'bra', 'brasil', 'brazil']);

const states = new Set(
  'ac al ap am ba ce df es go ma mt ms mg pa pb pr pe pi rj rn rs ro rr sc sp se to'.split(' '),
);

const cities = [
  'sao paulo',
  'rio de janeiro',
  'belo horizonte',
  'porto alegre',
  'curitiba',
  'brasilia',
  'salvador',
  'recife',
  'fortaleza',
  'campinas',
  'florianopolis',
  'goiania',
  'manaus',
  'belem',
  'osasco',
  'barueri',
  'santo andre',
  'sao bernardo do campo',
  'guarulhos',
  'niteroi',
  'santos',
  'vitoria',
  'natal',
  'joao pessoa',
  'maceio',
  'teresina',
  'cuiaba',
  'campo grande',
  'londrina',
  'joinville',
  'ribeirao preto',
  'uberlandia',
  'sorocaba',
].map((city) => city.split(' '));

const smallWords = new Set([
  'a',
  'as',
  'o',
  'os',
  'de',
  'da',
  'das',
  'do',
  'dos',
  'e',
  'em',
  'para',
]);

const installment = /\b(?:parcela|parc)?\s*\d{1,2}\s*\/\s*\d{1,2}\b/gi;

function stripStatementPrefix(raw: string): { label: string; rest: string } {
  const text = raw.replace(/\s+/g, ' ').trim();
  for (const [pattern, label] of statementPrefixes) {
    if (pattern.test(text)) {
      const rest = text.replace(pattern, '').split(/\s+-\s+/)[0] ?? '';
      return { label, rest };
    }
  }
  return { label: '', rest: text };
}

function endsWithCity(tokens: string[]): number {
  for (const city of cities) {
    const tail = tokens.slice(-city.length);
    if (tail.length === city.length && tail.every((token, index) => token === city[index])) {
      return city.length;
    }
  }
  return 0;
}

function dropLocation(words: string[]): string[] {
  const result = [...words];
  let changed = true;
  while (changed && result.length > 1) {
    changed = false;
    const normalized = result.map(normalizeText);
    const last = normalized.at(-1) ?? '';
    const cityLength = endsWithCity(normalized);
    if (countries.has(last) || (states.has(last) && result.length > 2)) {
      result.pop();
      changed = true;
    } else if (cityLength > 0 && result.length > cityLength) {
      result.splice(-cityLength);
      changed = true;
    }
  }
  return result;
}

function isGateway(segment: string): boolean {
  return gateways.has(normalizeText(segment));
}

export function withoutBankDetails(rawDescription: string): string {
  const { label, rest } = stripStatementPrefix(rawDescription);
  return label + rest;
}

const prefixUnknownToDedupe = /^\s*transfer[eê]ncia recebida pelo pix via open banking\b/i;

function cleanWords(raw: string, forDedupe = false): string[] {
  const { label, rest } =
    forDedupe && prefixUnknownToDedupe.test(raw)
      ? { label: '', rest: raw }
      : stripStatementPrefix(raw);
  const segments = rest
    .split('*')
    .map((segment) => segment.trim())
    .filter(Boolean);
  const merchants = segments.filter((segment) => !isGateway(segment));
  const words = (merchants.length === 0 && !forDedupe ? segments : merchants)
    .join(' ')
    .replace(/\.com(?:\.br)?\b/gi, ' ')
    .replace(installment, ' ')
    .replace(/[^\p{L}\p{N}&\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .filter((word, index) => index === 0 || !/\d/.test(word));
  const labelWords = label.split(/\s+/).filter(Boolean);
  return [...labelWords, ...dropLocation(words)];
}

function keyOf(words: string[]): string {
  return normalizeText(words.join(' '))
    .replace(/[^a-z0-9& ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const namelessTransfer = /^(?:pix(?: devolvido)?|transferencia) (?:para|de)$/;

export function merchantKey(rawDescription: string): string {
  const key = keyOf(cleanWords(rawDescription));
  return namelessTransfer.test(key) ? '' : key;
}

// Saved in dedupe hashes: changing the result makes old lines import again.
export function dedupeKey(rawDescription: string): string {
  return keyOf(cleanWords(rawDescription, true));
}

function titleCase(word: string, index: number): string {
  const lower = word.toLocaleLowerCase('pt-BR');
  if (index > 0 && smallWords.has(lower)) {
    return lower;
  }
  return lower.charAt(0).toLocaleUpperCase('pt-BR') + lower.slice(1);
}

export function friendlyDescription(rawDescription: string): string {
  const words = cleanWords(rawDescription);
  if (words.length === 0) {
    return rawDescription.replace(/\s+/g, ' ').trim();
  }
  return words.map(titleCase).join(' ');
}

export type StatementTokenKind = 'kept' | 'payment' | 'code' | 'city' | 'installment';

export type StatementToken = { text: string; kind: StatementTokenKind };

const installmentWord = /^\d{1,2}\/\d{1,2}$/;
const installmentLabel = new Set(['parcela', 'parc']);

function wordTokens(words: string[], startsKey: boolean): StatementToken[] {
  const tokens: StatementToken[] = [];
  let first = startsKey;
  for (const [index, word] of words.entries()) {
    const bare = word.replace(/\.com(?:\.br)?$/i, '').replace(/[^\p{L}\p{N}&]/gu, '');
    const next = words[index + 1] ?? '';
    if (
      installmentWord.test(word) ||
      (installmentLabel.has(normalizeText(word)) && installmentWord.test(next))
    ) {
      tokens.push({ text: word, kind: 'installment' });
    } else if (!bare || (!first && /\d/.test(bare))) {
      tokens.push({ text: word, kind: 'code' });
    } else {
      tokens.push({ text: word, kind: 'kept' });
      first = false;
    }
  }
  const kept = tokens.filter((token) => token.kind === 'kept');
  const located = dropLocation(kept.map((token) => token.text)).length;
  for (const token of kept.slice(located)) {
    token.kind = 'city';
  }
  return tokens;
}

export function statementTokens(rawDescription: string): StatementToken[] {
  const text = rawDescription.replace(/\s+/g, ' ').trim();
  const tokens: StatementToken[] = [];
  let rest = text;
  let tail: string[] = [];
  for (const [pattern, label] of statementPrefixes) {
    const match = text.match(pattern);
    if (match) {
      tokens.push({ text: match[0].trim(), kind: label ? 'kept' : 'payment' });
      [rest = '', ...tail] = text.slice(match[0].length).split(/\s+-\s+/);
      break;
    }
  }
  const words: string[] = [];
  const segments = rest
    .split('*')
    .map((part) => part.trim())
    .filter(Boolean);
  const onlyGateways = segments.every(isGateway);
  for (const segment of segments) {
    if (!onlyGateways && isGateway(segment)) {
      tokens.push(...wordTokens(words.splice(0), !tokens.some((token) => token.kind === 'kept')));
      tokens.push({ text: `${segment}*`, kind: 'payment' });
    } else {
      words.push(...segment.split(' '));
    }
  }
  const startsKey = !tokens.some((token) => token.kind === 'kept');
  tokens.push(...wordTokens(words, startsKey));
  tokens.push(...tail.map((part): StatementToken => ({ text: part, kind: 'code' })));
  return tokens;
}
