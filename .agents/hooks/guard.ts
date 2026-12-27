// The guard of the coding agents' pre-tool hooks: the rules, shared by every agent. Node.js runs these files as they are:
// it strips the types. Each agent has an adapter next to this file (claude.ts, codex.ts, copilot.ts, gemini.ts), which
// its hook config runs: it turns the agent's stdin JSON into a ToolCall and the verdict into the agent's stdout JSON.
// - deny: a file read, a search or a shell command that would show a .env file (.env.example is fine);
// - ask: a Guarded command (AGENTS.md), so the agent asks the user before it runs;
// - nothing: the agent's usual permissions decide.
import { readFileSync, realpathSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';

/** One tool call, whatever the agent: a shell command, a file read, or a search in files. */
export type ToolCall =
  | { kind: 'shell'; command: string }
  | { kind: 'read'; paths: string[] }
  | { kind: 'search'; paths: string[] };

/** What the guard says about a tool call: ask the user first, or refuse it. */
export type Verdict = { decision: 'ask' | 'deny'; reason: string };

/** The two ends of one agent's hook format: its stdin JSON to a tool call, and a verdict to its stdout JSON. */
export type Adapter = {
  /** The tool call the agent's hook input describes, or `undefined` for a tool the guard does not check. */
  toCall(input: unknown): ToolCall | undefined;
  /** The JSON the agent reads on stdout, or `undefined` to print nothing (the agent's own permissions decide). */
  toOutput(verdict: Verdict): unknown;
};

/** Commands that print a file they are given, or a part of it. */
const PRINTERS = new Set([
  'awk', 'bat', 'batcat', 'base64', 'cat', 'column', 'cut', 'diff', 'egrep', 'fgrep', 'gawk', 'grep', 'head', 'hexdump',
  'jq', 'less', 'more', 'nl', 'od', 'rg', 'sed', 'sort', 'strings', 'tac', 'tail', 'uniq', 'view', 'xxd',
]);

/** Words that run the command after them: `sudo cat .env` is `cat .env`. */
const WRAPPERS = new Set(['command', 'exec', 'nohup', 'sudo', 'time', 'xargs']);

/** The npm scripts of package.json that run lift, so `npm run deploy` is checked as `lift deploy`. */
const LIFT_SCRIPTS: Readonly<Record<string, string[]>> = {
  ping: ['ping'],
  check: ['deploy', '--dry-run'],
  deploy: ['deploy'],
  status: ['status'],
  'n8n:publish': ['publish'],
  creds: ['creds', 'sync'],
  clean: ['clean'],
};

/** The npm scripts of package.json that run Vitest, so `npm test -- <args>` is checked as `vitest run <args>`. */
const VITEST_SCRIPTS: Readonly<Record<string, string[]>> = {
  test: ['run'],
};

/**
 * The npm script of package.json that runs the workflow tests with their own config. Free: a workflow test goes through
 * runWorkflowTest (src/common/workflow-test.ts), which refuses a node that may reach outside n8n without a mock.
 */
const WORKFLOW_TESTS_SCRIPT = 'test:workflows';

/** The Vitest config that leaves the workflow tests out. Vitest reads it by default, from the project root. */
const OFFLINE_VITEST_CONFIG = 'vitest.config.ts';

/** The verdict on one tool call, or `undefined` to leave it to the agent's usual permissions. */
export function guard(call: ToolCall): Verdict | undefined {
  switch (call.kind) {
  case 'shell':
    return guardCommand(call.command);
  case 'read': {
    const path = call.paths.find(isEnvFile);
    return path === undefined ? undefined : deny(`${path} holds secrets: never read a .env file. Read .env.example for the variable names.`);
  }
  case 'search':
    return call.paths.some(isEnvFile) ? deny('A .env file holds secrets: never search it. Read .env.example for the variable names.') : undefined;
  }
}

/** The output of one hook run: the adapter's reading of the input, the verdict, then the adapter's output. */
export function runAdapter(adapter: Adapter, input: unknown): unknown {
  const call = adapter.toCall(input);
  const verdict = call && guard(call);
  return verdict && adapter.toOutput(verdict);
}

function guardCommand(command: string): Verdict | undefined {
  const verdicts = segments(command).map(checkSegment);
  const denied = verdicts.find((verdict) => verdict?.decision === 'deny');
  if (denied) {
    return denied;
  }
  const asked = verdicts.filter((verdict) => verdict?.decision === 'ask').map((verdict) => verdict?.reason);
  return asked.length === 0 ? undefined : { decision: 'ask', reason: asked.join(' ') };
}

type SegmentCheck = Verdict | undefined;

function checkSegment(words: string[]): SegmentCheck {
  const redirected = words.findIndex((word, index) => word === '<' && isEnvFile(words[index + 1] ?? ''));
  if (redirected !== -1 || words.some((word) => /^<\S/.test(word) && isEnvFile(word.slice(1)))) {
    return { decision: 'deny', reason: 'A .env file holds secrets: never print it. Read .env.example for the variable names.' };
  }
  const [name, ...rest] = unwrap(words);
  if (name === undefined) {
    return undefined;
  }
  if ((name === 'bash' || name === 'sh' || name === 'zsh') && rest[0] === '-c' && rest[1] !== undefined) {
    return guardCommand(rest[1]);
  }
  if (PRINTERS.has(name) && rest.some(isEnvFile)) {
    return { decision: 'deny', reason: 'A .env file holds secrets: never print it. Read .env.example for the variable names.' };
  }
  const lift = toolArgs(['lift', 'boilerlift'], LIFT_SCRIPTS, name, rest);
  if (lift) {
    return checkLift(lift);
  }
  const script = npmScript(name, rest);
  if (script?.name === WORKFLOW_TESTS_SCRIPT) {
    return checkWorkflowTests(script.args);
  }
  const vitest = toolArgs(['vitest'], VITEST_SCRIPTS, name, rest);
  return vitest && checkVitest(vitest);
}

/** The words of the command once the variables set before it (`A=1 cmd`), the wrappers and the path are dropped. */
function unwrap(words: string[]): string[] {
  let rest = words;
  let wrapped = false;
  while (rest.length > 0) {
    const [first = '', ...after] = rest;
    if (WRAPPERS.has(first) || first === 'env') {
      wrapped = true;
    } else if (!/^[A-Za-z_][A-Za-z0-9_]*=/.test(first) && !(wrapped && first.startsWith('-'))) {
      break;
    }
    rest = after;
  }
  const [name, ...args] = rest;
  return name === undefined ? [] : [basename(name), ...args];
}

/**
 * The arguments given to a tool, called by one of its `bins` (`lift`, `npx lift`, `npm exec lift`) or by one of the npm
 * `scripts` that run it (`npm run deploy`), or `undefined` when the command runs something else.
 */
function toolArgs(bins: string[], scripts: Readonly<Record<string, string[]>>, name: string, args: string[]): string[] | undefined {
  if (bins.includes(name)) {
    return args;
  }
  if (name === 'npx' || name === 'pnpx' || name === 'bunx' || ((name === 'npm' || name === 'pnpm') && (args[0] === 'exec' || args[0] === 'x'))) {
    const after = name === 'npm' || name === 'pnpm' ? args.slice(1) : args;
    const index = after.findIndex((word) => !word.startsWith('-'));
    const bin = after[index];
    if (bin !== undefined && bins.includes(bin)) {
      return after.slice(index + 1).filter((word) => word !== '--');
    }
    return undefined;
  }
  const script = npmScript(name, args);
  const mapped = script && scripts[script.name];
  return mapped ? [...mapped, ...script.args] : undefined;
}

/** `npm run <name> -- <args>` (or `npm run-script`, `pnpm run`, `yarn`, `npm test`), or `undefined`. */
function npmScript(name: string, args: string[]): { name: string; args: string[] } | undefined {
  if ((name === 'npm' || name === 'pnpm') && ['test', 't', 'tst'].includes(args[0] ?? '')) {
    return { name: 'test', args: args.slice(1).filter((word) => word !== '--') };
  }
  const runs = (name === 'npm' || name === 'pnpm' || name === 'yarn' || name === 'bun') && (args[0] === 'run' || args[0] === 'run-script');
  const words = runs ? args.slice(1) : name === 'yarn' ? args : undefined;
  if (!words) {
    return undefined;
  }
  const index = words.findIndex((word) => !word.startsWith('-'));
  const script = words[index];
  if (script === undefined) {
    return undefined;
  }
  return { name: script, args: words.slice(index + 1).filter((word) => word !== '--') };
}

function checkLift(args: string[]): SegmentCheck {
  if (args.includes('-h') || args.includes('--help')) {
    return undefined;
  }
  const { command, operands, targets, all } = readLiftArgs(args);
  switch (command) {
  case 'api':
    return checkApi(operands[0], targets, all);
  case 'publish':
    return { decision: 'ask', reason: 'lift publish is a Guarded command: it makes drafts the published version. Run it only after the user says yes in the chat.' };
  case 'smoke':
    return { decision: 'ask', reason: 'lift smoke is a Guarded command: it creates, publishes and runs a smoke temp workflow on n8n, whose nodes run for real. Run it only after the user says yes in the chat.' };
  case 'clean':
    return args.includes('--dry-run')
      ? undefined
      : { decision: 'ask', reason: 'lift clean without --dry-run is a Guarded command: it archives or deletes workflows on n8n. Run it only after the user says yes in the chat.' };
  case 'reset':
    return args.includes('--dry-run')
      ? undefined
      : { decision: 'ask', reason: 'lift reset without --dry-run is a Guarded command: it archives or deletes every workflow deployed on the target. Run it only after the user says yes in the chat.' };
  case 'deploy': {
    const reasons: string[] = [];
    if (all || targets.length === 0 || targets.some((target) => target !== 'prod')) {
      reasons.push('lift deploy without -t prod is a Guarded command: it may write to another n8n instance. Pass -t prod, or run it only after the user says yes in the chat.');
    }
    if (args.includes('--skip-node-check') && !args.includes('--dry-run')) {
      reasons.push('lift deploy --skip-node-check is a Guarded command: it delivers workflows without checking that n8n has their nodes. Run it only after the user says yes in the chat.');
    }
    return reasons.length === 0 ? undefined : { decision: 'ask', reason: reasons.join(' ') };
  }
  default:
    return undefined;
  }
}

/**
 * A Vitest run outside `npm run test:workflows`: free with the default config, which leaves the workflow tests out, and
 * Guarded when it may run them: it names a workflow test file, another config, no config, or another root.
 */
function checkVitest(args: string[]): SegmentCheck {
  if (args.includes('-h') || args.includes('--help')) {
    return undefined;
  }
  const mayRunWorkflows = args.some((word) => word.includes('.workflow.test')) || configsOf(args).some((config) => config !== OFFLINE_VITEST_CONFIG);
  return mayRunWorkflows
    ? { decision: 'ask', reason: 'Running workflow tests without their npm script is a Guarded command: they run on n8n. Use npm run test:workflows, or run it only after the user says yes in the chat.' }
    : undefined;
}

/** `npm run test:workflows` with `args`: Guarded only when they change the config or the root of the script. */
function checkWorkflowTests(args: string[]): SegmentCheck {
  return configsOf(args).length > 0
    ? { decision: 'ask', reason: 'npm run test:workflows with another config or root is a Guarded command: it may run other tests on n8n. Run it only after the user says yes in the chat.' }
    : undefined;
}

/**
 * The file name of each config the arguments of a Vitest run pick, and `undefined` for no config (`--no-config`) or
 * another root (`--root`), where Vitest looks for the config.
 */
function configsOf(args: string[]): (string | undefined)[] {
  return args.flatMap((word, index) => {
    if (word === '-c' || word === '--config') {
      return [basename(args[index + 1] ?? '')];
    }
    if (word.startsWith('-c=') || word.startsWith('--config=')) {
      return [basename(word.slice(word.indexOf('=') + 1))];
    }
    return word === '--no-config' || word === '-r' || /^(-r=|--root(=|$))/.test(word) ? [undefined] : [];
  });
}

/** The command name, the words after it that are not options, and the target options, before or after it. */
function readLiftArgs(args: string[]): { command: string | undefined; operands: string[]; targets: string[]; all: boolean } {
  let command: string | undefined;
  const operands: string[] = [];
  const targets: string[] = [];
  let all = false;
  for (let index = 0; index < args.length; index++) {
    const word = args[index] ?? '';
    if (word === '-t' || word === '--target') {
      targets.push(args[index + 1] ?? '');
      index++;
    } else if (word.startsWith('--target=')) {
      targets.push(word.slice('--target='.length));
    } else if (/^-t\S/.test(word)) {
      targets.push(word.slice(2).replace(/^=/, ''));
    } else if (word === '--all') {
      all = true;
    } else if (!word.startsWith('-')) {
      if (command === undefined) {
        command = word;
      } else {
        operands.push(word);
      }
    }
  }
  return { command, operands, targets, all };
}

/**
 * A call to the n8n public API (`lift api`): Guarded for any method other than GET, on any target. A GET is free with
 * no target (lift then runs on the only one) or with only prod, and Guarded with another target or `--all`.
 */
function checkApi(method: string | undefined, targets: string[], all: boolean): SegmentCheck {
  if (method?.toUpperCase() !== 'GET') {
    return { decision: 'ask', reason: `lift api ${method ?? ''} is a Guarded command: only GET leaves n8n unchanged. Run it only after the user says yes in the chat.` };
  }
  return !all && targets.every((target) => target === 'prod')
    ? undefined
    : { decision: 'ask', reason: 'lift api without -t prod is a Guarded command: it may call another n8n instance. Pass -t prod, or run it only after the user says yes in the chat.' };
}

/** `.env`, `.env.local`, `config/.env.prod`, `.env*`… but not `.env.example`. */
function isEnvFile(path: string): boolean {
  const name = basename(path.replace(/^["']|["']$/g, ''));
  return /^\.env([.*?[]|$)/.test(name) && name !== '.env.example';
}

/**
 * The simple commands of a command line, each split into words: split on `&&`, `||`, `;`, `|`, `&`, new lines,
 * parentheses and backticks, outside quotes. Quotes are removed from the words, as the shell does.
 */
function segments(command: string): string[][] {
  const result: string[][] = [];
  let words: string[] = [];
  let word = '';
  let inWord = false;
  let quote: '"' | "'" | undefined;
  const endWord = (): void => {
    if (inWord) {
      words.push(word);
    }
    word = '';
    inWord = false;
  };
  const endSegment = (): void => {
    endWord();
    if (words.length > 0) {
      result.push(words);
    }
    words = [];
  };
  for (let index = 0; index < command.length; index++) {
    const char = command[index] ?? '';
    if (quote) {
      if (char === quote) {
        quote = undefined;
      } else if (char === '\\' && quote === '"' && index + 1 < command.length) {
        word += command[++index] ?? '';
      } else {
        word += char;
      }
    } else if (char === '"' || char === "'") {
      quote = char;
      inWord = true;
    } else if (char === '\\' && index + 1 < command.length) {
      word += command[++index] ?? '';
      inWord = true;
    } else if (char === '$' && command[index + 1] === '(') {
      endSegment();
      index++;
    } else if ('&|;\n()`'.includes(char)) {
      endSegment();
    } else if (char === '<' || char === '>') {
      endWord();
      words.push(char);
    } else if (/\s/.test(char)) {
      endWord();
    } else {
      word += char;
      inWord = true;
    }
  }
  endSegment();
  return result;
}

function deny(reason: string): Verdict {
  return { decision: 'deny', reason };
}

/** The value as an object, or `undefined`. */
export function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

/** The strings among the values, in order. */
export function strings(...values: unknown[]): string[] {
  return values.filter((value): value is string => typeof value === 'string');
}

/**
 * Runs the hook of one agent when its adapter file is the script Node.js was started with, not when a test imports it:
 * reads the tool call as JSON on stdin and prints the adapter's output as JSON on stdout. Bad input prints nothing.
 */
export function runHook(adapter: Adapter, moduleUrl: string): void {
  // realpath: Node.js resolves symlinks in import.meta.url, not in argv.
  if (process.argv[1] === undefined || realpathSync(process.argv[1]) !== fileURLToPath(moduleUrl)) {
    return;
  }
  let input: unknown;
  try {
    input = JSON.parse(readFileSync(0, 'utf8'));
  } catch {
    return;
  }
  const output = runAdapter(adapter, input);
  if (output !== undefined) {
    process.stdout.write(`${JSON.stringify(output)}\n`);
  }
}
