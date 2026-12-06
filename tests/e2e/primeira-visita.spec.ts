import { expect, test } from '@playwright/test';
import { resolve } from 'node:path';

// Primeira visita: o motor de leitura deve ficar guardado sem precisar reabrir o app,
// e a leitura deve funcionar sem internet em seguida.
test('leitura sem internet já após a primeira visita', async ({ page, context }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Começar' }).click();
  await page.goto('./#/ajustes/armazenamento');
  await expect(page.getByText('Pronta')).toBeVisible({ timeout: 60_000 });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.goto('./');
  await page.getByTestId('files-input').setInputFiles(resolve(import.meta.dirname, '../../docs/amostras/01-nitido-portaria671-entrada.jpg'));
  await page.getByRole('button', { name: 'Reconhecer texto' }).click();
  await expect(page.getByLabel('Data')).toHaveValue('2026-10-22', { timeout: 120_000 });
});
