import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';

// Usa o Chromium pré-instalado no ambiente, se houver; senão, o do Playwright
// (`npx playwright install chromium`). PW_CHROMIUM permite indicar outro.
const candidates = [process.env.PW_CHROMIUM, '/opt/pw-browsers/chromium'].filter(Boolean) as string[];
const executablePath = candidates.find((p) => existsSync(p));

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 180_000,
  expect: { timeout: 60_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    // PW_BASE permite testar o portal publicado numa subpasta (ex.: GitHub Pages).
    baseURL: `http://localhost:4173${process.env.PW_BASE ?? '/'}`,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    acceptDownloads: true,
    launchOptions: executablePath ? { executablePath } : {},
    serviceWorkers: 'allow',
  },
  webServer: {
    command: 'npx vite preview --port 4173 --strictPort',
    url: `http://localhost:4173${process.env.PW_BASE ?? '/'}`,
    reuseExistingServer: false,
    env: { BASE_PATH: process.env.PW_BASE ?? '/' },
  },
});
