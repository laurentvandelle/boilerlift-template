// The notes files (`<name>.notes.ts`), which every workflow must have and pass to sdkWorkflow(). unnotedWorkflows() names
// the workflows that do not: `npm run verify` fails on them (workflow-notes.test.ts). It loads each workflow file, as `lift`
// does, so it also names the ones whose notes sdkWorkflow() refuses. It needs no n8n.
import { existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { workflowFiles } from './workflow-tests.ts';

/** One line per workflow whose notes file is missing, refused, or not passed to sdkWorkflow(), by path from the project root. */
export async function unnotedWorkflows(root: string): Promise<string[]> {
  const problems = await Promise.all(workflowFiles(root).map((workflow) => notesProblem(root, workflow)));
  return problems.filter((problem) => problem !== undefined);
}

async function notesProblem(root: string, workflow: string): Promise<string | undefined> {
  const file = workflow.replace(/\.workflow\.ts$/, '.notes.ts');
  if (!existsSync(join(root, file))) {
    return `${file} is missing`;
  }
  try {
    const notes = await load<{ overview: { text: string } }>(join(root, file));
    const { nodes } = await load<{ nodes: { name: string; parameters: { content?: string } }[] }>(join(root, workflow));
    const overview = nodes.find(({ name }) => name === 'Note: overview')?.parameters.content;
    return overview?.includes(notes.overview.text) ? undefined : `${workflow} does not pass ${basename(file)} to sdkWorkflow() as its notes`;
  } catch (error) {
    return `${workflow}: ${error instanceof Error ? error.message : String(error)}`;
  }
}

/** The default export of a file. */
async function load<T>(path: string): Promise<T> {
  return ((await import(pathToFileURL(path).href)) as { default: T }).default;
}
