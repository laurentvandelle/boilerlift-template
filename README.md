# boilerlift-template

[![Node](https://img.shields.io/badge/node-%3E%3D22.18-brightgreen)](https://nodejs.org)

Workflows as code, delivered to n8n with [Boilerlift](https://github.com/laurentvandelle/boilerlift).

## Get started

```text
Read https://raw.githubusercontent.com/laurentvandelle/boilerlift/main/docs/get-started.md
and follow it to set up Boilerlift with me, one step at a time.
```

Paste it into your AI agent (Claude Code, Cursor, Codex…). It sets up your project and connects it to your n8n instance, then teaches you Boilerlift step by step on an example workflow, one question at a time. If you already have workflows in n8n, it can bring the ones you pick into your project.

Developer, or no AI agent? See the [manual install](https://github.com/laurentvandelle/boilerlift/blob/main/docs/manual-install.md).

## Skills

- `/boilerlift-ship <what the workflow should do>`: takes a workflow request from interview to a draft on prod, in a temporary workspace next to the project. You then go live, save without going live, ask for a correction, or cancel everything.
- `/boilerlift-debug [link]`: finds the workflows whose latest execution failed on prod, diagnoses the failure and fixes it the same way.
- `/boilerlift-upgrade [version]`: brings the project to the latest version of Boilerlift, or to the one you name. It keeps what you changed, asks only about real choices, and never touches your live workflows.

`boilerlift-ship` relies on `boilerlift-interviewing` (the interview in multiple-choice rounds) and `boilerlift-plan` (the mermaid diagram of the nodes, grouped by section, and the short summary).

The skills live in `.agents/skills/` and work in Claude Code, Codex, GitHub Copilot, Gemini CLI and opencode; any other agent follows them through `AGENTS.md`. Edit them there, then run `npm run skills:sync` to update the copy Claude Code reads in `.claude/skills/`. They were named `BOILERLIFT:ship`, `BOILERLIFT:debug`… before: the new names follow the [Agent Skills](https://agentskills.io) format, and the old ones are gone.

## Tests

- `npm run verify` lints, type-checks and runs the tests that need no n8n. It fails for a workflow without a workflow test or a notes file.
- `npm run verify:all` runs `npm run verify`, then the workflow tests your git changes affect.
- `npm run test:workflows` runs the workflow tests (`<name>.workflow.test.ts`) on your n8n instance, with the URL and API key of `.env`. Every workflow has some, and nothing leaves n8n: a node that may reach an outside service without a mock is refused. See [Test a workflow from your own tests](https://github.com/laurentvandelle/boilerlift/blob/main/docs/temporary-workflow-tests.md) and the example, `src/workflows/lead-intake/lead-intake.workflow.test.ts`.

## Files

| File | What it is |
| --- | --- |
| `boilerlift.config.ts` | The targets: each n8n instance, its API key, and its workflows folder |
| `src/workflows/` | One folder per workflow: `<name>.workflow.ts`, built with the [n8n Workflow SDK](https://www.npmjs.com/package/@n8n/workflow-sdk), whose file name is its stable name, `<name>.code.ts`, the tested functions of its Code nodes, `<name>.notes.ts`, the overview and the numbered sections n8n shows around its nodes, `<name>.workflow.smoke.ts`, its smoke test, and `<name>.workflow.test.ts`, its workflow tests |
| `src/common/` | The files the workflows share, such as `code()`, which turns a function into a Code node, and `sdkWorkflow()`, which turns an SDK workflow into a workflow file's export, and `runWorkflowTest()`, which runs a workflow test |
| `.env.example` | The variables to copy into `.env`. Never commit `.env` |
| `.agents/` | The skills, see [Skills](#skills), and the guard hook that asks before each Guarded command and blocks reading `.env` |
| `AGENTS.md` | Instructions for AI agents working in this project (`CLAUDE.md`, `GEMINI.md` and `.github/copilot-instructions.md` point to it) |

Every command and guide is documented in the [Boilerlift repository](https://github.com/laurentvandelle/boilerlift).
