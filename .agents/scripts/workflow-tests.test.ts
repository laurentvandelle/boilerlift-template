import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { changedOptions, untestedWorkflows } from './workflow-tests.ts';
import { git, start } from './workspace.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function project(files: Record<string, string>): string {
  const root = join(realpathSync(mkdtempSync(join(tmpdir(), 'workflow-tests-'))), 'project');
  for (const [path, text] of Object.entries({ 'README.md': 'hello\n', ...files })) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

/** A project whose only workflow is `orders`, with `text` as its workflow test file. */
function ordersTestedBy(text: string): string {
  return project({ 'src/workflows/orders/orders.workflow.ts': '', 'src/workflows/orders/orders.workflow.test.ts': text });
}

function gitProject(): string {
  const root = project({});
  git(root, 'init', '--quiet', '-b', 'main');
  git(root, 'add', '-A');
  git(root, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'work');
  return root;
}

describe('the workflows of this project', () => {
  test('should each have a workflow test file with a test in it: see src/workflows/AGENTS.md', () => {
    const result = untestedWorkflows(ROOT);

    expect(result).toEqual([]);
  });
});

describe('untestedWorkflows', () => {
  test('should name the file when a workflow has no workflow test file', () => {
    const root = project({ 'src/workflows/orders/orders.workflow.ts': '', 'src/workflows/crm/leads/leads.workflow.ts': '' });

    const result = untestedWorkflows(root);

    expect(result).toEqual(['src/workflows/crm/leads/leads.workflow.test.ts is missing', 'src/workflows/orders/orders.workflow.test.ts is missing']);
  });

  test.each(['', '// test("a", () => {});', '/* it("a") */', 'test.todo("a");', 'test.skip("a", () => {});', 'latest("a"); run.test("a");'])(
    'should name the file when it only holds %j',
    (text) => {
      const root = ordersTestedBy(text);

      const result = untestedWorkflows(root);

      expect(result).toEqual(['src/workflows/orders/orders.workflow.test.ts holds no test']);
    },
  );

  test.each(['test("a", () => {});', '  it("a", () => {});', 'test.each([1])("a %i", () => {});', 'test.concurrent("a", () => {});'])(
    'should accept the file when it holds %j',
    (text) => {
      const root = ordersTestedBy(text);

      const result = untestedWorkflows(root);

      expect(result).toEqual([]);
    },
  );

  test('should report nothing when the project has no workflow', () => {
    const root = project({});

    const result = untestedWorkflows(root);

    expect(result).toEqual([]);
  });
});

describe('changedOptions', () => {
  test('should pick the uncommitted changes when the folder is not a workspace', () => {
    const root = gitProject();

    const result = changedOptions(root);

    expect(result).toEqual(['--changed']);
  });

  test('should add the commits since the base branch when the folder is a workspace', () => {
    const { folder } = start(gitProject(), 'orders');

    const result = changedOptions(folder);

    expect(result).toEqual(['--changed', 'refs/heads/main']);
  });
});
