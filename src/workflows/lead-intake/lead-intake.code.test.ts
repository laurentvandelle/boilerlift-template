import { describe, expect, test } from 'vitest';
import type { AllItemsContext, Json } from '#common/workflow';
import { qualifyLead } from './lead-intake.code.ts';

const VALID_DOMAIN = { Status: 0, Answer: [{ name: 'gmail.com.', type: 15, TTL: 300, data: '5 gmail-smtp-in.l.google.com.' }] };
const MISSING_DOMAIN = { Status: 3 };
const NULL_MX = { Status: 0, Answer: [{ name: 'example.com.', type: 15, TTL: 300, data: '0 .' }] };
const NO_MX = { Status: 0 };
const FAILED_LOOKUP = { error: { message: 'Bad request' } };

/** The lead `qualifyLead` outputs for a form submission and a DNS answer: each test sets only the fields it is about. */
function qualify(form: Json, lookup: Json = VALID_DOMAIN): Json | undefined {
  const submission = { name: 'Ada', email: 'ada.fake@gmail.com', budget: '10k', message: 'A new website', ...form };
  const context = {
    $: () => ({ first: () => ({ json: submission }) }),
    $input: { first: () => ({ json: lookup }) },
  } as unknown as AllItemsContext;
  return qualifyLead(context)[0]?.json;
}

describe('qualifyLead', () => {
  test('should output the whole lead when the form is complete', () => {
    const form = { name: 'Ada', email: ' Ada.Fake@Gmail.com ', budget: '10k', message: 'A new website' };

    const lead = qualify(form);

    expect(lead).toEqual({
      name: 'Ada',
      email: 'ada.fake@gmail.com',
      budget: 10_000,
      message: 'A new website',
      emailCheck: 'valid',
      route: 'sales',
    });
  });

  test('should send the lead to sales when the budget is 5,000', () => {
    const form = { budget: '5000' };

    const lead = qualify(form);

    expect(lead).toMatchObject({ emailCheck: 'valid', route: 'sales' });
  });

  test('should send the lead to nurture when the budget is 4,000', () => {
    const form = { budget: '4000' };

    const lead = qualify(form);

    expect(lead).toMatchObject({ emailCheck: 'valid', route: 'nurture' });
  });

  test.each(['', undefined, 'not sure yet', '3k-6k', '5000 or 6000'])('should send the lead to nurture when the budget is %j', (budget) => {
    const form = { budget };

    const lead = qualify(form);

    expect(lead).toMatchObject({ budget: null, route: 'nurture' });
  });

  test.each([
    ['5 000 €', 5000],
    ['5\u202f000 €', 5000],
    ['10k', 10_000],
    ['10 K€', 10_000],
    ['5,000', 5000],
    ['5.000', 5000],
    ['1.5k', 1500],
    ['1,5k', 1500],
    ['$1,234.56', 1234.56],
    ['1.234.567,8', 1_234_567.8],
    ['5000.', 5000],
  ])('should read the budget when it is typed as %j', (budget, expected) => {
    const form = { budget };

    const lead = qualify(form);

    expect(lead?.budget).toBe(expected);
  });

  test.each([
    ['does not exist', MISSING_DOMAIN],
    ['only has a null MX', NULL_MX],
  ])('should send the lead to spam when the email domain %s', (_case, lookup) => {
    const form = { budget: '10k' };

    const lead = qualify(form, lookup);

    expect(lead).toMatchObject({ emailCheck: 'invalid', route: 'spam' });
  });

  test.each([
    ['the email domain has no MX record', NO_MX],
    ['the lookup failed', FAILED_LOOKUP],
    ['the DNS server failed', { Status: 2 }],
  ])('should route the lead on its budget when %s', (_case, lookup) => {
    const budgets = ['10k', '1k'];

    const leads = budgets.map((budget) => qualify({ budget }, lookup));

    expect(leads).toMatchObject([
      { emailCheck: 'unknown', route: 'sales' },
      { emailCheck: 'unknown', route: 'nurture' },
    ]);
  });

  test('should mark the email valid when a real MX record follows another record', () => {
    const lookup = { Status: 0, Answer: [{ type: 5, data: 'mail.example.net.' }, { type: 15, data: '10 mx.example.net.' }] };

    const lead = qualify({}, lookup);

    expect(lead?.emailCheck).toBe('valid');
  });
});
