import { normalizeText } from './text';

export type CategoryKind = 'expense' | 'income' | 'transfer';

export type DefaultCategory = {
  key: string;
  kind: CategoryKind;
  icon: string;
};

export const defaultCategories: readonly DefaultCategory[] = [
  { key: 'food', kind: 'expense', icon: 'utensils' },
  { key: 'transport', kind: 'expense', icon: 'car' },
  { key: 'housing', kind: 'expense', icon: 'home' },
  { key: 'health', kind: 'expense', icon: 'heart' },
  { key: 'leisure', kind: 'expense', icon: 'gamepad' },
  { key: 'other-expense', kind: 'expense', icon: 'ellipsis' },
  { key: 'fees', kind: 'expense', icon: 'percent' },
  { key: 'salary', kind: 'income', icon: 'briefcase' },
  { key: 'freelance', kind: 'income', icon: 'laptop' },
  { key: 'refund', kind: 'income', icon: 'receipt' },
  { key: 'yield', kind: 'income', icon: 'trending-up' },
  { key: 'other-income', kind: 'income', icon: 'plus' },
];

export type CategoryHeuristic = {
  categoryKey: string;
  keywords: readonly string[];
};

export const defaultHeuristics: readonly CategoryHeuristic[] = [
  {
    categoryKey: 'food',
    keywords: [
      'ifood',
      'rappi',
      'restaurante',
      'lanchonete',
      'padaria',
      'mercado',
      'supermercado',
      'acougue',
      'hortifruti',
      'pizza',
      'cafe',
      'almoco',
      'jantar',
      'lanche',
    ],
  },
  {
    categoryKey: 'transport',
    keywords: [
      'uber',
      '99',
      'cabify',
      'onibus',
      'metro',
      'gasolina',
      'posto',
      'estacionamento',
      'pedagio',
    ],
  },
  {
    categoryKey: 'housing',
    keywords: ['aluguel', 'condominio', 'luz', 'energia', 'agua', 'internet', 'gas', 'iptu'],
  },
  {
    categoryKey: 'health',
    keywords: [
      'farmacia',
      'drogaria',
      'medico',
      'consulta',
      'exame',
      'dentista',
      'academia',
      'plano de saude',
    ],
  },
  {
    categoryKey: 'leisure',
    keywords: [
      'cinema',
      'netflix',
      'spotify',
      'steam',
      'show',
      'ingresso',
      'bar',
      'viagem',
      'jogo',
    ],
  },
  {
    categoryKey: 'fees',
    keywords: ['tarifa', 'iof', 'anuidade', 'juros', 'encargos', 'multa'],
  },
  { categoryKey: 'salary', keywords: ['salario', 'holerite', 'folha de pagamento'] },
  { categoryKey: 'freelance', keywords: ['freela', 'freelance', 'projeto', 'cliente'] },
  { categoryKey: 'refund', keywords: ['reembolso', 'estorno', 'devolucao'] },
  { categoryKey: 'yield', keywords: ['rendimento', 'dividendos', 'juros', 'cdb'] },
];

export type CategorySuggestion = {
  categoryKey: string;
  keyword: string;
};

export function containsWord(text: string, keyword: string): boolean {
  return ` ${text} `.includes(` ${keyword} `) || (keyword.length > 3 && text.includes(keyword));
}

const marketplace = /\bmercado ?(?:livre|pago)\b/;

export function suggestCategory(
  description: string,
  kind: CategoryKind,
  heuristics: readonly CategoryHeuristic[] = defaultHeuristics,
  categories: readonly DefaultCategory[] = defaultCategories,
): CategorySuggestion | null {
  const text = normalizeText(description);
  if (!text) {
    return null;
  }
  const isMarketplace = marketplace.test(text);
  for (const heuristic of heuristics) {
    const category = categories.find((candidate) => candidate.key === heuristic.categoryKey);
    if (category?.kind !== kind) {
      continue;
    }
    const keyword = heuristic.keywords.find(
      (candidate) => !(isMarketplace && candidate === 'mercado') && containsWord(text, candidate),
    );
    if (keyword) {
      return { categoryKey: heuristic.categoryKey, keyword };
    }
  }
  return null;
}

export type HeuristicOverrides = Record<string, readonly string[]>;

export function cleanKeywords(keywords: readonly string[]): string[] {
  return [...new Set(keywords.map(normalizeText).filter(Boolean))];
}

export function mergeHeuristics(overrides: HeuristicOverrides = {}): CategoryHeuristic[] {
  return defaultHeuristics.map((heuristic) => {
    const custom = overrides[heuristic.categoryKey];
    return custom ? { ...heuristic, keywords: cleanKeywords(custom) } : heuristic;
  });
}
