// The functions of the Code nodes of lead-intake.workflow.ts, tested by lead-intake.code.test.ts.
// Each one runs inside n8n from its source text: it imports no value and uses nothing outside its own body.
import type { AllItemsContext, Item } from '#common/workflow';

/** One form submission in, one qualified lead out: the submission, cleaned, with its `emailCheck` and its `route`. */
export function qualifyLead({ $, $input }: AllItemsContext): Item[] {
  // The budget, in the currency the lead typed, from which a lead goes to sales.
  const SALES_BUDGET = 5000;
  // The codes of the DNS answer: its status, and the type of its MX records.
  const DNS_OK = 0;
  const DNS_NO_SUCH_DOMAIN = 3;
  const MX = 15;

  const form = $('Contact form').first().json as Partial<Record<'name' | 'email' | 'budget' | 'message', string | number | null>>;
  const lookup = $input.first().json;

  // `valid` when the domain can receive mail, `invalid` when it cannot, `unknown` when the lookup does not tell. A
  // failed lookup has no Status, whatever its error looks like.
  function checkEmail(): 'valid' | 'invalid' | 'unknown' {
    if (lookup.Status === DNS_NO_SUCH_DOMAIN) {
      return 'invalid';
    }
    const answers = Array.isArray(lookup.Answer) ? (lookup.Answer as { type?: unknown; data?: unknown }[]) : [];
    const mailServers = answers.filter((answer) => answer.type === MX);
    if (lookup.Status !== DNS_OK || mailServers.length === 0) {
      return 'unknown';
    }
    // The null MX, `0 .`, is how a domain says it receives no mail.
    return mailServers.some((server) => !/^\d+\s+\.$/.test(String(server.data).trim())) ? 'valid' : 'invalid';
  }

  // `5 000 €` is 5000, `10k` is 10000, and `null` is a budget with no number, or several.
  function parseBudget(text: string): number | null {
    const numbers = [...text.matchAll(/(\d[\d\s.,]*)(k?)/gi)];
    const [match] = numbers;
    if (match === undefined || numbers.length > 1) {
      return null;
    }
    // A space, a comma or a dot before exactly 3 digits separates thousands; any other comma or dot is a decimal.
    const digits = match[1].replace(/[\s.,]+$/, '');
    const parts = /^(\d{1,3}(?:\s\d{3})+|\d+(?:[.,]\d{3})*)(?:[.,](\d{1,2}|\d{4,}))?$/.exec(digits);
    if (parts === null) {
      return null;
    }
    const amount = Number(`${parts[1].replace(/\D/g, '')}.${parts[2] ?? '0'}`);
    return match[2] === '' ? amount : amount * 1000;
  }

  const budget = parseBudget(String(form.budget ?? ''));
  const emailCheck = checkEmail();
  const budgetRoute = budget !== null && budget >= SALES_BUDGET ? 'sales' : 'nurture';

  return [
    {
      json: {
        name: form.name,
        email: String(form.email ?? '').trim().toLowerCase(),
        budget,
        message: form.message,
        emailCheck,
        route: emailCheck === 'invalid' ? 'spam' : budgetRoute,
      },
    },
  ];
}
