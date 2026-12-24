// The workflow tests of hello.workflow.ts. `npm run test:workflows` runs them for real on n8n: each call builds a
// temporary workflow from that file, runs it, then removes it. The draft and the published version are never touched.
// `npm test` and `npm run verify` leave this file out. Committed with the project: fake data only.
import { runTemporaryWorkflow } from 'boilerlift/testing';
import { describe, expect, test } from 'vitest';
import hello from './hello.workflow.ts';

describe('hello workflow', () => {
  test('should greet each item when the workflow runs', async () => {
    const input = [{ name: 'Ada' }, { name: 'Grace' }];

    const run = await runTemporaryWorkflow(hello, {
      target: 'prod',
      trigger: 'When clicking ‘Execute workflow’',
      input,
    });

    expect(run.error).toBeUndefined();
    expect(run.nodes['Say hello']?.output).toEqual([
      { name: 'Ada', message: 'Hello from Boilerlift' },
      { name: 'Grace', message: 'Hello from Boilerlift' },
    ]);
  });

  test('should output the mock when Say hello is replaced by one', async () => {
    const mocks = { 'Say hello': [{ message: 'Hello from the mock' }] };

    const run = await runTemporaryWorkflow(hello, {
      target: 'prod',
      trigger: 'When clicking ‘Execute workflow’',
      input: [{ name: 'Ada' }],
      mocks,
    });

    expect(run.error).toBeUndefined();
    expect(run.nodes['Say hello']?.output).toEqual([{ message: 'Hello from the mock' }]);
  });
});
