// Node positions on a fixed layout grid, for the `position` of the nodes of a workflow file.
// Pure helpers: no module state, so the place of a node depends only on its arguments.

/** A node position on the n8n canvas: `[x, y]`, assignable to `WorkflowNode.position`. */
export type Position = readonly [number, number];

/** The horizontal distance between two columns of nodes. */
export const COLUMN_GAP = 260;

/** The vertical distance between two rows of nodes. */
export const ROW_GAP = 200;

/** The grid the n8n editor snaps nodes to: every coordinate is a multiple of it. */
export const CANVAS_SNAP = 20;

/** The horizontal distance between two AI sub-nodes under the same AI Agent. */
export const SUB_NODE_STEP = 140;

/** The position of the node in column `col` and row `row`; fractions place it between two cells. */
export function at(col: number, row = 0): Position {
  assertFinite('col', col);
  assertFinite('row', row);
  return [snap(col * COLUMN_GAP), snap(row * ROW_GAP)];
}

/** The position of output `index` of a fan-out of `count` outputs (IF, Switch), on rows centred on `row`. */
export function branch(col: number, index: number, count: number, row = 0): Position {
  assertFinite('col', col);
  assertFinite('index', index);
  assertFinite('count', count);
  assertFinite('row', row);
  if (!Number.isInteger(count) || count < 1) {
    throw new Error(`branch: count must be a positive integer, got ${String(count)}`);
  }
  if (!Number.isInteger(index) || index < 0 || index >= count) {
    throw new Error(`branch: index must be an integer from 0 to ${String(count - 1)}, got ${String(index)}`);
  }
  return at(col, row + index - (count - 1) / 2);
}

/** The position of AI sub-node `index` (model, memory, tool) under the AI Agent at `agentPosition`. */
export function subNode(agentPosition: Position, index: number): Position {
  const [x, y] = agentPosition;
  assertFinite('agentPosition[0]', x);
  assertFinite('agentPosition[1]', y);
  assertFinite('index', index);
  if (!Number.isInteger(index) || index < 0) {
    throw new Error(`subNode: index must be a non-negative integer, got ${String(index)}`);
  }
  return [snap(x + index * SUB_NODE_STEP), snap(y + ROW_GAP)];
}

function snap(value: number): number {
  // `+ 0` turns -0 into 0, so a position never prints as -0.
  return Math.round(value / CANVAS_SNAP) * CANVAS_SNAP + 0;
}

function assertFinite(name: string, value: number): void {
  if (!Number.isFinite(value)) {
    throw new Error(`position: ${name} must be a finite number, got ${String(value)}`);
  }
}
