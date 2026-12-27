import type { Workflow, WorkflowNode } from 'boilerlift';
import { runTemporaryWorkflow } from 'boilerlift/testing';
import { describe, expect, test, vi } from 'vitest';
import { prepareWorkflowTest, runWorkflowTest } from './workflow-test.ts';

vi.mock('boilerlift/testing');

const HTTP = 'n8n-nodes-base.httpRequest';
const CODE = 'n8n-nodes-base.code';
const AGENT = '@n8n/n8n-nodes-langchain.agent';
const MODEL = '@n8n/n8n-nodes-langchain.lmChatOpenAi';
const START = { trigger: 'Start', input: [{}] };

function aNode(name: string, type: string, rest: Record<string, unknown> = {}): WorkflowNode {
  return { name, type, typeVersion: 1, position: [0, 0], parameters: {}, ...rest };
}

/** A workflow that runs `Start`, then `nodes` in a line. `subNodes` maps the name of a sub-node to the node it serves. */
function aWorkflow(nodes: WorkflowNode[], subNodes: Record<string, string> = {}): Workflow {
  const line = [aNode('Start', 'n8n-nodes-base.manualTrigger'), ...nodes.filter(({ name }) => !(name in subNodes))];
  const main = line.slice(1).map((node, index) => [line[index]?.name, { main: [[{ node: node.name, type: 'main', index: 0 }]] }]);
  const ai = Object.entries(subNodes).map(([name, parent]) => [name, { ai_tool: [[{ node: parent, type: 'ai_tool', index: 0 }]] }]);
  return { name: 'Test', nodes: [...line, ...nodes.filter(({ name }) => name in subNodes)], connections: Object.fromEntries([...main, ...ai]) as Workflow['connections'] };
}

describe('prepareWorkflowTest', () => {
  test('should leave the workflow as it is when its nodes are internal or mocked', () => {
    const workflow = aWorkflow([aNode('Call', HTTP), aNode('Check', 'n8n-nodes-base.if')]);

    const result = prepareWorkflowTest(workflow, { ...START, mocks: { Call: [{ ok: true }] } });

    expect(result).toEqual(workflow);
  });

  test.each([HTTP, 'n8n-nodes-base.executeWorkflow', 'n8n-nodes-base.dataTable', 'n8n-nodes-community.code', AGENT])(
    'should refuse the run and name the node when a node of type %s has no mock',
    (type) => {
      const workflow = aWorkflow([aNode('Call', type)]);

      const run = () => prepareWorkflowTest(workflow, START);

      expect(run).toThrow(`"Call" (${type}) may reach outside n8n`);
    },
  );

  test.each(['return await helpers.httpRequest({ url })', 'return fetch(url)', 'const axios = require("axios");', "const http = require('node:http');", 'require(name)'])(
    'should refuse the run when a Code node without a mock holds %j',
    (jsCode) => {
      const workflow = aWorkflow([aNode('Compute', CODE, { parameters: { jsCode } })]);

      const run = () => prepareWorkflowTest(workflow, START);

      expect(run).toThrow('"Compute" (n8n-nodes-base.code) may reach outside n8n');
    },
  );

  test.each(['return $input.all();', 'const crypto = require("crypto");', "const { inspect } = require('node:util');"])(
    'should accept a Code node without a mock when it holds %j',
    (jsCode) => {
      const workflow = aWorkflow([aNode('Compute', CODE, { parameters: { jsCode } })]);

      const result = prepareWorkflowTest(workflow, START);

      expect(result).toEqual(workflow);
    },
  );

  test('should name every node at once when several have no mock', () => {
    const workflow = aWorkflow([aNode('One', HTTP), aNode('Two', HTTP)]);

    const run = () => prepareWorkflowTest(workflow, START);

    expect(run).toThrow(/"One"[\s\S]*"Two"/);
  });

  test('should accept a node without a mock when it is disabled', () => {
    const workflow = aWorkflow([aNode('Call', HTTP, { disabled: true })]);

    const result = prepareWorkflowTest(workflow, START);

    expect(result).toEqual(workflow);
  });

  test.each(['stopWorkflow', 'continueRegularOutput', 'continueErrorOutput'])('should swap the node for one that throws when it fails with onError %s', (onError) => {
    const workflow = aWorkflow([aNode('Call', HTTP, { onError, credentials: { httpBasicAuth: {} } })]);

    const result = prepareWorkflowTest(workflow, { ...START, failures: { Call: 'service "down"' } });

    expect(result.nodes[1]).toEqual({
      name: 'Call',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [0, 0],
      parameters: { mode: 'runOnceForEachItem', jsCode: 'throw new Error("service \\"down\\"");' },
      onError,
    });
  });

  test.each([
    ['is unknown', { failures: { Nope: 'down' } }, '"Nope": the workflow has no node'],
    ['is the trigger', { failures: { Start: 'down' } }, '"Start" is the trigger'],
    ['is another trigger', { mocks: { Call: [{}] }, failures: { Hook: 'down' } }, '"Hook" does not run in this test'],
    ['is disabled', { mocks: { Call: [{}] }, failures: { Off: 'down' } }, '"Off" does not run in this test'],
    ['also has a mock', { mocks: { Call: [{}] }, failures: { Call: 'down' } }, 'both mocks and failures'],
  ])('should refuse the run when the node of a failure %s', (_case, options, message) => {
    const workflow = aWorkflow([aNode('Call', HTTP), aNode('Off', HTTP, { disabled: true }), aNode('Hook', 'n8n-nodes-base.webhook')]);

    const run = () => prepareWorkflowTest(workflow, { ...START, ...options });

    expect(run).toThrow(message);
  });

  test('should remove the other triggers, their connections and their pins when the workflow has several', () => {
    const workflow = aWorkflow([aNode('Next', 'n8n-nodes-base.noOp')]);
    const twoTriggers = {
      ...workflow,
      nodes: [...workflow.nodes, aNode('Hook', 'n8n-nodes-base.webhook')],
      connections: { ...workflow.connections, Hook: { main: [[{ node: 'Next', type: 'main', index: 0 }]] } },
      pinData: { Hook: [{ json: {} }] },
    };

    const result = prepareWorkflowTest(twoTriggers, START);

    expect(result).toEqual(workflow);
  });

  test('should remove a sub-node, and the sub-nodes it uses, when the node they serve is mocked', () => {
    const workflow = aWorkflow([aNode('Agent', AGENT), aNode('Tool', MODEL), aNode('Model', MODEL)], { Tool: 'Agent', Model: 'Tool' });

    const result = prepareWorkflowTest(workflow, { ...START, mocks: { Agent: [{ output: 'hi' }] } });

    expect([result.nodes.map((node) => node.name), Object.keys(result.connections)]).toEqual([['Start', 'Agent'], ['Start']]);
  });

  test('should remove a sub-node when the only nodes it serves are disabled', () => {
    const workflow = aWorkflow([aNode('Agent', AGENT, { disabled: true }), aNode('Model', MODEL)], { Model: 'Agent' });

    const result = prepareWorkflowTest(workflow, START);

    expect(result.nodes.map((node) => node.name)).toEqual(['Start', 'Agent']);
  });

  test('should ask for a mock of the parent when a sub-node is mocked instead', () => {
    const workflow = aWorkflow([aNode('Agent', AGENT), aNode('Model', MODEL)], { Model: 'Agent' });

    const run = () => prepareWorkflowTest(workflow, { ...START, mocks: { Model: [{}] } });

    expect(run).toThrow('mock "Agent" instead');
  });
});

describe('runWorkflowTest', () => {
  test('should reject before anything reaches n8n when a node has no mock', async () => {
    const workflow = aWorkflow([aNode('Call', HTTP)]);

    const run = runWorkflowTest(workflow, START);

    await expect(run).rejects.toThrow('nothing was sent to n8n');
    expect(runTemporaryWorkflow).not.toHaveBeenCalled();
  });

  test('should run the workflow on prod with its mocks when every node is safe', async () => {
    const workflow = aWorkflow([aNode('Call', HTTP)]);
    const options = { ...START, mocks: { Call: [{ ok: true }] } };

    await runWorkflowTest(workflow, options);

    expect(runTemporaryWorkflow).toHaveBeenCalledExactlyOnceWith(workflow, { target: 'prod', ...options });
  });
});
