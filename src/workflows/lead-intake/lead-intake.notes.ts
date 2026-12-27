// The notes shown in n8n around the nodes of lead-intake.workflow.ts, which imports them as its `notes`: the overview, then
// one numbered box per section. sdkWorkflow() numbers, colors and places them.
import type { WorkflowNotes } from '#common/workflow';

export default {
  overview: {
    title: 'Lead intake',
    text: 'Sorts the people who fill in the contact form, so the sales team only hears from serious leads. It starts when someone sends the form. Each person sees the ending that fits them: sales, nurture or spam.',
  },
  sections: [
    { title: 'Receive the lead', text: 'Someone sends the contact form.', nodes: ['Contact form'] },
    {
      title: 'Qualify the lead',
      text: 'Checks that the email address can receive mail, then reads the budget to choose a route.',
      nodes: ['Check email domain', 'Qualify lead'],
    },
    {
      title: 'Show the right ending',
      text: 'Each route ends the form with its own message: sales, nurture or spam.',
      nodes: ['Route', 'Sales ending', 'Nurture ending', 'Spam ending'],
    },
  ],
} satisfies WorkflowNotes;
