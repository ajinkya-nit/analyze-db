import { defineConfig } from '@playwright/test';

// Requires disposable internal PostgreSQL and customer database fixtures.
export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.integration.ts',
  timeout: 90_000,
  use: { channel: process.env.CI ? 'chromium' : 'chrome', baseURL: 'http://127.0.0.1:4174' },
  webServer: [
    { command: 'node ../backend/src/server.js', url: 'http://127.0.0.1:53989/api/health', reuseExistingServer: false, timeout: 45_000 },
    { command: 'npm run build && npm run preview -- --host 127.0.0.1 --port 4174 --strictPort', url: 'http://127.0.0.1:4174', reuseExistingServer: false },
  ],
  reporter: 'list',
});
