# AGENTS.md — src/common

## Shape

- The files every workflow shares, reached through `#common/<name>`. `workflow.ts` holds `sdkWorkflow()`, which turns an n8n Workflow SDK builder into the default export of a workflow file (`builder.toJSON({ tidyUp: true })` plus its notes, pin data and settings, through boilerlift's `defineWorkflow`); `credential()`, boilerlift's credential marker typed for an SDK node config; and `code()`, which turns a code file function into a Code node's parameters through boilerlift's `code()`, with the types of the Code node context. `workflow-notes.ts` holds `drawNotes()`, which `sdkWorkflow()` draws a notes file with. `workflow-test.ts` holds `runWorkflowTest()`, which every workflow test file runs its workflow with.
- Each file has its test next to it, `<name>.test.ts`, run by `npm test`. Read `docs/testing.md` first.
- A file here imports no workflow folder.

## code()

- `code()` wraps boilerlift's `code()`, which holds the conversion: never copy it here. Adapt the wrapper only with its tests: what it returns is the JavaScript n8n runs in every Code node of the project.

## workflow.ts

- `sdkWorkflow()` adds the notes next to the nodes, and nothing to a node: names, connections, parameters and credentials are the SDK's `toJSON()` as it is. Change it only with its tests, which check that the credential marker of boilerlift survives `toJSON()`.

## workflow-notes.ts

- It never moves a node: the layout is the SDK's. Notes that do not fit around it are an error that names the sections.
- The name of a note never depends on its text and is never left to the SDK, which draws a random one: `lift diff` would show the note as removed and added at each deploy.
