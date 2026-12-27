---
name: boilerlift-upgrade
description: "Upgrades an existing Boilerlift project to the latest version, or to the one named: compares the project with the boilerlift and boilerlift-template repositories, shows what is ready and what the new version breaks, interviews the user on the real choices only, and after their go-ahead updates the package, the project files, the skills and the workflows hit by breaking changes in a temporary workspace, checks them, and reports in plain words. The user then saves, saves and updates the n8n drafts, corrects or cancels. Never publishes. Use when the user invokes /boilerlift-upgrade [version], asks to upgrade, update or migrate Boilerlift, lift, the template or the project's skills, asks whether the project is up to date or ready for a new version, or gets errors after bumping the boilerlift package. Not for another dependency. Use /boilerlift-ship for a workflow, and /boilerlift-debug for one that fails on n8n."
---

Bring a project created by `lift init` to a newer version of Boilerlift without losing anything the user made their own, and without interrupting the workflows that run on n8n.

Two things move together, and bumping the package alone leaves the second one behind: the `boilerlift` package, and the files the project received from the template (instructions, skills, hooks, lint and test config, `src/common/`). A script compares them three ways: the template the project came from, the new template, and the project. What the user never touched is updated without a question. What they changed is theirs to decide.

Rules that hold for the whole run:

- **Read the rules at the top of `.agents/skills/boilerlift-ship/SKILL.md` first**, and speak as they say: the user's language, plain words, no git or tooling jargon, questions with `AskUserQuestion`, no secret. This skill reuses its workspace steps too, by their titles. Two of its rules differ here: the go-ahead covers no deploy, not even of a draft, and targets are the project's own (below).
- **Nothing in the project changes before the go-ahead of step 4**, because the user decides from the map. Steps 1 to 3 only read, past the saving the user agrees to in step 1.
- **Running workflows keep running.** The upgrade changes files, and at most the drafts on n8n. It never publishes: what is live stays the version that is live.
- **The user's workflows change only where a breaking change, or a shared file the template dropped, requires it**, and keep their file names: the name is what links a file to its workflow on n8n.
- **Targets come from `boilerlift.config.ts`.** An older project may name its target something other than `prod`. Pass each name with `-t`. The Guarded commands of `AGENTS.md` still need a yes.
- **Fixed and free.** The scripts, the order of the steps and the final choice are fixed. How to resolve a conflict and how to adapt a workflow are yours.

## The kit

`<kit>` is the folder that holds the skill you are following: the project itself, or a fresh copy of boilerlift-template when the project is too old to have this skill. Read `boilerlift-ship`, `boilerlift-interviewing` and `AGENTS.md` there, and run its scripts from the project folder: `cd "<project>" && node "<kit>/.agents/scripts/workspace.ts" …`. Where `boilerlift-ship` writes `node .agents/scripts/workspace.ts`, use this path, up to the end of the run.

| Command | What it does |
| --- | --- |
| `node "<kit>/.agents/scripts/upgrade.ts" map [version] [--from <version>]` | In the project folder. Fetches both repositories into a temp folder and compares. Changes nothing in the project |
| `node "<kit>/.agents/scripts/upgrade.ts" apply --sources <sources> --from <template.version> [--keep <path>]…` | In the workspace. Writes everything that needs no decision |

Both print one JSON object: `ok: true`, or `ok: false` with a `reason` and a `message`.

## 1. Check that the project is ready

1. Run `node --version`: the scripts need 22.18 or later. On an older one, ask the user to update Node.js, and stop.
2. Follow **Look at the project** of `boilerlift-ship`: a work still open, or changes not saved yet, are settled first. An open work named `upgrade-…` is an upgrade: see **Resume** below.
3. Run `map`, with the version the user named, if any. On `ok: false`, say what blocks in plain words and stop, except on `unknown-version`: offer the closest of `versions`. `older-target` means the project is already newer than the version asked for.
4. When `<sources>/template/.agents/skills/boilerlift-upgrade/` exists and its `SKILL.md` differs from this one, follow that one from here, with `<sources>/template` as `<kit>`: it knows the version you are going to.
5. `upToDate: true`: say so, with the version, remove the `sources` folder, and stop.
6. Take the state before the upgrade, with the version still installed, so that step 6 can tell what the upgrade itself changes. When `library.installed` is `null`, run `npm install` first: without it, `npx lift` would fetch another package of that name. Then `npm run verify`, then `npx lift diff -t <target> --json` for each target. Without `diff` (before 0.5.0), use `npx lift status -t <target> --json`. Keep the workflows that already differ from n8n.

When `npm run verify` fails here, it was failing before the upgrade: say so, and ask whether to go on; do not repair it silently inside the upgrade. When only n8n cannot be reached, or there is no `.env`, go on without asking: this is an **offline upgrade**. Its checks against n8n are replaced in step 6, and it offers no draft.

When there is no `boilerlift.lock.json` at all, nothing links the project to n8n: if its workflows already exist there, a deploy would create them twice. Put it under **To confirm**.

The project is ready when `node` satisfies `requires.node`, and n8n is at least `requires.n8n`. n8n does not give its version to `lift`, so ask the user only when **Requirements** of `<sources>/library/README.md` shows that the minimum went up since their version. Updating Node.js or the n8n server is the user's to do, before the rest.

## 2. Map what changes

Read, in this order:

- `breaking`, then the file `notes`: every release between the two versions, oldest first. A breaking change can hide in an entry not marked as one (a command removed, a new right the API key needs).
- Each path under `remove` (and `orphan`): search the project for imports of it, such as `#common/code` for `src/common/code.ts`. One still imported is a breaking change of its own, which the changelog may not mention: find what replaces it in the new template.
- `<sources>/library/docs/upgrade.md`, for the moves of files between old layouts.
- For each breaking change, the project's files it touches. Search `src/`, the old `workflows/` and `code/`, `package.json` scripts, CI files and the user's own docs. Give each one a verdict: touches these files, or does not concern this project. For a workflow it touches, look in the user's docs and comments for a person to ask or a rule to follow before changing it, and make that a question.
- For each file under `conflict`, `clash`, `orphan` and `deleted`: what the user changed and what the template changed, with `git -C "<sources>/template" diff v<template.version> v<target> -- <path>` and `git -C "<sources>/template" show v<version>:<path>`. With more than about ten such files, give this reading to a subagent when you have one, and ask back one line per file: path, what the user changed, what the template changed, recommendation.

| `files` | Meaning | By default |
| --- | --- | --- |
| `add`, `update`, `remove` | The user never changed it | Applied, listed in the summary |
| `merge` | Both changed it, in different places (`package.json` is always here) | Applied, reread in step 6 |
| `conflict` | Both changed the same lines | Decide |
| `clash` | The template adds a file where the user has their own | Decide |
| `orphan` | The template dropped a file the user changed | Decide |
| `deleted` | The user deleted it, and the template changed it since | Stays deleted, listed in the summary |
| `customised` | Only the user changed it | Stays, not mentioned |

`packageConflicts` are the `package.json` entries both sides changed; the project's value stays until you change it.

When `template.unchanged` is under half of `template.total`, the project has grown its own shape. Say so, and recommend the short upgrade: the package, the breaking changes, and only the template files it still has unchanged. The rest would land next to files that already do the same job. For a short upgrade, give `apply` one `--keep` for every path of the map you do not take, whatever its kind; `package.json` is always merged, so undo by hand the scripts and dependencies that serve only the files left out. The next upgrade will not ask about them again.

## 3. Interview

Show the map first, short: from which version to which, what the user gains (two or three lines from the notes), what breaks **for this project**, how many files update by themselves, and what needs them.

Then follow the rounds of `.agents/skills/boilerlift-interviewing/SKILL.md`, on these branches:

- **Customised files**: each `conflict`, `clash` and `orphan` whose two sides cannot simply both be kept. Group the files that raise the same question. When both changes can live together, there is no question: combine them, and list it in the summary.
- **Breaking changes**: each one that can be handled in several ways, or that changes what a workflow does.
- **Target names**, when the new `boilerlift.config.ts` renames one, as `dev` became `prod` in 0.4.0, even when the file updates by itself: take the new name (recommended, because the skills, the guard and the workflow tests expect `prod`; `credentials/<target>.ts` is renamed with it) or keep the old one. When the new file reads other variables than the old one, name them under **Before**: the user edits `.env`. From step 6 on, match the old and new targets by their `url`.
- **New features** that need a choice or a right on n8n.
- **What the user must do** before or after, and when.

Ask only what has several valid answers. A project with nothing to decide gets no question: go to step 4.

## 4. Show the procedure and get the go-ahead

Write it in the chat, with these headings, translated into the user's language. Drop a heading that has nothing under it, but never **What stops**.

```markdown
### From <version> to <version>
<one sentence: what the user gets>

### Before
- <what the user must do first, such as updating the n8n server>

### The upgrade
- <each breaking change that touches this project → what changes, in which workflow>
- <each customised file → what is kept and what is taken>
- <the rest in one line: N files updated, N added, N removed>

### After
- <what is left to the user>

### What stops
- <"Nothing: your live workflows keep running", or each interruption, when it happens and how long>

### To confirm
- <each assumption>
```

Then ask: `On fait la mise à jour comme ça ?`, with two answers: `C'est parti` (recommended: prepare it apart, nothing changes in the project yet) and `J'ai une remarque` (back to step 3). Stop and wait.

## 5. Apply in the workspace

1. `git check-ignore boilerlift.lock.json` in the project folder. When git ignores it and the file exists (projects before 0.4.0), take its line out of `.gitignore` and commit both files in the project folder, before the workspace. It holds the link to the workflows on n8n: a workspace without it would create every workflow a second time, and cancelling would archive the originals. Put this under **Before** in the procedure.
2. Follow **Open the workspace** of `boilerlift-ship`, with the name `upgrade-<target>`, dots written as dashes (`upgrade-0-7-2`).
3. In the workspace, run `apply` with the `sources` and the `template.version` of the map, and one `--keep` per file the user keeps as it is.
4. Carry out the decisions:
   - `conflict`: except for `package.json`, the file holds the markers `<<<<<<< project`, `||||||| old template`, `=======`, `>>>>>>> new template`. Write the version that was agreed, and leave no marker.
   - `clash`, `orphan`: `apply` left the project's file. Port what was agreed, then remove the old file when a new one replaces it.
   - `packageConflicts`: write the agreed values.
5. Run `npm install` in the workspace. `apply` unlinked the shared `node_modules`, so this installs a separate one and the project keeps working with the old version.
6. Run `npm run skills:sync`, which writes the Claude Code copies of the skills.
7. Apply the breaking changes to the user's workflows, oldest version first, following the new `src/workflows/AGENTS.md`. A `.json` workflow becomes `src/workflows/<name>/<name>.workflow.ts` under the same name, as **Migrated Code nodes** of that file says, with its smoke file; the changelog's `defineWorkflow` is refused by the new lint. Leave the workflow files no change touches as they are, even without a smoke file, and say in the report which ones lack one.
8. Write the workflow test file `<name>.workflow.test.ts` of each workflow that lacks one, as the new `src/workflows/AGENTS.md` says, and leave the workflow itself unchanged: `npm run verify` fails without it. An existing one that calls `runTemporaryWorkflow` moves to `runWorkflowTest()`, with a mock for each node it refuses. When a scenario shows a bug of the workflow, do not fix it inside the upgrade: test what the workflow does today, and name the bug in the report.

9. Write the notes file `<name>.notes.ts` of each workflow that lacks one, as the new `src/workflows/AGENTS.md` says, and pass it to `sdkWorkflow()` as its `notes`: `npm run verify` fails without it. Read the whole workflow first, and write in the language of the chat, without asking which one. Sticky notes already in the workflow file, or made by hand in n8n (`npx lift api GET /workflows/<id> -t <target>`, when n8n can be reached): move their text into the notes file, and drop them from the workflow file. Change nothing else in the workflow. Skip this when the new `src/workflows/AGENTS.md` names no notes file.

The example workflow of the template (`hello`, `lead-intake`) is never added or removed: the user may have deleted it or built on it. When it is still there, adapt it like any other workflow.

### Resume

An upgrade cut short is in its workspace, and nothing of it is saved. Offer to resume it (recommended) or to cancel it (**Cancel**, step 7), never through the resume of `boilerlift-ship`, which would deploy.

To resume: run `start` with its name, then remove `node_modules` from the workspace when it is a link (`[ -L node_modules ] && rm node_modules`), or the install would change the project folder's. When `boilerlift.template` in the workspace's `package.json` is the new version, `apply` is done: do not run it again. Run `map` in the project folder, with the version in the name of the work, to get the sources back. Read what is done with `git -C "<workspace>" add -A`, then `git -C "<workspace>" diff --cached <base>`, give the procedure again when this conversation does not hold it, and go on from the first thing missing in step 5.

## 6. Check

In the workspace:

1. `git grep -nE --untracked '^(<<<<<<< project|>>>>>>> new template)'` finds nothing.
2. `npm run verify:all` passes, run without asking: it also runs the workflow tests on n8n, and nothing leaves n8n. Then run `npm run test:workflows` when it left out a workflow test this upgrade wrote. In an offline upgrade, or when the project keeps a target name other than `prod`, the workflow tests cannot run: run `npm run verify` instead, and say in the report that they were written and never run.
3. `npx lift deploy -t <target> --dry-run --json`, for each target. Follow the exit codes of the new `AGENTS.md`; for a missing credential or node, follow **Check** of `boilerlift-ship`.
4. `npx lift diff -t <target> --json`, for each target, compared with step 1. A workflow that differs now and did not before was changed by the upgrade: explain each change by a breaking change, or fix it. The notes this upgrade adds are an expected change, on every workflow that had none. One that already differed was changed in the n8n editor: updating its draft would overwrite that, so name it in the report.

In an offline upgrade, 3 and 4 fail, with exit 1 without `.env` and 3 when n8n cannot be reached: that is expected. Instead, compare the n8n JSON each workflow file gives (its default export, loaded with `node` in the project folder, then in the workspace), ignoring node ids, positions and the notes (`n8n-nodes-base.stickyNote`). Any other difference must come from a breaking change.

Then run `git -C "<workspace>" add -A`, so that the new files show in the diff, and review in a fresh context: give a subagent the workspace folder, the base branch and the procedure of step 4, and ask it for each customised file whose user content was lost, each breaking change left unhandled, and each change the procedure does not mention, with `file:line`. Without subagents, reread `git -C "<workspace>" diff --cached <base>` yourself against the procedure. Fix, and run the checks again.

Commit everything in the workspace: `git -C "<workspace>" add -A`, then `git -C "<workspace>" commit -m "chore: upgrade boilerlift to <target>"`.

## 7. Report and final choice

Report in the chat, short: the version the project is on now, what changed for the user in plain words, what was kept of theirs, what is left for them to do, and what could not be checked. For each workflow that got a notes file, show its sections, numbered, with their titles and the nodes they hold, so the user can correct them before saving. When the new version of the template has no `boilerlift-upgrade` skill, say that the next upgrade starts from the prompt of the upgrade guide. Then ask, saying in one sentence what each answer does:

- `Enregistrer` : the upgrade is saved in the project, and nothing changes on n8n. Recommended when no draft changes, and in an offline upgrade.
- `Enregistrer et mettre à jour les brouillons` : also sends the new versions to n8n as drafts, on the targets you name; nothing goes live. Offer it only when step 6 found drafts the upgrade changes, and recommend it unless it would overwrite a change made in the n8n editor. A deploy sends every workflow of the target, not only the changed ones: name those whose n8n edits would be lost, and those it would create.
- `J'ai une correction` : fix it in the same workspace, run step 6 again, report again.
- `Tout annuler` : drop the upgrade.

Stop and wait.

**Save.** Follow **Before saving** of `boilerlift-ship`, where "steps 6 and 7" means step 6 here. With the drafts, for each target named, in the workspace:

1. `git commit --allow-empty -m "chore: send drafts to <target>"`, so that a later session knows that drafts went out.
2. `npx lift deploy -t <target> --json`.
3. Commit, a failed deploy included: it may have written new n8n ids in `boilerlift.lock.json`, and an id that is lost means a second copy of the workflow.

When one fails, do not save yet: fix it, run step 6 again, and give the report and this choice again. That report names the drafts already sent, and `Enregistrer` then means that these stay on n8n and no other is sent.

Then follow **Save** of `boilerlift-ship`, and run `npm install` in the project folder: until then it still has the old version installed.

**Cancel.** Look for the `chore: send drafts to` commits on the work's branch.

- None: ask for a confirmation, then run `workspace.ts cancel`. There is nothing to undo on n8n, whatever `cancel --dry-run` lists.
- Some: the project folder still holds the old files and the old version, so the drafts are given back from there, not with **Cancel everything** of `boilerlift-ship`, which would send them with the new version.
  1. List the workflows the upgrade created: the ids of the workspace's `boilerlift.lock.json` that the project folder's does not have, under each instance. List what `npx lift deploy -t <target> --dry-run --json` would do in the project folder, for each target that received drafts.
  2. Ask for a confirmation that names both: what is archived, and which drafts go back. Stop and wait. It is the yes for the two commands below.
  3. Archive the created ones, and no other, on the target whose `url` is that instance: `npx lift api POST /workflows/<id>/archive -t <target>`.
  4. In the project folder, run `npx lift deploy -t <target> --json` for each of these targets.
  5. Once all of it succeeded, run `workspace.ts cancel`. Otherwise say what is left on n8n, and keep the work open.

At the end, remove the `sources` folder. Finish with one or two sentences: the version the project is on, and that the live workflows were not touched. When workflows have new drafts, say that `/boilerlift-ship` can put them live.

## Gotchas

- The version in `package.json` is not proof of the template version: people bump the package alone. The map finds the template by comparing files. `apply` then records the new template version in `package.json` (`"boilerlift": { "template": … }`), so keep that entry. When `template.version` contradicts what the user says, run `map` and `apply` with `--from <version>`.
- A file listed under `add` can be one the user deleted before the version the map found. When its absence looks deliberate (its whole folder is gone), ask.
- `package-lock.json` is ignored by the template, but some users commit it: the install updates it, and it is saved with the rest.
- A workflow kept as a plain `.json` file is invisible since 0.6.0, and `lift clean` then sees it as removed and archives it on n8n. Convert it under the same name, and never run `lift clean` before that.

## Edge cases

- **No one to answer** (a scheduled or headless run): do steps 1 to 4 without saving or cancelling anything, give the procedure with the recommended answers noted as assumptions, remove the `sources` folder, and stop there.
- **No `boilerlift` in `package.json`** (`no-project`): this is not a Boilerlift project. Say so, and point to `npx boilerlift@latest init`.
- **No network**: both repositories are needed. Say so and stop; do not upgrade from memory.
- **A problem found after saving**: the upgrade is one merge in the history. Offer to undo it with `git revert -m 1 <merge>`, then `npm install`. Drafts already sent stay on n8n: a deploy sends the old version back. When the upgrade created workflows on n8n, keep their entries in `boilerlift.lock.json`.
