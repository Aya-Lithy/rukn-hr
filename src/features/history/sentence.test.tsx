import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFormat } from '@/i18n/format';
import type { Locale } from '@/i18n/routing';
import type { HistoryEntry } from '@/server/history/queries';
import { historyEvents, translator } from '../../../tests/messages';
import { getSentence } from './sentence';

const reader = vi.hoisted((): { locale: Locale } => ({ locale: 'en' }));

// Both ask Next.js who is reading. Here the test says so.
vi.mock('next-intl/server', () => ({
  getLocale: () => Promise.resolve(reader.locale),
  getTranslations: (namespace: string) => Promise.resolve(translator(reader.locale, namespace)),
}));
vi.mock('@/i18n/server', () => ({
  getFormat: () => Promise.resolve(createFormat(reader.locale, 'arab')),
  getNameOf: () =>
    Promise.resolve((one: { nameEn: string; nameAr: string }) =>
      reader.locale === 'ar' ? one.nameAr : one.nameEn,
    ),
}));

const rana = { id: 'rana', nameEn: 'Rana Hossam', nameAr: 'رنا حسام', jobEn: 'Clerk', jobAr: 'موظفة' };
const holiday = { day: '2027-01-07', nameEn: 'Christmas', nameAr: 'عيد الميلاد' };
const leave = { kind: 'annual', start: '2027-01-03', end: '2027-01-05', days: 3 };

/** What the server writes down with each event. */
const details: Record<(typeof historyEvents)[number], HistoryEntry['details']> = {
  'company.created': {},
  'company.updated': {},
  'holiday.yearAdded': { year: 2028 },
  'holiday.added': holiday,
  'holiday.confirmed': { ...holiday, to: '2027-01-07' },
  'holiday.moved': { ...holiday, to: '2027-01-10' },
  'holiday.removed': holiday,
  'holiday.changeUndone': holiday,
  'person.added': {},
  'person.updated': {},
  'person.confirmed': {},
  'person.contractRenewed': { until: '2027-12-31' },
  'person.contractOpen': {},
  'person.fileReceived': { item: 'medicalCheck' },
  'person.fileTakenBack': { item: 'medicalCheck' },
  'person.left': { date: '2027-01-31' },
  'person.returned': {},
  'person.changeUndone': {},
  'access.invited': { role: 'manager' },
  'access.joined': {},
  'access.changed': { role: 'admin' },
  'access.removed': {},
  'pay.changed': { from: '2027-01-01', pay: 1_200_000, before: 1_020_000, reason: 'yearly' },
  'pay.changeUndone': { from: '2027-01-01' },
  'pay.itemSet': { month: '2027-01', kind: 'bonus', value: 50_000 },
  'payroll.approved': { month: '2026-12', people: 24, net: 30_000_000 },
  'leave.asked': leave,
  'leave.recorded': leave,
  'leave.approved': leave,
  'leave.declined': leave,
  'leave.reopened': leave,
  'leave.cancelled': leave,
  'leave.adjusted': { year: 2027, days: -2, reason: 'Counted twice' },
};

async function tell(
  locale: Locale,
  event: HistoryEntry['event'],
  own = details[event],
  subject: HistoryEntry['subject'] = rana,
) {
  reader.locale = locale;
  const sentence = await getSentence();
  const entry: HistoryEntry = {
    id: 1,
    at: '2026-12-30T08:00:00.000Z',
    day: '2026-12-30',
    event,
    actor: null,
    subject,
    details: own,
  };
  const { container, unmount } = render(<p>{sentence(entry)}</p>);
  const told = { text: container.textContent, bold: container.querySelector('strong')?.textContent };
  unmount();
  // Marks for the direction of the text are not something to read.
  return { ...told, text: told.text.replace(/[\u061c\u200e\u200f\u2066-\u2069]/g, '') };
}

afterEach(() => {
  reader.locale = 'en';
});

describe.each(['en', 'ar'] as const)('the history in words (%s)', (locale) => {
  it.each(historyEvents)('%s is a full sentence', async (event) => {
    const { text, bold } = await tell(locale, event);
    // A missing value leaves two spaces, or a space or a colon before the end.
    expect(text).not.toMatch(/\s\s|\s[.,،:]|[:،,]\.|[{}<>]|NaN|undefined|Invalid|^\s|\s$/);
    expect(text).toMatch(/\.$/);
    if (/^(person|access|pay|leave)\./.test(event))
      expect(bold).toBe(locale === 'ar' ? rana.nameAr : rana.nameEn);
    if (locale === 'ar') expect(text).not.toMatch(/[0-9]/);
  });
});

describe('the words of an entry', () => {
  it('tell the first pay without a pay from before', async () => {
    const { text } = await tell('en', 'pay.changed', {
      from: '2027-01-01',
      pay: 1_200_000,
      before: 0,
      reason: 'hired',
    });
    expect(text).toMatch(/^The pay of Rana Hossam is .*12,000.* from .*2027\.$/);
  });

  it('show an amount for a bonus and hours for overtime', async () => {
    expect((await tell('en', 'pay.itemSet')).text).toMatch(/^Bonus for Rana Hossam in January 2027: .*500/);
    const hours = await tell('en', 'pay.itemSet', { month: '2027-01', kind: 'overtimeDay', value: 4 });
    expect(hours.text).toBe('Overtime by day for Rana Hossam in January 2027: 4 hours.');
  });

  it('show whether days were added or taken', async () => {
    expect((await tell('en', 'leave.adjusted')).text).toMatch(/2027 balance .* by [-−]2\.$/);
    expect((await tell('en', 'leave.adjusted', { year: 2027, days: 3 })).text).toMatch(/ by \+3\.$/);
  });

  it('still make sense when the person is no longer known', async () => {
    expect((await tell('en', 'person.updated', {}, null)).bold).toBe('Someone who has left');
  });
});
