---
name: boilerlift-debug
description: "Finds the Failed workflows of this project on the prod target (a managed workflow whose latest execution ended in error), or takes the n8n link of one workflow or execution, reads the failed execution, diagnoses the cause, and once the user agrees with the diagnosis and the change fixes the workflow file, then follows boilerlift-ship's steps up to a draft on prod and its QA scenarios. Publishes only on a separate yes. Use when the user invokes /boilerlift-debug [link], says a workflow failed, errored, crashed, broke or stopped working on n8n, asks why an execution is red or in error, or only pastes an n8n workflow or execution link, in any language. For a new workflow, or a change that fixes no failed execution, use /boilerlift-ship instead."
---

Take one Failed workflow from its failed execution to a fixed draft on the `prod` target that the user tests. Everything happens in this session and in this folder: no git, no branch, no pull request.

A **Failed workflow** is a managed workflow whose latest execution on prod ended in error, whatever its mode (manual, trigger, webhook…). A workflow with no execution is not failed.

The user does three things: pick the workflow when there are several, agree with the diagnosis and the change, and run the QA in n8n. Publishing is a fourth, separate decision.

Rules that hold for the whole run:

- **Read `AGENTS.md` first.** It holds the commands, the Guarded commands, the exit codes, the secret rules, and the routing to `src/workflows/AGENTS.md` and `src/common/AGENTS.md`. This skill does not repeat them.
- **Prod only, and only the workflows of this project**, because prod is where published workflows run and leave executions, and a workflow outside `boilerlift.lock.json` has no file here to fix. Every `lift` command of this skill passes `-t prod`.
- **Steps 1 to 4 only read, and end either at step 5 or with a report to the user.** They run `npx lift status -t prod --json` and `npx lift api GET … -t prod`, which change nothing, so a wrong diagnosis costs nothing.
- **The user's agreement is the only go-ahead for a change**, because the cause of a failure is a guess until the user confirms it. No workflow or code file changes before the user answers `Fix it` (step 5). That answer covers what `boilerlift-ship` does from its step 4 to its draft deploy, the redeploys of its fix loop, and no Guarded command.
- **Quote only what explains the error.** An execution holds the data a service sent back, which can carry personal data or tokens.
- **No one to answer** (a headless or scheduled run): where a step asks which failure to take, take the newest and note it; run steps 1 to 4, give the diagnosis and the proposed change as the report, note that no one agreed, and change and deploy nothing.
- **Fixed and free.** The commands, the link forms, the questions and the reply line are fixed. How deep to read `runData`, and the wording of the diagnosis, are yours.
- Ask each question as `boilerlift-ship` does: with `AskUserQuestion` when it exists, the recommended answer first.

## 1. Read the project on prod

Run `npx lift status -t prod --json` and read `exitCode` first. Anything other than 0: give the next step `AGENTS.md`'s exit code table names, and stop. An exit 8 (a credential the instance does not have) is often the cause itself: say so.

From the result, keep:

- the **prod url**: its `instance`;
- the **managed workflows**: each one with an `id`, other than `removed`, by its `stableName`, its `path` and its `id`;
- the **unmanaged** ones (`state: "unmanaged"`), by their `id`, only to recognise them in a link.

## 2. Find the failed execution

An execution is failed when its `status` is `error` or `crashed`. `lift api` has no `--json`: read its exit code as `npx lift help api` gives it, and stop on anything other than 0.

**No argument: scan.** For each managed workflow, read its latest execution:

```bash
npx lift api GET '/executions?workflowId=<id>&limit=1' -t prod
```

For each failed one, read it with `npx lift api GET '/executions/<execId>?includeData=true' -t prod` to get a one-line error: the failing node (`data.resultData.lastNodeExecuted`) and the message (`data.resultData.error.message`). Keep that read for step 3.

- None: say that no workflow of the project failed on its latest run on prod, and stop.
- One: go on with it.
- Several: list each on one line, `<stableName>: <failing node>: <error> (<startedAt>)`, newest first, and ask which to fix first, recommending the newest, since it ran the code closest to today's. Stop and wait.

**A link: read it.** Two forms are accepted; a query string (`?projectId=…`) is ignored. Anything else (a bare execution id, another n8n page): say which forms work, and stop.

- `<url>/workflow/<id>`: the latest failed execution of that workflow. Read `npx lift api GET '/executions?workflowId=<id>&limit=20' -t prod` and take the first one that is `error` or `crashed` (a `status=error` filter would miss `crashed`).
- `<url>/workflow/<id>/executions/<execId>`: that execution. Check its `workflowId` is `<id>`. When it succeeded, say so, and stop.

Before any read, check the link. It is on prod when it starts with the prod url, ignoring a trailing slash on either side. A link to another instance (a staging one, say): tell the user this skill reads prod only. A workflow `lift status` shows as `unmanaged`, or an id it does not list: say it is not in this project. A workflow with no failed execution: say so. Each of these stops the run.

Then read the latest execution of that workflow (`/executions?workflowId=<id>&limit=1`):

- Newer than the linked one and succeeded: say a later run resolved it, and ask **Debug it anyway?**, recommending `Stop`. Stop and wait.
- Newer and failed too: show both one-line errors and ask which to debug, recommending the newest. Stop and wait.

## 3. Read the execution

Read the failed execution in full (`/executions/<execId>?includeData=true`), unless step 2 already did. From it:

- `mode`, `startedAt`, `stoppedAt`;
- `data.resultData.lastNodeExecuted` (the failing node) and `data.resultData.error` (its message, its description, the HTTP code a service answered);
- `data.resultData.runData`: the items each node received and returned up to the failure;
- `workflowData`: the nodes and connections of the version that ran.

No `data` (n8n did not save the execution data) or no `runData` (the trigger itself failed): work from the error and `workflowData` alone, and say so in the diagnosis.

Read the local workflow file (`path` from step 1), the Code node functions of its code file (`<name>.code.ts`, in the same folder), and, for a credential error, the key that node passes to `credential()` in `credentials/prod.ts`. When that file is missing, say so and judge the key from `workflowData`: `lift creds sync` writes a file, so it waits for step 6.

## 4. Diagnose

**Version check first**, so an execution of an older version is not fixed twice. Compare `workflowData` with the local file, the failing node first (type, `typeVersion`, parameters, credential), then the nodes and connections that lead to it. When the local file already fixes the failure: say why, name the next step `lift status` gives (a deploy, a publish), and stop.

**Cause.** Name the cause in one or two sentences, from the error and the items the failing node received.

**Check the cause** as a separate pass: find, in the failing node's input items or in its parameters, the value that proves it (the missing field, the wrong key, the HTTP code). Quote it in one line. No such value: say what is still uncertain, and put it under **Open assumptions** at step 5.

Sort the cause:

- **In the workflow file or a Code node function** (a wrong parameter, an expression on a field the items lack, a missing case in a function, a wrong connection, a `credential()` key pointing at the wrong credential): go to step 5.
- **Outside the files** (a credential expired or revoked in n8n, a service down or rate limiting, input the workflow was never meant to take): explain it and what the user must do in n8n or in the service, naming the credential by its name in n8n, and stop. An HTTP 401 or 403 is outside only when the node's `credential()` key is the right one. For example: `invoice-sync: Create deal got 401 from HubSpot. The node uses the right key, hubspot; reconnect the credential HubSpot prod in n8n (Credentials), then rerun the workflow.`

## 5. Agree on the change

First run `npx lift status -t prod --json` again: other workflows that are `missing`, `archived` or `differs` will go out with the draft deploy, so name them under **Open assumptions**.

Then write the change as a decision summary in the `boilerlift-plan` template (read `.agents/skills/boilerlift-plan/SKILL.md`), because `boilerlift-ship` builds from it and `boilerlift-qa` tests against it. Keep every heading and every Scope bullet of the template:

- **Goal**: `Fix <stableName>: <cause in one sentence>.`
- **Scope**: the template's bullets, read from the workflow file and the execution. The `Workflow` bullet gives the file at `path`, and adds the failed execution's link, `<prod url>/workflow/<id>/executions/<execId>`.
- **Diagram** and **Nodes**: the trigger, the failing node, the nodes between them and the changed ones, each changed one marked `(changed)`, with the change it gets.
- **Edge cases & rules**: the failed case first (`<input that failed> → <what happens now>`), then the rules the change keeps.
- **Open assumptions**: anything the execution data did not prove, and the other workflows the deploy carries.

Ask one question: **Fix it this way?**, with two answers: `Fix it` (recommended: change the files and deploy a draft on prod) and `Not this way` (the user says what is wrong, and you diagnose again from step 4). Stop and wait. Change nothing until the user answers `Fix it`.

Example of the lines that change, for a Code node that read a missing field:

```markdown
### Goal
Fix lead-enrich: `enrichLead` in `src/workflows/lead-enrich/lead-enrich.code.ts` reads `contact.email`, and HubSpot sends leads without a contact.

### Edge cases & rules
- A lead without `contact` (execution 4812) → it is kept, with an empty email.
- A lead with a contact keeps its email as today.
```

## 6. Fix, check, deploy and QA

Read `.agents/skills/boilerlift-ship/SKILL.md` and follow its steps 4 to 8 for this summary: write the files (with a test for the failed case, see below, and the smoke file updated, or created when the workflow has none), check, deploy the draft on prod, give the QA scenarios, ask **Publish?** and publish only on that separate yes, then reply. Keep the failed case among the QA scenarios, in place of the lowest-scored one when needed, also after a fix: its step 1 opens the failed execution's link and loads its data in the editor with **Debug in editor**, so the user replays the input that failed.

The test for the failed case goes in the code test file `<name>.code.test.ts` when the change is in a Code node function. Add a workflow test that reproduces the failure to `<name>.workflow.test.ts` only when no code test can, because the failure involves nodes or connections (an expression, a parameter, a branch). Rewrite the input that failed with fake data, and run it on the yes `boilerlift-ship` asks for in its step 5.

In the reply, add one line before the others:

```text
Failure: <stableName>, execution <execId> (<startedAt>): <cause in one sentence>
```

## 7. Next Failed workflow

After a scan with several Failed workflows, once the reply is written, ask **Fix the next one?**, naming it, recommending `Fix it`. On yes, go back to step 2's link checks with it, then step 3.
