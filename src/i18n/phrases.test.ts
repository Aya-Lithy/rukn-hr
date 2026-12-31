import { describe, expect, it } from 'vitest';
import type { IsoDate } from '@/domain/date';
import { fileItems, findDeadlines, type DeadlineFacts } from '@/domain/deadlines/find';
import { rulesFor } from '@/domain/law/rules';
import { leaveBalance, noUse } from '@/domain/leave/balance';
import { leaveEntitlement, type LeaveFacts } from '@/domain/leave/entitlement';
import type { LeaveKind } from '@/domain/leave/kinds';
import { reviewRequest, type RequestFacts } from '@/domain/leave/request';
import { egp } from '@/domain/money';
import { ordinaryMonth } from '@/domain/payroll/offer';
import { calculatePayslip, type PayInput } from '@/domain/payroll/payslip';
import type { Phrase, Quantity, Working } from '@/domain/working';
import { allMessages, flatten, sayIn } from '../../tests/messages';

/*
 * The engine names its sentences, and the compiler cannot see those names. So this file makes the engine say
 * everything it can say, and reads all of it in both languages.
 */

const inWorking = ({ lines }: Working): Phrase[] =>
  lines.flatMap((line) => (line.note ? [line.label, line.note] : [line.label]));

function fromPay(): Phrase[] {
  const input = (more: Partial<PayInput>): PayInput => ({
    basic: egp(9_000),
    allowances: egp(1_200),
    insuranceWage: null,
    employedDays: 30,
    unpaidDays: 0,
    overtime: { dayHours: 0, nightHours: 0 },
    bonus: 0,
    advance: 0,
    hasDisability: false,
    yearToDate: { taxable: 0, days: 0, tax: 0 },
    ...more,
  });
  return [
    input({}),
    input({ basic: egp(30_000), hasDisability: true, bonus: egp(500), advance: egp(9_000) }),
    input({
      insuranceWage: egp(1_000),
      employedDays: 14,
      unpaidDays: 3,
      overtime: { dayHours: 5, nightHours: 1 },
      advance: egp(100),
    }),
    input({ yearToDate: { taxable: egp(18_000), days: 60, tax: egp(1_200) } }),
    input({ yearToDate: { taxable: egp(18_000), days: 60, tax: egp(9_000) } }), // More tax than was due.
    input({ employedDays: 1, advance: egp(100) }), // Less than the insurance share.
    input({ basic: egp(10_800), employedDays: 1, advance: egp(100) }), // Hardly more.
  ].flatMap((one) =>
    calculatePayslip(one, rulesFor('2027-01')).lines.flatMap((line) => inWorking(line.working)),
  );
}

const person: LeaveFacts & { gender: 'female' | 'male' } = {
  hireDate: '2020-01-01',
  endDate: null,
  birthDate: '1995-05-05',
  priorServiceMonths: 0,
  hasDisability: false,
  hazardousWork: false,
  companyExtraDays: 0,
  gender: 'female',
};

function fromBalances(): Phrase[] {
  const people: Partial<LeaveFacts>[] = [
    {},
    { hireDate: '2026-08-10', hazardousWork: true, companyExtraDays: 2 },
    { hireDate: '2010-01-01' },
    { birthDate: '1970-01-01' },
    { hasDisability: true },
  ];
  const use = { carriedOver: 2, adjusted: -1, taken: 3, planned: 4, waiting: 1 };
  return people.flatMap((facts) =>
    [noUse, use].flatMap((used) =>
      inWorking(leaveBalance(leaveEntitlement({ ...person, ...facts }, 2027), used).working),
    ),
  );
}

function fromRequests(): Phrase[] {
  const ask = (kind: LeaveKind, start: IsoDate, end: IsoDate, more: Partial<RequestFacts> = {}) =>
    reviewRequest(
      { kind, start, end },
      {
        today: '2026-12-30',
        person,
        calendar: { restDays: [5, 6], holidays: new Set() },
        balanceLeft: { 2026: 3, 2027: 21 },
        casualUsed: { 2027: 1 },
        timesTaken: {},
        booked: new Set(),
        ...more,
      },
    );
  const father = { person: { ...person, gender: 'male' as const } };
  const newcomer = { person: { ...person, hireDate: '2026-11-01' as const } };
  const leaving = { person: { ...person, endDate: '2027-01-10' as const } };
  return [
    ask('annual', '2027-01-05', '2027-01-04'),
    ask('annual', '2027-01-01', '2027-01-02'),
    ask('annual', '2027-01-03', '2027-01-04', { booked: new Set(['2027-01-04']) }),
    ask('annual', '2027-01-03', '2027-03-30'),
    ask('annual', '2026-10-04', '2026-10-05', newcomer),
    ask('casual', '2027-01-03', '2027-01-04'),
    ask('casual', '2027-01-03', '2027-01-06', { casualUsed: { 2027: 6 } }),
    ask('sick', '2027-01-03', '2027-01-04'),
    ask('maternity', '2027-02-01', '2027-05-31'),
    ask('maternity', '2027-02-01', '2027-04-30', { ...father, timesTaken: { maternity: 3 } }),
    ask('birth', '2027-01-03', '2027-01-03', father),
    ask('birth', '2027-01-03', '2027-01-04', { timesTaken: { birth: 3 } }),
    ask('hajj', '2027-05-01', '2027-05-31'),
    ask('hajj', '2027-05-01', '2027-06-15', { ...newcomer, timesTaken: { hajj: 1 } }),
    ask('exam', '2027-01-20', '2027-01-20'),
    ask('exam', '2027-01-03', '2027-01-03'),
    ask('unpaid', '2027-01-03', '2027-01-10'),
    ask('unpaid', '2027-01-03', '2037-01-10'),
    ask('annual', '2027-01-10', '2027-01-11', leaving),
  ].flatMap((review) => review.checks.map((check) => check.message));
}

function fromDeadlines(): Phrase[] {
  const facts: DeadlineFacts = {
    employeeId: 'a',
    hireDate: '2022-06-01',
    endDate: null,
    probationEnd: '2027-01-12',
    contractEnd: '2027-01-20',
    salaries: [{ from: '2022-06-01', basic: egp(6_000), allowances: 0, insuranceWage: null }],
    lastRaise: '2026-01-15',
    rest: { days: 6, longestRun: 3 },
    missingFile: [...fileItems],
  };
  const late: DeadlineFacts = {
    ...facts,
    probationEnd: '2026-12-01',
    contractEnd: '2026-12-01',
    lastRaise: null,
    rest: { days: 20, longestRun: 3 },
    missingFile: ['contract'],
  };
  return findDeadlines([facts, late], '2026-12-30').map((deadline) => deadline.message);
}

const said = [...fromPay(), ...fromBalances(), ...fromRequests(), ...fromDeadlines()];
const saidKeys = new Set(said.map((phrase) => phrase.key));

describe('what the engine says', () => {
  it('has a sentence for everything, and no sentence is left over', () => {
    // The other groups are chosen by the interface, not by the engine.
    const own = /^(days|hours|quantity|law|line|where)(\.|$)/;
    const written = [...flatten(allMessages.en.phrases).keys()].filter((key) => !own.test(key));
    expect([...saidKeys].sort()).toEqual(written.sort());
  });

  it.each(['en', 'ar'] as const)('reads as a whole sentence in %s', (locale) => {
    const say = sayIn(locale);
    for (const phrase of said) {
      // A missing value or a missing message throws inside `sayIn`.
      const sentence = say.phrase(phrase);
      expect(sentence, phrase.key).not.toMatch(/[{}]|undefined|NaN|\[object|phrases\./);
    }
  });

  it('uses one kind of digits in Arabic, the one the reader chose', () => {
    for (const phrase of said) {
      expect(sayIn('ar', 'arab').phrase(phrase), phrase.key).not.toMatch(/[0-9]/);
      expect(sayIn('ar', 'latn').phrase(phrase), phrase.key).not.toMatch(/[٠-٩]/);
    }
  });
});

describe('what stands at the end of a line', () => {
  const quantities: [Quantity, en: string, ar: string][] = [
    [{ kind: 'money', amount: -117_300 }, '−1,173.00', '−١٬١٧٣٫٠٠'],
    [{ kind: 'days', days: 2 }, '2 days', 'يومان'],
    [{ kind: 'days', days: 11 }, '11 days', '١١ يومًا'],
    [{ kind: 'rate', rate: 1150 }, '× 11.5%', '× ١١٫٥٪'],
    [{ kind: 'share', top: 14, bottom: 30 }, '× 14/30', '× ١٤ من ٣٠'],
    [{ kind: 'hours', hours: 3 }, '× 3 hours', '× ٣ ساعات'],
  ];

  it.each(quantities)('writes %o', (quantity, en, ar) => {
    const plain = (text: string) => text.replace(/[\u061c\u200e\u200f]/g, '');
    expect(plain(sayIn('en').quantity(quantity))).toBe(en);
    expect(plain(sayIn('ar').quantity(quantity))).toBe(ar);
  });

  it('does not write a times sign before a total', () => {
    expect(sayIn('en').quantity({ kind: 'hours', hours: 1 }, 'total')).toBe('1 hour');
  });
});

describe('a full note', () => {
  it('names the real limit and the real rates', () => {
    const line = ordinaryMonth({ basic: egp(9_000), allowances: egp(1_200) }, '2027-01').lines.find(
      (one) => one.id === 'insurance',
    );
    const notes = (locale: 'en' | 'ar') =>
      line!.working.lines.map((one) => sayIn(locale).phrase(one.note!)).join(' ');
    for (const part of ['2027', '19,300', '9.5%', '1%']) expect(notes('en')).toContain(part);
    for (const part of ['٢٠٢٧', '١٩٬٣٠٠', '٩٫٥٪', '١٪']) expect(notes('ar')).toContain(part);
  });
});
