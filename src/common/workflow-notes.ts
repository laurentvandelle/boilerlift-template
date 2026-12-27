// The sticky notes of a workflow, drawn from its notes file (`<name>.notes.ts`): the overview note, and one numbered box
// per section around its nodes. sdkWorkflow() calls drawNotes() on the JSON the SDK laid out: the nodes stay where they
// are, and a note that cannot be drawn cleanly around them is an error, never a mess on the canvas.
import { getWorkflowNodeDimensions, GRID_SIZE, sticky, type WorkflowJSON } from '@n8n/workflow-sdk';
import type { WorkflowNode } from 'boilerlift';

/** A named group of nodes, drawn as one box around them. Its number comes from its place in the notes file. */
export interface Section {
  /** 40 characters at most, without a number. */
  title: string;
  /** One sentence, 140 characters at most. */
  text: string;
  /** The names of its nodes, as in the workflow file. */
  nodes: readonly string[];
}

/** The default export of `<name>.notes.ts`. */
export interface WorkflowNotes {
  /** The note left of the workflow: 2 to 3 sentences on its goal, what starts it and what it produces, 400 characters at most. */
  overview: { title: string; text: string };
  /** In the order the workflow runs. Every node belongs to exactly one. */
  sections: readonly Section[];
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const STICKY_NOTE = 'n8n-nodes-base.stickyNote';

/** The names note() gets: a node of the workflow cannot take one. */
const NOTE_NAME = /^Note: (overview|section \d+)$/;

const MAX_TITLE = 40;
const MAX_SECTION_TEXT = 140;
const MAX_OVERVIEW_TEXT = 400;

/** The n8n color numbers: one for the overview, the others for the sections in turn. */
const OVERVIEW_COLOR = 1;
const SECTION_COLORS = [2, 3, 4, 5, 6, 7];

const OVERVIEW_WIDTH = GRID_SIZE * 25;
/** Between the overview and the leftmost section. */
const OVERVIEW_GAP = GRID_SIZE * 4;
const SIDE_PADDING = GRID_SIZE * 2;
/** Room for the name n8n writes under a node, on two lines, and its subtitle. */
const BOTTOM_PADDING = GRID_SIZE * 4;

// The sizes of n8n's sticky notes, in pixels: `##` and `###` headings, paragraphs, and the padding around them. The line
// height and the character width are on the generous side, so the estimate errs on too much room.
const OVERVIEW_TITLE_SIZE = 24;
const SECTION_TITLE_SIZE = 16;
const TEXT_SIZE = 14;
const LINE_HEIGHT = 1.5;
const CHARACTER_WIDTH = 0.6;
const PARAGRAPH_MARGIN = 8;
const NOTE_PADDING = { x: 12, y: 8 };

/** The notes as n8n nodes, around the nodes of `json`. Throws one error that lists everything wrong with them. */
export function drawNotes(json: WorkflowJSON, { overview, sections }: WorkflowNotes): WorkflowNode[] {
  const titles = sections.map(({ title }, index) => `${index + 1}. ${title}`);
  refuse(json, [...textProblems(overview, sections), ...nodeProblems(json, sections)]);

  const nodes = nodeBoxes(json);
  const boxes = sections.map((section, index) => sectionBox(section, titles[index], nodes));
  refuse(json, overlapProblems(titles, boxes));

  // The layout goes from left to right, so the leftmost section is the one of the trigger.
  const first = boxes.reduce((left, box) => (box.x < left.x ? box : left));
  const overviewBox = {
    x: first.x - OVERVIEW_GAP - OVERVIEW_WIDTH,
    y: first.y,
    width: OVERVIEW_WIDTH,
    height: textHeight(overview.title, OVERVIEW_TITLE_SIZE, overview.text, OVERVIEW_WIDTH),
  };
  return [
    note('Note: overview', `## ${overview.title}\n\n${overview.text}`, OVERVIEW_COLOR, overviewBox),
    ...sections.map(({ text }, index) =>
      note(`Note: section ${index + 1}`, `### ${titles[index]}\n\n${text}`, SECTION_COLORS[index % SECTION_COLORS.length], boxes[index]),
    ),
  ];
}

function refuse({ name }: WorkflowJSON, problems: string[]): void {
  if (problems.length > 0) {
    throw new Error(`The notes of "${name}" cannot be drawn:\n- ${problems.join('\n- ')}`);
  }
}

function textProblems(overview: WorkflowNotes['overview'], sections: readonly Section[]): string[] {
  const check = (what: string, text: string, max: number): string[] => {
    if (text.trim() === '') {
      return [`${what} is empty`];
    }
    return text.length > max ? [`${what} has ${text.length} characters: ${max} at most`] : [];
  };
  return [
    ...check('the title of the overview', overview.title, MAX_TITLE),
    ...check('the text of the overview', overview.text, MAX_OVERVIEW_TEXT),
    ...sections.flatMap(({ title, text }, index) => [
      ...check(`the title of section ${index + 1}`, title, MAX_TITLE),
      ...check(`the text of section ${index + 1}`, text, MAX_SECTION_TEXT),
    ]),
  ];
}

/** Every node belongs to exactly one section, and every section holds nodes of the workflow. */
function nodeProblems(json: WorkflowJSON, sections: readonly Section[]): string[] {
  const names = new Set(json.nodes.map(({ name }) => name));
  const listed = sections.flatMap((section) => section.nodes);
  return [
    ...[...names].flatMap((name) => (name !== undefined && NOTE_NAME.test(name) ? [`"${name}" is the name of a note: rename the node`] : [])),
    ...(sections.length === 0 ? ['there is no section'] : []),
    ...sections.flatMap(({ title, nodes }) => (nodes.length === 0 ? [`section "${title}" has no node`] : [])),
    ...[...new Set(listed)].filter((name) => !names.has(name)).map((name) => `"${name}": the workflow has no node of that name`),
    ...[...names].flatMap((name) => {
      const count = listed.filter((node) => node === name).length;
      if (count === 1) {
        return [];
      }
      return [count === 0 ? `"${name}" is in no section` : `"${name}" is listed ${count} times: a node belongs to exactly one section`];
    }),
  ];
}

/** A box that covers a node of another section also overlaps the box of that section: one check finds both. */
function overlapProblems(titles: string[], boxes: Box[]): string[] {
  return boxes.flatMap((a, index) =>
    boxes.slice(index + 1).flatMap((b, offset) =>
      a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
        ? [`sections "${titles[index]}" and "${titles[index + 1 + offset]}" overlap: put nodes n8n shows one above the other in the same section, or shorten the texts`]
        : [],
    ),
  );
}

function nodeBoxes(json: WorkflowJSON): Map<string, Box> {
  const sizes = getWorkflowNodeDimensions(json);
  return new Map(
    json.nodes.flatMap(({ name = '', position: [x, y] }) => {
      const size = sizes.get(name);
      return size === undefined ? [] : [[name, { x, y, ...size }] as const];
    }),
  );
}

/** The box around the nodes of a section, extended upward by the room its text needs above them. */
function sectionBox({ text, nodes }: Section, title: string, boxes: ReadonlyMap<string, Box>): Box {
  const around = nodes.flatMap((name) => boxes.get(name) ?? []);
  const x = Math.min(...around.map((box) => box.x)) - SIDE_PADDING;
  const top = Math.min(...around.map((box) => box.y));
  const width = Math.max(...around.map((box) => box.x + box.width)) + SIDE_PADDING - x;
  const bottom = Math.max(...around.map((box) => box.y + box.height)) + BOTTOM_PADDING;
  const header = textHeight(title, SECTION_TITLE_SIZE, text, width);
  return { x, y: top - header, width, height: bottom - top + header };
}

/** The height of a title and its text in a note of that width, rounded up to the grid. */
function textHeight(title: string, titleSize: number, text: string, width: number): number {
  const height = (content: string, size: number): number =>
    lineCount(content, (width - 2 * NOTE_PADDING.x) / (size * CHARACTER_WIDTH)) * size * LINE_HEIGHT + PARAGRAPH_MARGIN;
  return Math.ceil((2 * NOTE_PADDING.y + height(title, titleSize) + height(text, TEXT_SIZE)) / GRID_SIZE) * GRID_SIZE;
}

/** The lines `text` takes when it wraps between words, and inside a word longer than a line. */
function lineCount(text: string, charactersPerLine: number): number {
  const max = Math.max(1, Math.floor(charactersPerLine));
  return text.split('\n').reduce((total, paragraph) => {
    let lines = 1;
    let used = 0;
    for (const word of paragraph.split(/\s+/)) {
      const length = widthOf(word);
      if (used > 0 && used + 1 + length <= max) {
        used += 1 + length;
        continue;
      }
      const own = Math.max(1, Math.ceil(length / max));
      lines += own - (used > 0 ? 0 : 1);
      used = length - (own - 1) * max;
    }
    return total + lines;
  }, 0);
}

/** In characters. Chinese, Japanese and Korean characters and emojis are about twice as wide as a letter. */
function widthOf(word: string): number {
  return [...word].reduce((width, character) => width + ((character.codePointAt(0) ?? 0) > 0x2e7f ? 2 : 1), 0);
}

/** One sticky note. Its name never changes from one deploy to the next: `lift diff` compares nodes by name. */
function note(name: string, content: string, color: number, { x, y, width, height }: Box): WorkflowNode {
  const { id, config } = sticky(content, { name, color, position: [x, y], width, height });
  return { id, name, type: STICKY_NOTE, typeVersion: 1, position: [x, y], parameters: { ...config.parameters } };
}
