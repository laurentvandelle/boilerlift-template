// What every workflow test file (`<name>.workflow.test.ts`) runs its workflow with, in place of boilerlift's
// runTemporaryWorkflow, which runs every node without a mock for real. runWorkflowTest() refuses the run, before anything
// reaches n8n, when a node that may reach outside n8n has neither a mock nor a failure. That is why `npm run
// test:workflows` needs no yes from the user (AGENTS.md).
import type { Workflow, WorkflowNode } from 'boilerlift';
import { runTemporaryWorkflow, type TemporaryWorkflowOptions, type TemporaryWorkflowRun } from 'boilerlift/testing';

/** The only target a workflow test runs on. */
const TARGET = 'prod';

/**
 * The nodes that stay inside n8n: they only work on the items they receive. A node type that is not here needs a mock.
 * Add one only when no parameter of it can call a service, start another workflow, or change data that outlives the run.
 * A Code node is internal too, unless its code can call out: see isInternal().
 */
const INTERNAL_NODES = new Set(
  [
    'aggregate', 'compareDatasets', 'compression', 'convertToFile', 'crypto', 'dateTime', 'editImage',
    'extractFromFile', 'filter', 'html', 'if', 'itemLists', 'jwt', 'limit', 'markdown',
    'merge', 'moveBinaryData', 'noOp', 'removeDuplicates', 'renameKeys', 'set', 'sort', 'splitInBatches', 'splitOut',
    'stickyNote', 'stopAndError', 'summarize', 'switch', 'wait', 'xml',
    // boilerlift swaps it for a node that answers nothing.
    'respondToWebhook',
  ].map((name) => `n8n-nodes-base.${name}`),
);

/** The Node.js modules a Code node may require without a mock: they only compute. */
const PURE_MODULES = new Set(['buffer', 'crypto', 'path', 'querystring', 'string_decoder', 'url', 'util', 'zlib']);

/** The trigger types whose name does not end in `Trigger`. */
const OTHER_TRIGGERS = new Set(['webhook', 'cron', 'interval', 'start']);

/** What a workflow test gives besides the workflow. Every node is named as in the workflow. */
export interface WorkflowTestOptions extends Pick<TemporaryWorkflowOptions, 'trigger' | 'input' | 'mocks'> {
  /**
   * Node name → the message of the error it throws instead of running. The node keeps its `onError`, so n8n stops the
   * run, continues, or takes the error branch, as it would for a real failure.
   */
  failures?: Readonly<Record<string, string>>;
}

/**
 * Runs `workflow`, the default export of a workflow file, on n8n as a temporary workflow removed after the run, and
 * returns the data of the run, a failed one too. Throws before anything reaches n8n when a node that may reach outside
 * n8n has neither a mock nor a failure.
 */
export async function runWorkflowTest(workflow: Workflow, options: WorkflowTestOptions): Promise<TemporaryWorkflowRun> {
  const { trigger, input, mocks } = options;
  return runTemporaryWorkflow(prepareWorkflowTest(workflow, options), { target: TARGET, trigger, input, mocks });
}

/** The workflow `runWorkflowTest` sends: checked, with the nodes of `failures` swapped, and without the nodes that cannot run. */
export function prepareWorkflowTest(workflow: Workflow, { trigger, mocks = {}, failures = {} }: WorkflowTestOptions): Workflow {
  const problems: string[] = [];
  const nodes = new Map(workflow.nodes.map((node) => [node.name, node]));
  const replaced = new Set([...Object.keys(mocks), ...Object.keys(failures)]);
  // n8n never runs these: a disabled node, and a trigger the run does not start from.
  const idle = (node: WorkflowNode): boolean => node.disabled === true || (node.name !== trigger && isTrigger(node));
  for (const name of replaced) {
    const node = nodes.get(name);
    if (node === undefined) {
      problems.push(`"${name}": the workflow has no node of that name`);
    } else if (name === trigger) {
      problems.push(`"${name}" is the trigger, whose output is input: it takes no mock and no failure`);
    } else if (idle(node)) {
      problems.push(`"${name}" does not run in this test: it is disabled, or another trigger. Remove its mock or its failure`);
    } else if (name in mocks && name in failures) {
      problems.push(`"${name}" is in both mocks and failures: keep one`);
    }
  }
  const removed = new Set<string>();
  for (const node of workflow.nodes) {
    const parents = parentsOf(workflow, node.name);
    const running = parents.filter((name) => !replaced.has(name) && !idle(nodes.get(name) ?? node));
    if (parents.length > 0) {
      // A sub-node, such as the model of an AI agent, only runs inside its parents: it goes away with them.
      if (replaced.has(node.name)) {
        problems.push(`"${node.name}" only runs inside ${quoted(parents)}: mock ${quoted(parents)} instead`);
      } else if (running.length > 0) {
        problems.push(`"${node.name}" (${node.type}) runs inside ${quoted(running)}: give ${quoted(running)} a mock`);
      } else {
        removed.add(node.name);
      }
    } else if (node.name !== trigger && isTrigger(node)) {
      removed.add(node.name);
    } else if (node.name !== trigger && !replaced.has(node.name) && !idle(node) && !isInternal(node)) {
      problems.push(`"${node.name}" (${node.type}) may reach outside n8n: give it a mock, or a failure`);
    }
  }
  if (problems.length > 0) {
    throw new Error(`Workflow test of "${workflow.name}" refused, nothing was sent to n8n:\n- ${problems.join('\n- ')}`);
  }
  // boilerlift never sends the pin data, and refuses the pins of a node that was removed.
  const { pinData: _pinData, ...rest } = workflow;
  return {
    ...rest,
    nodes: workflow.nodes
      .filter((node) => !removed.has(node.name))
      .map((node) => (node.name in failures ? failingNode(node, failures[node.name] ?? '') : node)),
    connections: connectionsWithout(workflow, removed),
  };
}

/**
 * A Code node in the place of `node` that throws `message`, and treats its error as `node` does. It runs once for each
 * item, so a node that continues outputs one error per item, as a real one does.
 */
function failingNode({ id, name, position, onError, continueOnFail, executeOnce }: WorkflowNode, message: string): WorkflowNode {
  return {
    ...(id === undefined ? {} : { id }),
    name,
    type: 'n8n-nodes-base.code',
    typeVersion: 2,
    position,
    parameters: { mode: 'runOnceForEachItem', jsCode: `throw new Error(${JSON.stringify(message)});` },
    ...(onError === undefined ? {} : { onError }),
    ...(continueOnFail === undefined ? {} : { continueOnFail }),
    ...(executeOnce === undefined ? {} : { executeOnce }),
  };
}

/**
 * The nodes `name` runs inside of, when it is a sub-node: those it reaches through outputs other than `main`
 * (`ai_languageModel`, `ai_tool`…), up to the ones that are no sub-node themselves. Empty for any other node.
 */
function parentsOf(workflow: Workflow, name: string, seen: ReadonlySet<string> = new Set([name])): string[] {
  const outputs = Object.entries(workflow.connections[name] ?? {}).filter(([type]) => type !== 'main');
  const direct = outputs.flatMap(([, lists]) => lists.flatMap((edges) => (edges ?? []).map((edge) => edge.node)));
  const parents = direct
    .filter((parent) => !seen.has(parent))
    .flatMap((parent) => {
      const above = parentsOf(workflow, parent, new Set([...seen, parent]));
      return above.length > 0 ? above : [parent];
    });
  return [...new Set(parents)];
}

/**
 * Whether a node stays inside n8n without a mock. A Code node does unless its text names an HTTP helper of n8n or
 * `fetch`, or requires a module other than the pure ones. This reads the text, it does not run it.
 */
function isInternal({ type, parameters: { jsCode } }: WorkflowNode): boolean {
  if (type !== 'n8n-nodes-base.code') {
    return INTERNAL_NODES.has(type);
  }
  if (typeof jsCode !== 'string' || /httpRequest|\bfetch\b/.test(jsCode)) {
    return false;
  }
  return [...jsCode.matchAll(/\brequire\b(?:\s*\(\s*['"](?:node:)?([^'"]+)['"])?/g)].every(([, module]) => module !== undefined && PURE_MODULES.has(module));
}

function isTrigger({ type }: WorkflowNode): boolean {
  const base = type.split('.').pop() ?? type;
  return base.toLowerCase().endsWith('trigger') || OTHER_TRIGGERS.has(base);
}

/** The connections of `workflow` with no edge from or to a node of `removed`. */
function connectionsWithout({ connections }: Workflow, removed: ReadonlySet<string>): Workflow['connections'] {
  return Object.fromEntries(
    Object.entries(connections)
      .filter(([source]) => !removed.has(source))
      .map(([source, outputs]) => [
        source,
        Object.fromEntries(
          Object.entries(outputs ?? {}).map(([type, lists]) => [type, lists.map((edges) => edges?.filter((edge) => !removed.has(edge.node)) ?? null)]),
        ),
      ]),
  );
}

function quoted(names: string[]): string {
  return names.map((name) => `"${name}"`).join(', ');
}
