import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4189'

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  reporter: 'list',
  use: {
    baseURL,
    browserName: 'chromium',
    locale: 'ru-RU',
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'node server/main.ts',
    env: { PORT: '4189', DEMO_MEMORY: '1' },
    url: baseURL,
    reuseExistingServer: false,
  },
})
