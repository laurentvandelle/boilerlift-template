import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { Refusal, cancel, checkFinish, finish, git, inspect, inspectCancel, restoreFiles, start } from './workspace.ts';

const URL = 'https://n8n.example.com';

function write(folder: string, files: Record<string, string>): void {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), text);
  }
}

function save(folder: string, files: Record<string, string>): void {
  write(folder, files);
  git(folder, 'add', '-A');
  git(folder, 'commit', '--quiet', '-m', 'work');
}

function lock(ids: Record<string, string>): string {
  return JSON.stringify({ version: 1, instances: { [URL]: Object.fromEntries(Object.entries(ids).map(([name, n8nId]) => [name, { n8nId }])) } });
}

function configure(folder: string): void {
  git(folder, 'config', 'user.name', 'Test');
  git(folder, 'config', 'user.email', 'test@example.com');
  git(folder, 'config', 'commit.gpgsign', 'false');
}

/** A project on `main`, with one commit, its ignored `.env` and `node_modules`, and no remote. */
function aProject(files: Record<string, string> = {}): string {
  const root = join(realpathSync(mkdtempSync(join(tmpdir(), 'workspace-'))), 'project');
  mkdirSync(root);
  git(root, 'init', '--quiet', '-b', 'main');
  configure(root);
  save(root, { '.gitignore': 'node_modules\n.env\n', 'README.md': 'hello\n', ...files });
  write(root, { '.env': 'N8N_API_KEY=fake\n', 'node_modules/demo/index.js': 'demo\n' });
  return root;
}

function withRemote(root: string): string {
  const remote = join(dirname(root), 'remote.git');
  git(dirname(root), 'init', '--quiet', '--bare', '-b', 'main', remote);
  git(root, 'remote', 'add', 'origin', remote);
  git(root, 'push', '--quiet', '-u', 'origin', 'main');
  return remote;
}

/** The Refusal an action throws, as plain values. */
function refusal(action: () => unknown): Record<string, unknown> {
  try {
    action();
  } catch (error) {
    if (error instanceof Refusal) {
      return { reason: error.reason, ...error.details };
    }
    throw error;
  }
  return { reason: 'none' };
}

describe('inspect', () => {
  test('should list every unsaved file and no open workspace when the project has changes', () => {
    const root = aProject();
    write(root, { 'README.md': 'changed\n', 'notes/a b.md': 'new\n' });

    const result = inspect(root);

    expect(result).toEqual({ open: null, changes: ['README.md', 'notes/a b.md'] });
  });
});

describe('start', () => {
  test('should create a sibling folder on its own branch when the project is saved', () => {
    const root = aProject();

    const result = start(root, 'orders');

    expect(result).toEqual({ name: 'orders', branch: 'boilerlift/orders', base: 'main', folder: `${root}-orders`, resumed: false });
    expect(git(result.folder, 'branch', '--show-current').trim()).toBe('boilerlift/orders');
    expect(git(root, 'branch', '--show-current').trim()).toBe('main');
  });

  test('should make .env and node_modules available, with nothing to commit, when the project has them', () => {
    const root = aProject();

    const { folder } = start(root, 'orders');

    expect(existsSync(join(folder, '.env'))).toBe(true);
    expect(existsSync(join(folder, 'node_modules/demo/index.js'))).toBe(true);
    expect(git(folder, 'status', '--porcelain')).toBe('');
  });

  test('should create nothing when the project has unsaved changes', () => {
    const root = aProject();
    write(root, { 'README.md': 'changed\n' });

    const result = refusal(() => start(root, 'orders'));

    expect(result).toEqual({ reason: 'unsaved-changes', changes: ['README.md'] });
    expect(existsSync(`${root}-orders`)).toBe(false);
  });

  test('should refuse the name when it is a mistyped option', () => {
    const root = aProject();

    const result = refusal(() => start(root, '--dry-rn'));

    expect(result).toEqual({ reason: 'invalid-name' });
  });

  test('should move the credentials file to the workspace when it is new', () => {
    const root = aProject();
    write(root, { 'credentials/prod.ts': 'synced\n' });

    const { folder } = start(root, 'orders');

    expect(readFileSync(join(folder, 'credentials/prod.ts'), 'utf8')).toBe('synced\n');
    expect(existsSync(join(root, 'credentials/prod.ts'))).toBe(false);
  });

  test('should put a changed credentials file back to its saved state in the project when the workspace takes it', () => {
    const root = aProject({ 'credentials/prod.ts': 'saved\n' });
    write(root, { 'credentials/prod.ts': 'synced\n' });

    const { folder } = start(root, 'orders');

    expect(readFileSync(join(folder, 'credentials/prod.ts'), 'utf8')).toBe('synced\n');
    expect(readFileSync(join(root, 'credentials/prod.ts'), 'utf8')).toBe('saved\n');
  });

  test('should refuse a second workspace when one is open', () => {
    const root = aProject();
    const { folder } = start(root, 'orders');

    const result = refusal(() => start(root, 'invoices'));

    expect(result).toEqual({ reason: 'open-workspace', open: { name: 'orders', branch: 'boilerlift/orders', base: 'main', folder } });
  });

  test('should give the work back when the open workspace lost its folder', () => {
    const root = aProject();
    const { folder } = start(root, 'orders');
    save(folder, { 'work.md': 'work\n' });
    rmSync(folder, { recursive: true });

    const result = start(root, 'orders');

    expect(result.resumed).toBe(true);
    expect(readFileSync(join(folder, 'work.md'), 'utf8')).toBe('work\n');
    expect(existsSync(join(folder, '.env'))).toBe(true);
  });

  test('should leave nothing behind when git would not ignore a link of the workspace', () => {
    const root = aProject({ '.gitignore': 'node_modules/\n.env\n' });

    const result = refusal(() => start(root, 'orders'));

    expect(result).toEqual({ reason: 'not-ignored', path: 'node_modules' });
    expect(existsSync(`${root}-orders`)).toBe(false);
    expect(git(root, 'branch', '--list', 'boilerlift/*')).toBe('');
  });

  test('should create nothing when the folder of the workspace already exists', () => {
    const root = aProject();
    write(`${root}-orders`, { 'mine.md': 'mine\n' });

    const result = refusal(() => start(root, 'orders'));

    expect(result).toEqual({ reason: 'name-taken' });
    expect(git(root, 'branch', '--list', 'boilerlift/*')).toBe('');
    expect(existsSync(join(`${root}-orders`, 'mine.md'))).toBe(true);
  });

  test('should refuse to run when called from the workspace itself', () => {
    const root = aProject();
    const { folder } = start(root, 'orders');

    const result = refusal(() => finish(folder));

    expect(result).toEqual({ reason: 'inside-workspace' });
  });
});

describe('finish', () => {
  test('should merge with a merge commit and remove the workspace when the work is committed', () => {
    const root = aProject();
    const { folder } = start(root, 'orders');
    save(folder, { 'work.md': 'work\n' });

    const result = finish(root);

    expect(result.push).toEqual({ state: 'no-remote' });
    expect(readFileSync(join(root, 'work.md'), 'utf8')).toBe('work\n');
    expect(git(root, 'log', '-1', '--format=%P').trim().split(' ')).toHaveLength(2);
    expect(existsSync(folder)).toBe(false);
    expect(git(root, 'branch', '--list', 'boilerlift/*')).toBe('');
    expect(inspect(root).open).toBeNull();
  });

  test('should keep the .env and node_modules of the project when it removes the workspace', () => {
    const root = aProject();
    start(root, 'orders');

    finish(root);

    expect(readFileSync(join(root, '.env'), 'utf8')).toBe('N8N_API_KEY=fake\n');
    expect(readFileSync(join(root, 'node_modules/demo/index.js'), 'utf8')).toBe('demo\n');
    expect(lstatSync(join(root, 'node_modules')).isDirectory()).toBe(true);
  });

  test('should push the starting branch when the project has a remote', () => {
    const root = aProject();
    const remote = withRemote(root);
    const { folder } = start(root, 'orders');
    save(folder, { 'work.md': 'work\n' });

    const result = finish(root);

    expect(result.push).toEqual({ state: 'pushed' });
    expect(git(remote, 'rev-parse', 'main')).toBe(git(root, 'rev-parse', 'main'));
  });

  test('should keep the work saved and remove the workspace when the push is refused', () => {
    const root = aProject();
    const remote = withRemote(root);
    const other = join(dirname(root), 'other');
    git(dirname(root), 'clone', '--quiet', remote, other);
    configure(other);
    save(other, { 'other.md': 'other\n' });
    git(other, 'push', '--quiet');
    const { folder } = start(root, 'orders');
    save(folder, { 'work.md': 'work\n' });

    const result = finish(root);

    expect(result.push.state).toBe('refused');
    expect(existsSync(join(root, 'work.md'))).toBe(true);
    expect(existsSync(folder)).toBe(false);
    expect(git(remote, 'log', '-1', '--format=%s', 'main').trim()).toBe('work');
    expect(git(remote, 'ls-tree', '--name-only', 'main')).not.toContain('work.md');
  });

  test('should refuse when the workspace has uncommitted work', () => {
    const root = aProject();
    const { folder } = start(root, 'orders');
    write(folder, { 'work.md': 'work\n' });

    const result = refusal(() => finish(root));

    expect(result).toEqual({ reason: 'unsaved-work', changes: ['work.md'] });
    expect(existsSync(join(folder, 'work.md'))).toBe(true);
  });

  test('should refuse when the starting branch moved', () => {
    const root = aProject();
    const { folder } = start(root, 'orders');
    save(folder, { 'work.md': 'work\n' });
    save(root, { 'other.md': 'other\n' });

    const result = refusal(() => checkFinish(root));

    expect(result).toEqual({ reason: 'base-moved', base: 'main' });
  });

  test('should accept when the workspace holds the moved starting branch', () => {
    const root = aProject();
    const { folder } = start(root, 'orders');
    save(folder, { 'work.md': 'work\n' });
    save(root, { 'other.md': 'other\n' });
    git(folder, 'merge', '--quiet', '--no-edit', 'main');

    const result = checkFinish(root);

    expect(result.folder).toBe(folder);
  });

  test('should refuse when the project folder is on another branch', () => {
    const root = aProject();
    start(root, 'orders');
    git(root, 'checkout', '--quiet', '-b', 'elsewhere');

    const result = refusal(() => finish(root));

    expect(result).toEqual({ reason: 'other-branch', base: 'main' });
  });

  test('should name only the files the merge would write when the project has unsaved changes', () => {
    const root = aProject({ 'other.md': 'other\n' });
    const { folder } = start(root, 'orders');
    save(folder, { 'README.md': 'work\n' });
    write(root, { 'README.md': 'mine\n', 'other.md': 'mine\n' });

    const result = refusal(() => checkFinish(root));

    expect(result).toEqual({ reason: 'unsaved-changes', changes: ['README.md'] });
    expect(readFileSync(join(root, 'README.md'), 'utf8')).toBe('mine\n');
  });
});

describe('cancel', () => {
  const WORKFLOWS = {
    'src/workflows/orders/orders.workflow.ts': 'saved\n',
    'src/workflows/other/other.workflow.ts': 'saved\n',
    'src/workflows/new/new.workflow.ts': 'never deployed\n',
    'src/workflows/new/new.workflow.smoke.ts': 'never deployed\n',
    'boilerlift.lock.json': lock({ orders: '1', other: '2' }),
  };

  test('should leave the project as it was when it removes the work', () => {
    const root = aProject();
    const before = git(root, 'rev-parse', 'main');
    const { folder } = start(root, 'orders');
    save(folder, { 'work.md': 'work\n' });
    write(folder, { 'draft.md': 'draft\n' });

    cancel(root);

    expect(existsSync(folder)).toBe(false);
    expect(git(root, 'rev-parse', 'main')).toBe(before);
    expect(inspect(root)).toEqual({ open: null, changes: [] });
    expect(existsSync(join(root, 'node_modules/demo/index.js'))).toBe(true);
  });

  test('should tell the workflows this work created from the ones it changed when it did both', () => {
    const root = aProject(WORKFLOWS);
    const { folder } = start(root, 'orders');
    write(folder, {
      'src/workflows/orders/orders.workflow.ts': 'changed\n',
      'src/workflows/added/added.workflow.ts': 'added\n',
      'boilerlift.lock.json': lock({ orders: '1', other: '2', added: '3' }),
    });

    const result = inspectCancel(root);

    expect(result.created).toEqual([{ name: 'added', id: '3' }]);
    expect(result.changed).toEqual(['orders']);
    expect(result.deployed).toBe(false);
  });

  test('should leave out a workflow when only the starting branch changed it', () => {
    const root = aProject(WORKFLOWS);
    start(root, 'orders');
    save(root, { 'src/workflows/other/other.workflow.ts': 'changed elsewhere\n' });

    const result = inspectCancel(root);

    expect(result.changed).toEqual([]);
  });

  test('should still know what the work touched when its files were put back', () => {
    const root = aProject(WORKFLOWS);
    const { folder } = start(root, 'orders');
    save(folder, {
      'src/workflows/orders/orders.workflow.ts': 'changed\n',
      'src/workflows/added/added.workflow.ts': 'added\n',
      'boilerlift.lock.json': lock({ orders: '1', other: '2', added: '3' }),
    });
    restoreFiles(root);

    const result = inspectCancel(root);

    expect(result).toMatchObject({ created: [{ name: 'added', id: '3' }], changed: expect.arrayContaining(['orders']) as string[], deployed: true });
    expect(result.changed).not.toContain('other');
  });

  test('should count every existing workflow as changed when a shared file changed', () => {
    const root = aProject({ ...WORKFLOWS, 'src/common/workflow.ts': 'saved\n' });
    const { folder } = start(root, 'orders');
    save(folder, { 'src/common/workflow.ts': 'changed\n' });

    const result = inspectCancel(root);

    expect(result.changed).toEqual(['orders', 'other']);
  });

  test('should put back the saved files without the workflows n8n does not know when the work is dropped', () => {
    const root = aProject(WORKFLOWS);
    const { folder } = start(root, 'orders');
    save(folder, { 'src/workflows/orders/orders.workflow.ts': 'changed\n' });
    write(folder, { 'src/workflows/added/added.workflow.ts': 'added\n' });

    restoreFiles(root);

    expect(readFileSync(join(folder, 'src/workflows/orders/orders.workflow.ts'), 'utf8')).toBe('saved\n');
    expect(existsSync(join(folder, 'src/workflows/added/added.workflow.ts'))).toBe(false);
    expect(existsSync(join(folder, 'src/workflows/new/new.workflow.ts'))).toBe(false);
    expect(existsSync(join(folder, 'src/workflows/new/new.workflow.smoke.ts'))).toBe(false);
    expect(existsSync(join(folder, '.env'))).toBe(true);
    expect(existsSync(join(root, 'src/workflows/new/new.workflow.ts'))).toBe(true);
  });
});
