// A contact form that qualifies its leads: it checks that the domain of the email can receive mail, reads the budget,
// and shows one ending per route (sales, nurture, spam). Its stable name is the file name: `lead-intake`.
// Built with the n8n Workflow SDK: node() and trigger() describe the nodes, .add(), .to() and .onCase() connect them,
// and sdkWorkflow() adds the notes, the pin data and the settings. The SDK sets the node ids and lays the nodes out.
import { node, switchCase, trigger, workflow } from '@n8n/workflow-sdk';
import { code, sdkWorkflow } from '#common/workflow';
import { qualifyLead } from './lead-intake.code.ts';
import notes from './lead-intake.notes.ts';
import pinData from './lead-intake.pin-data.ts';

const contactForm = trigger({
  type: 'n8n-nodes-base.formTrigger',
  version: 2.5,
  config: {
    name: 'Contact form',
    parameters: {
      formTitle: 'Contact us',
      formDescription: 'Tell us about your project.',
      formFields: {
        values: [
          { fieldName: 'name', fieldLabel: 'Name', fieldType: 'text' },
          { fieldName: 'email', fieldLabel: 'Email', fieldType: 'email', requiredField: true },
          { fieldName: 'budget', fieldLabel: 'Budget', fieldType: 'text', placeholder: 'e.g. 5,000 or 10k' },
          { fieldName: 'message', fieldLabel: 'Message', fieldType: 'textarea' },
        ],
      },
      options: {},
    },
    // The id in the form's address. Without it, the SDK draws a new one at each deploy, and the address changes.
    webhookId: 'f856c739-edf8-4ca0-9b62-a2df70ab9f52',
  },
});

// A free public DNS lookup, with no account or key: which servers receive the mail of the email's domain?
const checkEmailDomain = node({
  type: 'n8n-nodes-base.httpRequest',
  version: 4.4,
  config: {
    name: 'Check email domain',
    parameters: {
      url: 'https://dns.google/resolve',
      sendQuery: true,
      queryParameters: {
        parameters: [
          // Only what follows the @, never the full address. A malformed email sends nothing, and the lookup fails.
          { name: 'name', value: "={{ String($json.email ?? '').trim().match(/^[^\\s@]+@([^\\s@]+)$/)?.[1] ?? '' }}" },
          { name: 'type', value: 'MX' },
        ],
      },
      // In milliseconds: the person who sent the form is waiting for its ending.
      options: { timeout: 5000 },
    },
    // A failed lookup does not lose the lead: Qualify lead receives the error, and routes the lead on its budget.
    onError: 'continueRegularOutput',
  },
});

const qualifyLeadNode = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  // qualifyLead from lead-intake.code.ts, run once for the form submission.
  config: { name: 'Qualify lead', parameters: { ...code(qualifyLead) } },
});

const route = switchCase({
  version: 3.4,
  config: {
    name: 'Route',
    // One output per route, in this order: .onCase() below connects each one to its ending.
    parameters: { rules: { values: [routeIs('sales'), routeIs('nurture'), routeIs('spam')] }, options: {} },
  },
});

const salesEnding = ending('Sales ending', "Thank you, let's talk", 'Our sales team will contact you shortly.');
const nurtureEnding = ending('Nurture ending', 'Thank you for your message', 'We will keep in touch with ideas for your project.');
const spamEnding = ending('Spam ending', 'We could not verify your email', 'Please check your email address and send the form again.');

/** The rule of the Switch output that takes the leads of one route. */
function routeIs(name: string) {
  return {
    outputKey: name,
    renameOutput: true,
    conditions: {
      options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 3 },
      conditions: [{ leftValue: '={{ $json.route }}', rightValue: name, operator: { type: 'string', operation: 'equals' } }],
      combinator: 'and',
    },
  };
}

/** The last page of the form, for the leads of one route. */
function ending(name: string, completionTitle: string, completionMessage: string) {
  return node({
    type: 'n8n-nodes-base.form',
    version: 2.5,
    config: { name, parameters: { operation: 'completion', respondWith: 'text', completionTitle, completionMessage, options: {} } },
  });
}

export default sdkWorkflow(
  workflow('lead-intake', 'Lead intake')
    .add(contactForm)
    .to(checkEmailDomain)
    .to(qualifyLeadNode)
    .to(route)
    .onCase(0, salesEnding)
    .onCase(1, nurtureEnding)
    .onCase(2, spamEnding),
  {
    // The overview note and the numbered sections shown in n8n, from lead-intake.notes.ts.
    notes,
    // The form's pinned submission, from lead-intake.pin-data.ts: the n8n editor runs the workflow on it.
    pinData,
    settings: { executionOrder: 'v1' },
  },
);
