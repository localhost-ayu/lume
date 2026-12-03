import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const browserSources = ['apps/desktop/src/**/*.{ts,tsx}', 'packages/ui/src/**/*.{ts,tsx}'];

export default tseslint.config(
  { ignores: ['**/dist/', '**/target/', '**/coverage/', 'apps/desktop/src-tauri/'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ['**/*.{js,ts}'],
    ignores: browserSources,
    languageOptions: { globals: globals.node },
  },
  {
    files: browserSources,
    languageOptions: { globals: globals.browser },
    extends: [reactHooks.configs.flat.recommended],
  },
  {
    files: ['apps/desktop/src/**/*.{ts,tsx}'],
    extends: [reactRefresh.configs.vite],
  },
  prettier,
);
