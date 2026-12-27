# Architecture

Operational rules for agents live in `AGENTS.md`. This file is background.

## Intent

Keep n8n workflows as typed files under version control, and deliver them to one or more n8n instances with Boilerlift (`lift`).

## Modules

- `boilerlift.config.ts`: the targets. Each target names an n8n `url`, an `apiKey` read from the environment, and the `workflows` folder it delivers.
- `src/workflows/<name>/`: one folder per workflow. `<name>.workflow.ts` is the workflow file, whose file name is the workflow's stable name; `<name>.code.ts` is its code file, the functions of its Code nodes, tested with Vitest in `<name>.code.test.ts`; `<name>.workflow.smoke.ts` is its smoke file, the smoke test `lift smoke` and `lift publish` run on n8n; `<name>.workflow.test.ts` is its workflow test file, its main scenarios run on n8n through `runWorkflowTest()` of `src/common/workflow-test.ts`; `<name>.pin-data.ts`, when present, is its pin data, imported by the workflow file. `lift` scans `src/workflows/` recursively.
- `src/common/`: the files the workflows share, tested with Vitest. `workflow.ts` holds `sdkWorkflow()`, which turns an n8n Workflow SDK builder into the default export of a workflow file, `credential()`, boilerlift's credential marker typed for an SDK node, and `code()`, a wrapper of boilerlift's `code()`, with the types of the code context. `workflow-test.ts` holds `runWorkflowTest()`, a wrapper of `runTemporaryWorkflow` of `boilerlift/testing` that refuses, before anything reaches n8n, a node that may reach outside it without a mock, and can make a node fail. `package.json` maps `#common/*` to these files, so Node, TypeScript, ESLint and Vitest all resolve the same specifier.
- `vitest.config.ts` and `vitest.workflows.config.ts`: the two test runs. The first, Vitest's default, is `npm test`: every test but the workflow tests, with no n8n, so `npm run verify` passes on a fresh project. The second is `npm run test:workflows`: the workflow tests only, on n8n. `npm run verify:all` runs `npm run verify`, then the second on the workflow tests the git changes affect (Vitest's `--changed`).
- `credentials/<target>.ts`: written by `lift creds sync`, the credentials each target's instance holds.
- `boilerlift.lock.json`: written by `lift deploy`, the link between each stable name and its n8n id.
- `.agents/`: the Agent kit, shared by every coding agent. `skills/` holds the `boilerlift-*` skills in the Agent Skills format, the only copy a person edits. `scripts/sync-skills.ts` (`npm run skills:sync`) writes the copy of each skill an agent that does not read `.agents/skills` needs: today Claude Code, in `.claude/skills/`; its test fails `npm run verify` while a copy is stale. `scripts/workspace.ts` owns the git work of `boilerlift-ship`, `boilerlift-debug` and `boilerlift-upgrade`: it creates the workspace, a branch `boilerlift/<name>` in a worktree next to the project folder, merges it back with a merge commit, and removes it. `scripts/upgrade.ts` compares, for `boilerlift-upgrade`, the template the project came from, a newer one and the project, and writes in a workspace what needs no decision. `scripts/workflow-tests.ts` finds the workflows without a workflow test, which its test makes `npm run verify` fail on, and runs the affected ones for `npm run verify:all`. `hooks/guard.ts` holds the rules of the pre-tool hooks: ask the user before each Guarded command, block reading `.env`. Each agent's adapter next to it (`claude.ts`, `codex.ts`, `copilot.ts`, `gemini.ts`) turns that agent's hook input into a tool call and the verdict into its hook output; `package.json` maps `#hooks/*` to these files for the tests. See `docs/adr/0001-generated-skill-copies.md`.
- `.claude/settings.json`, `.codex/hooks.json`, `.gemini/settings.json`, `.github/hooks/guard.json`: each agent's hook config, which runs its adapter. `CLAUDE.md`, `GEMINI.md` and `.github/copilot-instructions.md` point each agent to `AGENTS.md`.

## Boundaries

A workflow file imports from `@n8n/workflow-sdk`, from `src/common` through `#common/*`, and from its own folder with `./`: no relative import leaves a workflow folder. A code file imports no value at all, only types: its functions' source text runs inside n8n. Only tests import `vitest`. Only a workflow test imports a workflow file, its own: otherwise `lift` loads them. `npm run lint` enforces these with `eslint-plugin-boundaries`, `no-restricted-syntax` and `no-restricted-imports`, which also keeps `defineWorkflow`, boilerlift's `credential` and `code`, and the SDK's `runOnceForAllItems` / `runOnceForEachItem` out of workflow files, and `runTemporaryWorkflow` out of their tests.

## Runtime

`lift` reads `.env`, loads `boilerlift.config.ts`, then imports every workflow file of a target with Node's native TypeScript support, which evaluates each `code(fn)` into a Code node's parameters, and the n8n Workflow SDK builder into n8n workflow JSON (`toJSON({ tidyUp: true })`: generated node ids, auto layout) through `sdkWorkflow()`. The SDK is a CommonJS package that Node imports as it is. `code()` takes the source text of the named function (`Function.prototype.toString()`, types already stripped by Node), closes the gaps the stripped types leave, then appends the `require()` line of each module and a call to the function with the code context. No bundler is involved. `lift deploy` sends them to n8n as drafts; `lift publish` makes the drafts live.

Node.js runs the hook adapters of `.agents/hooks/` and the scripts of `.agents/scripts/` as they are, with the same native TypeScript support: they need no build step and no extra dependency. They import only Node.js modules.

## Out of scope

Running workflows. n8n runs them, in smoke tests and workflow tests too; this project only defines, tests and delivers them.
