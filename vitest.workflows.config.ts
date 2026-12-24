// The workflow tests of `npm run test:workflows`, and nothing else: each one runs its workflow for real on n8n, with
// the URL and the API key of .env. A Guarded command (AGENTS.md): an agent runs it only after the user's yes.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/workflows/**/*.workflow.test.ts'],
    // In milliseconds. Above the 300 seconds runTemporaryWorkflow waits by default, so a test sets no timeout: Vitest's
    // own default, 5 seconds, would stop a test before n8n answers and could leave its temporary workflow behind.
    testTimeout: 360_000,
  },
});
