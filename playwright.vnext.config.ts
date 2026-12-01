import { defineConfig } from '@playwright/test'
import base from './playwright.config'

export default defineConfig({
  ...base,
  testDir: './tests',
  testMatch: ['**/vnext/*.spec.ts', '**/e2e/sw-update.spec.ts'],
  outputDir: 'test-results/vnext',
})
