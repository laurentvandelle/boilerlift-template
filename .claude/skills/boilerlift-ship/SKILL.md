---
name: boilerlift-ship
description: "Takes one n8n workflow request from idea to validated work, in this session: interviews the user on the trigger, the inputs, the services and credentials and the expected result, shows a mermaid diagram of the nodes and a short summary, and once the user gives the go-ahead writes the workflow file with the n8n Workflow SDK and its Code node functions in a temporary workspace, checks them, deploys the draft on prod, and reports in plain words. The user then validates and goes live, validates without going live, asks for a correction, or cancels everything. Use when the user invokes /boilerlift-ship <what the workflow should do>, or asks to create, build or change an n8n workflow in this project. To fix a workflow whose execution failed on prod, use /boilerlift-debug instead."
---

Take one workflow request from interview to validated work. Everything happens in this session. The work is done in a temporary **workspace**, a git worktree next to the project folder that is removed at the end, so the project folder stays as it is until the user validates. No pull request.

The user does three things: answer the interview (and create in n8n the credentials it finds missing), give the go-ahead, and choose what happens to the result.

Rules that hold for the whole run:

- **Read `AGENTS.md` first.** It holds the commands, the Guarded commands, the exit codes, and the routing to `src/workflows/AGENTS.md` and `src/common/AGENTS.md`. This skill does not repeat them.
- **Speak to a non-technical person, in their language.** Every question, label, report and message is in the user's language, with no git or tooling jargon: no branch, worktree, merge, commit, push, lock file, dry-run or exit code. Say "the work", "saved", "the online copy". The questions of this skill give the approved French wording: use it as it is in French, and its plain equivalent in another language.
- **Ask with `AskUserQuestion`** when it exists, the recommended answer first. Otherwise end the message with the question and its numbered answers, and wait.
- **The go-ahead of step 3 is the only one for the work.** Before it, nothing is written, with two exceptions: the changes the user agrees to save (step 1), and `credentials/prod.ts`, the file `lift creds sync` generates during the interview. It covers the workspace, the workflow and code files, the checks and the draft deploy `npx lift deploy -t prod --json`. It covers no Guarded command.
- **Always pass `-t prod`.** Every `lift deploy` of this skill names the target: a deploy without `-t prod` is a Guarded command.
- **A Guarded command needs a yes in the chat first** (`AGENTS.md`, Guarded commands). The user's answer to a question of this skill is that yes, for exactly what the question described. Claude Code then asks them once more, from the hook in `.agents/hooks/`: that prompt is theirs to approve.
- **No secret, ever.** Never show an API key, a token or a password in the chat, never write one in a file, never read `.env`, and never ask the user to paste a secret. A node reaches a service through an n8n credential, named with `credential('<key>')` of `#common/workflow` (see `npx lift help creds sync`).
- **The checks pass before any deploy.** Never run `lift deploy` without `--dry-run` while one fails.
- **The diagram, the summary and the reports stay in the chat.** Write no file for them: the notes file of a workflow (step 5) is part of the workflow.

## The workspace script

`.agents/scripts/workspace.ts` owns the branch, the worktree, the merge and the push: never do these by hand, except where a step gives the git command. Run it from the project folder, never from the workspace:

| Command | What it does |
| --- | --- |
| `node .agents/scripts/workspace.ts start --dry-run` | Gives `open`, the workspace still open or `null`, and `changes`, the unsaved files of the project folder |
| `node .agents/scripts/workspace.ts start <name>` | Creates the workspace, or gives back the open one of that name, with its `folder` and its `base`, the branch it started from |
| `node .agents/scripts/workspace.ts finish --dry-run` | Says whether the work can be saved in the project; changes nothing |
| `node .agents/scripts/workspace.ts finish` | Saves the work in the project, updates the online copy when there is one, removes the workspace |
| `node .agents/scripts/workspace.ts cancel --dry-run` | Gives `created`, the workflows this work created on n8n, `changed`, the existing ones it changed, and `deployed`, whether a deploy of this work was committed |
| `node .agents/scripts/workspace.ts cancel --restore-files` | Puts the workspace's files back to the saved version, ready to deploy; `cancel --dry-run` still answers the same after it |
| `node .agents/scripts/workspace.ts cancel` | Removes the workspace and the work in it |

Each prints one JSON object: `ok: true`, or `ok: false` with a `reason`, a `message` and exit 1. Translate the message into plain words for the user, never paste it.

From step 4 to the end of the work, `<workspace>` is the `folder` that `start` gave. Read and write files there only, and run every command there, because `lift` reads its config, credentials and lock file from the current folder: `cd "<workspace>" && npx lift …`, `cd "<workspace>" && npm run verify:all`. Go back to the project folder (`cd "<project>" && …`) for the script.

## 1. Look at the project

Run `node .agents/scripts/workspace.ts start --dry-run`, before anything else.

**`open` is not null.** `Un travail est déjà en cours : [nom].`, with two answers: resume it (recommended), or cancel everything. Only one work can be open, because a deploy sends every workflow of its folder: two would overwrite each other on n8n. When its name starts with `upgrade-`, it is an upgrade of Boilerlift: resume or cancel it as **Resume** and **Cancel** of `.agents/skills/boilerlift-upgrade/SKILL.md` say, not as below.

- Resume: run `start <name>` with its name, read what the workspace changed since its `base` (`git -C "<workspace>" status --short`, `git -C "<workspace>" diff <base>`), finish what is missing, then go on from step 6. Its report covers the whole work. Once that work is over, come back to the request of this session, if it is another one.
- Cancel everything: follow **Cancel everything** (step 9), its confirmation included, then go on here.

**`changes` is not empty.** `Des changements ne sont pas encore enregistrés : [liste en mots simples]. Je les enregistre avant de commencer ?` Describe what changed (the workflow, the setting), not the file paths. On yes, commit exactly those files in the project folder, with a message that says what they change; when one looks like it holds a secret, do not commit it and say so. Without a yes, touch nothing and wait.

## 2. Interview

The argument is what the workflow should do, in the user's words. No argument: ask for it in one sentence and wait.

Read what the request touches before the interview, so you ask only what the files do not settle:

- `boilerlift.config.ts`: the targets.
- `src/workflows/`: a workflow the request changes, or one that already does something close. Reuse its node types and `typeVersion`s.
- The code files (`src/workflows/<name>/<name>.code.ts`): the Code node functions already there.
- The credentials of the prod instance, when the request already shows that the workflow needs one: run the sync of **Settle the credentials** now.

Read `.agents/skills/boilerlift-interviewing/SKILL.md` and follow its rounds, with the request and what you just read as the subject, and these **must-cover branches**:

- **Trigger**: what starts the workflow (a manual click, a schedule, a webhook, an event of a service), and how often.
- **Inputs**: the data it receives, and an example of one item.
- **Services & credentials**: each service it reaches, how it authenticates there, and the n8n credential it uses, settled as **Settle the credentials** says.
- **Expected result**: what it produces, writes or sends, and where, with an example; and what happens when a service fails or there is nothing to do.

Also settle the steps between them, which of them need a Code node, and the stable name (the file name, 1 to 64 lowercase letters, digits or dashes) and the title in n8n.

When no question is left and every credential is settled, go to step 3.

### Settle the credentials

A workflow that needs no credential skips this part: no sync, no question.

**Sync.** As soon as you know the workflow needs a credential, run `npx lift creds sync -t prod --json` in the project folder (in the workspace once it exists), even when `credentials/prod.ts` exists: it can be stale. It only reads the instance. Keep the `credentials` of the result (`key`, `name`, `type`, `id`) as the baseline, and its `url`. Exit 8 still returns the list, so continue. A `missing` key of the workflow being changed is one more credential to settle here. For one of another workflow, say in one line which workflow and which credential, and that nothing can be sent to n8n while it is missing, because lift checks all the workflows together. Any other failure: follow the exit codes of `AGENTS.md`.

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

Then ask: `C'est bien ce que tu veux ?`, with two answers:

- `C'est parti` (recommended): build it and put a draft on n8n, nothing goes live;
- `J'ai une remarque`: the user says what is missing or wrong, and the interview goes on.

Create nothing until the user answers `C'est parti`. Then run steps 4 to 8, stopping only for what only the user can fix.

## 4. Open the workspace

Run `node .agents/scripts/workspace.ts start <name>`, where `<name>` is the stable name of the workflow (the main one, when the work has several). It moves the `credentials/prod.ts` the interview synced to the workspace.

- `unsaved-changes`: something changed during the interview. Ask to save it, as in step 1, then run it again.
- `open-workspace`: follow step 1.
- `name-taken`: run it again with another name, such as `<name>-2`. It names the workspace only, not the workflow.
- `not-ignored`: tell the user in plain words that one line must be added to the project's settings so that their secrets stay private, add it to `.gitignore` and commit it on their yes, then run it again.
- Any other reason: say what blocks, and stop.

## 5. Write the files

Write in the workspace. Follow `src/workflows/AGENTS.md`.

- One folder `src/workflows/<name>/` per workflow, with `<name>.workflow.ts`, an n8n Workflow SDK workflow (`node()`, `trigger()`, `.add()`, `.to()`) default-exported through `sdkWorkflow()` of `#common/workflow`. A changed workflow keeps its file name: the name is its identity on n8n.
- The JavaScript of each Code node is a named function in the workflow's code file `<name>.code.ts`, spread into the node with `code()`, with its test in `<name>.code.test.ts`. Write the test from the summary's **Edge cases & rules**, one test per rule.
- Every workflow gets its notes file `<name>.notes.ts`, passed to `sdkWorkflow()` as its `notes`, created with it and updated with each change of its nodes or of what they do: the overview from the summary's **Goal**, **Trigger** and **Expected result**, and the sections of the diagram, with the titles the user agreed to. When `sdkWorkflow()` refuses a section, change the sections as little as it takes, and say so in the report. Changing a workflow that has none yet: write it for the whole workflow. Sticky notes made by hand in n8n: move their text into it, and drop them.
- Every workflow gets its smoke file `<name>.workflow.smoke.ts`, next to the workflow file, created with it and updated with each change of its output: `defineSmoke({ trigger, input, mocks, expected })` from `boilerlift`, as `src/workflows/AGENTS.md` describes. `input` is the example item of the interview's **Inputs**, `expected` the output of the last node (and of any node whose output the summary names), from the **Expected result**. Give a mock to every node that sends, writes or calls an outside service, so the smoke test stays inside n8n.
- Every workflow also gets its workflow test file `<name>.workflow.test.ts`, created with it and updated with each change: the scenarios `src/workflows/AGENTS.md` lists, run with `runWorkflowTest()`, taken from the summary's **Edge cases & rules**. Every node that reaches outside n8n gets a mock or a failure, even when the user asks for a real call: the smoke test is the place for one.
- A node whose parameters you do not know for sure: do not guess them. Copy them from a workflow already in `src/workflows/`, read them from n8n with `npx lift api GET /workflows/<id> -t prod` (a read, so free), or ask the user to build that one node in the n8n editor and paste its export (⋯ → Download), then carry on: its `type`, `typeVersion` (the SDK's `version`) and `parameters` go into `node()`.
- `node_modules` is the project folder's own, linked. When the work adds a dependency, run `npm install` in the workspace, and in the project folder too once the work is saved there.

## 6. Check

In the workspace, run `npm run verify:all`, then `npx lift deploy -t prod --dry-run --json`. The first also runs on n8n the workflow tests this work affects: nothing leaves n8n, so run it without asking the user, and never offer to skip it. Read the result of the second as `AGENTS.md` says: `exitCode` first, then each failed workflow.

Fix the files and run both again until both pass. A failure only the user can fix (an unreachable instance, a rejected API key): stop, tell the user what to do in one sentence, using the next step `AGENTS.md` gives for that exit code, and wait.

Exit 8, or a workflow test that stops on a missing credential (a credential is missing on the instance): a stale `credentials/prod.ts` or a credential renamed in n8n is enough to cause it, so sync before asking for anything.

1. Note the `id` that `credentials/prod.ts` gives the missing key, if any, then run `npx lift creds sync -t prod --json`. Its list is the baseline when the interview left none.
2. The key is no longer in `missing`: run this step's checks again.
3. The noted `id` is in the list under another key: the credential was renamed. Use its new key in the workflow file, then run the checks again.
4. Otherwise, settle it as **Settle the credentials** (step 2) says, from its question on, then run the checks again.

When the missing key belongs to another workflow, tell the user which one, and change its file only on their yes.

Exit 16 (n8n lacks a node the workflow uses): fix the type or version when it is wrong in the file. Otherwise name each missing node and its package to the user, and wait until they installed it. Never add `--skip-node-check` on your own: only the user can say the node is there, and a deploy with it needs their yes.

While fixing a failed workflow test, `cd "<workspace>" && npm run test:workflows -- workflows/<name>/` runs the ones of that workflow alone. Fix the workflow when it breaks a rule of the summary, never the test to make it pass.

## 7. Deploy the draft and save the work

Run `cd "<workspace>" && npx lift deploy -t prod --json`. It delivers drafts on prod and publishes nothing. Read `exitCode`, then each entry of `results`. A draft opens in the n8n editor at `<instance>/workflow/<id>`, from the `instance` of the result and the `id` of its entry.

Exit 8 (a credential went missing since the dry-run): follow the exit 8 of step 6, then deploy again.

Then commit everything in the workspace, after every deploy, a partly failed one included: `git -C "<workspace>" add -A`, then `git -C "<workspace>" commit -m "<what the work does>"`. The deploy writes the n8n ids in `boilerlift.lock.json`: an id that is not committed is lost, and the next deploy would create the workflow twice.

## 8. Report and final choice

Give the report in the chat, in the user's language, short, in this order:

1. **What was done**, in plain words: what the workflow does now, not the files or the commands. After a correction, that correction only.
2. **What is left for the user to do**, only when there is something: an access to create in n8n, an assumption of the summary to confirm.
3. **The link to the draft** on n8n, one per workflow of this work.

Then one sentence that says what each answer does, and the question, with four answers, the first recommended:

- `Valider et mettre en ligne`: the workflow starts running for real on n8n, and the work is saved in the project. When its smoke file leaves nodes without a mock, say what the test run before going live does for real.
- `Valider sans mettre en ligne`: the work is saved in the project, and the draft stays a draft on n8n.
- `J'ai une correction`: ask what is wrong unless the user already said it, fix it in the same workspace within the decisions, run steps 6 and 7 again, then give a new report and this choice again.
- `Tout annuler`: drop the work.

## 9. End the work

### Before saving, for both ways to validate

Run `node .agents/scripts/workspace.ts finish --dry-run` in the project folder, before going live, so that what goes live is what gets saved:

- `ok`: go on.
- `base-moved`: the project changed meanwhile. Run `git -C "<workspace>" merge --no-edit <base>`, with the `base` of the result. Resolve the conflicts yourself, keeping what both sides do (in `boilerlift.lock.json`, keep the entries of both sides), and ask the user, in plain words, only when two behaviours of the workflow oppose each other. Then run steps 6 and 7 again and this command again.
- `unsaved-work`: commit it in the workspace. When it changes what was deployed, run steps 6 and 7 first.
- `unsaved-changes`: files of the project folder changed meanwhile stand in the way. Ask to save them, as in step 1, then run it again.
- `other-branch`: the project folder shows another version of the project than the one this work started from. Say so, ask to go back to it, and on yes run `git switch <base>` in the project folder.
- Any other reason: say what blocks, and stop. The work stays in its workspace.

### Go live

Only for `Valider et mettre en ligne`: this answer is the yes that publishing needs. Run `cd "<workspace>" && npx lift publish <name> … -t prod --json --yes`, naming the workflows of this work and no other.

It runs the smoke tests first. Unless `exitCode` is 0 and every named workflow is published or already was, save nothing and remove nothing: read what failed, fix it in the same workspace, run steps 6 and 7 again, then give a new report and the choice of step 8 again. The report says which workflows are live and which are not.

### Save

Run `node .agents/scripts/workspace.ts finish` in the project folder. It saves the work in the project and removes the workspace.

When it gives `ok: false`, follow **Before saving** for its reason. After going live, first tell the user that the workflow is live but not saved in the project yet; when what goes on n8n changes again, go live again before saving.

Otherwise, read its `push`:

- `pushed` or `no-remote`: say nothing about it.
- `refused`: the work is saved on this computer. Say in one sentence that the online copy is not up to date, and why, from `detail`. Never force it.

Then end with one or two sentences: what is live or waiting as a draft, with its link, and that the work is saved.

### Cancel everything

1. Run `node .agents/scripts/workspace.ts cancel --dry-run`, then ask for a confirmation that says, by title, which workflows will be archived on n8n (`created`), which drafts go back to their saved version (`changed`), and that the work is lost. When a workflow of this work already went live, say that its live version stays as it is for a `changed` one, and stops for a `created` one. On no, go back to the question that led here: the choice of step 8, or the one of step 1.
2. **Archive each workflow of `created`**, and no other: `cd "<workspace>" && npx lift api POST /workflows/<id>/archive -t prod`. The confirmation is the yes this Guarded command needs. Never delete one. Use this and not `lift clean`, which would also archive the workflows removed from the project before this work. One already archived or gone counts as done. Go to 3 only once every one is archived.
3. **Give the `changed` drafts their saved version back**, when there are some and `deployed` is true. When it is false, a deploy may have been cut short before its commit: run `cd "<workspace>" && npx lift status -t prod --json`, and restore only when a changed workflow does not read `differs`. To restore, run `node .agents/scripts/workspace.ts cancel --restore-files`, then `cd "<workspace>" && npx lift creds sync -t prod --json` when the workflows use credentials, then `cd "<workspace>" && npx lift deploy -t prod --json`. It never changes a published version.
4. A failure in 2 or 3: say which workflow is left on n8n and why, and wait. The workspace still knows what is left to do: do not remove it yet, and start again from 1 once the cause is fixed.
5. Run `node .agents/scripts/workspace.ts cancel` in the project folder, and say in one sentence that everything is back as it was.
