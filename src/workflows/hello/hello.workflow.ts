// A first workflow: a manual trigger, then a Code node. Its stable name is the file name: `hello`.
// Built with the n8n Workflow SDK: node() and trigger() describe the nodes, .add() and .to() connect them, and
// sdkWorkflow() adds the pin data and settings. The SDK sets the node ids and lays the nodes out.
import { node, trigger, workflow } from '@n8n/workflow-sdk';
import { code } from '#common/code';
import { sdkWorkflow } from '#common/workflow';
import { sayHello } from './hello.code.ts';
import pinData from './hello.pin-data.ts';

const start = trigger({
  type: 'n8n-nodes-base.manualTrigger',
  version: 1,
  config: { name: 'When clicking ‘Execute workflow’', parameters: {} },
});

const sayHelloNode = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  // sayHello from hello.code.ts, run once for all the node's input items.
  config: { name: 'Say hello', parameters: { ...code(sayHello) } },
});

export default sdkWorkflow(workflow('hello', 'Hello from Boilerlift').add(start).to(sayHelloNode), {
  // The trigger's pinned items, from hello.pin-data.ts: Say hello greets them when run from the n8n editor.
  pinData,
  settings: { executionOrder: 'v1' },
});
