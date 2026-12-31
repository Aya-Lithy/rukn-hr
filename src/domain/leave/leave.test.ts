import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { addDays, addMonths, eachDay, fromDayNumber, makeDate, toDayNumber, type IsoDate } from '../date';
import { leaveBalance, noUse } from './balance';
import { leaveEntitlement, type LeaveFacts } from './entitlement';
import type { LeaveKind } from './kinds';
import { countedDays, reviewRequest, type RequestFacts } from './request';
import { bestBreak, breakAround, stretchesOf } from './stretch';

const person = (more: Partial<LeaveFacts> = {}): LeaveFacts => ({
  hireDate: '2020-01-01',
  endDate: null,
  birthDate: '1995-05-05',
  priorServiceMonths: 0,
  hasDisability: false,
  hazardousWork: false,
  companyExtraDays: 0,
  ...more,
});
const daysFor = (facts: LeaveFacts, year = 2027) => leaveEntitlement(facts, year).days;

describe('finding a long break', () => {
  // Friday and Saturday are off, and so is Thursday 7 January 2027.
  const calendar = { restDays: [5, 6], holidays: new Set<IsoDate>(['2027-01-07']) };

  it('counts the free days on both sides', () => {
    expect(breakAround('2027-01-10', '2027-01-10', calendar)).toEqual({
      start: '2027-01-10', end: '2027-01-10', leave: 1, from: '2027-01-07', to: '2027-01-10', away: 4,
    }); // prettier-ignore
    // Three days in the middle of a week touch nothing.
    expect(breakAround('2027-01-11', '2027-01-13', calendar)).toMatchObject({ leave: 3, away: 3 });
  });

  it('takes the most days away for each day of leave, and the first of equals', () => {
    expect(bestBreak('2027-01-01', '2027-01-31', 3, calendar)).toMatchObject({
      start: '2027-01-06',
      leave: 1,
      away: 4,
    });
    expect(bestBreak('2027-01-07', '2027-01-09', 3, calendar)).toBeNull();
  });

  it('never starts or ends on a day that is free anyway, and never costs more than asked', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: 300 }), fc.integer({ min: 1, max: 6 }), (shift, most) => {
        const from = addDays('2027-01-01', shift);
        const best = bestBreak(from, addDays(from, 25), most, calendar)!;
        expect(countedDays('annual', best.start, best.start, calendar)).toHaveLength(1);
        expect(countedDays('annual', best.end, best.end, calendar)).toHaveLength(1);
        expect(best.leave).toBeLessThanOrEqual(most);
        expect(best.away).toBeGreaterThanOrEqual(best.leave);
      }),
    );
  });
});

describe('joining days into stretches', () => {
  // Friday and Saturday are off, and 7 January 2027 is a holiday (a Thursday).
  const calendar = { restDays: [5, 6], holidays: new Set<IsoDate>(['2027-01-07']) };
  const off = (days: IsoDate[], kind: 'annual' | 'sick' | null = 'annual', approved = true) =>
    days.map((day) => ({ day, kind, approved }));

  it('goes over a weekend and a holiday', () => {
    const days = off(['2027-01-05', '2027-01-06', '2027-01-10']);
    expect(stretchesOf(days, calendar)).toEqual([
      { kind: 'annual', approved: true, from: '2027-01-05', to: '2027-01-10', days: 3 },
    ]);
  });

  it('stops at a working day, at another kind and at another answer', () => {
    expect(stretchesOf(off(['2027-01-03', '2027-01-05']), calendar)).toHaveLength(2);
    expect(stretchesOf([...off(['2027-01-03']), ...off(['2027-01-04'], 'sick')], calendar)).toHaveLength(2);
    expect(
      stretchesOf([...off(['2027-01-03']), ...off(['2027-01-04'], 'annual', false)], calendar),
    ).toHaveLength(2);
    expect(stretchesOf([], calendar)).toEqual([]);
  });
});

describe('annual leave (Article 124)', () => {
  it('gives 21 days from the second year on', () => {
    expect(daysFor(person())).toBe(21);
  });
  it('gives 15 days for a full first year', () => {
    expect(daysFor(person({ hireDate: '2027-01-01' }))).toBe(15);
  });
  it('gives a share of the 15 days to someone who joins during the year', () => {
    // 1 July to 31 December is 184 days: 15 x 184 / 365 = 7.56, rounded up.
    expect(daysFor(person({ hireDate: '2027-07-01' }))).toBe(8);
  });
  it('mixes both rates in the year of the first anniversary', () => {
    const { days, segments } = leaveEntitlement(person({ hireDate: '2026-04-01' }), 2027);
    expect(segments.map((s) => [s.basis, s.from, s.to])).toEqual([
      ['firstYear', '2027-01-01', '2027-03-31'],
      ['standard', '2027-04-01', '2027-12-31'],
    ]);
    // 15 x 90/365 + 21 x 275/365 = 19.52
    expect(days).toBe(20);
  });
  it('gives 30 days after ten years, with any employer', () => {
    expect(daysFor(person({ hireDate: '2015-01-01' }))).toBe(30);
    expect(daysFor(person({ hireDate: '2025-01-01', priorServiceMonths: 120 }))).toBe(30);
  });
  it('gives 30 days past the age of fifty', () => {
    expect(daysFor(person({ birthDate: '1970-01-01' }))).toBe(30);
    expect(daysFor(person({ birthDate: '1977-07-01' }))).toBe(26); // turns fifty in July
  });
  it('gives 45 days to people with a disability, from the first year', () => {
    expect(daysFor(person({ hasDisability: true, hireDate: '2027-01-01' }))).toBe(45);
  });
  it('adds seven days for dangerous work, and the days the company adds', () => {
    expect(daysFor(person({ hazardousWork: true }))).toBe(28);
    expect(daysFor(person({ companyExtraDays: 3 }))).toBe(24);
  });
  it('stops at the last day of work, and gives nothing before the first', () => {
    expect(daysFor(person({ endDate: '2027-06-30' }))).toBe(11);
    expect(daysFor(person({ hireDate: '2028-01-01' }))).toBe(0);
  });

  const anyFacts = fc
    .record({
      hire: fc.integer({ min: toDayNumber('1990-01-01'), max: toDayNumber('2027-12-31') }),
      birth: fc.integer({ min: toDayNumber('1955-01-01'), max: toDayNumber('2009-12-31') }),
      priorServiceMonths: fc.integer({ min: 0, max: 400 }),
      hasDisability: fc.boolean(),
      hazardousWork: fc.boolean(),
      companyExtraDays: fc.integer({ min: 0, max: 10 }),
    })
    .map(({ hire, birth, ...rest }) =>
      person({ hireDate: fromDayNumber(hire), birthDate: fromDayNumber(birth), ...rest }),
    );

  it('never gives less than the law, and never a whole day too much', async () => {
    await fc.assert(
      fc.property(anyFacts, (facts) => {
        const { days, segments, working } = leaveEntitlement(facts, 2027);
        const exact = segments.reduce(
          (n, s) => n + (s.perYear * (toDayNumber(s.to) - toDayNumber(s.from) + 1)) / 365,
          0,
        );
        expect(days).toBeGreaterThanOrEqual(exact - 1e-6);
        expect(days).toBeLessThan(exact + 1);
        expect(working.total).toEqual({ kind: 'days', days });
      }),
    );
  });

  it('never falls from one year to the next while a person stays', async () => {
    await fc.assert(
      fc.property(anyFacts, (facts) => {
        expect(leaveEntitlement(facts, 2029).days).toBeGreaterThanOrEqual(leaveEntitlement(facts, 2028).days);
      }),
    );
  });

  it('covers the year with periods that touch and never overlap', async () => {
    await fc.assert(
      fc.property(anyFacts, (facts) => {
        const { segments } = leaveEntitlement(facts, 2027);
        segments.slice(1).forEach((s, i) => expect(s.from).toBe(addDays(segments[i]!.to, 1)));
        if (segments.length > 0) expect(segments.at(-1)!.to).toBe(makeDate(2027, 12, 31));
      }),
    );
  });
});

describe('the law as the lowest line', () => {
  /** Article 124 read again, one day at a time and without the engine: how many days a year this day is worth. */
  const worthOf = (day: IsoDate, facts: LeaveFacts): number => {
    const ten = addMonths(facts.hireDate, Math.max(0, 120 - facts.priorServiceMonths));
    const base = facts.hasDisability
      ? 45
      : day >= addMonths(facts.birthDate, 600) || day >= ten
        ? 30
        : day >= addMonths(facts.hireDate, 12)
          ? 21
          : 15;
    return base + (facts.hazardousWork ? 7 : 0);
  };
  const lowest = (facts: LeaveFacts, year: number): number => {
    const all = eachDay(makeDate(year, 1, 1), makeDate(year, 12, 31));
    const worked = all.filter(
      (day) => day >= facts.hireDate && (facts.endDate === null || day <= facts.endDate),
    );
    return worked.reduce((total, day) => total + worthOf(day, facts), 0) / all.length;
  };

  const anyone = fc
    .record({
      hire: fc.integer({ min: toDayNumber('1995-01-01'), max: toDayNumber('2028-12-31') }),
      stays: fc.option(fc.integer({ min: 0, max: 9_000 })),
      birth: fc.integer({ min: toDayNumber('1955-01-01'), max: toDayNumber('2009-12-31') }),
      priorServiceMonths: fc.integer({ min: 0, max: 400 }),
      hasDisability: fc.boolean(),
      hazardousWork: fc.boolean(),
      companyExtraDays: fc.integer({ min: 0, max: 10 }),
      year: fc.integer({ min: 2026, max: 2029 }), // 2028 has 366 days.
    })
    .map(({ hire, stays, birth, year, ...rest }) => ({
      year,
      facts: person({
        hireDate: fromDayNumber(hire),
        endDate: stays === null ? null : fromDayNumber(hire + stays),
        birthDate: fromDayNumber(birth),
        ...rest,
      }),
    }));

  it('is never crossed, in any year, for anyone', async () => {
    await fc.assert(
      fc.property(anyone, ({ facts, year }) => {
        const { days } = leaveEntitlement(facts, year);
        expect(Number.isInteger(days)).toBe(true);
        expect(days).toBeGreaterThanOrEqual(lowest(facts, year) - 1e-6);
        // Without anything extra from the company, it is the law and at most the rest of one day.
        if (facts.companyExtraDays === 0) expect(days).toBeLessThan(lowest(facts, year) + 1);
      }),
    );
  });

  it('adds up on paper: the lines of a balance give what is left', async () => {
    const use = fc.record({
      carriedOver: fc.integer({ min: 0, max: 20 }),
      adjusted: fc.integer({ min: -10, max: 10 }),
      taken: fc.integer({ min: 0, max: 45 }),
      planned: fc.integer({ min: 0, max: 20 }),
      waiting: fc.integer({ min: 0, max: 20 }),
    });
    await fc.assert(
      fc.property(anyone, use, ({ facts, year }, used) => {
        const entitlement = leaveEntitlement(facts, year);
        const { working, left } = leaveBalance(entitlement, used);
        const daysOf = (keys: RegExp) =>
          working.lines.reduce(
            (n, { label, quantity }) =>
              n + (keys.test(label.key) && quantity?.kind === 'days' ? quantity.days : 0),
            0,
          );
        expect(working.total).toEqual({ kind: 'days', days: left });
        expect(entitlement.days + daysOf(/^leave\.(carriedOver|adjusted|taken|planned|waiting)$/)).toBe(left);
        // The parts of the year are shown with two decimals, and the sum is rounded up to a whole day.
        const parts = daysOf(/^leave\.basis\./);
        expect(entitlement.days).toBeGreaterThanOrEqual(parts - 0.05);
        expect(entitlement.days).toBeLessThan(parts + 1.05);
        // Whoever sees a sum that is not whole also reads why.
        const isRounded = working.lines.some((line) => line.label.key === 'leave.roundedUp');
        if (entitlement.days - parts > 0.05) expect(isRounded).toBe(true);
      }),
    );
  });
});

describe('leave balance', () => {
  it('shows every day that was added or taken', () => {
    const balance = leaveBalance(leaveEntitlement(person(), 2027), {
      ...noUse,
      carriedOver: 4,
      taken: 6,
      planned: 2,
      waiting: 3,
    });
    expect(balance.left).toBe(14);
    expect(balance.working.lines.map((line) => line.label.key)).toEqual([
      'leave.basis.standard',
      'leave.entitled',
      'leave.carriedOver',
      'leave.taken',
      'leave.planned',
      'leave.waiting',
    ]);
  });
});

describe('leave requests', () => {
  const facts = (more: Partial<RequestFacts> = {}): RequestFacts => ({
    today: '2026-12-30',
    person: { ...person(), gender: 'female' },
    calendar: { restDays: [5, 6], holidays: new Set<IsoDate>(['2027-01-07']) },
    balanceLeft: { 2026: 3, 2027: 21 },
    casualUsed: {},
    timesTaken: {},
    booked: new Set(),
    ...more,
  });
  const review = (kind: LeaveKind, start: IsoDate, end: IsoDate, more?: Partial<RequestFacts>) =>
    reviewRequest({ kind, start, end }, facts(more));
  const blocks = (result: ReturnType<typeof review>) =>
    result.checks.filter((check) => check.level === 'block').map((check) => check.id);

  it('does not count rest days or holidays', () => {
    // Sunday 3 January to Saturday 9 January, with Christmas on Thursday the 7th.
    expect(review('annual', '2027-01-03', '2027-01-09').days).toEqual([
      '2027-01-03',
      '2027-01-04',
      '2027-01-05',
      '2027-01-06',
    ]);
  });

  it('takes each day from the year it falls in', () => {
    const result = review('annual', '2026-12-30', '2027-01-04');
    expect(result.checks.filter((c) => c.id.startsWith('balance')).map((c) => [c.id, c.level])).toEqual([
      ['balance.2026', 'pass'],
      ['balance.2027', 'pass'],
    ]);
  });

  it('refuses more days than the balance holds', () => {
    expect(blocks(review('annual', '2027-01-03', '2027-03-04'))).toEqual(['balance.2027']);
  });

  it('refuses a period with no working day, a wrong order, and a day that is already booked', () => {
    expect(blocks(review('annual', '2027-01-01', '2027-01-02'))).toEqual(['empty']);
    expect(blocks(review('annual', '2027-01-05', '2027-01-04'))).toEqual(['order']);
    expect(blocks(review('annual', '2027-01-03', '2027-01-06', { booked: new Set(['2027-01-04']) }))).toEqual(
      ['overlap'],
    );
  });

  it('ends with the job', () => {
    const leaving = { person: { ...person({ endDate: '2027-01-10' }), gender: 'female' as const } };
    expect(review('annual', '2027-01-10', '2027-01-10', leaving).allowed).toBe(true);
    expect(blocks(review('annual', '2027-01-10', '2027-01-11', leaving))).toEqual(['afterEnd']);
  });

  it('refuses a year that was typed wrong, without counting a million days first', () => {
    expect(review('unpaid', '2027-01-03', '9999-12-31')).toMatchObject({ allowed: false, days: [] });
    expect(blocks(review('unpaid', '2027-01-03', '9999-12-31'))).toEqual(['tooLong']);
    // Two whole years without pay are rare, and real.
    expect(review('unpaid', '2027-01-01', '2028-12-31').allowed).toBe(true);
  });

  it('warns, but does not refuse, before six months of service', () => {
    const result = review('annual', '2027-01-03', '2027-01-04', {
      person: { ...person({ hireDate: '2026-10-01' }), gender: 'male' },
    });
    expect(result.allowed).toBe(true);
    expect(result.checks.some((c) => c.id === 'sixMonths' && c.level === 'warn')).toBe(true);
  });

  it('allows casual leave two days at a time and seven days a year (Article 128)', () => {
    expect(review('casual', '2027-01-03', '2027-01-04').allowed).toBe(true);
    expect(blocks(review('casual', '2027-01-03', '2027-01-05'))).toEqual(['casualLength']);
    expect(blocks(review('casual', '2027-01-03', '2027-01-04', { casualUsed: { 2027: 6 } }))).toEqual([
      'casualYear.2027',
    ]);
  });

  it('gives mothers four months, three times (Article 54)', () => {
    const end = addDays(addMonths('2027-02-01', 4), -1);
    expect(review('maternity', '2027-02-01', end).allowed).toBe(true);
    expect(blocks(review('maternity', '2027-02-01', addDays(end, 1)))).toEqual(['length']);
    expect(blocks(review('maternity', '2027-02-01', end, { timesTaken: { maternity: 3 } }))).toEqual([
      'times',
    ]);
  });

  it('gives fathers the day of the birth, three times (Article 128)', () => {
    const father = { person: { ...person(), gender: 'male' as const } };
    expect(review('birth', '2027-01-03', '2027-01-03', father).allowed).toBe(true);
    expect(blocks(review('birth', '2027-01-03', '2027-01-04', father))).toEqual(['length']);
    expect(
      blocks(review('birth', '2027-01-03', '2027-01-03', { ...father, timesTaken: { birth: 3 } })),
    ).toEqual(['times']);
  });

  it('gives the pilgrimage month once, after five years (Article 130)', () => {
    expect(review('hajj', '2027-05-01', '2027-05-31').allowed).toBe(true);
    expect(blocks(review('hajj', '2027-05-01', '2027-06-02'))).toEqual(['length']);
    expect(blocks(review('hajj', '2027-05-01', '2027-05-31', { timesTaken: { hajj: 1 } }))).toEqual([
      'times',
    ]);
    expect(
      blocks(
        review('hajj', '2027-05-01', '2027-05-31', {
          person: { ...person({ hireDate: '2023-01-01' }), gender: 'male' },
        }),
      ),
    ).toEqual(['service']);
  });

  it('counts calendar days for sick leave', () => {
    const calendar = { restDays: [5, 6], holidays: new Set<IsoDate>() };
    expect(countedDays('sick', '2027-01-01', '2027-01-10', calendar)).toHaveLength(10);
  });
});
