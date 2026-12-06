import { expect, test, type Page } from '@playwright/test';
import { resolve } from 'node:path';

const sample = (name: string) => resolve(import.meta.dirname, '../../docs/amostras', name);
const shots = resolve(import.meta.dirname, '../../docs/telas');

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
/** Navega o calendário até o mês pedido (o teste pode rodar em qualquer data). */
async function goToMonth(page: Page, month: number, year: number) {
  for (let i = 0; i < 36; i++) {
    const [m, y] = (await page.locator('.month-title').textContent())!.toLowerCase().split(' de ');
    const diff = (year - Number(y)) * 12 + (month - 1 - MONTHS.indexOf(m));
    if (diff === 0) return;
    await page.getByRole('button', { name: diff > 0 ? 'Próximo mês' : 'Mês anterior' }).click();
  }
}

async function importAndRead(page: Page, file: string) {
  await page.getByTestId('files-input').setInputFiles(sample(file));
  await expect(page.getByRole('button', { name: 'Reconhecer texto' })).toBeVisible();
  await page.getByRole('button', { name: 'Reconhecer texto' }).click();
  // OCR roda no navegador (Tesseract em WebAssembly).
  await expect(page.getByRole('button', { name: /e confirmar/ })).toBeVisible({ timeout: 120_000 });
}

test('fluxo completo do portal', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  await test.step('primeira abertura: apresentação de privacidade', async () => {
    await page.goto('./');
    await expect(page.getByRole('dialog', { name: 'Bem-vindo ao Meu Ponto Digital' })).toBeVisible();
    await page.screenshot({ path: `${shots}/00-boas-vindas.png` });
    await page.getByRole('button', { name: 'Começar' }).click();
    await expect(page.getByRole('heading', { name: 'Meu Ponto Digital' })).toBeVisible();
    await expect(page.getByText('Nenhum ticket ainda.')).toBeVisible();
  });

  await test.step('ticket nítido: OCR, revisão e confirmação', async () => {
    await page.getByTestId('files-input').setInputFiles(sample('01-nitido-portaria671-entrada.jpg'));
    await expect(page.getByRole('button', { name: 'Reconhecer texto' })).toBeVisible();
    await page.screenshot({ path: `${shots}/01-editor.png` });
    await page.getByRole('button', { name: 'Reconhecer texto' }).click();
    await expect(page.getByRole('button', { name: /e confirmar/ })).toBeVisible({ timeout: 120_000 });
    await expect(page.getByLabel('Data')).toHaveValue('2026-10-22');
    await expect(page.getByLabel('Horário')).toHaveValue('08:01');
    await expect(page.getByLabel('Tipo')).toHaveValue('entrada');
    await expect(page.getByLabel('CNPJ')).toHaveValue('11.222.333/0001-81');
    await expect(page.getByLabel('Nº do ticket / NSR')).toHaveValue('000012345');
    await page.screenshot({ path: `${shots}/02-revisao.png`, fullPage: true });
    await page.getByRole('button', { name: 'Salvar e confirmar' }).click();
    await expect(page.getByText('1', { exact: true }).first()).toBeVisible();
  });

  await test.step('ticket sem tipo impresso: confirmação obrigatória', async () => {
    await importAndRead(page, '02-inclinado-portaria1510-sem-tipo.jpg');
    await expect(page.getByRole('button', { name: 'Salvar e confirmar' })).toBeDisabled();
    await expect(page.getByText('Escolha o tipo de marcação.')).toBeVisible();
    await page.screenshot({ path: `${shots}/03-revisao-pendente.png`, fullPage: true });
    await page.getByLabel('Tipo').selectOption('inicioIntervalo');
    // A data lida (22/10/20 → 2020) foi marcada como duvidosa: o usuário corrige.
    await page.getByLabel('Data').fill('2026-10-22');
    await expect(page.getByLabel('Horário')).toHaveValue('12:03');
    // Campos certos, mas com confiança média: o usuário confere explicitamente.
    for (const button of await page.getByRole('button', { name: 'Está correto' }).all()) {
      if (await button.isEnabled()) await button.click();
    }
    await expect(page.getByRole('button', { name: 'Salvar e confirmar' })).toBeEnabled();
    await page.getByRole('button', { name: 'Salvar e confirmar' }).click();
    await expect(page.getByText('tickets arquivados')).toBeVisible();
  });

  await test.step('foto tremida: aviso antes da leitura e opção de fotografar de novo', async () => {
    await page.getByTestId('files-input').setInputFiles(resolve(import.meta.dirname, 'fixtures/tremida.jpg'));
    await expect(page.getByText('Esta foto provavelmente não vai ser lida bem')).toBeVisible();
    await expect(page.getByText(/tremida ou fora de foco/)).toBeVisible();
    await page.screenshot({ path: `${shots}/12-foto-tremida.png` });
    // O seletor abre no mesmo toque (exigência do Safari no iPhone).
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Escolher outra foto' }).click()]);
    await chooser.setFiles([]);
    await expect(page.getByRole('button', { name: 'Reconhecer texto' })).toHaveCount(0);
  });

  await test.step('valor conhecido: empresa lida com erro é corrigida pelos tickets confirmados', async () => {
    await importAndRead(page, '../../tests/e2e/fixtures/empresa-com-erro.jpg');
    await expect(page.getByText('Ajustes com base nos seus tickets confirmados')).toBeVisible();
    await expect(page.getByText(/“PADARIA BOM DIA LTOA” corrigido para “PADARIA BOM DIA LTDA”/)).toBeVisible();
    await expect(page.getByLabel('Empresa')).toHaveValue('PADARIA BOM DIA LTDA');
    await page.screenshot({ path: `${shots}/13-ajuste-automatico.png`, fullPage: true });
    await page.getByRole('button', { name: 'Cancelar' }).first().click();
    await page.getByRole('button', { name: 'Descartar e sair' }).click();
  });

  await test.step('foto repetida: alerta de duplicidade, nada apagado', async () => {
    await importAndRead(page, '04-foto-repetida-do-01.jpg');
    await page.getByRole('button', { name: 'Salvar e confirmar' }).click();
    await expect(page.getByRole('dialog', { name: 'Possível duplicidade' })).toBeVisible();
    await page.screenshot({ path: `${shots}/04-duplicidade.png` });
    await page.getByRole('dialog', { name: 'Possível duplicidade' }).getByRole('button', { name: 'Cancelar' }).click();
    await page.getByRole('button', { name: 'Cancelar' }).first().click();
    await page.getByRole('button', { name: 'Descartar e sair' }).click();
    await expect(page.getByText('tickets arquivados')).toBeVisible();
  });

  await test.step('tela inicial', async () => {
    await page.screenshot({ path: `${shots}/05-inicio.png` });
    await expect(page.locator('.stat b').first()).toHaveText('2');
  });

  await test.step('busca por horário, data e texto', async () => {
    await page.getByRole('link', { name: 'Arquivo' }).click();
    const search = page.getByLabel('Buscar no arquivo');
    const cases: [string, number][] = [['8h01', 1], ['8:01', 1], ['12:03', 1], ['22/10', 2], ['22/10/26', 2], ['outubro', 2],
      ['quinta-feira', 2], ['padaria', 1], ['alfa', 1], ['000012345', 1], ['maria oliveira', 1], ['inexistente', 0]];
    for (const [q, n] of cases) {
      await search.fill(q);
      await expect(page.locator('.ticket-row'), `busca "${q}"`).toHaveCount(n);
    }
    await search.fill('');
    await page.screenshot({ path: `${shots}/06-arquivo.png` });
  });

  await test.step('dados continuam após recarregar', async () => {
    await page.reload();
    await expect(page.locator('.ticket-row')).toHaveCount(2);
  });

  await test.step('edição registra histórico e preserva o OCR', async () => {
    await page.getByLabel('Buscar no arquivo').fill('08:01');
    await page.locator('.ticket-row').first().click();
    const ocr = await page.locator('.ocr-text').textContent();
    await page.getByRole('button', { name: 'Editar' }).click();
    await page.getByLabel('Horário').fill('08:07');
    await page.getByRole('button', { name: 'Salvar e confirmar' }).click();
    await expect(page.getByText('08:01 → 08:07')).toBeVisible();
    expect(await page.locator('.ocr-text').textContent()).toBe(ocr);
    await page.screenshot({ path: `${shots}/07-detalhe.png`, fullPage: true });
  });

  await test.step('calendário e dia', async () => {
    await page.getByRole('link', { name: 'Calendário' }).click();
    await goToMonth(page, 10, 2026);
    // 22/10 tem entrada e início de intervalo: faltam retorno e saída.
    await expect(page.getByText('1 dia com marcações faltando em outubro')).toBeVisible();
    await expect(page.getByRole('link', { name: /Qui 22\/10 — termina no início do intervalo \(12:03\)/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /^22 de outubro, 2 ticket.*faltam marcações$/ })).toBeVisible();
    await page.screenshot({ path: `${shots}/08-calendario.png` });
    // Resumo de todo o arquivo e salto direto para outro mês/ano.
    await expect(page.getByText('Marcações faltando em todo o arquivo')).toBeVisible();
    await page.getByLabel('Ir para mês e ano').fill('2025-03');
    await expect(page.getByRole('heading', { name: 'Março de 2025', exact: true })).toBeVisible();
    await page.getByRole('button', { name: /^outubro de 2026: 1 dia/ }).click();
    await expect(page.getByRole('heading', { name: 'Outubro de 2026', exact: true })).toBeVisible();
    await page.locator('.card', { hasText: 'Marcações faltando em todo o arquivo' }).screenshot({ path: `${shots}/17-todo-arquivo.png` });
    await page.getByRole('link', { name: /^22 de outubro, 2 ticket/ }).click();
    await expect(page.getByText('Resumo da jornada')).toBeVisible();
    await expect(page.getByText('+3h56')).toBeVisible(); // 08:07 → 12:03
    await page.screenshot({ path: `${shots}/09-dia.png`, fullPage: true });
  });

  await test.step('backup, apagar tudo e restaurar sem perda', async () => {
    await page.goto('./#/ajustes/backup');
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Fazer backup agora' }).click()]);
    const zip = resolve(import.meta.dirname, '../../test-results/backup.zip');
    await download.saveAs(zip);
    await expect(page.getByText(/Backup gerado/)).toBeVisible();
    await page.screenshot({ path: `${shots}/10-backup.png` });

    await page.goto('./#/ajustes');
    await page.getByRole('button', { name: 'Apagar todos os dados' }).click();
    await page.getByRole('button', { name: 'Apagar tudo deste aparelho' }).click();
    await expect(page.getByText('Todos os tickets foram apagados deste aparelho.')).toBeVisible();

    await page.goto('./#/ajustes/backup');
    await page.getByTestId('restore-input').setInputFiles(zip);
    await page.getByRole('button', { name: 'Restaurar', exact: true }).click();
    await expect(page.getByText('2 ticket(s) restaurado(s).')).toBeVisible();
    await page.getByTestId('restore-input').setInputFiles(zip);
    await page.getByRole('button', { name: 'Restaurar', exact: true }).click();
    await expect(page.getByText('0 ticket(s) restaurado(s). 2 já existiam')).toBeVisible();

    await page.goto('./#/arquivo');
    await page.getByLabel('Buscar no arquivo').fill('');
    await expect(page.locator('.ticket-row')).toHaveCount(2);
    await page.locator('.ticket-row').first().click();
    await expect(page.locator('.photo img')).toBeVisible();
  });

  await test.step('arquivo que não é backup é recusado sem alterar nada', async () => {
    await page.goto('./#/ajustes/backup');
    await page.getByTestId('restore-input').setInputFiles(sample('01-nitido-portaria671-entrada.jpg'));
    await page.getByRole('button', { name: 'Restaurar', exact: true }).click();
    await expect(page.getByText(/não é um backup/)).toBeVisible();
  });

  await test.step('funciona sem internet (inclusive o OCR)', async () => {
    await page.goto('./');
    await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, null, { timeout: 30_000 }).catch(() => {});
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker?.controller);
    // O usuário confere em Ajustes › Onde meus dados ficam.
    await page.goto('./#/ajustes/armazenamento');
    await expect(page.getByText('Pronta')).toBeVisible({ timeout: 60_000 });
    await page.screenshot({ path: `${shots}/16-armazenamento.png` });
    await page.goto('./');
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByText('tickets arquivados')).toBeVisible();
    await importAndRead(page, '06-nitido-saida-mesmo-dia.jpg');
    await expect(page.getByLabel('Tipo')).toHaveValue('saida');
    await page.getByRole('button', { name: 'Salvar e confirmar' }).click();
    await expect(page.locator('.stat b').first()).toHaveText('3');
    await context.setOffline(false);
  });

  await test.step('escala 6x2 (Letra B) pelo link pré-preenchido e folgas no calendário', async () => {
    await page.goto('./#/ajustes/jornada?escala=6x2&letra=B&inicio=2026-10-26&folga=2026-10-29&entrada=06:00&saida=14:35&intervalo=60');
    await page.reload();
    await expect(page.getByText('Confira os dados abaixo')).toBeVisible();
    await expect(page.getByText(/Previsto por dia de trabalho: 7h35/)).toBeVisible();
    await page.getByRole('button', { name: 'Salvar escala' }).click();
    await expect(page.getByText('Escala salva.')).toBeVisible();
    await expect(page.getByText('Atual: 6x2 — Letra B, 06:00–14:35, desde 26/10/2026')).toBeVisible();
    await page.screenshot({ path: `${shots}/14-escala.png`, fullPage: true });

    await page.goto('./#/calendario');
    await goToMonth(page, 11, 2026);
    for (const d of [6, 7, 14, 15, 22, 23, 30]) await expect(page.getByRole('link', { name: new RegExp(`^${d} de novembro, folga`) })).toBeVisible();
    for (const d of [2, 5, 8, 13]) await expect(page.getByRole('link', { name: new RegExp(`^${d} de novembro, sem`) })).toBeVisible();
    await expect(page.getByText('Folgas em novembro de 2026')).toBeVisible();
    await page.screenshot({ path: `${shots}/15-calendario-folgas.png`, fullPage: true });

    await page.getByRole('link', { name: /^6 de novembro, folga/ }).click();
    await expect(page.getByText(/Folga prevista — escala 6x2 — Letra B/)).toBeVisible();
    await page.goto('./#/dia/2026-11-02');
    await expect(page.getByText(/previsto 06:00 às 14:35 \(7h35, escala 6x2 — Letra B\)/)).toBeVisible();
  });

  await test.step('jornada', async () => {
    await page.getByRole('link', { name: 'Jornada' }).click();
    await expect(page.getByText('Resumo do mês')).toBeVisible();
    await page.screenshot({ path: `${shots}/11-jornada.png`, fullPage: true });
  });

  expect(errors.filter((e) => !/favicon|Failed to load resource/.test(e))).toEqual([]);
});
