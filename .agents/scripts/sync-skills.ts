// `npm run skills:sync`: writes the copy of each skill of .agents/skills that a coding agent needs in its own folder.
// .agents/skills is the only place a person edits a skill. Node.js runs this file as it is: it strips the types.
// `npm run verify` fails while a copy is stale (sync-skills.test.ts).
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The source of the skills, from the project root. */
export const SOURCE = '.agents/skills';

/** The prefix of the skills of this project: a folder of a target with it is managed here. */
const PREFIX = 'boilerlift-';

/** One agent folder that needs a copy, and how a skill file differs there. */
type Target = { dir: string; adapt: (file: string, text: string) => string };

/**
 * The agents that do not read .agents/skills. Codex, opencode, Gemini CLI and GitHub Copilot read it as it is, so they
 * get no copy: a second copy would list each skill twice. Claude Code reads .claude/skills only; its format is the
 * Agent Skills format of the source, so its copy is the same text. Cursor is left out until its format is confirmed.
 */
export const TARGETS: readonly Target[] = [{ dir: '.claude/skills', adapt: (_file, text) => text }];

/** The skill folder names of the source, each a valid Agent Skills `name`. */
export function skillNames(root: string): string[] {
  return readdirSync(join(root, SOURCE), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

/** The frontmatter problems of one source skill: only `name` (its folder name) and `description`. */
export function frontmatterProblems(name: string, text: string): string[] {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!match?.[1]) {
    return [`${name}: SKILL.md starts with no frontmatter`];
  }
  const keys = match[1].split('\n').filter((line) => /^\S/.test(line)).map((line) => line.slice(0, line.indexOf(':')));
  const problems: string[] = [];
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name) || name.length > 64) {
    problems.push(`${name}: a skill name is 1 to 64 lowercase letters, digits or single dashes`);
  }
  if (keys.join(',') !== 'name,description') {
    problems.push(`${name}: the frontmatter holds name then description, and nothing else (found ${keys.join(', ')})`);
  }
  if (!match[1].split('\n').includes(`name: ${name}`)) {
    problems.push(`${name}: the frontmatter name is not the folder name`);
  }
  return problems;
}

/** Every file the targets should hold, by path from the project root, with its text. */
export function expectedFiles(root: string): Map<string, string> {
  const files = new Map<string, string>();
  for (const name of skillNames(root)) {
    for (const file of listFiles(join(root, SOURCE, name))) {
      const path = relative(join(root, SOURCE), file);
      const text = readFileSync(file, 'utf8');
      for (const target of TARGETS) {
        files.set(join(target.dir, path), target.adapt(path, text));
      }
    }
  }
  return files;
}

/** The paths of the targets that differ from what sync would write: missing, changed or left over. */
export function staleFiles(root: string): string[] {
  const expected = expectedFiles(root);
  const actual = managedFiles(root);
  const stale = [...expected].filter(([path, text]) => !actual.has(path) || readFileSync(join(root, path), 'utf8') !== text).map(([path]) => path);
  return [...stale, ...[...actual].filter((path) => !expected.has(path))].sort();
}

/** Rewrites the managed folders of every target from the source. */
export function sync(root: string): void {
  for (const target of TARGETS) {
    for (const name of managedFolders(root, target.dir)) {
      rmSync(join(root, target.dir, name), { recursive: true, force: true });
    }
  }
  for (const [path, text] of expectedFiles(root)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
}

/** The files under the managed folders of every target, by path from the project root. */
function managedFiles(root: string): Set<string> {
  return new Set(
    TARGETS.flatMap((target) => managedFolders(root, target.dir).flatMap((name) => listFiles(join(root, target.dir, name)))).map((file) => relative(root, file)),
  );
}

/** The folders of a target that sync owns: the skills of the source and any other boilerlift- folder. A user's own skill stays. */
function managedFolders(root: string, dir: string): string[] {
  const names = new Set(skillNames(root));
  try {
    return readdirSync(join(root, dir), { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && (names.has(entry.name) || entry.name.startsWith(PREFIX)))
      .map((entry) => entry.name);
  } catch {
    return [];
  }
}

function listFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const problems = skillNames(root).flatMap((name) => frontmatterProblems(name, readFileSync(join(root, SOURCE, name, 'SKILL.md'), 'utf8')));
  if (problems.length > 0) {
    process.stderr.write(`${problems.join('\n')}\n`);
    process.exit(1);
  }
  sync(root);
  process.stdout.write(`Synced ${skillNames(root).length} skills into ${TARGETS.map((target) => target.dir).join(', ')}.\n`);
}
