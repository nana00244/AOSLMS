import { defineConfig } from '@playwright/test';
export default defineConfig({
  outputDir: '.temp/security-test-results',
  testDir: './tests',
  testMatch: ['security.spec.ts', 'mfa.spec.ts'],
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:5206',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE },
  },
  webServer: {
    command: 'npm run preview -- --port 5206 --strictPort',
    url: 'http://127.0.0.1:5206',
    reuseExistingServer: false,
  },
});
