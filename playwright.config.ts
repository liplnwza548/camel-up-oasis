import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/browser',
  timeout: 300_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: 'http://localhost:4173',
    channel: 'chrome', // system Chrome; avoids browser download
    headless: true,
  },
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
  reporter: [['line']],
});
