# My n8n workflows

Workflows as code, delivered to n8n with [Boilerlift](https://github.com/laurentvandelle/boilerlift).

## Install

Create a project from this template with `lift init` (recommended), or with **Use this template** on GitHub: the default branch holds the template of the latest Boilerlift version, so both give the same files. Requires Node.js 22.18 or later, and n8n 2.35.0 or later.

**With an AI agent** (Claude Code, Cursor, Codex…): paste this prompt. It sets up your project and connects it to your n8n instance, then teaches you Boilerlift step by step on an example workflow, one question at a time. If you already have workflows in n8n, it can bring the ones you pick into your project.

```text
Read https://raw.githubusercontent.com/laurentvandelle/boilerlift/main/docs/get-started.md
and follow it to set up Boilerlift with me, one step at a time.
```

**By hand**:

```sh
npx boilerlift@latest init my-n8n-workflows
cd my-n8n-workflows
```

`lift init` refuses a folder that is not empty (only `.git` is allowed), never writes `.env` and never runs `npm install`. Then follow the next steps below. See [`lift init`](https://github.com/laurentvandelle/boilerlift/blob/main/docs/commands/init.md) and the [manual install](https://github.com/laurentvandelle/boilerlift/blob/main/docs/manual-install.md).

## Next steps

1. Install the dependencies:

   ```sh
   npm install
   ```

2. Copy `.env.example` to `.env`, then fill in `N8N_URL` (the root URL of your n8n instance) and `N8N_API_KEY` (n8n → Settings → n8n API).

3. Check the connection:

   ```sh
   npx lift ping
   ```

4. Preview, then deploy the example workflow `src/workflows/hello/hello.workflow.ts`:

   ```sh
   npx lift deploy --dry-run
   npx lift deploy
   ```

With an AI agent: ask Claude Code for `/BOILERLIFT:ship <what the workflow should do>`. It interviews you, builds the workflow, checks it, deploys it as a draft and gives you the tests to run in n8n.

`npx lift help` lists every command. The scripts of `package.json` run them too: `npm run ping`, `npm run check`, `npm run deploy`.

## Files

| File | What it is |
| --- | --- |
| `boilerlift.config.ts` | The targets: each n8n instance, its API key, and its workflows folder |
| `src/workflows/` | One folder per workflow: `<name>.workflow.ts`, whose file name is its stable name, and `<name>.code.ts`, the tested functions of its Code nodes |
| `src/common/` | The files the workflows share, such as `code()`, which turns a function into a Code node |
| `.env.example` | The variables to copy into `.env`. Never commit `.env` |
| `.claude/skills/` | The `BOILERLIFT:` skills: an AI agent takes a workflow request from interview to a draft on n8n, or a failed workflow from its failed execution to a fixed draft |
| `AGENTS.md` | Instructions for AI agents working in this project (`CLAUDE.md` and `.github/copilot-instructions.md` point to it) |
