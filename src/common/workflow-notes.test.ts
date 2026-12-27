import { languageModel, node, trigger, workflow, type WorkflowBuilder } from '@n8n/workflow-sdk';
import type { Workflow } from 'boilerlift';
import { describe, expect, test } from 'vitest';
import { sdkWorkflow } from './workflow.ts';
import type { Section, WorkflowNotes } from './workflow-notes.ts';

const OVERVIEW = { title: 'Orders', text: 'Files each order. It starts by hand. It writes one row per order.' };

function aNode(name: string) {
  return node({ type: 'n8n-nodes-base.noOp', version: 1, config: { name, parameters: {} } });
}

function start() {
  return trigger({ type: 'n8n-nodes-base.manualTrigger', version: 1, config: { name: 'Start', parameters: {} } });
}

/** Start → A → B, in a row. */
function aRow(): WorkflowBuilder {
  return workflow('orders', 'Orders').add(start()).to(aNode('A')).to(aNode('B'));
}

/** Start → A and B, one above the other. */
function aFork(): WorkflowBuilder {
  return workflow('orders', 'Orders').add(start().to([aNode('A'), aNode('B')]));
}

function aSection(nodes: string[], section: Partial<Section> = {}): Section {
  return { title: nodes.join(' and '), text: 'Does one thing.', nodes, ...section };
}

function draw(builder: WorkflowBuilder, sections: Section[], overview: WorkflowNotes['overview'] = OVERVIEW): Workflow {
  return sdkWorkflow(builder, { notes: { overview, sections } });
}

function notesOf(result: Workflow) {
  return result.nodes.filter((n) => n.type === 'n8n-nodes-base.stickyNote');
}

/** The edges of a note, or of a node of the given size. */
function edges(result: Workflow, name: string, size = { width: 96, height: 96 }) {
  const { position: [left, top], parameters } = result.nodes.find((n) => n.name === name)!;
  const { width, height } = { ...size, ...parameters };
  return { left, top, right: left + width, bottom: top + height };
}

describe('the notes of sdkWorkflow', () => {
  test('should draw the overview and one numbered note per section when the notes fit the workflow', () => {
    const result = draw(aRow(), [aSection(['Start'], { title: 'Receive' }), aSection(['A', 'B'], { title: 'File' })]);

    expect(notesOf(result).map((n) => [n.name, n.parameters.content])).toEqual([
      ['Note: overview', `## Orders\n\n${OVERVIEW.text}`],
      ['Note: section 1', '### 1. Receive\n\nDoes one thing.'],
      ['Note: section 2', '### 2. File\n\nDoes one thing.'],
    ]);
  });

  test('should leave the nodes where the SDK puts them when it draws notes', () => {
    const plain = sdkWorkflow(aRow());

    const result = draw(aRow(), [aSection(['Start', 'A', 'B'])]);

    expect(result.nodes.slice(0, 3).map((n) => n.position)).toEqual(plain.nodes.map((n) => n.position));
  });

  test('should keep every node of a section inside its box when the section holds several', () => {
    const result = draw(aFork(), [aSection(['Start']), aSection(['A', 'B'])]);

    const box = edges(result, 'Note: section 2');
    const nodes = [edges(result, 'A'), edges(result, 'B')];
    expect(nodes.every((n) => n.left > box.left && n.right < box.right && n.top > box.top && n.bottom < box.bottom)).toBe(true);
  });

  test('should keep the sub-nodes of an AI node inside the box when the section holds them', () => {
    const model = languageModel({ type: '@n8n/n8n-nodes-langchain.lmChatOpenAi', version: 1, config: { name: 'Model', parameters: {} } });
    const agent = node({ type: '@n8n/n8n-nodes-langchain.agent', version: 2, config: { name: 'Agent', parameters: {}, subnodes: { model } } });
    const builder = workflow('orders', 'Orders').add(start()).to(agent);

    const result = draw(builder, [aSection(['Start']), aSection(['Agent', 'Model'])]);

    const box = edges(result, 'Note: section 2');
    const nodes = [edges(result, 'Agent', { width: 224, height: 96 }), edges(result, 'Model', { width: 80, height: 80 })];
    expect(nodes.every((n) => n.left > box.left && n.right < box.right && n.top > box.top && n.bottom < box.bottom)).toBe(true);
  });

  test('should extend the box upward when the text gets longer', () => {
    const short = edges(draw(aRow(), [aSection(['Start', 'A', 'B'])]), 'Note: section 1');

    const long = edges(draw(aRow(), [aSection(['Start', 'A', 'B'], { text: 'word '.repeat(28).trim() })]), 'Note: section 1');

    expect(long.top).toBeLessThan(short.top);
    expect({ ...long, top: 0 }).toEqual({ ...short, top: 0 });
  });

  test('should give a wider script more room when the text has the same length', () => {
    const latin = edges(draw(aRow(), [aSection(['Start', 'A', 'B'], { text: 'a'.repeat(120) })]), 'Note: section 1');

    const chinese = edges(draw(aRow(), [aSection(['Start', 'A', 'B'], { text: '单'.repeat(120) })]), 'Note: section 1');

    expect(chinese.top).toBeLessThan(latin.top);
  });

  test('should put the overview left of every section when it draws it', () => {
    const result = draw(aRow(), [aSection(['A', 'B']), aSection(['Start'])]);

    const overview = edges(result, 'Note: overview');
    expect(overview.right).toBeLessThan(edges(result, 'Note: section 2').left);
  });

  test('should rotate the colors of the sections without the one of the overview when there are more than six', () => {
    const names = ['A', 'B', 'C', 'D', 'E', 'F'];
    const builder = names.reduce((chain, name) => chain.to(aNode(name)), workflow('orders', 'Orders').add(start()));

    const result = draw(builder, ['Start', ...names].map((name) => aSection([name])));

    expect(notesOf(result).map((n) => n.parameters.color)).toEqual([1, 2, 3, 4, 5, 6, 7, 2]);
  });

  test.each([
    ['is in no section', [aSection(['Start', 'A'])], '"B" is in no section'],
    ['is in two sections', [aSection(['Start', 'A']), aSection(['A', 'B'])], '"A" is listed 2 times'],
    ['does not exist', [aSection(['Start', 'A', 'B', 'Gone'])], '"Gone": the workflow has no node of that name'],
  ])('should name the node when it %s', (_case, sections, message) => {
    const act = () => draw(aRow(), sections);

    expect(act).toThrow(message);
  });

  test('should refuse the notes when a section has no node', () => {
    const act = () => draw(aRow(), [aSection(['Start', 'A', 'B']), aSection([], { title: 'Empty' })]);

    expect(act).toThrow('section "Empty" has no node');
  });

  test('should refuse the notes when a node has the name of a note', () => {
    const builder = workflow('orders', 'Orders').add(start()).to(aNode('Note: overview'));

    const act = () => draw(builder, [aSection(['Start', 'Note: overview'], { title: 'All' })]);

    expect(act).toThrow('"Note: overview" is the name of a note');
  });

  test.each([
    ['section title', aSection(['Start', 'A', 'B'], { title: 'x'.repeat(41) }), OVERVIEW, 'the title of section 1 has 41 characters: 40 at most'],
    ['section text', aSection(['Start', 'A', 'B'], { text: 'x'.repeat(141) }), OVERVIEW, 'the text of section 1 has 141 characters: 140 at most'],
    ['overview title', aSection(['Start', 'A', 'B']), { ...OVERVIEW, title: 'x'.repeat(41) }, 'the title of the overview has 41 characters: 40 at most'],
    ['overview text', aSection(['Start', 'A', 'B']), { ...OVERVIEW, text: 'x'.repeat(401) }, 'the text of the overview has 401 characters: 400 at most'],
    ['blank text', aSection(['Start', 'A', 'B'], { text: ' ' }), OVERVIEW, 'the text of section 1 is empty'],
  ])('should refuse the notes when the %s is out of its limits', (_case, section, overview, message) => {
    const act = () => draw(aRow(), [section], overview);

    expect(act).toThrow(message);
  });

  test('should accept the notes when every text is exactly at its limit', () => {
    const section = aSection(['Start', 'A', 'B'], { title: 'x'.repeat(40), text: 'x'.repeat(140) });

    const result = draw(aRow(), [section], { title: 'x'.repeat(40), text: 'x'.repeat(400) });

    expect(notesOf(result)).toHaveLength(2);
  });

  test('should name the two sections when the box of one covers a node of the other', () => {
    const act = () => draw(aRow(), [aSection(['Start', 'B'], { title: 'Ends' }), aSection(['A'], { title: 'Middle' })]);

    expect(act).toThrow('sections "1. Ends" and "2. Middle" overlap');
  });

  test('should name the two sections when only the room for the text makes the boxes overlap', () => {
    const act = () => draw(aFork(), [aSection(['Start']), aSection(['A'], { title: 'Up' }), aSection(['B'], { title: 'Down', text: 'word '.repeat(28).trim() })]);

    expect(act).toThrow('sections "2. Up" and "3. Down" overlap');
  });
});
