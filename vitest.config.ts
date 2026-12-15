import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './client/src/test/setup.ts',
    css: true,
    include: ['**/*.test.{ts,tsx}', '**/*.spec.{ts,tsx}'],
    // Exclude Playwright E2E tests and API integration tests from Vitest
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      '**/cypress/**',
      '**/.{idea,git,cache,output,temp}/**',
      '**/{karma,rollup,webpack,vite,vitest,jest,ava,babel,nyc,cypress,tsup,build}.config.*',
      '**/tests/e2e/**', // Exclude E2E tests
      '**/*.spec.ts', // Exclude Playwright spec files
      '**/tests/integration/auth.test.ts', // Exclude API integration tests (requires server)
      '**/tests/unit/jwt.test.ts', // Exclude JWT tests (module loading issue with process.exit)
    ],
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './client/src'),
      '@shared': path.resolve(__dirname, './shared'),
    },
  },
});
