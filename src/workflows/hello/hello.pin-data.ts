// The pin data of hello.workflow.ts: node name → the items pinned as its output in n8n, to test the workflow there
// without running the node. Committed with the project: fake data only, never a secret, a token or personal data.
export default {
  'When clicking ‘Execute workflow’': [{ json: { name: 'Ada' } }],
} satisfies Record<string, unknown[]>;
