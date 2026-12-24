// Unit tests for the pure display and view-model functions (src/**/*.test.ts). They run in
// Node: no React Native, no Expo modules. Dates are checked in UTC so "Today" and "12:41"
// mean the same on every machine.
import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

process.env.TZ = 'UTC';

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    // tagRule.test.ts walks all of Unicode: over 5 s (the default limit) when `npm run check` loads every core.
    testTimeout: 20_000,
  },
});
