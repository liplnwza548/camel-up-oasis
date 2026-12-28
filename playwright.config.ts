import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/browser',
  timeout: 360_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: 'http://localhost:4173',
    channel: 'chrome', // system Chrome; avoids browser download
    headless: true,
    actionTimeout: 20000, // never hang silently on a missing control
  },
  projects: [
    {
      name: 'legacy',
      testMatch: /phase\d+\.spec\.ts/,
    },
    {
      name: 'oasis',
      testMatch: /oasis\.spec\.ts/,
    },
    {
      name: 'oasis-v4',
      testMatch: /oasis-v4-online\.spec\.ts/,
    },
    {
      name: 'oasis-v7',
      testMatch: /oasis-v7\.spec\.ts/,
    },
  ],
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 900_000,
  },
  reporter: [['line']],
});
