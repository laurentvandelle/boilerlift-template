---
name: boilerlift-ship
description: "Takes one n8n workflow request from idea to a draft on the prod target, in this session: interviews the user on the trigger, the inputs, the services and credentials and the expected result, shows a mermaid diagram of the nodes and a short summary, and once the user confirms Shared understanding writes the workflow file with the n8n Workflow SDK and its Code node functions, runs npm run verify and lift deploy -t prod --dry-run until both pass, deploys the draft on prod, and gives the QA scenarios to run in n8n. Publishes only on a separate yes. Use when the user invokes /boilerlift-ship <what the workflow should do>, or asks to create, build or change an n8n workflow in this project. To fix a workflow whose execution failed on prod, use /boilerlift-debug instead."
---

Take one workflow request from interview to a draft on the `prod` target that the user tests. Everything happens in this session and in this folder: no git, no branch, no pull request.

The user does three things: answer the interview (and create in n8n the credentials it finds missing), confirm **Shared understanding**, and run the QA in n8n. Publishing is a fourth, separate decision.

Rules that hold for the whole run:

- **Read `AGENTS.md` first.** It holds the commands, the Guarded commands, the exit codes, and the routing to `src/workflows/AGENTS.md` and `src/common/AGENTS.md`. This skill does not repeat them.
- **Shared understanding is the only go-ahead for the work.** Nothing is written before the user confirms it, with one exception: `credentials/prod.ts`, the file `lift creds sync` generates during the interview. It covers writing the workflow and code files, `npm run verify`, `npx lift deploy -t prod --dry-run --json` and the draft `npx lift deploy -t prod --json`. It covers no Guarded command.
- **Always pass `-t prod`.** Every `lift deploy` of this skill names the target: a deploy without `-t prod` is a Guarded command.
- **A Guarded command needs a yes in the chat first.** `lift publish`, `lift smoke`, `npm run test:workflows`, a real `lift clean` or `lift reset`, a deploy that is not `-t prod` or has `--skip-node-check`, and a `lift api` write or a `lift api` call that is not on prod: ask the user in the chat, and run it only once they say yes. Claude Code then asks them once more, from the hook in `.agents/hooks/`: that prompt is theirs to approve.
- **No secret, ever.** Never show an API key, a token or a password in the chat, never write one in a file, never read `.env`, and never ask the user to paste a secret. A node reaches a service through an n8n credential, named with `credential('<key>')` of `#common/workflow` (see `npx lift help creds sync`).
- **Verify and dry-run pass before any deploy.** Never run `lift deploy` without `--dry-run` while either fails.
- **The diagram and the summary stay in the chat.** Write no plan, spec or notes file for them.

## 1. Read the request

The argument is what the workflow should do, in the user's words. No argument: ask for it in one sentence and wait.

Read what the request touches before the interview, so you ask only what the files do not settle:

- `boilerlift.config.ts`: the targets.
- `src/workflows/`: a workflow the request changes, or one that already does something close. Reuse its node types and `typeVersion`s.
- The code files (`src/workflows/<name>/<name>.code.ts`): the Code node functions already there.
- The credentials of the prod instance, when the request already shows that the workflow needs one: run the sync of **Settle the credentials** (step 2) now.

## 2. Interview

Read `.agents/skills/boilerlift-interviewing/SKILL.md` and follow its rounds, with the request and what step 1 found as the subject, and these **must-cover branches**:

- **Trigger**: what starts the workflow (a manual click, a schedule, a webhook, an event of a service), and how often.
- **Inputs**: the data it receives, and an example of one item.
- **Services & credentials**: each service it reaches, how it authenticates there, and the n8n credential it uses, settled as **Settle the credentials** says.
- **Expected result**: what it produces, writes or sends, and where, with an example; and what happens when a service fails or there is nothing to do.

Also settle the steps between them, which of them need a Code node, and the stable name (the file name, 1 to 64 lowercase letters, digits or dashes) and the title in n8n.

When no question is left and every credential is settled, go to step 3.

### Settle the credentials

A workflow that needs no credential skips this part: no sync, no question.

**Sync.** As soon as you know the workflow needs a credential, run `npx lift creds sync -t prod --json`, even when `credentials/prod.ts` exists: it can be stale. It only reads the instance. Keep the `credentials` of the result (`key`, `name`, `type`, `id`) as the baseline, and its `url`. Exit 8 still returns the list, so continue. A `missing` key of the workflow being changed is one more credential to settle here. For one of another workflow, say in one line which workflow and which credential, and that the deploy will stop while it is missing, because lift checks all the workflows together. Any other failure: follow the exit codes of `AGENTS.md`.

**Ask, one question per service**, once its authentication mode is known, because that mode gives the credential type its node accepts:

- The options are the credentials of a compatible type, by their name in n8n, the best first with `(Recommended)`, then `Create a new one`. Four options at most: with more than three compatible credentials, offer the three most relevant and say that another one can be given by its name through Other.
- Ask even when only one is compatible. This wins over the skip rule of `boilerlift-interviewing`: a credential in the list does not settle which one to use. Skip the question only when the user already named an existing compatible credential, or the workflow being changed already uses one for this service.
- No compatible credential: do not ask, go straight to the creation.
- Never offer to do it later: the deploy is blocked while a credential is missing.

**Create.** Only the user creates a credential, and types its secret in n8n only. Once each service has its answer, send one message for all the credentials to create, then wait for the user to say it is done:

- the link `<url>/home/credentials/create`, with the `url` of the sync and no doubled `/`;
- for each credential, the type to pick in the window n8n opens, by its name in n8n: the link does not preselect it;
- the name is free, but must differ from every existing one by more than case, accents or punctuation: keys come from names, so a duplicate can shift the existing keys and point another workflow to the wrong credential.

**After "done"**, sync again and compare the `id`s with the previous list. For each credential to create:

- One new credential of the right type: use it, and announce its name.
- Several: ask which one.
- None: say so, give the link again and wait.
- A new one of another type only: report it, then ask whether to use it (only when the node accepts that type) or to create another.

After every sync, read again, by `id`, the key of each credential already chosen. When an existing `id` got another key because of a duplicate name, ask the user to rename the new credential in n8n, then sync again.

The summary and the workflow use the `key` the last sync returned, never one guessed from a name.

## 3. Show the diagram and the summary

Read `.agents/skills/boilerlift-plan/SKILL.md` and write, in the chat and in its template, the mermaid diagram of the workflow's nodes, then the short summary.

Then ask one question: **Shared understanding?**, with two answers: `Shared understanding` (write, check and deploy a draft on prod) and `One more round` (the user names what is missing, and the interview goes on). Use `AskUserQuestion` when it exists; otherwise end the message with the question and wait.

Write nothing until the user answers `Shared understanding`. Then run steps 4 to 7, stopping only for the yes a workflow test needs (step 5) and for what only the user can fix.

## 4. Write the files

Follow `src/workflows/AGENTS.md`.

- One folder `src/workflows/<name>/` per workflow, with `<name>.workflow.ts`, an n8n Workflow SDK workflow (`node()`, `trigger()`, `.add()`, `.to()`) default-exported through `sdkWorkflow()` of `#common/workflow`. A changed workflow keeps its file name: the name is its identity on n8n.
- The JavaScript of each Code node is a named function in the workflow's code file `<name>.code.ts`, spread into the node with `code()`, with its test in `<name>.code.test.ts`. Write the test from the summary's **Edge cases & rules**, one test per rule.
- Every workflow gets its smoke file `<name>.workflow.smoke.ts`, next to the workflow file, created with it and updated with each change of its output: `defineSmoke({ trigger, input, mocks, expected })` from `boilerlift`, as `src/workflows/AGENTS.md` describes. `input` is the example item of the interview's **Inputs**, `expected` the output of the last node (and of any node whose output the summary names), from the **Expected result**. Give a mock to every node that sends, writes or calls an outside service, so the smoke test stays inside n8n.
- Write a workflow test file `<name>.workflow.test.ts` when the summary has branches, errors or edge inputs that the smoke test misses and that a test of the code file cannot show: one test per case, as `src/workflows/AGENTS.md` describes. Otherwise write none.
- A node whose parameters you do not know for sure: do not guess them. Copy them from a workflow already in `src/workflows/`, read them from n8n with `npx lift api GET /workflows/<id> -t prod` (a read, so free), or ask the user to build that one node in the n8n editor and paste its export (⋯ → Download), then carry on: its `type`, `typeVersion` (the SDK's `version`) and `parameters` go into `node()`.

## 5. Check

Run `npm run verify`, then `npx lift deploy -t prod --dry-run --json`. Read the result as `AGENTS.md` says: `exitCode` first, then each failed workflow.

Fix the files and run both again until both pass. A failure only the user can fix (an unreachable instance, a rejected API key): stop, tell the user what to do in one sentence, using the next step `AGENTS.md` gives for that exit code, and wait.

Exit 8 (a credential is missing on the instance): a stale `credentials/prod.ts` or a credential renamed in n8n is enough to cause it, so sync before asking for anything.

1. Note the `id` that `credentials/prod.ts` gives the missing key, if any, then run `npx lift creds sync -t prod --json`. Its list is the baseline when the interview left none.
2. The key is no longer in `missing`: run this step's checks again.
3. The noted `id` is in the list under another key: the credential was renamed. Use its new key in the workflow file, then run the checks again.
4. Otherwise, settle it as **Settle the credentials** (step 2) says, from its question on, then run the checks again.

When the missing key belongs to another workflow, tell the user which one, and change its file only on their yes.

Exit 16 (n8n lacks a node the workflow uses): fix the type or version when it is wrong in the file. Otherwise name each missing node and its package to the user, and wait until they installed it. Never add `--skip-node-check` on your own: only the user can say the node is there, and a deploy with it needs their yes.

When the workflow has a workflow test file, new or not, ask once both pass: **Run the workflow tests on n8n?**, naming the nodes that will run for real, with two answers: `Run them` (recommended) and `Skip them`. On `Run them`, run `npm run test:workflows -- workflows/<name>/`. A failed test: fix the workflow or the test, run this step's checks again, then the tests again. That yes covers these reruns, as long as no other node runs for real. Go to step 6 once they pass, or on `Skip them`.

## 6. Deploy the draft

Run `npx lift deploy -t prod --json`. It delivers drafts on prod and publishes nothing. Read `exitCode`, then each entry of `results`. A draft opens in the n8n editor at `<instance>/workflow/<id>`, from the `instance` of the result and the `id` of its entry.

Exit 8 (a credential went missing since the dry-run): follow the exit 8 of step 5, then deploy again.

## 7. QA

Read `.agents/skills/boilerlift-qa/SKILL.md` and give its scenarios in the chat, for the draft just deployed.

Then ask: **Publish?**, with two answers: `Publish` (the scenarios pass) and `I need to fix` (something is wrong).

- `I need to fix`: ask what is wrong unless the user already said it. Fix it within the decisions, run steps 5 and 6 again, then give only the QA scenarios the fix touches, and ask again.
- `Publish`: this is the yes in the chat that a Guarded command needs. Run `npx lift publish -t prod --json --yes`. It runs the smoke test first: a failed one (exit 5) publishes nothing; read its mismatches, fix the workflow or the smoke file, and run steps 5 and 6 again. Where the guard hook runs with an ask (`AGENTS.md`, Guarded commands), the tool asks the user to approve it once more.

## 8. Reply

End with one line each, and omit a line that has nothing to say:

```text
Workflow: src/workflows/<name>/<name>.workflow.ts (created | changed)
Code: src/workflows/<name>/<name>.code.ts, tested by <name>.code.test.ts
Smoke: src/workflows/<name>/<name>.workflow.smoke.ts (created | changed | passed on publish)
Workflow tests: src/workflows/<name>/<name>.workflow.test.ts (passed on n8n | not run)
Checks: npm run verify and lift deploy -t prod --dry-run passed
Draft: <link on n8n> (target prod)
Published: yes | no, waiting for your go-ahead
Assumptions: <the Open assumptions of the summary, for the user to check>
```
