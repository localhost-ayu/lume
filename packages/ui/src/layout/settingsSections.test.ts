import { describe, expect, it } from 'vitest';
import { matchSettingsSections, settingsSections, type SettingsSection } from './settingsSections';

const texts: Record<SettingsSection, string> = {
  month: 'Mês financeiro dia salário',
  appearance: 'Aparência tema modo escuro',
  language: 'Idioma e números moeda',
  shortcuts: 'Atalhos teclado',
  organize: 'Organização contas categorias',
  privacy: 'Privacidade PIN atualizações',
  about: 'Sobre versão',
};

const match = (query: string) => [...matchSettingsSections(query, (section) => texts[section])];

describe('matchSettingsSections', () => {
  it('shows every section for an empty query', () => {
    expect(match('  ')).toEqual([...settingsSections]);
  });

  it('ignores accents and case', () => {
    expect(match('SALARIO')).toEqual(['month']);
    expect(match('aparencia')).toEqual(['appearance']);
  });

  it('needs every word to match', () => {
    expect(match('tema escuro')).toEqual(['appearance']);
    expect(match('tema atalho')).toEqual([]);
  });
});
