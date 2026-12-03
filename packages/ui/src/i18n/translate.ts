import { en } from './en';
import { ptBR, type MessageKey } from './pt-BR';

export type Locale = 'pt-BR' | 'en';

export const locales: readonly Locale[] = ['pt-BR', 'en'];

const dictionaries: Record<Locale, Record<MessageKey, string>> = { 'pt-BR': ptBR, en };

export type Translate = (key: MessageKey, values?: Record<string, string | number>) => string;

export function createTranslator(locale: Locale): Translate {
  const dictionary = dictionaries[locale];
  return (key, values) => {
    const message = dictionary[key];
    if (!values) {
      return message;
    }
    return message.replace(/\{(\w+)\}/g, (match, name: string) =>
      name in values ? String(values[name]) : match,
    );
  };
}

export function defaultCategoryNames(locale: Locale): Record<string, string> {
  const dictionary = dictionaries[locale];
  const prefix = 'category.';
  return Object.fromEntries(
    Object.entries(dictionary)
      .filter(([key]) => key.startsWith(prefix) && key !== 'category.none')
      .map(([key, value]) => [key.slice(prefix.length), value]),
  );
}

export type { MessageKey };
