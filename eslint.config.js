import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      '.output/**',
      '.tanstack/**',
      'artifacts/**',
      'playwright-report/**',
      'test-results/**',
      '**/routeTree.gen.ts',
      'deploy/receiver/**'
    ]
  },
  {
    files: ['**/*.{js,mjs,cjs,ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: {
      globals: { ...globals.browser, ...globals.node }
    },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      '@typescript-eslint/no-unused-vars': [
        'warn',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_'
        }
      ],
      '@typescript-eslint/no-explicit-any': 'warn'
    }
  },
  {
    files: ['**/*.tsx'],
    plugins: { 'react-refresh': reactRefresh },
    rules: {
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true }
      ]
    }
  },
  {
    // Focused, skipped or placeholder tests would pass CI while checking less.
    files: [
      'e2e/**/*.ts',
      'src/**/*.test.{ts,tsx,mjs}',
      'src/**/*.integration.ts'
    ],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'MemberExpression[property.name=/^(only|skip|todo|fixme|skipIf|todoIf)$/]',
          message:
            'Do not commit focused, skipped or placeholder tests; fix or remove them.'
        },
        {
          selector:
            'MemberExpression[computed=true][property.value=/^(only|skip|todo|fixme|skipIf|todoIf)$/]',
          message:
            'Do not commit focused, skipped or placeholder tests; fix or remove them.'
        },
        {
          // node:test options, as in test('name', { skip: true }, fn).
          selector:
            'CallExpression[callee.name=/^(test|it|describe|suite)$/] > ObjectExpression > Property[key.name=/^(only|skip|todo)$/]',
          message:
            'Do not commit focused, skipped or placeholder tests; fix or remove them.'
        }
      ]
    }
  },
  {
    // Registry components intentionally co-export form hooks and style variants.
    files: ['src/components/auth/**/*.tsx', 'src/components/ui/**/*.tsx'],
    rules: { 'react-refresh/only-export-components': 'off' }
  }
)
