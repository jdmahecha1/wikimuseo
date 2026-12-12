import { defineConfig, devices } from '@playwright/test';

// En local se usa el Chrome instalado (no está el Chromium de Playwright); en CI, el que descarga Playwright.
// WebGL se dibuja por software con SwiftShader.
const chrome = { channel: process.env.CI ? undefined : 'chrome', launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } };

export default defineConfig({
  testDir: 'e2e',
  // En CI el WebGL va por software en un runner de 2 núcleos: más margen.
  timeout: process.env.CI ? 300_000 : 120_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: { baseURL: 'http://localhost:5182', trace: 'retain-on-failure' },
  projects: [{ name: 'escritorio', use: { ...devices['Desktop Chrome'], ...chrome, viewport: { width: 1280, height: 720 } } }],
  webServer: {
    command: 'npx vite --port 5182 --strictPort --bypass-lock',
    url: 'http://localhost:5182',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
