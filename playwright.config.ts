import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  use: { baseURL: 'http://localhost:5179' },
  webServer: {
    command: 'pnpm examples --port 5179 --strictPort',
    url: 'http://localhost:5179',
    reuseExistingServer: false,
  },
});
