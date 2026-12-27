// The workflow test files (`<name>.workflow.test.ts`), which every workflow must have.
// - untestedWorkflows() names the workflows without one: `npm run verify` fails on them (workflow-tests.test.ts).
// - Run as a script, by `npm run verify:all`, this file runs on n8n the workflow tests the git changes affect.
// Node.js runs this file as it is: it strips the types.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MARK, currentBranch, read } from './workspace.ts';

const WORKFLOWS = 'src/workflows';

const WORKFLOW_FILE = '.workflow.ts';

/** A call to `test` or `it`, `test.each` and the like included, but not `test.skip` or `test.todo`, which run nothing. */
const TEST_CALL = /(?<![\w.])(?:test|it)(?:\.(?!skip\b|todo\b)\w+)*\s*[(`]/;

const COMMENT = /\/\*[\s\S]*?\*\/|\/\/.*/g;

/** One line per workflow whose workflow test file is missing or holds no test, by path from the project root. */
export function untestedWorkflows(root: string): string[] {
  return workflowFiles(root).flatMap((workflow) => {
    const path = workflow.replace(/\.ts$/, '.test.ts');
    if (!existsSync(join(root, path))) {
      return [`${path} is missing`];
    }
    return TEST_CALL.test(readFileSync(join(root, path), 'utf8').replace(COMMENT, '')) ? [] : [`${path} holds no test`];
  });
}

/** Every workflow file, by path from the project root. */
export function workflowFiles(root: string): string[] {
  const folder = join(root, WORKFLOWS);
  if (!existsSync(folder)) {
    return [];
  }
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(WORKFLOW_FILE))
    .map((entry) => relative(root, join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
    .sort();
}

/**
 * The Vitest options that pick the tests affected by the uncommitted changes and, in the workspace of a skill, by the
 * commits made since the branch it started from.
 */
export function changedOptions(folder: string): string[] {
  const branch = currentBranch(folder);
  const base = branch === undefined ? undefined : read(folder, 'config', '--local', '--get', `branch.${branch}.${MARK}`)?.trimEnd();
  return ['--changed', ...(base === undefined ? [] : [`refs/heads/${base}`])];
}

// realpath: Node.js resolves symlinks in import.meta.url, not in argv.
if (process.argv[1] !== undefined && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const vitest = join(dirname(createRequire(import.meta.url).resolve('vitest/package.json')), 'vitest.mjs');
  const { status } = spawnSync(process.execPath, [vitest, 'run', '--config', 'vitest.workflows.config.ts', ...changedOptions(process.cwd())], { stdio: 'inherit' });
  process.exitCode = status ?? 1;
}
