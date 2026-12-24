# AGENTS.md — src/workflows

## Prohibitions

- Never write a secret in a workflow file or a code file: no API key, token or password. Reference an n8n credential instead.
- Never rename a workflow file to change its title: the file name is its stable name, and a new name is a new workflow on n8n. Change `name` inside the file instead. Moving it to another folder keeps its stable name.
- Never edit `boilerlift.lock.json` by hand, except in a Migration: the rule is in the root `AGENTS.md` (Project).
- Never write a Code node's `jsCode` by hand: every Code node, a migrated one included, is built with `code()` from `#common/workflow`, never from `boilerlift`. Never use the SDK's `runOnceForAllItems` or `runOnceForEachItem`: they read the function's source with regular expressions and break on named functions, destructured parameters and stripped types. `npm run lint` rejects these imports.
- Never write a workflow as raw n8n JSON (`defineWorkflow({ nodes, connections })`): every workflow file is built with the n8n Workflow SDK. `npm run lint` rejects importing `defineWorkflow` in a workflow file.
- A code file imports no value: no package, no Node module, not even `src/common`. `import type` is fine. `npm run lint` rejects the rest.
- A Code node function uses nothing outside its own body: no module-level constant, no helper function. Its source text is what runs in n8n, so declare helpers inside it.
- Never write `pinData` inline in a workflow file: it always comes from the workflow's pin-data file.
- A pin-data file imports no value: `import type` is fine. `npm run lint` rejects the rest.
- A pin-data file is committed: fake data only, never a secret, a token or personal data.
- A smoke file is committed too: fake data only, never a secret, a token or personal data. It imports `defineSmoke` and `expect` from `boilerlift` only.
- A workflow test file is committed too: fake data only, never a secret, a token or personal data.
- Never let a smoke test or a workflow test reach a real person or a real system by accident: give a mock to every node that sends a message, writes data or calls an outside API, unless the user asked for that node to run in the test.

## Shape

- One folder per workflow: `src/workflows/<name>/`, holding `<name>.workflow.ts`, `<name>.code.ts`, `<name>.code.test.ts` and `<name>.workflow.smoke.ts`, and optionally `<name>.workflow.test.ts` and `<name>.pin-data.ts`. Every workflow has a smoke file: create it with the workflow. A workflow test never replaces it.
- `<name>` is 1 to 64 lowercase letters, digits or dashes. The workflow file default-exports `sdkWorkflow(builder, { pinData, settings })` of `#common/workflow`, where `builder` is an n8n Workflow SDK workflow (`@n8n/workflow-sdk`): `export default sdkWorkflow(workflow('<name>', 'Title').add(start).to(next), { pinData, settings: { executionOrder: 'v1' } });`. No `.json` workflow file.
- Each node is a `const` built with the SDK's `node()` or `trigger()`, `{ type, version, config: { name, parameters } }`, and every other n8n node field (`credentials`, `onError`, `webhookId`…) goes in `config`. Every node needs a unique `config.name`: connections, pin data and `$('Node')` refer to nodes by name.
- No `id` and no `position` in `config`: the SDK sets the ids (new ones at each deploy) and lays the nodes out (`toJSON({ tidyUp: true })`).
- Connections come from the SDK, never from an object written by hand: `.add(node)` starts a path on the workflow and `.to(next)` continues it; `a.to([b, c])` on a node fans out from the same output (on the workflow builder, `.to([b, c])` sends one node to each output instead); `ifElse` with `.onTrue()` / `.onFalse()`, `switchCase` with `.onCase(i, …)`, `merge()` with `.input(i)`, `splitInBatches` with `.onEachBatch()` / `.onDone()` and `nextBatch()`, and `.output(i)` for any other output. AI sub-nodes (`languageModel()`, `memory()`, `tool()`…) go in the agent's `config.subnodes`.
- A node reaches a service through an n8n credential, `config: { credentials: credential('<key>') }`, with `credential` from `#common/workflow`, never from `boilerlift`: the same marker, typed for an SDK node config. Deploy resolves it per target.
- The code file exports one named function declaration per Code node of the workflow: `export function sayHello(context) {...}`. Not an arrow function, an anonymous function or a class: `code()` throws on them, and the dry-run fails on that workflow.
- The function takes the Code node context as its single argument, typed with `AllItemsContext` or `EachItemContext` from `#common/workflow`, and returns the output: the items (`Item[]`) for all items, one item (`Item`) for each item.
- The workflow file imports its own code file with `./<name>.code.ts`, and spreads `code()` into the config of the Code node, `node({ type: 'n8n-nodes-base.code', version: 2, config: { name: 'Say hello', parameters: { ...code(sayHello) } } })`. Run once for each item with `code(fn, { mode: 'each' })`.
- A module goes in the context, never in a `require()` of the code file: type it in the context (`EachItemContext & { crypto: typeof Crypto }`, with `import type * as Crypto from 'node:crypto'`) and name it in the workflow, `code(fn, { modules: { crypto: 'crypto' } })`. n8n requires a Node.js module only when the instance allows it (`NODE_FUNCTION_ALLOW_BUILTIN` or `NODE_FUNCTION_ALLOW_EXTERNAL`).
- The pin-data file, when the workflow has pins, is a default export of node name → pinned items, typed with `satisfies Record<string, unknown[]>`: `export default { 'Webhook': [{ json: { id: 1 } }] } satisfies Record<string, unknown[]>;`. The workflow file imports it explicitly, `import pinData from './<name>.pin-data.ts'`, then passes it to `sdkWorkflow(builder, { pinData })`.
- No pin-data file: the workflow passes no `pinData`, and deploy keeps the pins already set by hand in n8n. An empty pin-data file (`{}`) clears them on the next deploy.
- A pin-data key that is not a node name fails the dry-run on that workflow. The type check does not catch it, since the file is typed `Record<string, unknown[]>`: run `npx lift deploy -t prod --dry-run --json` after each change of the file.
- The smoke file, `<name>.workflow.smoke.ts`, default-exports `defineSmoke({ trigger, input, mocks, expected })` from `boilerlift`: `trigger` is the name of the trigger node the run starts from, `input` the items that trigger outputs (their `json`, in the shape the real trigger gives), `mocks` the output of each node that must not run, and `expected` the output each named node must give. List only the fields the workflow sets; a field whose value cannot be known (a random id, a date) takes a matcher of `expect` from `boilerlift` (`expect.any(String)`, `expect.stringMatching(/…/)`…). Every key is a node name of the workflow. `before` and `after` smoke hooks run on this machine around the run: write one only when the user asks for it. See `hello/hello.workflow.smoke.ts`.
- The workflow test file, `<name>.workflow.test.ts`, is for the cases the one smoke test misses: a branch, an error, an edge input. It imports the workflow with `./<name>.workflow.ts` and runs it with `runTemporaryWorkflow(workflow, { target: 'prod', trigger, input, mocks, timeout })` from `boilerlift/testing`, where `trigger`, `input` and `mocks` are as in the smoke file. The call returns the run, a failed one too: check `run.status`, `run.error?.node`, and `run.nodes['<node>']?.output`. It throws only when no run finished.
- `timeout` of `runTemporaryWorkflow` is in seconds, the timeout of a Vitest test in milliseconds. Set both, the Vitest one well above the run's, which leaves time to create and remove the temporary workflow: `60` and `120_000`. See `hello/hello.workflow.test.ts`.
- Only erasable TypeScript: no `enum`, no `namespace`. Node strips the types when `lift` loads the workflow, and `code()` turns what is left into `jsCode`.
- A workflow file is plain TypeScript that Node runs, not SDK code that n8n parses: it imports, and the language limits of the SDK's reference (no import, no arrow function…) do not apply to it.

## Migrated Code nodes

A workflow brought in by a Migration becomes `src/workflows/<name>/<name>.workflow.ts`, with its smoke file `<name>.workflow.smoke.ts`, and with the JavaScript of each Code node moved into a function of `<name>.code.ts`, built with `code()`, and tested in `<name>.code.test.ts`. Its nodes are rewritten with the SDK's `node()` and `trigger()` and its connections with `.add()` / `.to()`, one edge of the export at a time, then checked with `npx lift deploy -t prod --dry-run --json`. The export's `pinData`, when it has one, moves to `<name>.pin-data.ts`, never inline, and the workflow file imports it.

## Tests

- `<name>.code.test.ts` tests each function of the code file, run by `npm test` (Vitest). It calls the function with a fake context, and passes the real module or a fake for each module. Read `docs/testing.md` first.
- `<name>.workflow.smoke.ts` is the smoke test of the whole workflow on n8n: `npx lift smoke --id <id> -t prod --json --yes` runs it, once the workflow has an id in `boilerlift.lock.json`, and `npx lift publish` runs it before it publishes. Both are Guarded commands (root `AGENTS.md`): the agent writes the smoke file, and runs it only after the user's yes. Update its `expected` with each change of what the workflow outputs.
- `<name>.workflow.test.ts` runs the workflow on n8n with `npm run test:workflows -- workflows/<name>/`, a Guarded command too. It needs no deploy: each call builds a temporary workflow from the local file, then removes it. `npm run verify` lints and type-checks the file, and never runs it.
- `npx lift deploy -t prod --dry-run --json` checks every workflow file and writes nothing. Run it after each change.

## Example

`hello/`, the example of a new project. A Migration deletes it, so it may be gone: the rules above stand without it.
