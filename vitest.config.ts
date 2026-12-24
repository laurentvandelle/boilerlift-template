// The tests of `npm test` and `npm run verify`: they run on this machine and need no n8n. The workflow tests
// (`*.workflow.test.ts`) run on n8n, so they are left out: vitest.workflows.config.ts runs them.
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, '**/*.workflow.test.ts'],
  },
});
