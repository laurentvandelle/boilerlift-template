// The workflow tests of lead-intake.workflow.ts. `npm run test:workflows` runs them on n8n: each call builds a temporary
// workflow from that file, runs it, then removes it. The draft and the published version are never touched, and nothing
// leaves n8n: runWorkflowTest refuses a node that may reach outside it without a mock or a failure.
// `npm test` and `npm run verify` leave this file out. Committed with the project: fake data only.
import { describe, expect, test } from 'vitest';
import { runWorkflowTest, type WorkflowTestOptions } from '#common/workflow-test';
import leadIntake from './lead-intake.workflow.ts';

const LEAD = { name: 'Ada Example', email: 'ada.fake.lead@gmail.com', budget: '10k', message: 'We need a new website.' };

/** What Check email domain does in a run: it outputs a DNS answer, or it fails. */
const VALID_DOMAIN = lookupGives({ Status: 0, Answer: [{ name: 'gmail.com.', type: 15, TTL: 300, data: '5 gmail-smtp-in.l.google.com.' }] });
const MISSING_DOMAIN = lookupGives({ Status: 3 });
const FAILED_LOOKUP = { failures: { 'Check email domain': '400 - Bad Request' } };

function lookupGives(answer: Record<string, unknown>) {
  return { mocks: { 'Check email domain': [answer] } };
}

/** Runs lead-intake on one form submission. */
function submit(form: Record<string, unknown>, { mocks, failures }: Pick<WorkflowTestOptions, 'mocks' | 'failures'>) {
  return runWorkflowTest(leadIntake, {
    trigger: 'Contact form',
    input: [form],
    mocks: {
      ...mocks,
      // An n8n Form node only runs after a real form, which the temporary workflow replaces.
      'Sales ending': [{ ending: 'sales' }],
      'Nurture ending': [{ ending: 'nurture' }],
      'Spam ending': [{ ending: 'spam' }],
    },
    failures,
  });
}

describe('lead-intake workflow', () => {
  test('should send the lead to sales when its email domain is valid and its budget is high', async () => {
    const form = LEAD;

    const run = await submit(form, VALID_DOMAIN);

    expect(run.error).toBeUndefined();
    expect(run.nodes['Qualify lead']?.output).toMatchObject([{ emailCheck: 'valid', route: 'sales' }]);
    expect(run.nodes['Sales ending']?.output).toEqual([{ ending: 'sales' }]);
  });

  test('should send the lead to nurture when its budget is low', async () => {
    const form = { ...LEAD, budget: '1k' };

    const run = await submit(form, VALID_DOMAIN);

    expect(run.error).toBeUndefined();
    expect(run.nodes['Qualify lead']?.output).toMatchObject([{ emailCheck: 'valid', route: 'nurture' }]);
    expect(run.nodes['Nurture ending']?.output).toEqual([{ ending: 'nurture' }]);
  });

  test('should send the lead to spam when its email domain does not exist', async () => {
    const form = LEAD;

    const run = await submit(form, MISSING_DOMAIN);

    expect(run.error).toBeUndefined();
    expect(run.nodes['Qualify lead']?.output).toMatchObject([{ emailCheck: 'invalid', route: 'spam' }]);
    expect(run.nodes['Spam ending']?.output).toEqual([{ ending: 'spam' }]);
  });

  test('should keep the lead with an unknown email check when the domain lookup fails', async () => {
    const form = LEAD;

    const run = await submit(form, FAILED_LOOKUP);

    expect(run.error).toBeUndefined();
    expect(run.nodes['Qualify lead']?.output).toMatchObject([{ emailCheck: 'unknown', route: 'sales' }]);
    expect(run.nodes['Sales ending']?.output).toEqual([{ ending: 'sales' }]);
  });

  test('should send the lead to nurture when the form is empty', async () => {
    const form = {};

    const run = await submit(form, FAILED_LOOKUP);

    expect(run.error).toBeUndefined();
    expect(run.nodes['Qualify lead']?.output).toMatchObject([{ email: '', budget: null, emailCheck: 'unknown', route: 'nurture' }]);
    expect(run.nodes['Nurture ending']?.output).toEqual([{ ending: 'nurture' }]);
  });
});
