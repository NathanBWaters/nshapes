import { defineConfig, devices } from '@playwright/test';

const port = process.env.PLAYWRIGHT_PORT ?? '8081';
const baseURL = `http://localhost:${port}`;
// Mute Chromium OS audio output during automated tests by default (set TRIOEVO_TEST_AUDIO=1 to listen).
const allowTestAudio = process.env.TRIOEVO_TEST_AUDIO === '1';
const webServerEnv = allowTestAudio
  ? {
      ...Object.fromEntries(
        Object.entries(process.env).filter((entry): entry is [string, string] => typeof entry[1] === 'string')
      ),
      EXPO_PUBLIC_ALLOW_TEST_AUDIO: '1',
    }
  : undefined;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [['list'], ['github']] : 'html',
  use: {
    baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: allowTestAudio ? {} : { args: ['--mute-audio'] },
      },
    },
    {
      name: 'iphone-se',
      use: { ...devices['iPhone SE'] },
    },
    {
      name: 'iphone-12-pro',
      use: { ...devices['iPhone 12 Pro'] },
    },
  ],
  webServer: {
    command: `npx expo start --web --port ${port}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 240000,
    ...(webServerEnv ? { env: webServerEnv } : {}),
  },
});
