// `npm run lint`: the import style and the boundaries between the workflow folders of src/workflows/ and src/common/.

import { createRequire } from 'node:module';
import eslint from '@eslint/js';
import type { ESLint } from 'eslint';
import tseslint from 'typescript-eslint';

// eslint-plugin-boundaries types its CommonJS export as an ES default export, which NodeNext reads as the whole module:
// require gives the plugin object that ESLint loads.
const boundaries: ESLint.Plugin = createRequire(import.meta.url)('eslint-plugin-boundaries');

const noParentRelative = {
  patterns: [
    {
      group: ['../*', '../**', '..'],
      message: 'No relative import out of a folder: a workflow imports its own files with ./, and src/common through #common/<name>.',
    },
  ],
};

export default tseslint.config(
  {
    ignores: ['**/node_modules/**', 'credentials/**', 'eslint.config.mts'],
  },
  eslint.configs.recommended,
  tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['src/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', noParentRelative],
    },
  },
  {
    // A workflow file is built with the n8n Workflow SDK and exported through sdkWorkflow() of #common/workflow.
    // Code nodes come from code() of #common/workflow, not boilerlift's: the SDK's runOnceForAllItems / runOnceForEachItem read a function's
    // source with regular expressions and break on named functions, destructured parameters and stripped types.
    files: ['src/workflows/**/*.workflow.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          ...noParentRelative,
          paths: [
            {
              name: '@n8n/workflow-sdk',
              importNames: ['runOnceForAllItems', 'runOnceForEachItem'],
              message: 'Build a Code node with code() of #common/workflow: parameters: { ...code(fn) }.',
            },
            {
              name: 'boilerlift',
              importNames: ['code'],
              message: 'Build a Code node with code() of #common/workflow: parameters: { ...code(fn) }.',
            },
            {
              name: 'boilerlift',
              importNames: ['defineWorkflow'],
              message: 'A workflow file is built with the n8n Workflow SDK: export default sdkWorkflow(workflow(...)...) of #common/workflow.',
            },
            {
              name: 'boilerlift',
              importNames: ['credential'],
              message: 'Import credential from #common/workflow: the same marker, typed for an SDK node config.',
            },
          ],
        },
      ],
    },
  },
  {
    // runWorkflowTest() refuses a run that may reach outside n8n: no test of a workflow goes around it.
    files: ['src/workflows/**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          ...noParentRelative,
          paths: [
            {
              name: 'boilerlift/testing',
              importNames: ['runTemporaryWorkflow'],
              message: 'Run a workflow test with runWorkflowTest() of #common/workflow-test: it refuses a node that may reach outside n8n without a mock.',
            },
          ],
        },
      ],
    },
  },
  {
    // A Code node function runs inside n8n, from its source text: its code file imports no value, not even src/common.
    files: ['src/workflows/**/*.code.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "ImportDeclaration[importKind!='type']",
          message: 'A Code node function runs inside n8n: its file imports nothing (import type is fine).',
        },
      ],
    },
  },
  {
    // A pin-data file (the items pinned in n8n) and a notes file (the overview note and the sections) hold data only,
    // written out in full. They import no value either.
    files: ['src/workflows/**/*.pin-data.ts', 'src/workflows/**/*.notes.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "ImportDeclaration[importKind!='type']",
          message: 'This file holds data only: it imports nothing (import type is fine).',
        },
      ],
    },
  },
  {
    files: ['boilerlift.config.ts', 'src/**/*.ts'],
    plugins: { boundaries },
    settings: {
      'import/resolver': {
        typescript: { alwaysTryTypes: true },
      },
      'boundaries/elements': [
        { type: 'workflow', pattern: 'src/workflows/*', capture: ['name'] },
        { type: 'common', pattern: 'src/common', partialMatch: false },
      ],
      'boundaries/files': [
        { category: 'test', pattern: '**/*.test.ts' },
        { category: 'entry', pattern: '*.ts' },
      ],
    },
    rules: {
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          checkAllOrigins: true,
          checkUnknownLocals: true,
          policies: [
            // 1. npm packages and Node core: allowed unless a later policy says otherwise.
            { allow: { to: { module: { origin: ['external', 'core'] } } } },
            // 2. A workflow folder uses its own files and src/common; src/common uses its own files.
            {
              from: { element: { type: 'workflow' } },
              allow: { to: { element: { type: 'workflow', captured: { name: '{{ from.element.captured.name }}' } } } },
            },
            {
              from: { element: { type: ['workflow', 'common'] } },
              allow: { to: { element: { type: 'common' } } },
            },
            // 3. Test runner: nobody, then tests.
            {
              disallow: { to: { module: { source: 'vitest' } } },
              message: 'Only a test imports vitest.',
            },
            {
              from: { file: { categories: 'test' } },
              allow: { to: { module: { source: 'vitest' } } },
            },
          ],
        },
      ],
    },
  },
);
