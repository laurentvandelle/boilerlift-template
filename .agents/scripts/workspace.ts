// The git work of the boilerlift-ship, boilerlift-debug and boilerlift-upgrade skills, run from the project folder:
//   node .agents/scripts/workspace.ts start <name> | start --dry-run
//   node .agents/scripts/workspace.ts finish [--dry-run]
//   node .agents/scripts/workspace.ts cancel [--dry-run | --restore-files]
// A workspace is a branch `boilerlift/<name>` in a git worktree next to the project folder, so a work in progress never
// touches the files the user has open. One workspace at a time. The result is one JSON object on stdout: `ok: true`
// (exit 0), or `ok: false` with a `reason` (exit 1). Node.js runs this file as it is: it strips the types.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, unlinkSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The git config key, on the branch of a workspace, that marks it and holds the branch it started from. `git branch -D` drops it. */
export const MARK = 'boilerlift-base';

const BRANCH_PREFIX = 'boilerlift/';

/** The file `lift creds sync` writes in the project folder during the interview: it moves to the workspace. */
const CREDENTIALS = 'credentials/prod.ts';

const LOCK = 'boilerlift.lock.json';

const WORKFLOW_FILE = '.workflow.ts';

/** What a new worktree lacks because git ignores it: linked from the project folder, never read. */
const LINKED = ['.env', 'node_modules'];

/** A push waits this long, in milliseconds: one that asks for a password would wait forever. */
const PUSH_TIMEOUT = 120_000;

export type Workspace = { name: string; branch: string; base: string; folder: string };

export type Push = { state: 'pushed' | 'no-remote' } | { state: 'refused'; detail: string };

/** One workflow this work created on n8n: the lock file of the workspace records it, and the saved one does not. */
export type CreatedWorkflow = { name: string; id: string };

/** Why an action stopped before changing anything, or which git command failed (`git-failed`). */
export class Refusal extends Error {
  readonly reason: string;
  readonly details: Record<string, unknown>;

  constructor(reason: string, message: string, details: Record<string, unknown> = {}) {
    super(message);
    this.reason = reason;
    this.details = details;
  }
}

/** What stands in the way of a new workspace: the one still open, and the files of the project folder not saved yet. */
export function inspect(cwd: string): { open: Workspace | null; changes: string[] } {
  const root = projectFolder(cwd);
  return { open: openWorkspace(root) ?? null, changes: changedPaths(root) };
}

/** Creates the workspace `name` from the branch open in the project folder, or gives back the one already open under that name. */
export function start(cwd: string, name: string): Workspace & { resumed: boolean } {
  const root = projectFolder(cwd);
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(name)) {
    throw new Refusal('invalid-name', `"${name}" is not a valid name: 1 to 64 lowercase letters, digits or dashes, not starting with a dash.`);
  }
  const open = openWorkspace(root);
  if (open) {
    return resume(root, open, name);
  }
  const base = currentBranch(root);
  if (base === undefined || !succeeds(root, 'rev-parse', '--verify', '--quiet', 'HEAD')) {
    throw new Refusal('no-branch', 'The project folder has no branch with a commit to start from.');
  }
  const changes = changedPaths(root);
  const unsaved = changes.filter((path) => path !== CREDENTIALS);
  if (unsaved.length > 0) {
    throw new Refusal('unsaved-changes', 'The project folder has uncommitted changes.', { changes: unsaved });
  }
  const workspace: Workspace = { name, branch: `${BRANCH_PREFIX}${name}`, base, folder: folderOf(root, name) };
  if (existsSync(workspace.folder) || branchExists(root, workspace.branch)) {
    throw new Refusal('name-taken', `The folder ${workspace.folder} or the branch ${workspace.branch} already exists.`);
  }
  try {
    git(root, 'worktree', 'add', '--quiet', '-b', workspace.branch, workspace.folder, base);
    git(root, 'config', '--local', `branch.${workspace.branch}.${MARK}`, base);
    linkIgnored(root, workspace.folder);
    if (changes.includes(CREDENTIALS)) {
      moveCredentials(root, workspace.folder);
    }
  } catch (error) {
    if (branchExists(root, workspace.branch)) {
      remove(root, workspace);
    }
    throw error;
  }
  return { ...workspace, resumed: false };
}

/** Throws a Refusal when the workspace cannot be merged back as it is. Changes nothing: run it before going live. */
export function checkFinish(cwd: string): Workspace {
  const root = projectFolder(cwd);
  const workspace = requireWorkspace(root);
  const { branch, base, folder } = workspace;
  const unsaved = existsSync(folder) ? changedPaths(folder) : [];
  if (unsaved.length > 0) {
    throw new Refusal('unsaved-work', 'The workspace has uncommitted changes: commit them first.', { changes: unsaved });
  }
  if (currentBranch(root) !== base) {
    throw new Refusal('other-branch', `The project folder is no longer on "${base}", the branch this work started from.`, { base });
  }
  if (isAncestor(root, branch, base)) {
    return workspace;
  }
  if (!isAncestor(root, base, branch)) {
    throw new Refusal('base-moved', `"${base}" has commits the workspace lacks: merge it into the workspace, check and deploy again.`, { base });
  }
  if (mergeInProgress(root)) {
    throw new Refusal('merge-in-progress', 'The project folder is in the middle of another merge.');
  }
  // git merge refuses any staged change, and a changed file the merge writes.
  const merged = new Set(lines(git(root, 'diff', '-z', '--no-renames', '--name-only', base, branch), '\0'));
  const blocking = changedFiles(root).filter(({ path, staged }) => staged || merged.has(path)).map(({ path }) => path);
  if (blocking.length > 0) {
    throw new Refusal('unsaved-changes', 'Uncommitted changes of the project folder stand in the way of the merge.', { changes: blocking });
  }
  return workspace;
}

/** Merges the workspace into the branch it started from, pushes when there is a remote, then removes the workspace. Safe to run again. */
export function finish(cwd: string): Workspace & { push: Push } {
  const root = projectFolder(cwd);
  const workspace = checkFinish(root);
  if (!isAncestor(root, workspace.branch, workspace.base)) {
    try {
      git(root, 'merge', '--quiet', '--no-ff', '--no-edit', workspace.branch);
    } catch (error) {
      if (mergeInProgress(root)) {
        git(root, 'merge', '--abort');
      }
      throw error;
    }
  }
  const push = pushBase(root, workspace.base);
  remove(root, workspace);
  return { ...workspace, push };
}

/**
 * What cancelling touches on n8n: the workflows this work created, the ones that existed before and that it changed, and
 * whether a deploy was committed. Only reads. It counts the commits and the folder, so it answers the same after restoreFiles.
 */
export function inspectCancel(cwd: string): Workspace & { created: CreatedWorkflow[]; changed: string[]; deployed: boolean } {
  const root = projectFolder(cwd);
  const workspace = requireWorkspace(root);
  const { branch, base, folder } = workspace;
  const saved = lockEntries(read(root, 'show', `${base}:${LOCK}`));
  const inFolder = existsSync(folder);
  const committed = lockEntries(read(root, 'show', `${branch}:${LOCK}`));
  const current = lockEntries(inFolder ? readIfExists(join(folder, LOCK)) : undefined);
  const created = new Map([...committed, ...current].filter(({ key, id }) => !saved.some((entry) => entry.key === key && entry.id === id)).map(({ name, id }) => [id, { name, id }]));
  const files = lines(git(root, 'ls-tree', '-r', '-z', '--name-only', base), '\0');
  const managed = new Set(saved.map(({ name }) => name));
  const existing = files.filter((path) => path.endsWith(WORKFLOW_FILE) && managed.has(stableName(path)));
  // From where the work left the base, so what others changed on the base since is not counted.
  const origin = git(root, 'merge-base', base, branch).trimEnd();
  const edited = [
    ...lines(git(root, 'diff', '-z', '--no-renames', '--name-only', origin, branch), '\0'),
    ...(inFolder ? changedPaths(folder) : []),
  ];
  const shared = edited.some((path) => path.startsWith('src/common/'));
  return {
    ...workspace,
    created: [...created.values()],
    changed: existing.filter((path) => shared || edited.some((file) => belongsTo(file, path))).map(stableName).sort(),
    deployed: !isAncestor(root, branch, base),
  };
}

/**
 * Puts the files of the workspace back to the saved version, without the workflows n8n does not know yet: a deploy from
 * there gives the existing drafts back their saved version and creates nothing. The commits of the work stay on the branch
 * until cancel, so inspectCancel still knows the workflows it created; what was not committed is lost.
 */
export function restoreFiles(cwd: string): Workspace {
  const root = projectFolder(cwd);
  const workspace = requireWorkspace(root);
  const { base, folder } = workspace;
  if (!existsSync(folder)) {
    resume(root, workspace, workspace.name);
  }
  git(folder, 'read-tree', '--reset', '-u', base);
  git(folder, 'clean', '--quiet', '-fd');
  const managed = new Set(lockEntries(readIfExists(join(folder, LOCK))).map(({ name }) => name));
  const files = lines(git(folder, 'ls-files', '-z'), '\0');
  for (const workflow of files.filter((path) => path.endsWith(WORKFLOW_FILE) && !managed.has(stableName(path)))) {
    for (const file of files.filter((path) => belongsTo(path, workflow))) {
      rmSync(join(folder, file), { force: true });
    }
  }
  return workspace;
}

/** Removes the workspace and everything in it. The project folder and its branch stay as they are. */
export function cancel(cwd: string): Workspace {
  const root = projectFolder(cwd);
  const workspace = requireWorkspace(root);
  remove(root, workspace);
  return workspace;
}

/** Runs git in `cwd` and gives its output. A failure is a Refusal that holds git's message, without the password of a URL. */
export function git(cwd: string, ...args: string[]): string {
  return runGit(cwd, args);
}

function runGit(cwd: string, args: string[], timeout?: number): string {
  // A git hook sets GIT_DIR and the like, which would send every command to its own repository.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_PREFIX'].includes(key)));
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      env: { ...env, GIT_TERMINAL_PROMPT: '0' },
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
      ...(timeout === undefined ? {} : { timeout }),
    });
  } catch (error) {
    const { stderr, message, code } = error as { stderr?: string; message: string; code?: string };
    const detail = code === 'ETIMEDOUT' ? 'git did not finish in time' : stderr?.trim() || message;
    throw new Refusal('git-failed', `git ${args[0] ?? ''}: ${detail.replace(/:\/\/[^@/\s]+@/g, '://')}`);
  }
}

/** The output of a git command, or `undefined` when it fails. */
export function read(cwd: string, ...args: string[]): string | undefined {
  try {
    return runGit(cwd, args);
  } catch {
    return undefined;
  }
}

function succeeds(cwd: string, ...args: string[]): boolean {
  return read(cwd, ...args) !== undefined;
}

function lines(text: string | undefined, separator = '\n'): string[] {
  return (text ?? '').split(separator).filter((line) => line !== '');
}

/** The top folder of the project. Refuses a workspace: its folder is the one an action removes. */
function projectFolder(cwd: string): string {
  const root = git(cwd, 'rev-parse', '--show-toplevel').trimEnd();
  const branch = currentBranch(root);
  if (branch !== undefined && succeeds(root, 'config', '--local', '--get', `branch.${branch}.${MARK}`)) {
    throw new Refusal('inside-workspace', 'Run this from the project folder, not from the workspace.');
  }
  return root;
}

export function currentBranch(root: string): string | undefined {
  return read(root, 'symbolic-ref', '--quiet', '--short', 'HEAD')?.trimEnd();
}

function branchExists(root: string, branch: string): boolean {
  return succeeds(root, 'rev-parse', '--verify', '--quiet', `refs/heads/${branch}`);
}

function isAncestor(root: string, ancestor: string, branch: string): boolean {
  return succeeds(root, 'merge-base', '--is-ancestor', `refs/heads/${ancestor}`, `refs/heads/${branch}`);
}

function folderOf(root: string, name: string): string {
  return join(dirname(root), `${basename(root)}-${name}`);
}

/** The workspace still open: a marked branch that exists, with its folder even when someone deleted it. */
function openWorkspace(root: string): Workspace | undefined {
  const worktrees = git(root, 'worktree', 'list', '--porcelain').split('\n\n').map((block) => block.split('\n'));
  for (const line of lines(read(root, 'config', '--local', '--get-regexp', `^branch\\..*\\.${MARK}$`))) {
    const [key = '', base = ''] = line.split(' ');
    const branch = key.slice('branch.'.length, -`.${MARK}`.length);
    if (branchExists(root, branch)) {
      const name = branch.slice(BRANCH_PREFIX.length);
      const worktree = worktrees.find((block) => block.includes(`branch refs/heads/${branch}`));
      return { name, branch, base, folder: worktree?.[0]?.slice('worktree '.length) ?? folderOf(root, name) };
    }
  }
  return undefined;
}

function requireWorkspace(root: string): Workspace {
  const workspace = openWorkspace(root);
  if (!workspace) {
    throw new Refusal('no-workspace', 'No workspace is open.');
  }
  return workspace;
}

function resume(root: string, open: Workspace, name: string): Workspace & { resumed: boolean } {
  if (open.name !== name) {
    throw new Refusal('open-workspace', `The workspace "${open.name}" is still open: finish or cancel it first.`, { open });
  }
  if (!existsSync(open.folder)) {
    git(root, 'worktree', 'prune');
    git(root, 'worktree', 'add', '--quiet', open.folder, open.branch);
  }
  linkIgnored(root, open.folder);
  return { ...open, resumed: true };
}

/** The changed and untracked files of a folder, and whether each one is staged. */
function changedFiles(folder: string): { path: string; staged: boolean }[] {
  return lines(git(folder, 'status', '--porcelain', '-z', '--no-renames', '--untracked-files=all'), '\0')
    .map((entry) => ({ path: entry.slice(3), staged: entry[0] !== ' ' && entry[0] !== '?' }));
}

function changedPaths(folder: string): string[] {
  return changedFiles(folder).map(({ path }) => path);
}

function mergeInProgress(root: string): boolean {
  return succeeds(root, 'rev-parse', '--verify', '--quiet', 'MERGE_HEAD');
}

/** Makes `.env` and `node_modules` available in the workspace. Refuses one git does not ignore there: a commit would take it. */
function linkIgnored(root: string, folder: string): void {
  for (const name of LINKED.filter((entry) => existsSync(join(root, entry)) && !existsSync(join(folder, entry)))) {
    if (!succeeds(folder, 'check-ignore', '--quiet', name)) {
      throw new Refusal('not-ignored', `git does not ignore ${name}: add the line "${name}" to .gitignore and commit it.`, { path: name });
    }
    const source = join(root, name);
    const directory = statSync(source).isDirectory();
    try {
      // On Windows, a junction needs no administrator right.
      symlinkSync(source, join(folder, name), directory ? 'junction' : 'file');
    } catch (error) {
      if (directory) {
        throw error;
      }
      copyFileSync(source, join(folder, name));
    }
  }
}

/** Moves the synced credentials list to the workspace, and puts the project folder's file back to its saved state. */
function moveCredentials(root: string, folder: string): void {
  if (existsSync(join(root, CREDENTIALS))) {
    mkdirSync(dirname(join(folder, CREDENTIALS)), { recursive: true });
    copyFileSync(join(root, CREDENTIALS), join(folder, CREDENTIALS));
  }
  if (succeeds(root, 'cat-file', '-e', `HEAD:${CREDENTIALS}`)) {
    git(root, 'checkout', '--quiet', 'HEAD', '--', CREDENTIALS);
  } else {
    git(root, 'rm', '--quiet', '--cached', '--ignore-unmatch', '--', CREDENTIALS);
    rmSync(join(root, CREDENTIALS), { force: true });
  }
}

function pushBase(root: string, base: string): Push {
  const remotes = lines(git(root, 'remote'));
  const upstream = read(root, 'config', '--get', `branch.${base}.remote`)?.trimEnd();
  const merge = read(root, 'config', '--get', `branch.${base}.merge`)?.trimEnd();
  const tracked = upstream !== undefined && merge !== undefined && remotes.includes(upstream);
  const remote = tracked ? upstream : remotes.includes('origin') ? 'origin' : remotes[0];
  if (remote === undefined) {
    return { state: 'no-remote' };
  }
  try {
    runGit(root, tracked ? ['push', '--quiet', remote, `refs/heads/${base}:${merge}`] : ['push', '--quiet', '-u', remote, `refs/heads/${base}`], PUSH_TIMEOUT);
    return { state: 'pushed' };
  } catch (error) {
    return { state: 'refused', detail: (error as Error).message };
  }
}

/** Removes the worktree and the branch. The links go first, so nothing can follow them into the project folder. */
function remove(root: string, { branch, folder }: Workspace): void {
  if (existsSync(folder)) {
    for (const name of LINKED.filter((entry) => readdirSync(folder).includes(entry) && lstatSync(join(folder, entry)).isSymbolicLink())) {
      unlinkSync(join(folder, name));
    }
    git(root, 'worktree', 'remove', '--force', folder);
  }
  git(root, 'worktree', 'prune');
  git(root, 'branch', '--quiet', '-D', branch);
}

/** The entries of a lock file, one per instance and stable name. */
function lockEntries(text: string | undefined): { key: string; name: string; id: string }[] {
  if (text === undefined) {
    return [];
  }
  const { instances } = JSON.parse(text) as { instances: Record<string, Record<string, { n8nId: string }>> };
  return Object.entries(instances).flatMap(([instance, entries]) =>
    Object.entries(entries).map(([name, { n8nId }]) => ({ key: `${instance} ${name}`, name, id: n8nId })),
  );
}

function readIfExists(path: string): string | undefined {
  return existsSync(path) ? readFileSync(path, 'utf8') : undefined;
}

function stableName(path: string): string {
  return basename(path).slice(0, -WORKFLOW_FILE.length);
}

/** Whether a file is one of a workflow's: same folder, and a name that starts with its stable name and a dot. */
function belongsTo(file: string, workflow: string): boolean {
  return dirname(file) === dirname(workflow) && basename(file).startsWith(`${stableName(workflow)}.`);
}

function run(cwd: string, args: string[]): object {
  const [action, option] = args;
  if (action === 'start' && args.length === 2 && option !== undefined && option !== '--dry-run') {
    return start(cwd, option);
  }
  switch (args.join(' ')) {
  case 'start --dry-run':
    return inspect(cwd);
  case 'finish --dry-run':
    return checkFinish(cwd);
  case 'finish':
    return finish(cwd);
  case 'cancel --dry-run':
    return inspectCancel(cwd);
  case 'cancel --restore-files':
    return restoreFiles(cwd);
  case 'cancel':
    return cancel(cwd);
  default:
    throw new Refusal('usage', 'Usage: workspace.ts start <name> | start --dry-run | finish [--dry-run] | cancel [--dry-run | --restore-files]');
  }
}

// realpath: Node.js resolves symlinks in import.meta.url, not in argv.
if (process.argv[1] !== undefined && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let result: object;
  try {
    result = { ok: true, ...run(process.cwd(), process.argv.slice(2)) };
  } catch (error) {
    const refusal = error instanceof Refusal ? error : new Refusal('failed', (error as Error).message);
    result = { ok: false, reason: refusal.reason, message: refusal.message, ...refusal.details };
    process.exitCode = 1;
  }
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}
