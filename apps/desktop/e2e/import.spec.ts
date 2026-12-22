import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const fixture = (name: string) =>
  fileURLToPath(new URL(`../../../packages/importers/fixtures/${name}`, import.meta.url));

async function finishOnboarding(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Gostei deste' }).click();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await page.getByRole('button', { name: 'Pular e adicionar à mão' }).click();
  await page.getByRole('button', { name: 'Abrir o Lume' }).click();
  await expect(page.getByRole('navigation', { name: 'Navegação principal' })).toBeVisible();
}

async function importFile(page: Page, name: string) {
  await page.locator('input[type="file"]').setInputFiles(fixture(name));
  const dialog = page.getByRole('dialog', { name: 'Importar extrato' });
  await expect(dialog).toBeVisible();
  return dialog;
}

function reviewRow(page: Page, description: string) {
  return page.getByRole('row').filter({ hasText: description });
}

test('imports, reviews, confirms and undoes a nubank account statement', async ({ page }) => {
  await finishOnboarding(page);

  const dialog = await importFile(page, 'nubank-account.csv');
  await expect(dialog).toContainText('Parece um extrato de conta do Nubank');
  await expect(dialog).toContainText('6 linhas lidas');
  await dialog.getByRole('button', { name: 'Revisar' }).click();

  await expect(page.getByRole('heading', { name: 'Revise antes de virar dado' })).toBeVisible();
  await expect(page.getByText('2 linhas não foram lidas')).toBeVisible();
  await expect(reviewRow(page, 'Ifood Restaurante')).toContainText('palavra: ifood');

  await reviewRow(page, 'Boleto Condominio')
    .getByRole('checkbox', { name: 'Importar esta linha' })
    .uncheck();
  await reviewRow(page, 'Posto Exemplo Loja')
    .getByRole('combobox', { name: 'Categoria' })
    .selectOption({ label: 'Lazer' });
  await page
    .getByRole('row')
    .filter({ hasText: 'Padaria São João' })
    .first()
    .getByRole('combobox', { name: 'Categoria' })
    .selectOption({ label: 'Lazer' });
  await expect(page.getByRole('status').filter({ hasText: 'Aplicar Lazer' })).toBeVisible();
  await page.getByRole('button', { name: 'Aplicar', exact: true }).click();

  await expect(page.getByText('5 novas')).toBeVisible();
  await expect(page.getByText('1 ignoradas')).toBeVisible();

  await page.keyboard.press('Control+Enter');
  await expect(page.getByRole('grid', { name: 'Transações' })).toBeVisible();
  await expect(page.getByText('5 transações importadas')).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'Padaria São João' })).toHaveCount(2);
  await expect(page.getByRole('row').filter({ hasText: 'Boleto Condominio' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect(page.getByText('Importação desfeita')).toBeVisible();
  await expect(page.getByText('Seu primeiro mês começa aqui')).toBeVisible();

  await page.getByRole('button', { name: /Caixa de entrada/ }).click();
  await expect(page.getByText('nubank-account.csv')).toBeVisible();
  await page.getByRole('button', { name: 'Descartar' }).click();
  await expect(page.getByText('nubank-account.csv')).toHaveCount(0);
});

test('marks lines of a file imported twice as duplicates', async ({ page }) => {
  await finishOnboarding(page);

  await (await importFile(page, 'bank.ofx')).getByRole('button', { name: 'Revisar' }).click();
  await page.getByRole('button', { name: /Confirmar \d+ transações/ }).click();
  await expect(page.getByText('3 transações importadas')).toBeVisible();

  const dialog = await importFile(page, 'bank.ofx');
  await expect(dialog).toContainText('Este arquivo já passou por aqui');
  await dialog.getByRole('button', { name: 'Importar mesmo assim' }).click();
  await dialog.getByRole('button', { name: 'Revisar' }).click();

  await expect(page.getByText('Nada novo neste arquivo')).toBeVisible();
  await expect(page.getByText('3 duplicadas')).toBeVisible();
  await expect(page.getByRole('button', { name: /Confirmar \d+ transações/ })).toBeDisabled();
});

test('imports a statement during onboarding and opens its review', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Gostei deste' }).click();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await page.locator('input[type="file"]').setInputFiles(fixture('nubank-account.csv'));
  await expect(page.getByRole('status').filter({ hasText: 'já com categoria' })).toContainText(
    'Nubank — Conta (CSV)',
  );
  await page.getByRole('button', { name: /Continuar/ }).click();
  await page.getByRole('button', { name: 'Começar a revisão' }).click();
  await expect(page.getByRole('heading', { name: 'Revise antes de virar dado' })).toBeVisible();
});

test('asks for today’s balance after an import and shows where it comes from', async ({ page }) => {
  await finishOnboarding(page);
  await expect(page.getByText(/Parcial: Conta corrente sem saldo conferido/)).toBeVisible();

  await (
    await importFile(page, 'nubank-account.csv')
  )
    .getByRole('button', { name: 'Revisar' })
    .click();
  await page.keyboard.press('Control+Enter');
  await expect(page.getByRole('grid', { name: 'Transações' })).toBeVisible();

  await page.getByRole('button', { name: 'Início' }).click();
  const balances = page.getByRole('dialog', { name: 'Quanto você tem hoje?' });
  await balances.getByRole('textbox', { name: 'Conta corrente' }).fill('1.017,83');
  await balances.getByRole('button', { name: 'Guardar saldos' }).click();
  await expect(balances).toHaveCount(0);
  await expect(page.getByText(/saldo conferido em/)).toBeVisible();
  await expect(page.getByText('Saldo registrado')).toBeVisible();
});
