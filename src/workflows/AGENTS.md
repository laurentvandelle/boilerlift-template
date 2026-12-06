# AGENTS.md — src/workflows

## Prohibitions

- Never write a secret in a workflow file or a code file: no API key, token or password. Reference an n8n credential instead.
- Never rename a workflow file to change its title: the file name is its stable name, and a new name is a new workflow on n8n. Change `name` inside the file instead. Moving it to another folder keeps its stable name.
- Never edit `boilerlift.lock.json` by hand, except in a Migration: the rule is in the root `AGENTS.md` (Project).
- Never write a Code node's `jsCode` by hand: every Code node, a migrated one included, is built with `code()` from `#common/code`.
- A code file imports no value: no package, no Node module, not even `src/common`. `import type` is fine. `npm run lint` rejects the rest.
- A Code node function uses nothing outside its own body: no module-level constant, no helper function. Its source text is what runs in n8n, so declare helpers inside it.
- Never write `pinData` inline in a workflow file: it always comes from the workflow's pin-data file.
- A pin-data file imports no value: `import type` is fine. `npm run lint` rejects the rest.
- A pin-data file is committed: fake data only, never a secret, a token or personal data.

## Shape

- One folder per workflow: `src/workflows/<name>/`, holding `<name>.workflow.ts`, `<name>.code.ts` and `<name>.code.test.ts`, and optionally `<name>.pin-data.ts`.
- `<name>` is 1 to 64 lowercase letters, digits or dashes. The workflow file is a `defineWorkflow({...})` default export: no `.json` workflow file.
- Every node needs a unique `name` and `id`. `connections` refers to nodes by `name`.
- The code file exports one named function declaration per Code node of the workflow: `export function sayHello(context) {...}`. Not an arrow function, an anonymous function or a class: `code()` throws on them, and the dry-run fails on that workflow.
- The function takes the Code node context as its single argument, typed with `AllItemsContext` or `EachItemContext` from `#common/code`, and returns the output: the items (`Item[]`) for all items, one item (`Item`) for each item.
- The workflow file imports its own code file with `./<name>.code.ts`, and spreads `code()` into the Code node: `parameters: { ...code(sayHello) }`. Run once for each item with `code(fn, { mode: 'each' })`.
- A module goes in the context, never in a `require()` of the code file: type it in the context (`EachItemContext & { crypto: typeof Crypto }`, with `import type * as Crypto from 'node:crypto'`) and name it in the workflow, `code(fn, { modules: { crypto: 'crypto' } })`. n8n requires a Node.js module only when the instance allows it (`NODE_FUNCTION_ALLOW_BUILTIN` or `NODE_FUNCTION_ALLOW_EXTERNAL`).
- The pin-data file, when the workflow has pins, is a default export of node name → pinned items, typed with `satisfies Record<string, unknown[]>`: `export default { 'Webhook': [{ json: { id: 1 } }] } satisfies Record<string, unknown[]>;`. The workflow file imports it explicitly, `import pinData from './<name>.pin-data.ts'`, then sets `pinData,` in `defineWorkflow({...})`.
- No pin-data file: the workflow leaves `pinData` out, and deploy keeps the pins already set by hand in n8n. An empty pin-data file (`{}`) clears them on the next deploy.
- A pin-data key that is not a node name fails the dry-run on that workflow. The type check does not catch it, since the file is typed `Record<string, unknown[]>`: run `npx lift deploy -t prod --dry-run --json` after each change of the file.
- Only erasable TypeScript: no `enum`, no `namespace`. Node strips the types when `lift` loads the workflow, and `code()` turns what is left into `jsCode`.
- Only Code nodes get a helper: every other node stays the raw n8n JSON of its export. Two exceptions: any node's `position` may come from `at()`, `branch()` or `subNode()` of `#common/position`, the layout grid; and `connections` (below). A code file never imports either.
- A workflow's `connections` is always built with `chain()`, `connect()` and `mergeConnections()` of `#common/connections`, never written as an object by hand: `chain(a, b, c)` for a straight line, `connect(from, to, { output, input, type })` for an IF/Switch output, a fan-out (`to` as a list), a Merge input or an AI sub-node (`type: 'ai_tool'`…), and `mergeConnections(...)` to join them. A duplicate edge throws, and the dry-run fails on that workflow.

## Migrated Code nodes

A workflow brought in by a Migration becomes `src/workflows/<name>/<name>.workflow.ts`, with the JavaScript of each Code node moved into a function of `<name>.code.ts`, built with `code()`, and tested in `<name>.code.test.ts`. Its `connections` are rewritten by hand with `chain()`, `connect()` and `mergeConnections()`, one edge of the export at a time, then checked with `npx lift deploy -t prod --dry-run --json`. The export's `pinData`, when it has one, moves to `<name>.pin-data.ts`, never inline, and the workflow file imports it.

## Tests

- `<name>.code.test.ts` tests each function of the code file, run by `npm test` (Vitest). It calls the function with a fake context, and passes the real module or a fake for each module. Read `docs/testing.md` first.
- `npx lift deploy -t prod --dry-run --json` checks every workflow file and writes nothing. Run it after each change.

## Example

`hello/`, the example of a new project. A Migration deletes it, so it may be gone: the rules above stand without it.
