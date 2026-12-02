---
name: "BOILERLIFT:debug"
description: "Finds the Failed workflows of this project on the prod target (a managed workflow whose latest execution ended in error), or takes the n8n link of one workflow or execution, reads the failed execution, diagnoses the cause, and once the user agrees with the diagnosis and the change fixes the workflow file, then follows BOILERLIFT:ship's steps up to a draft on prod and its QA scenarios. Publishes only on a separate yes. Use when the user invokes /BOILERLIFT:debug [link], or says a workflow failed, errored or stopped working on n8n."
---

Take one Failed workflow from its failed execution to a fixed draft on the `prod` target that the user tests. Everything happens in this session and in this folder: no git, no branch, no pull request.

A **Failed workflow** is a managed workflow whose latest execution on prod ended in error, whatever its mode (manual, trigger, webhook…). A workflow with no execution is not failed.

The user does three things: pick the workflow when there are several, agree with the diagnosis and the change, and run the QA in n8n. Publishing is a fourth, separate decision.

Rules that hold for the whole run:

- **Read `AGENTS.md` first.** It holds the commands, the Guarded commands, the exit codes, and the routing to `workflows/AGENTS.md` and `code/AGENTS.md`. This skill does not repeat them.
- **Prod only, and only the workflows of this project.** Every `lift` command of this skill passes `-t prod`. A workflow `lift status` shows as `unmanaged`, or a link to another instance, is not this skill's: stop and say why.
- **Steps 1 to 4 only read.** They run `npx lift status -t prod --json` and `npx lift api GET … -t prod` only, which change nothing.
- **The user's agreement is the only go-ahead for a change.** No workflow or code file changes before the user agrees with the diagnosis and the proposed change (step 5). It covers what `BOILERLIFT:ship` does from its step 4 to its draft deploy. It covers no Guarded command.
- **No secret, ever.** Never show an API key, a token or a password in the chat, never write one in a file, never read `.env`, and never ask the user to paste a secret. An execution can carry the data a service sent back: quote only what explains the error.

## 1. Read the project on prod

Run `npx lift status -t prod --json`. Read `exitCode` first. Exit 3 or 4: the instance cannot be reached or rejects the API key: say so with the next step `AGENTS.md` gives for that code, and stop, changing nothing.

From the result, keep:

- the **prod url**: the `url` of any workflow read on the instance, without its `/workflow/<id>` end;
- the **managed workflows**: each one with an `id`, by its `stableName`, its `path` and its `id`;
- the **unmanaged** ones (`state: "unmanaged"`), by their `id`, only to recognise them in a link.

## 2. Find the failed execution

**No argument: scan.** For each managed workflow with an `id`, read its latest execution:

```bash
npx lift api GET '/executions?workflowId=<id>&limit=1' -t prod
```

Keep the ones whose execution has `status: "error"`. For each, read it with `npx lift api GET '/executions/<execId>?includeData=true' -t prod` to get a one-line error: the failing node (`data.resultData.lastNodeExecuted`) and the error message (`data.resultData.error.message`).

- None: say that no workflow of the project failed on its latest run on prod, and stop, changing nothing.
- One: go on with it.
- Several: list each one on one line, `<stableName>: <failing node>: <error> (<startedAt>)`, and ask which to fix first. Use `AskUserQuestion` when it exists; otherwise end the message with the question and wait.

**A link: read it.** Two forms are accepted, anything else (a bare execution id, another n8n page) is not: say which forms work, and stop.

- `<url>/workflow/<id>`: the latest failed execution of that workflow, `npx lift api GET '/executions?workflowId=<id>&status=error&limit=1' -t prod`.
- `<url>/workflow/<id>/executions/<execId>`: that execution.

Before any read, check the link. It is on prod when it starts with the prod url (a trailing slash on either side is ignored). A link to another instance, a workflow `lift status` shows as `unmanaged`, or an id it does not list at all: say why, and stop, changing nothing. A workflow with no failed execution: say so, and stop.

Then check the execution is still worth fixing: read the latest execution of the workflow (`/executions?workflowId=<id>&limit=1`). When it is newer than the linked one and succeeded, say that the failure is already resolved by that later run, and stop, changing nothing unless the user asks.

## 3. Read the execution

Read the failed execution in full: `npx lift api GET '/executions/<execId>?includeData=true' -t prod`. From it:

- `mode`, `startedAt`, `stoppedAt`;
- `data.resultData.lastNodeExecuted` (the failing node) and `data.resultData.error` (its message, its description, the HTTP code a service answered);
- `data.resultData.runData`: the items each node received and returned up to the failure;
- `workflowData`: the nodes and connections of the version that ran.

Read the local workflow file (`path` from step 1) and the Code node functions it imports from `code/`.

## 4. Diagnose

**Version check.** Compare `workflowData` with the local file, on the failing node first (its type, `typeVersion`, parameters, credential), then the nodes and connections that lead to it. When they differ, the execution ran an older version than the local file: say so, and check whether the local file already fixes the failure.

- The local file already fixes it: say why, and stop, changing nothing unless the user asks. Its draft may still need a deploy: `lift status` names the next step.

**Cause.** Name the cause in one or two sentences, from the error and the items the failing node received. Then sort it:

- **In the workflow file or a Code node function** (a wrong parameter, an expression on a field the items do not have, a missing case in a function, a wrong connection): propose the change, file by file, in a few lines.
- **Outside the workflow file** (an expired or revoked credential, a service down or rate limiting, input data the workflow was never meant to take): explain it and what the user must do in n8n or in the service, naming the credential by its name in n8n. Change no file, deploy nothing, and stop.

## 5. Agree on the change

Show the diagnosis and the proposed change, then ask one question: **Fix it this way?**, with two answers: `Fix it` (change the files and deploy a draft on prod) and `Not this way` (the user says what is wrong, and you diagnose again from step 4). Use `AskUserQuestion` when it exists; otherwise end the message with the question and wait.

Change nothing until the user answers `Fix it`. The diagnosis and the agreed change are the decision summary that `BOILERLIFT:qa` tests against.

## 6. Fix, check, deploy and QA

Read `.claude/skills/BOILERLIFT:ship/SKILL.md` and follow its steps 4 to 8 for this workflow: write the files (with a test for the failing case when the change is in a Code node function), check, deploy the draft on prod, give the QA scenarios with a scenario that replays the failed execution's input, ask **Publish?** and publish only on that separate yes, then reply.

In the reply, add one line before the others:

```text
Failure: <stableName>, execution <execId> (<startedAt>): <cause in one sentence>
```

## 7. Next Failed workflow

After a scan with several Failed workflows, once the reply is written, offer the next one in the list: ask **Fix the next one?**, naming it. On yes, go back to step 3 with it.
