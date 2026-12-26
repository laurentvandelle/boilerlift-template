import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { apply, compareVersions, fetchSources, map, openSources } from './upgrade.ts';
import type { Sources } from './upgrade.ts';
import { Refusal, git, start } from './workspace.ts';

type Files = Record<string, string | null>;

const CHANGELOG = `# Changelog

## [0.3.0] - 2026-03-01

### Changed

- **Breaking:** \`samples\` is now \`mocks\`.
  - Rename it.
- Something else.

## [0.2.0] - 2026-02-01

### Changed

- **Breaking:** \`.json\` files are ignored.

## [0.1.0] - 2026-01-01

- **Breaking:** too old to matter.
`;

function pkg(version: string, more: Record<string, unknown> = {}): string {
  return `${JSON.stringify({ private: true, scripts: { test: 'vitest run' }, devDependencies: { boilerlift: `^${version}`, vitest: '^4.0.0' }, ...more }, null, 2)}\n`;
}

const V1: Files = {
  '.gitignore': 'node_modules\n.env\n',
  'package.json': pkg('0.1.0'),
  'AGENTS.md': 'one\ntwo\nthree\nfour\nfive\n',
  'docs/same.md': 'same\n',
  'docs/old.md': 'old\n',
  'src/workflows/hello/hello.workflow.ts': 'hello 1\n',
};
const V2: Files = { 'package.json': pkg('0.2.0'), 'docs/guide.md': 'guide 2\n' };
const V3: Files = {
  'package.json': pkg('0.3.0', { scripts: { test: 'vitest run', sync: 'node sync.ts' } }),
  'AGENTS.md': 'ONE\ntwo\nthree\nfour\nfive\n',
  'docs/guide.md': 'guide 3\n',
  'docs/old.md': null,
  'src/workflows/hello/hello.workflow.ts': null,
  'src/workflows/lead/lead.workflow.ts': 'lead\n',
};

function write(folder: string, files: Files): void {
  for (const [path, text] of Object.entries(files)) {
    if (text === null) {
      rmSync(join(folder, path), { force: true });
    } else {
      mkdirSync(dirname(join(folder, path)), { recursive: true });
      writeFileSync(join(folder, path), text);
    }
  }
}

function commit(folder: string, files: Files, tag?: string): void {
  write(folder, files);
  git(folder, 'add', '-A');
  git(folder, 'commit', '--quiet', '-m', 'work');
  if (tag !== undefined) {
    git(folder, '-c', 'tag.gpgsign=false', 'tag', tag);
  }
}

function aRepository(name: string): string {
  const root = join(realpathSync(mkdtempSync(join(tmpdir(), 'upgrade-'))), name);
  mkdirSync(root);
  git(root, 'init', '--quiet', '-b', 'main');
  git(root, 'config', 'user.name', 'Test');
  git(root, 'config', 'user.email', 'test@example.com');
  git(root, 'config', 'commit.gpgsign', 'false');
  return root;
}

function urls(): { library: string; template: string } {
  const template = aRepository('template');
  commit(template, V1, 'v0.1.0');
  commit(template, V2, 'v0.2.0');
  commit(template, V3, 'v0.3.0');
  const library = aRepository('library');
  commit(library, {
    'CHANGELOG.md': CHANGELOG,
    'package.json': '{ "engines": { "node": ">=22.18" } }',
    'src/core/n8n/n8n-api.ts': "export const MIN_N8N_VERSION = '2.35.0';\n",
  }, 'v0.3.0');
  return { library: `file://${library}`, template: `file://${template}` };
}

const URLS = urls();

function sources(version?: string): Sources {
  return fetchSources(version, URLS);
}

/** A project made from the template 0.1.0, then changed. */
function aProject(changes: Files = {}): string {
  const root = aRepository('project');
  commit(root, { ...V1, ...changes });
  return root;
}

function refusal(action: () => unknown): string {
  try {
    action();
  } catch (error) {
    if (error instanceof Refusal) {
      return error.reason;
    }
    throw error;
  }
  return 'none';
}

describe('map', () => {
  test('should update, add and remove files without a decision when the project never changed them', () => {
    const result = map(aProject(), sources());

    expect(result.files).toEqual({ update: ['AGENTS.md'], add: ['docs/guide.md'], remove: ['docs/old.md'], merge: ['package.json'] });
    expect([result.target, result.library.declared, result.template, result.upToDate]).toEqual(['0.3.0', '0.1.0', { version: '0.1.0', unchanged: 4, total: 4 }, false]);
  });

  test('should sort the files the user changed by the decision they need', () => {
    const root = aProject({ 'AGENTS.md': 'mine\ntwo\nthree\nfour\nfive\n', 'docs/guide.md': 'my guide\n', 'docs/old.md': 'my old\n', 'docs/same.md': 'my same\n' });

    const result = map(root, sources(), '0.1.0');

    expect(result.files).toEqual({ conflict: ['AGENTS.md'], clash: ['docs/guide.md'], orphan: ['docs/old.md'], customised: ['docs/same.md'], merge: ['package.json'] });
  });

  test('should leave a file the user deleted deleted', () => {
    const result = map(aProject({ 'AGENTS.md': null, 'docs/same.md': null }), sources());

    expect(result.files).toEqual({ deleted: ['AGENTS.md'], add: ['docs/guide.md'], remove: ['docs/old.md'], merge: ['package.json'] });
  });

  test('should ignore the line endings of Windows', () => {
    const result = map(aProject({ 'AGENTS.md': 'one\r\ntwo\r\nthree\r\nfour\r\nfive\r\n' }), sources());

    expect(result.files.update).toEqual(['AGENTS.md']);
  });

  test('should give the breaking changes between the two versions, oldest first, with their nested lines', () => {
    const result = map(aProject(), sources());

    expect(result.breaking).toEqual([
      { version: '0.2.0', text: '`.json` files are ignored.' },
      { version: '0.3.0', text: '`samples` is now `mocks`.\n  - Rename it.' },
    ]);
    expect(readFileSync(result.notes, 'utf8')).toContain('Something else.');
    expect(result.requires).toEqual({ node: '>=22.18', n8n: '2.35.0' });
  });

  test('should compare with the template the files come from when only the package was upgraded', () => {
    const result = map(aProject({ 'package.json': pkg('0.3.0') }), sources());

    expect([result.library.declared, result.template.version, result.upToDate]).toEqual(['0.3.0', '0.1.0', false]);
    expect(result.breaking.map(({ version }) => version)).toEqual(['0.2.0', '0.3.0']);
  });

  test('should say the project is up to date when only the user changed files', () => {
    const root = aProject({ ...V2, ...V3, 'docs/same.md': 'my same\n' });

    const result = map(root, sources());

    expect([result.upToDate, result.files]).toEqual([true, { customised: ['docs/same.md'] }]);
  });

  test('should give each package.json key both sides changed, and keep the ones only the user changed', () => {
    const mine = { scripts: { test: 'vitest run', sync: 'mine' }, devDependencies: { boilerlift: '^0.1.0', vitest: '^5.0.0' } };

    const result = map(aProject({ 'package.json': pkg('0.1.0', mine) }), sources());

    expect(result.packageConflicts).toEqual([{ key: 'scripts > sync', base: null, template: 'node sync.ts', project: 'mine' }]);
  });

  test('should refuse an unknown version, an older one, and a folder without boilerlift', () => {
    expect(refusal(() => sources('9.9.9'))).toBe('unknown-version');
    expect(refusal(() => map(aProject({ 'package.json': pkg('0.4.0') }), sources()))).toBe('older-target');
    expect(refusal(() => map(aProject({ 'package.json': '{}' }), sources()))).toBe('no-project');
  });
});

describe('apply', () => {
  test('should write what needs no decision, and keep the example and the user\'s own keys', () => {
    const root = aProject({ 'AGENTS.md': 'one\ntwo\nthree\nfour\nMINE\n', 'package.json': pkg('0.1.0', { name: 'my-project' }) });
    const { folder } = start(root, 'upgrade');

    const result = apply(folder, sources());

    expect(readFileSync(join(folder, 'AGENTS.md'), 'utf8')).toBe('ONE\ntwo\nthree\nfour\nMINE\n');
    expect(JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'))).toEqual({
      private: true,
      name: 'my-project',
      scripts: { test: 'vitest run', sync: 'node sync.ts' },
      devDependencies: { boilerlift: '^0.3.0', vitest: '^4.0.0' },
      boilerlift: { template: '0.3.0' },
    });
    expect(['docs/guide.md', 'docs/old.md', 'src/workflows/hello/hello.workflow.ts', 'src/workflows/lead/lead.workflow.ts'].map((path) => existsSync(join(folder, path)))).toEqual([true, false, true, false]);
    expect(result.files.merge).toEqual(['AGENTS.md', 'package.json']);
  });

  test('should write conflict markers in a conflict, and leave clashes, orphans and kept files as they are', () => {
    const mine = { 'AGENTS.md': 'mine\ntwo\nthree\nfour\nfive\n', 'docs/guide.md': 'my guide\n', 'docs/old.md': 'my old\n' };
    const { folder } = start(aProject(mine), 'upgrade');
    const kept = start(aProject(mine), 'upgrade').folder;

    apply(folder, sources(), { from: '0.1.0' });
    apply(kept, sources(), { from: '0.1.0', keep: ['AGENTS.md'] });

    expect(readFileSync(join(folder, 'AGENTS.md'), 'utf8')).toBe('<<<<<<< project\nmine\n||||||| old template\none\n=======\nONE\n>>>>>>> new template\ntwo\nthree\nfour\nfive\n');
    expect([readFileSync(join(folder, 'docs/guide.md'), 'utf8'), readFileSync(join(folder, 'docs/old.md'), 'utf8')]).toEqual(['my guide\n', 'my old\n']);
    expect(readFileSync(join(kept, 'AGENTS.md'), 'utf8')).toBe(mine['AGENTS.md']);
  });

  test('should not ask again about what the user kept, once the upgrade is recorded', () => {
    const mine = { 'AGENTS.md': 'mine\ntwo\nthree\nfour\nfive\n', 'docs/guide.md': 'my guide\n', 'docs/old.md': 'my old\n' };
    const { folder } = start(aProject(mine), 'upgrade');

    apply(folder, sources(), { from: '0.1.0', keep: ['AGENTS.md', 'docs/guide.md'] });

    const result = map(folder, sources());
    expect([result.upToDate, result.template.version, result.breaking, result.files]).toEqual([true, '0.3.0', [], { customised: ['AGENTS.md', 'docs/guide.md'] }]);
  });

  test('should unlink node_modules, so an install in the workspace leaves the project folder alone', () => {
    const root = aProject();
    write(root, { 'node_modules/demo/index.js': 'demo\n' });
    const { folder } = start(root, 'upgrade');

    apply(folder, sources());

    expect(lstatSync(join(folder, 'node_modules'), { throwIfNoEntry: false })).toBeUndefined();
    expect(existsSync(join(root, 'node_modules/demo/index.js'))).toBe(true);
  });

  test('should refuse the project folder, an unknown path to keep, and sources that are gone', () => {
    const root = aProject();
    const { folder } = start(root, 'upgrade');

    expect(refusal(() => apply(root, sources()))).toBe('not-a-workspace');
    expect(refusal(() => apply(folder, sources(), { keep: ['nope.md'] }))).toBe('unknown-path');
    expect(refusal(() => openSources(join(root, 'nope')))).toBe('no-sources');
  });

  test('should give the same sources back when they are opened again', () => {
    const fetched = sources('v0.3.0');

    expect(openSources(fetched.dir)).toEqual(fetched);
  });
});

test('should compare versions by number, not by letter', () => {
  expect(['0.10.0', '0.9.1', '0.9.0'].sort(compareVersions)).toEqual(['0.9.0', '0.9.1', '0.10.0']);
});
