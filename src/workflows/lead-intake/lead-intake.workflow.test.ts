// The workflow tests of lead-intake.workflow.ts. `npm run test:workflows` runs them for real on n8n: each call builds a
// temporary workflow from that file, runs it, then removes it. The draft and the published version are never touched.
// `npm test` and `npm run verify` leave this file out. Committed with the project: fake data only.
// The three tests send the same lead. Only the mock of Check email domain changes: it stands in for the DNS answer, so
// a test can have a domain that does not exist, or a lookup that fails, whenever it runs.
import { runTemporaryWorkflow } from 'boilerlift/testing';
import { describe, expect, test } from 'vitest';
import leadIntake from './lead-intake.workflow.ts';

/** Runs lead-intake on one lead with a budget of 10k, with `domainCheck` as what Check email domain outputs. */
function runWith(domainCheck: Record<string, unknown>) {
  return runTemporaryWorkflow(leadIntake, {
    target: 'prod',
    trigger: 'Contact form',
    input: [{ name: 'Ada Example', email: 'ada.fake.lead@gmail.com', budget: '10k', message: 'We need a new website.' }],
    mocks: {
      'Check email domain': [domainCheck],
      // An n8n Form node only runs after a real form, which the temporary workflow replaces.
      'Sales ending': [{ ending: 'sales' }],
      'Nurture ending': [{ ending: 'nurture' }],
      'Spam ending': [{ ending: 'spam' }],
    },
  });
}

describe('lead-intake workflow', () => {
  test('should send the lead to sales when its email domain is valid', async () => {
    const domainCheck = { Status: 0, Answer: [{ name: 'gmail.com.', type: 15, TTL: 300, data: '5 gmail-smtp-in.l.google.com.' }] };

    const run = await runWith(domainCheck);

    expect(run.error).toBeUndefined();
    expect(run.nodes['Qualify lead']?.output).toMatchObject([{ emailCheck: 'valid', route: 'sales' }]);
    expect(run.nodes['Sales ending']?.output).toEqual([{ ending: 'sales' }]);
  });

  test('should send the lead to spam when its email domain does not exist', async () => {
    const domainCheck = { Status: 3 };

    const run = await runWith(domainCheck);

    expect(run.error).toBeUndefined();
    expect(run.nodes['Qualify lead']?.output).toMatchObject([{ emailCheck: 'invalid', route: 'spam' }]);
    expect(run.nodes['Spam ending']?.output).toEqual([{ ending: 'spam' }]);
  });

  test('should send the lead to sales with an unknown email check when the lookup failed', async () => {
    const domainCheck = { error: { message: '400 - Bad Request', name: 'AxiosError', code: 'ERR_BAD_REQUEST', status: 400 } };

    const run = await runWith(domainCheck);

    expect(run.error).toBeUndefined();
    expect(run.nodes['Qualify lead']?.output).toMatchObject([{ emailCheck: 'unknown', route: 'sales' }]);
    expect(run.nodes['Sales ending']?.output).toEqual([{ ending: 'sales' }]);
  });
});
