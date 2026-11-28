import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';

const url = 'http://127.0.0.1:4281';
const systemChrome =
  process.platform === 'darwin' &&
  existsSync('/Applications/Google Chrome.app');
export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  workers: 1,
  fullyParallel: false,
  use: {
    baseURL: url,
    channel:
      process.env.PLAYWRIGHT_CHANNEL ?? (systemChrome ? 'chrome' : undefined),
    launchOptions: {
      args: [
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
      ],
    },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    viewport: { width: 1440, height: 1000 },
  },
  webServer: {
    command: 'node scripts/start.mjs',
    env: { PORT: '4281', HOST: '127.0.0.1', IMAGINE_IT_DEMO: '1' },
    url,
    reuseExistingServer: false,
    timeout: 20_000,
  },
});
