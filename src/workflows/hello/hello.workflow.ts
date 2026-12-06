// A first workflow: a manual trigger, then a Code node. Its stable name is the file name: `hello`.
// Replace it with an export from the n8n editor (⋯ → Download), pasted into defineWorkflow, each Code node rebuilt with code(), its connections with chain()/connect() and its pinData moved to hello.pin-data.ts.
import { defineWorkflow } from 'boilerlift';
import { code } from '#common/code';
import { chain } from '#common/connections';
import { at } from '#common/position';
import { sayHello } from './hello.code.ts';
import pinData from './hello.pin-data.ts';

export default defineWorkflow({
  name: 'Hello from Boilerlift',
  nodes: [
    {
      parameters: {},
      id: '3b0d6c1e-6f43-4f5a-9d2e-1a7c5e8b9f01',
      name: 'When clicking ‘Execute workflow’',
      type: 'n8n-nodes-base.manualTrigger',
      typeVersion: 1,
      position: at(0, 0),
    },
    {
      // sayHello from hello.code.ts, run once for all the node's input items.
      parameters: { ...code(sayHello) },
      id: '3b0d6c1e-6f43-4f5a-9d2e-1a7c5e8b9f02',
      name: 'Say hello',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: at(1, 0),
    },
  ],
  connections: chain('When clicking ‘Execute workflow’', 'Say hello'),
  settings: { executionOrder: 'v1' },
  // The trigger's pinned items, from hello.pin-data.ts: Say hello greets them when run from the n8n editor.
  pinData,
});
