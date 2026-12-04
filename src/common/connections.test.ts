import { defineWorkflow, type WorkflowNode } from 'boilerlift';
import { describe, expect, test } from 'vitest';
import { chain, connect, mergeConnections } from './connections.ts';

function aNode<const Name extends string>(name: Name): WorkflowNode<Name> {
  return { name, type: 'n8n-nodes-base.noOp', typeVersion: 1, position: [0, 0], parameters: {} };
}

describe('connect', () => {
  test('should link output 0 to input 0 of the main type when no option is given', () => {
    const connections = connect('Trigger', 'Code');

    expect(connections).toEqual({ Trigger: { main: [[{ node: 'Code', type: 'main', index: 0 }]] } });
  });

  test('should fan out from the same output when the target is a list of nodes', () => {
    const connections = connect('Trigger', ['A', 'B']);

    expect(connections).toEqual({
      Trigger: {
        main: [
          [
            { node: 'A', type: 'main', index: 0 },
            { node: 'B', type: 'main', index: 0 },
          ],
        ],
      },
    });
  });

  test('should fill the lower outputs with empty slots when the output is above 0', () => {
    const connections = connect('If', 'Else', { output: 2 });

    expect(connections).toEqual({ If: { main: [[], [], [{ node: 'Else', type: 'main', index: 0 }]] } });
  });

  test('should use the given input and type when they are set', () => {
    const connections = connect('Model', 'Agent', { type: 'ai_languageModel', input: 1 });

    expect(connections).toEqual({
      Model: { ai_languageModel: [[{ node: 'Agent', type: 'ai_languageModel', index: 1 }]] },
    });
  });

  test('should throw when the output is not a non-negative integer', () => {
    const call = () => connect('If', 'Else', { output: -1 });

    expect(call).toThrow('connect: output must be a non-negative integer, got -1');
  });

  test('should throw when the input is not an integer', () => {
    const call = () => connect('If', 'Else', { input: 0.5 });

    expect(call).toThrow('connect: input must be a non-negative integer, got 0.5');
  });

  test('should throw when the type is empty', () => {
    const call = () => connect('If', 'Else', { type: '' });

    expect(call).toThrow('connect: type must be a non-empty string');
  });

  test('should throw when the list of targets is empty', () => {
    const call = () => connect('Trigger', []);

    expect(call).toThrow('connect: "Trigger" needs at least one target node');
  });

  test('should throw when the same target is named twice', () => {
    const call = () => connect('Trigger', ['A', 'A']);

    expect(call).toThrow('mergeConnections: duplicate edge "Trigger" main output 0 → "A" input 0');
  });
});

describe('chain', () => {
  test('should link each node to the next one when given several names', () => {
    const connections = chain('A', 'B', 'C');

    expect(connections).toEqual({
      A: { main: [[{ node: 'B', type: 'main', index: 0 }]] },
      B: { main: [[{ node: 'C', type: 'main', index: 0 }]] },
    });
  });

  test('should throw when given fewer than two names', () => {
    const call = () => chain('A');

    expect(call).toThrow('chain: needs at least two node names, got 1');
  });
});

describe('mergeConnections', () => {
  test('should return an empty map when given no map', () => {
    const connections = mergeConnections();

    expect(connections).toEqual({});
  });

  test('should combine the outputs of the same source when they differ', () => {
    const connections = mergeConnections(connect('If', 'Yes'), connect('If', 'No', { output: 1 }));

    expect(connections).toEqual({
      If: { main: [[{ node: 'Yes', type: 'main', index: 0 }], [{ node: 'No', type: 'main', index: 0 }]] },
    });
  });

  test('should keep the edge already on an output when a later map has an empty slot there', () => {
    const connections = mergeConnections(connect('If', 'No', { output: 1 }), connect('If', 'Yes'));

    expect(connections).toEqual({
      If: { main: [[{ node: 'Yes', type: 'main', index: 0 }], [{ node: 'No', type: 'main', index: 0 }]] },
    });
  });

  test('should combine the types of the same source when they differ', () => {
    const connections = mergeConnections(connect('Tool', 'Agent', { type: 'ai_tool' }), connect('Tool', 'Next'));

    expect(connections).toEqual({
      Tool: {
        ai_tool: [[{ node: 'Agent', type: 'ai_tool', index: 0 }]],
        main: [[{ node: 'Next', type: 'main', index: 0 }]],
      },
    });
  });

  test('should append to the same output when the targets differ', () => {
    const connections = mergeConnections(connect('Trigger', 'A'), connect('Trigger', 'B'));

    expect(connections).toEqual({
      Trigger: {
        main: [
          [
            { node: 'A', type: 'main', index: 0 },
            { node: 'B', type: 'main', index: 0 },
          ],
        ],
      },
    });
  });

  test('should accept a null output slot when a map holds one', () => {
    const connections = mergeConnections<'If' | 'No'>({ If: { main: [null, [{ node: 'No', type: 'main', index: 0 }]] } });

    expect(connections).toEqual({ If: { main: [[], [{ node: 'No', type: 'main', index: 0 }]] } });
  });

  test('should leave its inputs unchanged when it merges them', () => {
    const first = connect('Trigger', 'A');
    const second = connect('Trigger', 'B');

    mergeConnections(first, second);

    expect([first, second]).toEqual([connect('Trigger', 'A'), connect('Trigger', 'B')]);
  });

  test('should throw a message naming the edge when an edge is found twice', () => {
    const call = () => mergeConnections(chain('A', 'B'), connect('A', 'B'));

    expect(call).toThrow('mergeConnections: duplicate edge "A" main output 0 → "B" input 0');
  });

  test('should keep both edges when they reach the same node on different inputs', () => {
    const connections = mergeConnections(connect('A', 'Merge'), connect('A', 'Merge', { input: 1 }));

    expect(connections).toEqual({
      A: {
        main: [
          [
            { node: 'Merge', type: 'main', index: 0 },
            { node: 'Merge', type: 'main', index: 1 },
          ],
        ],
      },
    });
  });
});

describe('typing with defineWorkflow', () => {
  test('should accept connections when every name is a node of the workflow', () => {
    const workflow = defineWorkflow({
      name: 'Typed',
      nodes: [aNode('A'), aNode('B'), aNode('C')],
      connections: mergeConnections(chain('A', 'B'), connect('B', ['C'])),
    });

    expect(Object.keys(workflow.connections)).toEqual(['A', 'B']);
  });

  test('should reject a target name at compile time when it is not a node of the workflow', () => {
    const define = () =>
      defineWorkflow({
        name: 'Typed',
        nodes: [aNode('A'), aNode('B')],
        // @ts-expect-error 'Missing' is not a node name.
        connections: chain('A', 'Missing'),
      });

    expect(define).not.toThrow();
  });

  test('should reject a source name at compile time when it is not a node of the workflow', () => {
    const define = () =>
      defineWorkflow({
        name: 'Typed',
        nodes: [aNode('A'), aNode('B')],
        // @ts-expect-error 'Missing' is not a node name.
        connections: mergeConnections(connect('Missing', 'B')),
      });

    expect(define).not.toThrow();
  });
});
