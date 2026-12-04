# AGENTS.md — src/common

## Shape

- The files every workflow shares, reached through `#common/<name>`: `code.ts` holds `code()`, the helper that turns a code file function into a Code node's parameters, and the types of the Code node context; `position.ts` holds `at()`, `branch()` and `subNode()`, the pure helpers that place a node on the layout grid (columns 260 apart, rows 200 apart, snapped to 20); `connections.ts` holds `connect()`, `chain()` and `mergeConnections()`, the pure helpers that build a workflow's `connections`, typed with boilerlift's `WorkflowConnections` so an unknown node name is a type error.
- Each file has its test next to it, `<name>.test.ts`, run by `npm test`. Read `docs/testing.md` first.
- A file here imports no workflow folder.

## code()

- Change `code()` only with its tests: a workflow that loads still needs its `jsCode` to run in n8n. The tests run the generated `jsCode` the way a Code node does.
- It keeps `Function.prototype.toString()`: no bundler, no new dependency.
