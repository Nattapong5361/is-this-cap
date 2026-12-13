import { defineConfig, devices } from '@playwright/test';

const TEST_PORT = Number(process.env.PLAYWRIGHT_PORT || 4173);
const TEST_ORIGIN = `http://127.0.0.1:${TEST_PORT}`;

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  outputDir: 'test-results',
  use: {
    baseURL: TEST_ORIGIN,
    viewport: { width: 1280, height: 720 },
    trace: 'on-first-retry',
    screenshot: 'only-on-failure'
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: {
          args: [
            '--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream'
          ]
        }
      }
    }
  ],
  webServer: {
    command: 'node tests/e2e/test-server.mjs',
    url: TEST_ORIGIN,
    env: { PORT: String(TEST_PORT) },
    reuseExistingServer: !process.env.CI
  }
});
