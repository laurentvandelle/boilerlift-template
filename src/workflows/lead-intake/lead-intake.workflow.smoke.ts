// The smoke test of lead-intake.workflow.ts. `npx lift smoke --id <id> -t prod --yes`, with the n8n id
// boilerlift.lock.json records for lead-intake once it is deployed, runs the workflow on a smoke temp workflow built
// from that file, with `input` as what the form outputs, then checks the output of the nodes of `expected`. The real
// workflow, its draft and its published version are never touched, and the temp workflow is removed after the run.
// `lift publish` runs it before it publishes the draft. Committed with the project: fake data only.
// Check email domain has no mock: it really asks the public DNS about gmail.com, so this test fails unless the lookup
// works. The endings have one: an n8n Form node only runs after a real form, which the smoke temp workflow replaces.
import { defineSmoke } from 'boilerlift';

export default defineSmoke({
  trigger: 'Contact form',
  input: [{ name: 'Ada Example', email: 'ada.fake.lead@gmail.com', budget: '10k', message: 'We need a new website.' }],
  mocks: {
    'Sales ending': [{ ending: 'sales' }],
    'Nurture ending': [{ ending: 'nurture' }],
    'Spam ending': [{ ending: 'spam' }],
  },
  expected: {
    'Qualify lead': [{ email: 'ada.fake.lead@gmail.com', budget: 10_000, emailCheck: 'valid', route: 'sales' }],
    'Sales ending': [{ ending: 'sales' }],
  },
});
