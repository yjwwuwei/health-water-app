import { defineConfig } from 'vitest/config'
export default defineConfig({
  define: {
    __CLOUD_ENABLED__: 'true',
    __LEGACY_IMPORT__: 'false',
    __CLOUD_CONFIGURED__: 'true',
    __VNEXT_ENABLED__: 'false',
    __POSE_BUNDLED__: 'true',
  },
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    setupFiles: ['tests/setup.ts'],
    restoreMocks: true,
  },
})
