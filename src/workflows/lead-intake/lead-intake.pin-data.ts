// The pin data of lead-intake.workflow.ts: node name → the items pinned as its output in n8n, to test the workflow there
// without running the node. Committed with the project: fake data only, never a secret, a token or personal data.
// Unpin Contact form in the n8n editor to see the form itself. The address is at gmail.com because its domain is really
// looked up: example.com receives no mail, so that lead would be spam.
export default {
  'Contact form': [
    {
      json: {
        name: 'Ada Example',
        email: 'ada.fake.lead@gmail.com',
        budget: '10k',
        message: 'We need a new website.',
        submittedAt: '2026-01-15T09:00:00.000+00:00',
        formMode: 'test',
      },
    },
  ],
} satisfies Record<string, unknown[]>;
