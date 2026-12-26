// The comparison of the boilerlift-upgrade skill, run from the folder it reads or writes:
//   node .agents/scripts/upgrade.ts map [version] [--from <version>]
//   node .agents/scripts/upgrade.ts apply --sources <dir> [--from <version>] [--keep <path>]...
// `map` only reads the project: it fetches the boilerlift and boilerlift-template repositories into a temp folder, then
// compares, file by file, the template the project came from, the template of the target version, and the project.
// `apply` writes in a workspace (workspace.ts) what needs no decision, and leaves the rest to the agent. The result is one
// JSON object on stdout: `ok: true` (exit 0), or `ok: false` with a `reason` (exit 1).
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MARK, Refusal, git } from './workspace.ts';

const LIBRARY_URL = 'https://github.com/laurentvandelle/boilerlift.git';
const TEMPLATE_URL = 'https://github.com/laurentvandelle/boilerlift-template.git';

const PACKAGE = 'package.json';

/** Where package.json records the template version the project was upgraded to: `"boilerlift": { "template": "0.7.2" }`. */
const RECORD = 'boilerlift';

/** The example workflows belong to the user once the project exists. The Claude Code skill copies are written by sync-skills.ts. */
const NOT_COMPARED = [/^src\/workflows\/[^/]+\//, /^workflows\/.*\.workflow\.ts$/, /^code\/.*\.ts$/, /^\.claude\/skills\/boilerlift-/];

export type Sources = { dir: string; library: string; template: string; target: string };

/** A file of the template or of the project: its text, or the path it links to. */
type Content = { text: string; link: boolean };

/**
 * What the upgrade does with one file.
 * Without a decision: `add`, `update` and `remove` (the user never changed it), `merge` (both changed it, in different places).
 * For the agent and the user: `conflict` (both changed the same lines), `clash` (the user has their own file where the
 * template adds one), `orphan` (the template dropped a file the user changed), `deleted` (the user deleted a file the
 * template changed). For information: `customised` (only the user changed it, so it stays).
 */
export type Kind = 'add' | 'update' | 'remove' | 'merge' | 'conflict' | 'clash' | 'orphan' | 'deleted' | 'customised';

type Change = { path: string; kind: Kind; result?: Content };

/** A package.json key both sides changed: the project keeps its value until the agent settles it. */
export type KeyConflict = { key: string; base: unknown; template: unknown; project: unknown };

type Json = Record<string, unknown>;

export type Comparison = { files: Partial<Record<Kind, string[]>>; packageConflicts: KeyConflict[] };

export type UpgradeMap = Comparison & {
  sources: string;
  target: string;
  /** The version package.json asks for, and the one installed in node_modules. */
  library: { declared: string; installed: string | null };
  /** The template version package.json records, or the one closest to the project, and how many of its files the project still has unchanged. */
  template: { version: string; unchanged: number; total: number };
  upToDate: boolean;
  requires: { node: string | null; n8n: string | null };
  node: string;
  breaking: { version: string; text: string }[];
  /** The changelog between the two versions, in one file. */
  notes: string;
};

/** Clones both repositories into a new temp folder, on the tag of the target version (the latest one by default). */
export function fetchSources(version?: string, urls = { library: LIBRARY_URL, template: TEMPLATE_URL }): Sources {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'boilerlift-upgrade-')));
  const template = join(dir, 'template');
  const library = join(dir, 'library');
  try {
    git(dir, 'clone', '--quiet', '-c', 'core.autocrlf=false', urls.template, template);
    const versions = templateVersions(template);
    const target = version?.replace(/^v/, '') ?? versions.at(-1);
    if (target === undefined || !versions.includes(target)) {
      throw new Refusal('unknown-version', `There is no version "${target ?? ''}" of the project template.`, { versions });
    }
    git(template, 'checkout', '--quiet', `v${target}`);
    git(dir, 'clone', '--quiet', '-c', 'core.autocrlf=false', '-c', 'advice.detachedHead=false', '--depth', '1', '--branch', `v${target}`, urls.library, library);
    return { dir, library, template, target };
  } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
}

/** The sources a previous `map` fetched. */
export function openSources(dir: string): Sources {
  const template = join(dir, 'template');
  if (!existsSync(template)) {
    throw new Refusal('no-sources', `${dir} does not hold the sources of a map: run map again and pass its "sources".`);
  }
  return { dir, template, library: join(dir, 'library'), target: git(template, 'describe', '--tags', '--exact-match').trim().replace(/^v/, '') };
}

/** Everything the skill needs to prepare the interview. Changes nothing in the project. */
export function map(root: string, sources: Sources, from?: string): UpgradeMap {
  const { target, template, library } = sources;
  const declared = declaredVersion(root);
  if (compareVersions(declared, target) > 0) {
    throw new Refusal('older-target', `The project already asks for boilerlift ${declared}, newer than ${target}.`, { declared });
  }
  const origin = closestTemplate(root, sources, declared, from);
  const changes = compare(root, template, origin.version, target);
  const changelog = readIfExists(join(library, 'CHANGELOG.md')) ?? '';
  const since = compareVersions(declared, origin.version) < 0 ? declared : origin.version;
  const sections = releaseNotes(changelog, since, target);
  const notes = join(sources.dir, 'notes.md');
  writeFileSync(notes, sections.map(({ text }) => text).join('\n'));
  const comparison = summarise(changes.files, changes.packageConflicts);
  const pending = Object.keys(comparison.files).some((kind) => kind !== 'customised' && kind !== 'deleted');
  return {
    sources: sources.dir,
    target,
    library: { declared, installed: installedVersion(root) },
    template: origin,
    upToDate: declared === target && !pending && comparison.packageConflicts.length === 0,
    requires: requirements(library),
    node: process.versions.node,
    breaking: sections.flatMap(({ version, text }) => breakingEntries(text).map((entry) => ({ version, text: entry }))),
    notes,
    ...comparison,
  };
}

/**
 * Writes in the workspace every change that needs no decision. A `conflict` file gets git's conflict markers; a package.json
 * key in conflict keeps the project's value; `clash`, `orphan` and `deleted` files stay as they are. `keep` lists the paths
 * the user wants left alone. package.json records the new template version, so what the user kept is not asked again at the
 * next upgrade. The linked node_modules is unlinked, so `npm install` there never changes the project folder's.
 */
export function apply(root: string, sources: Sources, options: { from?: string; keep?: string[] } = {}): Comparison & { kept: string[] } {
  requireWorkspace(root);
  const keep = new Set(options.keep ?? []);
  const { version } = closestTemplate(root, sources, declaredVersion(root), options.from);
  const { files, packageConflicts } = compare(root, sources.template, version, sources.target);
  const unknown = [...keep].filter((path) => !files.some((change) => change.path === path));
  if (unknown.length > 0) {
    throw new Refusal('unknown-path', 'These paths are not in the map.', { paths: unknown });
  }
  if (keep.has(PACKAGE)) {
    throw new Refusal('unknown-path', 'package.json cannot be kept as it is: it holds the version of boilerlift.', { paths: [PACKAGE] });
  }
  for (const { path, kind, result } of files.filter((change) => !keep.has(change.path))) {
    if (kind === 'remove') {
      rmSync(join(root, path), { force: true });
    } else if (result !== undefined) {
      writeContent(join(root, path), result);
    }
  }
  recordTemplate(join(root, PACKAGE), sources.target);
  const modules = join(root, 'node_modules');
  if (lstatSync(modules, { throwIfNoEntry: false })?.isSymbolicLink()) {
    unlinkSync(modules);
  }
  return { ...summarise(files.filter(({ path }) => !keep.has(path)), packageConflicts), kept: [...keep] };
}

/** The three-way comparison of every file of the two templates with the project. */
function compare(root: string, template: string, from: string, to: string): { files: Change[]; packageConflicts: KeyConflict[] } {
  const base = templateFiles(template, from);
  const next = templateFiles(template, to);
  const files: Change[] = [];
  let packageConflicts: KeyConflict[] = [];
  for (const path of [...new Set([...base.keys(), ...next.keys()])].sort()) {
    const project = projectFile(root, path);
    if (path === PACKAGE) {
      const merged = mergePackage(base.get(path), next.get(path), project, to);
      packageConflicts = merged.conflicts;
      if (merged.text !== project?.text) {
        files.push({ path, kind: merged.conflicts.length > 0 ? 'conflict' : 'merge', result: { text: merged.text, link: false } });
      }
      continue;
    }
    const change = compareFile(path, base.get(path), next.get(path), project);
    if (change) {
      files.push(change);
    }
  }
  return { files, packageConflicts };
}

function compareFile(path: string, base: Content | undefined, next: Content | undefined, project: Content | undefined): Change | undefined {
  if (same(project, next)) {
    return undefined;
  }
  if (same(base, next)) {
    return project === undefined ? undefined : { path, kind: 'customised' };
  }
  if (same(project, base)) {
    return next === undefined ? { path, kind: 'remove' } : { path, kind: base === undefined ? 'add' : 'update', result: next };
  }
  if (next === undefined) {
    return { path, kind: 'orphan' };
  }
  if (project === undefined) {
    return { path, kind: 'deleted' };
  }
  if (base === undefined || base.link || next.link || project.link) {
    return { path, kind: 'clash' };
  }
  const { text, conflicts } = mergeText(base.text, next.text, project.text);
  return { path, kind: conflicts ? 'conflict' : 'merge', result: { text, link: false } };
}

/** The same content. A link checked out as a plain file (Windows) holds the path it links to, so the text is enough. */
function same(a: Content | undefined, b: Content | undefined): boolean {
  return a?.text === b?.text;
}

function mergeText(base: string, next: string, project: string): { text: string; conflicts: boolean } {
  const dir = mkdtempSync(join(tmpdir(), 'boilerlift-merge-'));
  try {
    for (const [name, text] of Object.entries({ base, next, project })) {
      writeFileSync(join(dir, name), text);
    }
    // In place: `git merge-file` exits with the number of conflicts, which reads as a failure.
    let conflicts = false;
    try {
      git(dir, 'merge-file', '--quiet', '--diff3', '-L', 'project', '-L', 'old template', '-L', 'new template', 'project', 'base', 'next');
    } catch {
      conflicts = true;
    }
    const text = readFileSync(join(dir, 'project'), 'utf8');
    if (conflicts && !text.includes('<<<<<<< project')) {
      throw new Refusal('git-failed', 'git merge-file failed.');
    }
    return { text, conflicts };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Merges package.json key by key, so the user's own scripts and dependencies stay, and asks for the target version of boilerlift. */
function mergePackage(base: Content | undefined, next: Content | undefined, project: Content | undefined, target: string): { text: string; conflicts: KeyConflict[] } {
  if (project === undefined) {
    throw new Refusal('no-project', 'There is no package.json here.');
  }
  const conflicts: KeyConflict[] = [];
  const merged = mergeKeys(parse(base), parse(next), parse(project), [], conflicts);
  for (const field of ['dependencies', 'devDependencies']) {
    const dependencies = merged[field] as Record<string, string> | undefined;
    if (dependencies?.['boilerlift'] !== undefined) {
      dependencies['boilerlift'] = `^${target}`;
    }
  }
  const unchanged = JSON.stringify(merged) === JSON.stringify(parse(project));
  return {
    text: unchanged ? project.text : `${JSON.stringify(merged, null, 2)}\n`,
    conflicts: conflicts.filter(({ key }) => !/^(dev)?[dD]ependencies > boilerlift$/.test(key)),
  };
}

function mergeKeys(base: Json, next: Json, project: Json, path: string[], conflicts: KeyConflict[]): Json {
  const merged: Json = {};
  for (const key of new Set([...Object.keys(project), ...Object.keys(next)])) {
    const [b, n, p] = [base[key], next[key], project[key]];
    let value = p;
    if (isObject(n) && isObject(p)) {
      value = mergeKeys(isObject(b) ? b : {}, n, p, [...path, key], conflicts);
    } else if (equal(p, b)) {
      value = n;
    } else if (!equal(n, b) && !equal(n, p)) {
      conflicts.push({ key: [...path, key].join(' > '), base: b ?? null, template: n ?? null, project: p ?? null });
    }
    if (value !== undefined) {
      merged[key] = value;
    }
  }
  return merged;
}

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function equal(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function parse(content: Content | undefined): Json {
  return content === undefined ? {} : (JSON.parse(content.text) as Json);
}

/** The template version the project has the most unchanged files of: package.json alone may have moved since. */
function closestTemplate(root: string, { template, target }: Sources, declared: string, from?: string): UpgradeMap['template'] {
  const versions = templateVersions(template).filter((version) => compareVersions(version, target) <= 0);
  const wanted = from?.replace(/^v/, '') ?? recordedTemplate(root, versions);
  if (wanted !== undefined && !versions.includes(wanted)) {
    throw new Refusal('unknown-version', `There is no version "${wanted}" of the project template up to ${target}.`, { versions });
  }
  const scores = (wanted === undefined ? versions : [wanted]).map((version) => {
    const files = [...templateFiles(template, version)].filter(([path]) => path !== PACKAGE).map(([path, content]) => ({ content, project: projectFile(root, path) }));
    return {
      version,
      unchanged: files.filter(({ content, project }) => same(content, project)).length,
      missing: files.filter(({ project }) => project === undefined).length,
      total: files.length,
    };
  });
  const most = Math.max(...scores.map(({ unchanged }) => unchanged));
  const best = scores.filter(({ unchanged }) => unchanged === most);
  // Between equals, a version whose files the project lacks is less likely: those files would read as deleted by the user.
  const fewest = Math.min(...best.map(({ missing }) => missing));
  const likely = best.filter(({ missing }) => missing === fewest);
  const closest = best.find(({ version }) => version === declared) ?? likely.filter(({ version }) => compareVersions(version, declared) <= 0).at(-1) ?? likely[0];
  if (closest === undefined) {
    throw new Refusal('unknown-version', 'The project template has no version to compare with.');
  }
  return { version: closest.version, unchanged: closest.unchanged, total: closest.total };
}

function recordedTemplate(root: string, versions: string[]): string | undefined {
  const record = (JSON.parse(readIfExists(join(root, PACKAGE)) ?? '{}') as Json)[RECORD];
  const version = isObject(record) ? record['template'] : undefined;
  return versions.find((known) => known === version);
}

function recordTemplate(file: string, version: string): void {
  const text = JSON.parse(readFileSync(file, 'utf8')) as Json;
  const record = text[RECORD];
  writeFileSync(file, `${JSON.stringify({ ...text, [RECORD]: { ...(isObject(record) ? record : {}), template: version } }, null, 2)}\n`);
}

const cache = new Map<string, Map<string, Content>>();

/** The compared files of the template at one version. */
function templateFiles(template: string, version: string): Map<string, Content> {
  const key = `${template} ${version}`;
  const known = cache.get(key);
  if (known) {
    return known;
  }
  const files = new Map<string, Content>();
  for (const line of git(template, 'ls-tree', '-r', '-z', `v${version}`).split('\0').filter((entry) => entry !== '')) {
    const [info = '', path = ''] = line.split('\t');
    if (!NOT_COMPARED.some((pattern) => pattern.test(path))) {
      files.set(path, { text: unix(git(template, 'show', `v${version}:${path}`)), link: info.startsWith('120000') });
    }
  }
  cache.set(key, files);
  return files;
}

function projectFile(root: string, path: string): Content | undefined {
  const file = join(root, path);
  const stat = lstatSync(file, { throwIfNoEntry: false });
  if (stat?.isSymbolicLink()) {
    return { text: readlinkSync(file), link: true };
  }
  return stat?.isFile() ? { text: unix(readFileSync(file, 'utf8')), link: false } : undefined;
}

function writeContent(file: string, { text, link }: Content): void {
  mkdirSync(dirname(file), { recursive: true });
  if (!link) {
    writeFileSync(file, text);
    return;
  }
  rmSync(file, { force: true });
  try {
    symlinkSync(text, file);
  } catch {
    // Windows without the right to create links: git writes the path as text there too.
    writeFileSync(file, text);
  }
}

function unix(text: string): string {
  return text.replaceAll('\r\n', '\n');
}

function summarise(changes: Change[], packageConflicts: KeyConflict[]): Comparison {
  const files: Partial<Record<Kind, string[]>> = {};
  for (const { path, kind } of changes) {
    (files[kind] ??= []).push(path);
  }
  return { files, packageConflicts };
}

function requireWorkspace(root: string): void {
  const branch = git(root, 'rev-parse', '--abbrev-ref', 'HEAD').trim();
  try {
    git(root, 'config', '--local', '--get', `branch.${branch}.${MARK}`);
  } catch {
    throw new Refusal('not-a-workspace', 'Run apply in the workspace that workspace.ts opened, not in the project folder.');
  }
}

function templateVersions(template: string): string[] {
  return git(template, 'tag', '--list', 'v*').split('\n').filter((tag) => /^v\d+\.\d+\.\d+$/.test(tag)).map((tag) => tag.slice(1)).sort(compareVersions);
}

export function compareVersions(a: string, b: string): number {
  const [left, right] = [a.split('.').map(Number), b.split('.').map(Number)];
  return left.map((part, index) => part - (right[index] ?? 0)).find((difference) => difference !== 0) ?? 0;
}

function declaredVersion(root: string): string {
  const text = readIfExists(join(root, PACKAGE));
  const { dependencies, devDependencies } = JSON.parse(text ?? '{}') as Record<string, Record<string, string> | undefined>;
  const range = devDependencies?.['boilerlift'] ?? dependencies?.['boilerlift'];
  const version = /\d+\.\d+\.\d+/.exec(range ?? '')?.[0] ?? (range === undefined ? undefined : installedVersion(root));
  if (version === undefined || version === null) {
    throw new Refusal('no-project', range === undefined ? 'The package.json of this folder does not list boilerlift.' : `Cannot tell the version of boilerlift from "${range}": run npm install first.`);
  }
  return version;
}

function installedVersion(root: string): string | null {
  const text = readIfExists(join(root, 'node_modules/boilerlift/package.json'));
  return text === undefined ? null : (JSON.parse(text) as { version: string }).version;
}

function requirements(library: string): UpgradeMap['requires'] {
  const { engines } = JSON.parse(readIfExists(join(library, PACKAGE)) ?? '{}') as { engines?: { node?: string } };
  const n8n = /MIN_N8N_VERSION = '([^']+)'/.exec(readIfExists(join(library, 'src/core/n8n/n8n-api.ts')) ?? '')?.[1];
  return { node: engines?.node ?? null, n8n: n8n ?? null };
}

/** The changelog sections after `from`, up to `to`, oldest first: the order the changes apply in. */
function releaseNotes(changelog: string, from: string, to: string): { version: string; text: string }[] {
  return unix(changelog)
    .split(/^(?=## \[)/m)
    .flatMap((text) => {
      const version = /^## \[(\d+\.\d+\.\d+)\]/.exec(text)?.[1];
      return version !== undefined && compareVersions(version, from) > 0 && compareVersions(version, to) <= 0 ? [{ version, text }] : [];
    })
    .sort((a, b) => compareVersions(a.version, b.version));
}

/** The list items marked **Breaking:**, each with its nested lines. */
function breakingEntries(section: string): string[] {
  return section.split(/^(?=- |#)/m).filter((entry) => entry.startsWith('- **Breaking:**')).map((entry) => entry.slice('- **Breaking:**'.length).trim());
}

function readIfExists(path: string): string | undefined {
  return existsSync(path) ? readFileSync(path, 'utf8') : undefined;
}

const USAGE = 'Usage: upgrade.ts map [version] [--from <version>] | apply --sources <dir> [--from <version>] [--keep <path>]...';

function run(cwd: string, [action, ...args]: string[]): object {
  const options: Record<string, string[]> = { from: [], sources: [], keep: [] };
  const words: string[] = [];
  while (args.length > 0) {
    const word = args.shift() ?? '';
    const values = word.startsWith('--') ? options[word.slice(2)] : words;
    const value = values === words ? word : args.shift();
    if (values === undefined || value === undefined) {
      throw new Refusal('usage', USAGE);
    }
    values.push(value);
  }
  const from = options['from']?.at(-1);
  const sources = options['sources']?.at(-1);
  const keep = options['keep'] ?? [];
  const root = git(cwd, 'rev-parse', '--show-toplevel').trimEnd();
  if (action === 'map' && words.length <= 1 && sources === undefined && keep.length === 0) {
    declaredVersion(root);
    const fetched = fetchSources(words[0]);
    try {
      return map(root, fetched, from);
    } catch (error) {
      rmSync(fetched.dir, { recursive: true, force: true });
      throw error;
    }
  }
  if (action === 'apply' && words.length === 0 && sources !== undefined) {
    return apply(root, openSources(sources), { keep, ...(from === undefined ? {} : { from }) });
  }
  throw new Refusal('usage', USAGE);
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
