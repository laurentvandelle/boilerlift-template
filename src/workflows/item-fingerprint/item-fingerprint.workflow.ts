// An example of a Code node that runs once for each item and requires a Node.js module.
// Its stable name is the file name: `item-fingerprint`. n8n allows `require('crypto')` in a Code node only when
// the instance sets NODE_FUNCTION_ALLOW_BUILTIN to include crypto.
import { defineWorkflow } from 'boilerlift';
import { code } from '#common/code';
import { addFingerprint } from './item-fingerprint.code.ts';

export default defineWorkflow({
  name: 'Item fingerprint',
  nodes: [
    {
      parameters: {},
      id: '7c2e4a90-1d5b-4c3e-8f6a-2b9d0e1f3a01',
      name: 'When clicking ‘Execute workflow’',
      type: 'n8n-nodes-base.manualTrigger',
      typeVersion: 1,
      position: [0, 0],
    },
    {
      // addFingerprint from item-fingerprint.code.ts, run once for each input item, with the crypto module.
      parameters: { ...code(addFingerprint, { mode: 'each', modules: { crypto: 'crypto' } }) },
      id: '7c2e4a90-1d5b-4c3e-8f6a-2b9d0e1f3a02',
      name: 'Add fingerprint',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [220, 0],
    },
  ],
  connections: {
    'When clicking ‘Execute workflow’': {
      main: [[{ node: 'Add fingerprint', type: 'main', index: 0 }]],
    },
  },
  settings: { executionOrder: 'v1' },
});
