/**
 * Where each rule comes from. Every number that Rukn explains points at one of these.
 *
 * The labour law articles were read in the Official Gazette, not in a summary: summaries disagree.
 * See docs/law.md for the reading notes.
 */
const GAZETTE = 'https://faolex.fao.org/docs/pdf/egy238132.pdf';

export const sources = {
  'labour.2': { law: 'labour', article: 2, url: GAZETTE },
  'labour.12': { law: 'labour', article: 12, url: GAZETTE },
  'labour.54': { law: 'labour', article: 54, url: GAZETTE },
  'labour.62': { law: 'labour', article: 62, url: GAZETTE },
  'labour.88': { law: 'labour', article: 88, url: GAZETTE },
  'labour.90': { law: 'labour', article: 90, url: GAZETTE },
  'labour.92': { law: 'labour', article: 92, url: GAZETTE },
  'labour.113': { law: 'labour', article: 113, url: GAZETTE },
  'labour.121': { law: 'labour', article: 121, url: GAZETTE },
  'labour.124': { law: 'labour', article: 124, url: GAZETTE },
  'labour.125': { law: 'labour', article: 125, url: GAZETTE },
  'labour.126': { law: 'labour', article: 126, url: GAZETTE },
  'labour.128': { law: 'labour', article: 128, url: GAZETTE },
  'labour.130': { law: 'labour', article: 130, url: GAZETTE },
  'labour.131': { law: 'labour', article: 131, url: GAZETTE },
  insurance: { law: 'insurance', url: 'https://www.nosi.gov.eg/ar/News/Pages/2026-12-22.aspx' },
  'income-tax': {
    law: 'incomeTax',
    article: 8,
    url: 'https://www.deloitte.com/middle-east/en/services/tax/perspectives/amendment-to-tax-brackets-and-annual-personal-exemption.html',
  },
  'tax-method': {
    law: 'taxMethod',
    url: 'https://www.eta.gov.eg/sites/default/files/2026-05/faqs-payroll-system-v4.pdf',
  },
  'martyrs-fund': {
    law: 'martyrsFund',
    url: 'https://taxsummaries.pwc.com/egypt/individual/other-taxes',
  },
  'minimum-wage': { law: 'minimumWage', url: 'https://youm7.com/7619636' },
} as const satisfies Record<string, { law: string; article?: number; url: string }>;

export type SourceId = keyof typeof sources;
