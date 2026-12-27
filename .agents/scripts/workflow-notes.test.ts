import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { unnotedWorkflows } from './workflow-notes.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const NOTES = "export default { overview: { title: 'Orders', text: 'Files each order.' }, sections: [] };";

/** What sdkWorkflow() gives, cut to what the check reads. */
const WITH_NOTES = "import notes from './orders.notes.ts';\nexport default { nodes: [{ name: 'Note: overview', parameters: { content: `## Orders\\n\\n${notes.overview.text}` } }] };";

/** A project whose only workflow is `orders`, with these texts as its workflow file and its notes file. */
function ordersProject(workflow: string, notes?: string): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'workflow-notes-')));
  const folder = join(root, 'src/workflows/orders');
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'orders.workflow.ts'), workflow);
  if (notes !== undefined) {
    writeFileSync(join(folder, 'orders.notes.ts'), notes);
  }
  return root;
}

describe('the workflows of this project', () => {
  test('should each pass a valid notes file to sdkWorkflow(): see src/workflows/AGENTS.md', async () => {
    const result = await unnotedWorkflows(ROOT);

    expect(result).toEqual([]);
  });
});

describe('unnotedWorkflows', () => {
  test('should report nothing when the workflow shows its notes file', async () => {
    const root = ordersProject(WITH_NOTES, NOTES);

    const result = await unnotedWorkflows(root);

    expect(result).toEqual([]);
  });

  test('should name the file when a workflow has no notes file', async () => {
    const root = ordersProject('export default { nodes: [] };');

    const result = await unnotedWorkflows(root);

    expect(result).toEqual(['src/workflows/orders/orders.notes.ts is missing']);
  });

  test.each([
    ['no notes', 'export default { nodes: [] };'],
    ['other notes', "export default { nodes: [{ name: 'Note: overview', parameters: { content: 'Something else' } }] };"],
  ])('should name the workflow when it shows %s', async (_case, workflow) => {
    const root = ordersProject(workflow, NOTES);

    const result = await unnotedWorkflows(root);

    expect(result).toEqual(['src/workflows/orders/orders.workflow.ts does not pass orders.notes.ts to sdkWorkflow() as its notes']);
  });

  test('should give the error when the workflow refuses its notes', async () => {
    const root = ordersProject("throw new Error('\"Gone\": the workflow has no node of that name');", NOTES);

    const result = await unnotedWorkflows(root);

    expect(result).toEqual(['src/workflows/orders/orders.workflow.ts: "Gone": the workflow has no node of that name']);
  });
});
