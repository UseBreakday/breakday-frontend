import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  workers: process.env.CI ? 2 : 1,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: {
    // The whole browser, as people have it. Playwright's smaller one can't show notifications.
    channel: 'chromium',
    baseURL: 'http://localhost:4173',
    // Answers made up by a test never reach a page that has an offline worker. The app's own tests allow it.
    serviceWorkers: 'block',
    launchOptions: {
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
      ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    },
  },
  projects: [
    { name: 'computer', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: { command: 'npx vite build --mode test --outDir dist-test && npx vite preview --outDir dist-test --port 4173', url: 'http://localhost:4173', timeout: 60_000 },
});
