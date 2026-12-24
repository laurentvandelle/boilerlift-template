// The smoke test of hello.workflow.ts. `npx lift smoke --id <id> -t prod --yes`, with the n8n id boilerlift.lock.json
// records for hello once it is deployed, runs the workflow on a smoke temp workflow built from that file, with the
// input `before` returns as what the manual trigger outputs, then checks the output of Say hello. The real workflow,
// its draft and its published version are never touched, and the temp workflow is removed after the run.
// `lift publish` runs it before it publishes the draft. Committed with the project: fake data only.
// `before` and `after` are smoke hooks: they run on this machine, around the run. Here they only log: `before` tags the
// run, and `after` logs its outcome and what Say hello output.
import { defineSmoke } from 'boilerlift';

export default defineSmoke({
  trigger: 'When clicking ‘Execute workflow’',
  before: () => {
    const runTag = `smoke-${Date.now()}`;
    console.error(`[before] ${runTag}: starting the hello smoke test`);
    return { input: [{ name: 'Ada' }], context: { runTag } };
  },
  expected: {
    'Say hello': [{ name: 'Ada', message: 'Hello from Boilerlift' }],
  },
  after: ({ outcome, executionId, nodes, context }) => {
    console.error(`[after] ${context.runTag}: ${outcome}, execution ${executionId ?? 'none'}`);
    console.error(`[after] ${context.runTag}: Say hello output ${JSON.stringify(nodes['Say hello']?.output ?? [])}`);
  },
});
