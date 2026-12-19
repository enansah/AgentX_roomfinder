// Lint rules for the whole app: npm run lint (finds real mistakes; it doesn't restyle code)
import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';

export default [
  { ignores: ['**/node_modules/**', '**/dist/**', 'legacy/**', 'data/**', 'doc/**', 'server/uploads/**', 'server/private/**', 'client/src/dark.css'] },
  js.configs.recommended,
  // old "eslint-disable" notes for rules that are off here are fine
  { linterOptions: { reportUnusedDisableDirectives: 'off' } },
  {
    rules: {
      // unused names are worth a warning, not a failed run; a leading _ marks one kept on purpose
      'no-unused-vars': ['warn', { args: 'none', varsIgnorePattern: '^_', caughtErrors: 'none', ignoreRestSiblings: true }],
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-useless-assignment': 'off', // a starting value that every branch replaces is fine
    },
  },
  // server, scripts and tests: Node
  {
    files: ['server/**/*.js', 'scripts/**/*.{js,cjs,mjs}', 'tests/**/*.js', '*.js'],
    languageOptions: { globals: { ...globals.node } },
  },
  { files: ['**/*.cjs'], languageOptions: { sourceType: 'commonjs' } },
  // the React app: browser, JSX and the rules of hooks
  {
    files: ['client/**/*.{js,jsx}'],
    languageOptions: {
      globals: { ...globals.browser },
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'off', // many effects run once on purpose
    },
  },
  { files: ['client/vite.config.js'], languageOptions: { globals: { ...globals.node } } },
  { files: ['client/public/sw.js'], languageOptions: { globals: { ...globals.serviceworker } } },
];
