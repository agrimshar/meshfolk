import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['**/*.test.ts'],
    exclude: ['node_modules/**'],
    setupFiles: ['./helpers/setup.ts'],
    testTimeout: 30_000,
    hookTimeout: 120_000,
    // Files run one at a time: realtime and rate limit tests measure time and count rows,
    // and sharing one local stack in parallel makes those numbers noisy.
    fileParallelism: false,
  },
});
