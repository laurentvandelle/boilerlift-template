import { node, sticky, trigger, workflow, type WorkflowBuilder } from '@n8n/workflow-sdk';
import { code as boilerliftCode, credential as boilerliftCredential } from 'boilerlift';
import { describe, expect, test } from 'vitest';
import { type AllItemsContext, code, credential, type EachItemContext, type Item, sdkWorkflow } from './workflow.ts';

function aTrigger(name = 'Start') {
  return trigger({ type: 'n8n-nodes-base.manualTrigger', version: 1, config: { name, parameters: {} } });
}

function aNode(name: string, config: Record<string, unknown> = {}) {
  return node({ type: 'n8n-nodes-base.noOp', version: 1, config: { name, parameters: {}, ...config } });
}

function aWorkflow(): WorkflowBuilder {
  return workflow('test', 'Test').add(aTrigger()).to(aNode('Next'));
}

function tagAll({ $input }: AllItemsContext): Item[] {
  return $input.all();
}

function tagOne({ $json, crypto }: EachItemContext & { crypto: { randomUUID(): string } }): Item {
  return { json: { ...$json, id: crypto.randomUUID() } };
}

describe('code', () => {
  test('should give the parameters of boilerlift when the function runs once for all items', () => {
    const parameters = code(tagAll);

    expect(parameters).toEqual(boilerliftCode(tagAll));
  });

  test('should pass the mode and the modules to boilerlift when the options give them', () => {
    const parameters = code(tagOne, { mode: 'each', modules: { crypto: 'crypto' } });

    expect(parameters).toEqual(boilerliftCode(tagOne, { mode: 'each', modules: { crypto: 'crypto' } }));
  });

  test('should refuse the call in the type check when a module of the context is not named', () => {
    // @ts-expect-error -- the context of tagOne adds crypto, so modules is required.
    const parameters = code(tagOne, { mode: 'each' });

    expect(parameters.jsCode).not.toContain('require(');
  });
});

describe('sdkWorkflow', () => {
  test('should take the name and the node names of the builder when it converts it', () => {
    const result = sdkWorkflow(aWorkflow());

    expect([result.name, result.nodes.map((n) => n.name)]).toEqual(['Test', ['Start', 'Next']]);
  });

  test('should keep the connections of the builder when nodes are chained with to()', () => {
    const result = sdkWorkflow(aWorkflow());

    expect(result.connections).toEqual({ Start: { main: [[{ node: 'Next', type: 'main', index: 0 }]] } });
  });

  test('should fan out from the same output when the to() of a node is given a list of nodes', () => {
    const builder = workflow('test', 'Test').add(aTrigger().to([aNode('A'), aNode('B')]));

    const result = sdkWorkflow(builder);

    expect(result.connections).toEqual({
      Start: {
        main: [
          [
            { node: 'A', type: 'main', index: 0 },
            { node: 'B', type: 'main', index: 0 },
          ],
        ],
      },
    });
  });

  test('should place every node at a position when the builder sets none', () => {
    const result = sdkWorkflow(aWorkflow());

    expect(result.nodes.every((n) => n.position.every(Number.isFinite))).toBe(true);
  });

  test('should set the pin data when the options give it', () => {
    const pinData = { Start: [{ json: { name: 'Ada' } }] };

    const result = sdkWorkflow(aWorkflow(), { pinData });

    expect(result.pinData).toEqual(pinData);
  });

  test('should leave out the pinData key when the options give none', () => {
    const result = sdkWorkflow(aWorkflow());

    expect('pinData' in result).toBe(false);
  });

  test('should set the settings when the options give them', () => {
    const result = sdkWorkflow(aWorkflow(), { settings: { executionOrder: 'v1' } });

    expect(result.settings).toEqual({ executionOrder: 'v1' });
  });

  test('should keep the credential marker of boilerlift when a node picks a credential', () => {
    const send = node({
      type: 'n8n-nodes-base.gmail',
      version: 2.1,
      config: { name: 'Send', parameters: {}, credentials: credential('gmail-sales') },
    });
    const builder = workflow('test', 'Test').add(aTrigger()).to(send);

    const result = sdkWorkflow(builder);

    expect(result.nodes.find((n) => n.name === 'Send')?.credentials).toEqual(boilerliftCredential('gmail-sales'));
  });

  test('should refuse the workflow when it holds a sticky note of its own', () => {
    const builder = aWorkflow().add(sticky('Hello', { name: 'My note' }));

    const act = () => sdkWorkflow(builder);

    expect(act).toThrow('"My note"');
  });
});
