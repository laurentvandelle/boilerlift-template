# Architecture

Operational rules for agents live in `AGENTS.md`. This file is background.

## Intent

Keep n8n workflows as typed files under version control, and deliver them to one or more n8n instances with Boilerlift (`lift`).

## Modules

- `boilerlift.config.ts`: the targets. Each target names an n8n `url`, an `apiKey` read from the environment, and the `workflows` folder it delivers.
- `src/workflows/<name>/`: one folder per workflow. `<name>.workflow.ts` is the workflow file, whose file name is the workflow's stable name; `<name>.code.ts` is its code file, the functions of its Code nodes, tested with Vitest in `<name>.code.test.ts`; `<name>.pin-data.ts`, when present, is its pin data, imported by the workflow file. `lift` scans `src/workflows/` recursively.
- `src/common/`: the files the workflows share, tested with Vitest. `code.ts` holds `code()` and the types of the code context. `position.ts` holds `at()`, `branch()` and `subNode()`, which place nodes on the layout grid. `connections.ts` holds `connect()`, `chain()` and `mergeConnections()`, which build the `connections` of a workflow. `package.json` maps `#common/*` to these files, so Node, TypeScript, ESLint and Vitest all resolve the same specifier.
- `credentials/<target>.ts`: written by `lift creds sync`, the credentials each target's instance holds.
- `boilerlift.lock.json`: written by `lift deploy`, the link between each stable name and its n8n id.
- `.claude/`: the Agent kit for Claude Code. `skills/` holds the `BOILERLIFT:` skills; `hooks/guard.ts`, tested with Vitest and wired by `settings.json`, asks the user before each Guarded command and blocks reading `.env`.

## Boundaries

A workflow file imports from `boilerlift`, from `src/common` through `#common/*`, and from its own folder with `./`: no relative import leaves a workflow folder. A code file imports no value at all, only types: its functions' source text runs inside n8n. Only tests import `vitest`. Nothing imports a workflow file: `lift` loads them. `npm run lint` enforces these with `eslint-plugin-boundaries` and `no-restricted-syntax`.

## Runtime

`lift` reads `.env`, loads `boilerlift.config.ts`, then imports every workflow file of a target with Node's native TypeScript support, which evaluates each `code(fn)` into a Code node's parameters. `code()` takes the source text of the named function (`Function.prototype.toString()`, types already stripped by Node), closes the gaps the stripped types leave, then appends the `require()` line of each module and a call to the function with the code context. No bundler is involved. `lift deploy` sends them to n8n as drafts; `lift publish` makes the drafts live.

Node.js runs `.claude/hooks/guard.ts` as it is, with the same native TypeScript support: it needs no build step and no extra dependency. It imports only Node.js modules.

## Out of scope

Running workflows. n8n runs them; this project only defines and delivers them.
