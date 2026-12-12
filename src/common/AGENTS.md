# AGENTS.md — src/common

## Shape

- The files every workflow shares, reached through `#common/<name>`: `code.ts` holds `code()`, the helper that turns a code file function into a Code node's parameters, and the types of the Code node context; `workflow.ts` holds `sdkWorkflow()`, which turns an n8n Workflow SDK builder into the default export of a workflow file (`builder.toJSON({ tidyUp: true })` plus its pin data and settings, through boilerlift's `defineWorkflow`), and `credential()`, boilerlift's credential marker typed for an SDK node config.
- Each file has its test next to it, `<name>.test.ts`, run by `npm test`. Read `docs/testing.md` first.
- A file here imports no workflow folder.

## code()

- Change `code()` only with its tests: a workflow that loads still needs its `jsCode` to run in n8n. The tests run the generated `jsCode` the way a Code node does.
- It keeps `Function.prototype.toString()`: no bundler, no new dependency.

## workflow.ts

- `sdkWorkflow()` adds nothing to a node: names, connections, parameters and credentials are the SDK's `toJSON()` as it is. Change it only with its tests, which check that the credential marker of boilerlift survives `toJSON()`.
