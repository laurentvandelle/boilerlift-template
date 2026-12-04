// The `connections` of a workflow file, built from edges instead of n8n's connections JSON written by hand.
// Pure helpers: each returns a new connection map and never changes its arguments.
import type { WorkflowConnection, WorkflowConnections } from 'boilerlift';

/** Where an edge leaves its source and enters its target: indexes default to 0, the type to `main`. */
export interface ConnectOptions {
  /** The output of the source node, from 0 (the IF node's `true` output is 0, its `false` output 1). */
  output?: number;
  /** The input of the target node, from 0 (the Merge node's second input is 1). */
  input?: number;
  /** The connection type: `main`, or an AI one such as `ai_tool`, `ai_languageModel` or `ai_memory`. */
  type?: string;
}

/** The output lists of one source and one type, as `mergeConnections` builds them. */
type Outputs<Names extends string> = (WorkflowConnection<Names>[] | null)[];

/** Links output `output` of `from` to input `input` of `to`, or of each node of `to` (a fan-out from the same output). */
export function connect<const Names extends string>(
  from: Names,
  to: Names | readonly Names[],
  options: ConnectOptions = {},
): WorkflowConnections<Names> {
  const { output = 0, input = 0, type = 'main' } = options;
  assertIndex('connect', 'output', output);
  assertIndex('connect', 'input', input);
  if (type === '') {
    throw new Error('connect: type must be a non-empty string');
  }
  const targets: readonly Names[] = typeof to === 'string' ? [to] : to;
  if (targets.length === 0) {
    throw new Error(`connect: "${from}" needs at least one target node`);
  }
  // Built one edge at a time, so a target named twice is a duplicate edge.
  return mergeConnections(...targets.map((target) => edge(from, target, output, input, type)));
}

/** Links each node to the next one: `main` type, output 0 to input 0. */
export function chain<const Names extends string>(...names: readonly Names[]): WorkflowConnections<Names> {
  if (names.length < 2) {
    throw new Error(`chain: needs at least two node names, got ${String(names.length)}`);
  }
  return mergeConnections(...names.slice(1).map((target, index) => connect(names[index], target)));
}

/**
 * Merges connection maps into a new one, per source, per type and per output index; the inputs are left as they are.
 * Throws on an edge found twice (same source, type, output, target node and input).
 */
export function mergeConnections<const Names extends string>(
  ...maps: readonly WorkflowConnections<Names>[]
): WorkflowConnections<Names> {
  const merged: Partial<Record<Names, Record<string, Outputs<Names>>>> = {};
  for (const map of maps) {
    for (const source of Object.keys(map) as Names[]) {
      const types = map[source];
      if (types === undefined) {
        continue;
      }
      const mergedTypes = (merged[source] ??= {});
      for (const [type, outputs] of Object.entries(types)) {
        const mergedOutputs = (mergedTypes[type] ??= []);
        outputs.forEach((edges, output) => {
          // A missing output becomes an empty slot, so a later output keeps its index.
          while (mergedOutputs.length <= output) {
            mergedOutputs.push([]);
          }
          const mergedEdges = (mergedOutputs[output] ??= []);
          for (const added of edges ?? []) {
            if (mergedEdges.some((existing) => existing.node === added.node && existing.index === added.index)) {
              throw new Error(
                `mergeConnections: duplicate edge "${source}" ${type} output ${String(output)} → "${added.node}" input ${String(added.index)}`,
              );
            }
            mergedEdges.push({ ...added });
          }
        });
      }
    }
  }
  return merged;
}

function edge<Names extends string>(
  from: Names,
  to: Names,
  output: number,
  input: number,
  type: string,
): WorkflowConnections<Names> {
  const outputs: Outputs<Names> = Array.from({ length: output }, () => []);
  outputs.push([{ node: to, type, index: input }]);
  const connections: Partial<Record<Names, Record<string, Outputs<Names>>>> = {};
  connections[from] = { [type]: outputs };
  return connections;
}

function assertIndex(helper: string, name: string, value: number): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${helper}: ${name} must be a non-negative integer, got ${String(value)}`);
  }
}
