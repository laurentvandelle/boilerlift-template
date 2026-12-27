# n8n workflows

The workflows of this project, kept as files and delivered to n8n instances with Boilerlift.

## Language

### n8n

**Workflow**:
A set of nodes and the connections between them, that n8n runs from a trigger.

**Node**:
One step of a workflow: a trigger, an action on a service, or a transformation of the items.

**Trigger**:
The node that starts a workflow: a manual click, a schedule, a webhook or an event of a service.

**Connection**:
The link from one node's output to the next node's input. The items flow along it.

**Item**:
One unit of data passed between nodes, as `{ json: {...} }`. A node receives a list of items and returns a list of items.

**Code node**:
A node that runs JavaScript on its input items, once for all items or once for each item. In this project its JavaScript is a tested function of a code file, turned into the node's parameters by `code()`.

**Credential**:
A secret stored in n8n, such as an API key or an OAuth token, that a node uses to reach a service. A workflow names it; the secret stays in n8n.

**Execution**:
One run of a workflow on n8n.

**Pin data**:
Items pinned as a node's output in n8n, to test a workflow without calling its services: the node returns them instead of running.
_Avoid_: mock data, fixtures.

### Boilerlift

**Target**:
One n8n instance this project delivers to: its URL, its API key and its workflows folder, named in `boilerlift.config.ts`.

**Workflow file**:
One workflow kept in the project, as `src/workflows/<name>/<name>.workflow.ts`: an n8n Workflow SDK workflow, default-exported through `sdkWorkflow()`.

**Code file**:
The `<name>.code.ts` next to a workflow file: one named function per Code node of that workflow, tested in `<name>.code.test.ts`.

**Notes file**:
The `<name>.notes.ts` next to a workflow file: the overview note and the sections of that workflow, passed to `sdkWorkflow()` as its `notes`. Every workflow has one.

**Section**:
A named group of nodes of a workflow, drawn in n8n as one note around them. Every node belongs to exactly one.
_Avoid_: block.

**Overview note**:
The note that presents the whole workflow: its goal, what starts it and what it produces. "Sticky note" stays n8n's word for the node that draws a note.

**Pin data file**:
The `<name>.pin-data.ts` next to a workflow file: a default export of node name → pinned items, imported by the workflow file as its `pinData`. Optional: without it, deploy keeps the pins set by hand in n8n.

**Smoke file**:
The `<name>.workflow.smoke.ts` next to a workflow file: the smoke test of that workflow, `defineSmoke({ trigger, input, mocks, expected })` from `boilerlift`. `lift smoke`, and `lift publish` before it publishes, run it on a smoke temp workflow built from the local file and check the output of the nodes it names. Every workflow has one.

**Workflow test file**:
The `<name>.workflow.test.ts` next to a workflow file: its temporary workflow tests, covering success, failure, branches and bad input. Every workflow has one.

**Temporary workflow test** (workflow test):
A test that runs a workflow on n8n with `runWorkflowTest` from `#common/workflow-test`, as a temporary workflow built from the local file and removed after the run, with every external service mocked, then checks the data of the run itself.
_Avoid_: smoke test, which Boilerlift checks itself.

**Mock**:
The items a smoke file or a temporary workflow test gives for one node, by node name under `mocks`: that node outputs them instead of running.
_Avoid_: sample; pin data, which a workflow keeps on its nodes.

**Code context**:
The single argument of a code file function: what n8n gives a Code node (`$input`, `$json` for each item, `$('Node')`, `$now`, `$today`, `DateTime`) and the modules the workflow names. A test passes a fake one.
_Avoid_: globals, n8n variables.

**Stable name**:
The name of a workflow file without its extension. It identifies the workflow across deploys, whatever its title in n8n.

**Lock file**:
`boilerlift.lock.json`, the link between each stable name and its n8n id. It is committed with the project: without it, a clone would create copies of the workflows.

**Migration**:
Bringing workflows the person chooses from an instance into a new project, as workflow files with lock entries that link them to their existing n8n workflows.
_Avoid_: import, adoption.

**Draft**:
The version of a workflow that `lift deploy` delivers. It is not live until it is published.

**Publish**:
Make the deployed drafts live on n8n.

**Clean**:
Archive on n8n the workflows removed from the project.

**Workspace**:
The temporary place where `boilerlift-ship`, `boilerlift-debug` and `boilerlift-upgrade` work: a branch `boilerlift/<name>` in a git worktree next to the project folder, one at a time, removed once the work is saved or cancelled.
_Avoid_: worktree or branch, in front of the user, who hears "the work".

**Failed workflow**:
A managed workflow whose latest execution on the prod target ended in error, whatever its mode (manual, trigger, webhook…). A workflow with no execution is not failed.
_Avoid_: broken workflow, erroring workflow.

**Guarded command**:
A command the agent runs only after the user's yes in the chat: `lift publish`, `lift smoke`, a direct Vitest run of the workflow tests (outside `npm run test:workflows` and `npm run verify:all`), a real `lift clean` or `lift reset` (without `--dry-run`), a `lift deploy` that isn't `-t prod`, a real `lift deploy` with `--skip-node-check`, an n8n API write (`lift api` with a method other than `GET`), or a `lift api` call that names a target other than prod. Where the agent runs the guard hook of `.agents/hooks/` with an ask (Claude Code, GitHub Copilot), it asks the user to approve it once more.
_Avoid_: dangerous command, protected action.
