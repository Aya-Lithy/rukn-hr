import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const alias = {
  '@': fileURLToPath(new URL('./src', import.meta.url)),
  '@messages': fileURLToPath(new URL('./messages', import.meta.url)),
  // Next.js uses this package to keep server code out of the browser. Tests run on the server side of it.
  'server-only': fileURLToPath(new URL('./tests/server-only.ts', import.meta.url)),
};

/** Three independent projects, so they can run side by side: `pnpm test --project rules`. */
export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias },
        test: {
          name: 'rules',
          include: ['src/{domain,i18n,features,ui}/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        resolve: { alias },
        test: {
          name: 'server',
          include: ['src/server/**/*.test.ts'],
          environment: 'node',
          // The demo company lives around "today". Two days before the 2027 rules is a good day to test.
          env: { RUKN_TODAY: '2026-12-30', RUKN_DATA: 'memory://' },
          testTimeout: 20_000,
          hookTimeout: 30_000,
        },
      },
      {
        plugins: [react()],
        resolve: { alias },
        test: {
          name: 'interface',
          include: ['src/{ui,features}/**/*.test.tsx'],
          environment: 'jsdom',
          setupFiles: ['./tests/setup-dom.ts'],
        },
      },
    ],
    coverage: { include: ['src/domain/**', 'src/server/**'], exclude: ['**/*.test.*'] },
  },
});
