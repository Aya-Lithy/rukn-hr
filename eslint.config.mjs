import { readFileSync } from 'node:fs';
import next from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';
import rukn from './eslint/rules.mjs';

/** Read from the theme, so this rule and the styles cannot disagree. */
const theme = readFileSync(new URL('./src/app/globals.css', import.meta.url), 'utf8');
const breakpoints = [...theme.matchAll(/--breakpoint-([\w-]+):/g)].map(([, name]) => name);

export default defineConfig(
  { ignores: ['.data/**', 'coverage/**', 'test-results/**', 'playwright-report/**'] },
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },
  next,
  nextTypescript,

  // Rules that read the types. They find what TypeScript allows and people do not mean.
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.recommendedTypeCheckedOnly],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      '@typescript-eslint/no-deprecated': 'error',
      // A new kind of leave or a new role has to be thought about in every switch.
      '@typescript-eslint/switch-exhaustiveness-check': [
        'error',
        { considerDefaultExhaustiveForUnions: true },
      ],
      // Without "await" in front, a try block does not catch what goes wrong later.
      '@typescript-eslint/return-await': ['error', 'error-handling-correctness-only'],
      // React does not care what an event handler returns.
      '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: { attributes: false } }],
      // Next.js wants async functions in places that have nothing to wait for: 'use server', 'use cache', headers().
      '@typescript-eslint/require-await': 'off',
      // A name with _ in front says: I take this out on purpose and do not need it.
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', destructuredArrayIgnorePattern: '^_' },
      ],
    },
  },

  // The architecture. The table of layers is at the top of eslint/rules.mjs.
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { rukn },
    rules: { 'rukn/layers': 'error', 'rukn/system-access': 'error' },
  },
  {
    files: ['src/{ui,features,app}/**/*.{ts,tsx}'],
    plugins: { rukn },
    rules: { 'rukn/class-names': ['error', { breakpoints }] },
  },

  // No components here. "use" is a plain verb: `useDatabase` in the server, `use` in a Playwright fixture.
  {
    files: ['src/{domain,server}/**/*.ts', 'tests/**/*.ts', 'e2e/**/*.ts'],
    rules: { 'react-hooks/rules-of-hooks': 'off' },
  },

  // A plain link in a component test leads nowhere, so there is no page to lose.
  { files: ['**/*.test.tsx'], rules: { '@next/next/no-html-link-for-pages': 'off' } },
);
