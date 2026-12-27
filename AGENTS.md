# AGENTS.md

Instructions for AI agents working in this project. It holds n8n workflows as code, delivered to n8n with Boilerlift (the `lift` command). Humans read `README.md` and `ARCHITECTURE.md`.

## Role

This project holds n8n workflows as typed files and delivers them to n8n instances with `lift`. Your job is to write and change those workflow files, check them, and deliver them as drafts.

## Project

- `boilerlift.config.ts`: the targets. Each one has an n8n `url`, an `apiKey` read from the environment, and a `workflows` folder. The variables of `./.env` are loaded first.
- `src/workflows/`: one folder per workflow, `src/workflows/<name>/`. It holds the workflow file `<name>.workflow.ts` (built with the n8n Workflow SDK, `@n8n/workflow-sdk`, and default-exported through `sdkWorkflow()`), the code file `<name>.code.ts` (the tested functions of its Code nodes), their tests, the notes file `<name>.notes.ts` (the overview note and the sections n8n shows around its nodes), the smoke file `<name>.workflow.smoke.ts` (the smoke test `lift smoke` and `lift publish` run on n8n), the workflow test file `<name>.workflow.test.ts` (its main scenarios, run on n8n with every external service mocked), and optionally the pin-data file `<name>.pin-data.ts` (the items pinned in n8n). The file name is the workflow's stable name: 1 to 64 lowercase letters, digits or dashes.
- `src/common/`: the files the workflows share, reached through `#common/<name>`, starting with `#common/workflow`: `code()`, which turns a code file function into a Code node, `sdkWorkflow()`, which turns an SDK workflow into a workflow file's default export, and `credential()`, which picks an n8n credential; and `#common/workflow-test`: `runWorkflowTest()`, which every workflow test runs its workflow with.
- `boilerlift.lock.json`: written by `lift deploy`, it links each stable name to its n8n id. It is committed with the project: without it, a clone would create copies of the workflows. Never edit it by hand, with two exceptions: a merge conflict in it, resolved by keeping the entries of both sides, and a Migration (step 10 of the [Get-started guide](https://github.com/laurentvandelle/boilerlift/blob/main/docs/get-started.md)), which adds the entries of the existing n8n workflows it brings in, `"<name>": { "n8nId": "<id>" }`, under the instance of the target.
- `.agents/`: the skills in `.agents/skills/` (see Skills), the only copy a person edits; `.agents/scripts/sync-skills.ts`, which writes the copy Claude Code reads in `.claude/skills/`; `.agents/scripts/workspace.ts`, which opens and closes the temporary workspace of `boilerlift-ship`, `boilerlift-debug` and `boilerlift-upgrade`; `.agents/scripts/upgrade.ts`, which compares the project with a newer template for `boilerlift-upgrade`; `.agents/scripts/workflow-tests.ts`, which finds the workflows without a workflow test and runs the ones a change affects; `.agents/scripts/workflow-notes.ts`, which finds the workflows whose notes file is missing or refused; and the guard hook in `.agents/hooks/` (see Guarded commands), with one adapter per coding agent, wired by `.claude/settings.json`, `.codex/hooks.json`, `.gemini/settings.json` and `.github/hooks/guard.json`.
- No secret is ever shown or written. Never show an API key, a token or a password in the chat, never write one in a file, and never read or print `.env`: it holds the URL and the API key and is never committed. Commands use it through `.env`. `.env.example` lists the variables, with empty values: read it for their names.

## Commands

| Command | What it does |
| --- | --- |
| `npm run verify` | Lint (imports and boundaries), type-check, then the tests of `src/` and `.agents/`, which fail while a skill copy is stale, or a workflow has no workflow test or no valid notes file. It needs no n8n |
| `npm run verify:all` | `npm run verify`, then on n8n the workflow tests the git changes affect: the uncommitted ones and, in a skill's workspace, the commits since its base branch. None affected: it passes at once |
| `npm run lint` | ESLint only |
| `npm run typecheck` | `tsc --noEmit` only |
| `npm test` | Vitest only, without the workflow tests: it needs no n8n |
| `npm run test:workflows -- workflows/<name>/` | Runs the workflow tests of one workflow on n8n, or all of them without a path. Vitest matches any path that holds the text: keep both slashes, so `order` does not also run `order-sync`. Run it without asking: `runWorkflowTest()` refuses a node that may reach outside n8n without a mock |
| `npm run skills:sync` | Rewrites the skill copies of `.claude/skills/` from `.agents/skills/`: run it after editing a skill |

Run every `lift` command with `--json`: the result is one JSON object on stdout. Read its `exitCode` first, then the rest. Name the target with `-t prod` (or `--target prod`).

| Command | What it does |
| --- | --- |
| `npx lift ping -t prod --json` | Checks Node.js, that the instance answers, and that it accepts the API key |
| `npx lift status -t prod --json` | Shows where each workflow stands on the target, and the next step |
| `npx lift diff [<name>] -t prod --json` | Shows, node by node, what the next deploy would overwrite in the n8n drafts; only reads |
| `npx lift deploy -t prod --dry-run --json` | Checks every workflow file and shows what deploy would do; writes nothing |
| `npx lift deploy -t prod --json` | Delivers the workflows to prod as drafts; publishes nothing |
| `npx lift smoke --id <id> -t prod --json --yes` | Runs the smoke test of one workflow on a smoke temp workflow built from the local file, and checks its output; never touches the draft or the published version. `<id>` is the n8n id `boilerlift.lock.json` records, which `lift status` shows: a workflow never deployed has none. Without `--id`, runs every smoke file. A Guarded command |
| `npx lift creds sync -t prod --json` | Writes the credentials of the instance to `credentials/prod.ts`, and reports the ones the workflows miss |
| `npx lift clean -t prod --dry-run --json` | Lists the workflows removed from the project that clean would archive; changes nothing |
| `npx lift reset -t prod --dry-run --json` | Lists every workflow deployed on the target that reset would archive; changes nothing |
| `npx lift api <METHOD> <path> [body] -t prod` | One call to the n8n public API of the target (`/api/v1<path>`), for what no other command does. Prints n8n's answer body, never the key; it takes no `--json`. The body is JSON, as the third argument or `-` to read it from stdin. Examples: `npx lift api GET '/executions?limit=5' -t prod`; the latest execution of one workflow, `npx lift api GET '/executions?workflowId=<id>&limit=1' -t prod` (add `&includeData=true` for its error and items) |
| `npx lift help [command]` | Prints the help of Boilerlift, or of one command, with its options and exit codes |

## Guarded commands

A Guarded command changes what runs on n8n, or reaches an instance other than prod. **Ask for a yes in the chat first**, and run it only once the user says yes, never on your own initiative:

| Guarded command | Why |
| --- | --- |
| `npx lift publish -t prod --json --yes` | Runs the smoke tests of the drafts, then makes them the published version: they run on their triggers |
| `npx lift smoke -t prod --json --yes` (any `lift smoke`) | Creates, publishes and runs a smoke temp workflow on n8n: every node without a mock runs for real |
| `npx lift clean -t prod --json --yes` (any `lift clean` without `--dry-run`) | Archives, or with `--delete` deletes, the workflows removed from the project |
| `npx lift reset -t prod --json --yes` (any `lift reset` without `--dry-run`) | Archives, or with `--delete` deletes, every workflow deployed on the target |
| Vitest on a `*.workflow.test.ts` file or with a config other than `vitest.config.ts`, outside `npm run test:workflows` and `npm run verify:all`; or `npm run test:workflows` with another config or root | May run other tests on n8n than the workflow tests of the project |
| `npx lift deploy -t prod --skip-node-check --json` (any `lift deploy --skip-node-check` without `--dry-run`) | Delivers workflows without checking that n8n has their nodes |
| `lift deploy` without an explicit `-t prod`: no target, another target, or `--all` | Writes drafts to an instance other than prod |
| `npx lift api` with a method other than `GET` | Writes to n8n |
| `npx lift api GET` with a target other than prod, or `--all` | Calls an instance other than prod |

The guard hook, `.agents/hooks/guard.ts`, enforces these rules where the agent runs pre-tool hooks:

| Agent | Guarded commands | Reading `.env` |
| --- | --- | --- |
| Claude Code, GitHub Copilot (CLI and cloud agent) | The hook asks the user once more, even after their yes in the chat: that prompt is theirs to answer. The cloud agent, with no one to ask, refuses them | Refused by the hook |
| Codex, Gemini CLI | These rules alone: their hooks cannot ask | Refused by the hook |
| Cursor, opencode, any other agent | These rules alone | These rules alone |

Without `--yes`, `publish`, `smoke`, `clean` and `reset` ask a question in a terminal, which an agent cannot answer: always pass `--yes` once the user has agreed.

## Exit codes

| Code | Meaning | Next step |
| --- | --- | --- |
| 0 | Success | — |
| 1 | Usage error, missing or invalid `boilerlift.config.ts`, unknown target, or invalid workflow files | Read the error, fix the command or the file |
| 2 | Node.js is too old | Ask the user to update Node.js |
| 3 | The n8n instance cannot be reached | Check `N8N_URL` in `.env` with the user |
| 4 | The instance rejects the API key | Ask the user for a valid `N8N_API_KEY` |
| 5 | At least one workflow failed; the others were delivered | Read each failed workflow in the JSON |
| 6 | The instance is too old to save drafts | Ask the user to update n8n |
| 7 | Deploy could not write `boilerlift.lock.json` | Fix the file permissions, then deploy again |
| 8 | Workflows use credentials the instance does not have | Ask the user to create them in n8n, then `lift creds sync` |
| 9 | The API key cannot list the credentials | Ask the user for a key with the `credential:list` scope |
| 10 | `creds sync` could not write the credentials file | Fix the file permissions, then sync again |
| 11 | `clean` or `reset` needs a confirmation: nothing was archived | Ask the user in the chat, then rerun with `--yes` once they agree |
| 15 | `diff` found a workflow that differs from its draft, or is missing on n8n | Not a failure: read the changes in the JSON |
| 16 | n8n lacks a node the workflows use: nothing was written | Report each node of `error.missing` to the user, who installs or updates its package in n8n, or fix its type or version in the workflow file. Never add `--skip-node-check` without the user's yes |

## Details

`npx lift help <command>` prints the options and exit codes of one command. Each command is documented on GitHub: `https://github.com/laurentvandelle/boilerlift/blob/main/docs/commands/<name>.md`, where `<name>` is `ping`, `status`, `diff`, `deploy`, `smoke`, `publish`, `clean`, `reset`, `creds`, `api` or `init`. Workflow tests are documented in `https://github.com/laurentvandelle/boilerlift/blob/main/docs/temporary-workflow-tests.md`.

## Skills

The skills live in `.agents/skills/<name>/SKILL.md`. Claude Code, Codex, GitHub Copilot, Gemini CLI and opencode load them as skills (`/boilerlift-ship` in Claude Code). An agent that does not load skills reads the file and follows it:

- To create or change a workflow, read `.agents/skills/boilerlift-ship/SKILL.md` and follow it: interview, mermaid diagram and short summary, the user's go-ahead, temporary workspace, files, checks, draft deploy on prod, report, then the user's choice: go live, save without going live, correct, or cancel. It reads `boilerlift-interviewing` (the interview in rounds of multiple-choice questions) and `boilerlift-plan` (the diagram of the nodes and the short summary).
- To fix a Failed workflow, or when the user says a workflow failed or pastes an n8n workflow or execution link, read `.agents/skills/boilerlift-debug/SKILL.md` and follow it: it finds the managed workflows whose latest execution on prod ended in error, diagnoses the failure, and once the user agrees with the change follows `boilerlift-ship` from its workspace to the final choice.
- To upgrade Boilerlift, or when the user asks whether the project is up to date, read `.agents/skills/boilerlift-upgrade/SKILL.md` and follow it. Never bump the `boilerlift` package alone: the files of the template go with it.
- To think a plan through with the user, read `.agents/skills/boilerlift-interviewing/SKILL.md` and follow it.

Edit a skill in `.agents/skills/` only, then run `npm run skills:sync`: never edit `.claude/skills/boilerlift-*`.

## Routing

- Before editing `src/workflows/**`, read `src/workflows/AGENTS.md`.
- Before editing `src/common/**`, read `src/common/AGENTS.md`.
- Before adding a dependency or crossing a module boundary, read `ARCHITECTURE.md`.
- Before naming a domain concept, read `GLOSSARY.md`.
- Before writing or changing a test, read `docs/testing.md`.
- Before writing an architecture decision, read `docs/adr/README.md`.
- Before changing these instruction files, read `docs/agents.md`.
- Before treating a convention as enforced, read `docs/guardrails.md`.
- Before adding a convention after review, read `docs/maintenance.md`.

## Non-negotiables

1. The `AGENTS.md` closest to the file being changed wins over the root file.
2. The code is the source of truth. When a document and the code disagree, report the gap. Do not invent a reconciliation in the same task.
3. A rule lives in one file. Local rules live in the nearest `AGENTS.md`. The root file keeps shared rules only.

## Definition of done

Run `npm run verify:all`, then `npx lift deploy -t prod --dry-run --json`, before handing work back.
Never hand back a failure: fix it, then run the command again.

## Maintenance

Instruction files are code and drift without upkeep.
Before adding or changing a rule after review, read `docs/maintenance.md`.
