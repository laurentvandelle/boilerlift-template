// The workflow tests of `npm run test:workflows` and `npm run verify:all`, and nothing else: each one runs its workflow
// on n8n, with the URL and the API key of .env, and a mock for every node that reaches outside n8n. An agent runs these
// two scripts without asking; any other way to run this config is a Guarded command (AGENTS.md).
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/workflows/**/*.workflow.test.ts'],
    // In milliseconds. Above the 300 seconds runWorkflowTest waits by default, so a test sets no timeout: Vitest's
    // own default, 5 seconds, would stop a test before n8n answers and could leave its temporary workflow behind.
    testTimeout: 360_000,
  },
});
