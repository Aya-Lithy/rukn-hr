import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { weekday, type IsoDate } from './date';
import { groupHolidays, holidayNames, nationalHolidays, thursdayAfter } from './law/holidays';
import { longestRest } from './leave/rest';
import type { WorkCalendar } from './leave/request';
import { egp, LARGEST_AMOUNT, readMoney } from './money';
import { payrollSchedule, statusOf } from './payroll/schedule';

const calendar: WorkCalendar = { restDays: [5, 6], holidays: new Set<IsoDate>(['2026-10-08']) };

describe('national holidays', () => {
  it('uses the days the Cabinet announced for 2026, not the days on the wall calendar', () => {
    const days = nationalHolidays(2026).map((holiday) => holiday.day);
    expect(days).toContain('2026-10-08');
    expect(days).not.toContain('2026-10-06');
    expect(days).toHaveLength(21);
    expect(nationalHolidays(2026).every((holiday) => holiday.announced)).toBe(true);
  });

  it('never calls a future date certain', () => {
    expect(nationalHolidays(2027).some((holiday) => holiday.announced)).toBe(false);
  });

  it('puts Sham El-Nessim on a Monday, as it always is', () => {
    for (const year of [2026, 2027]) {
      const day = nationalHolidays(year).find((holiday) => holiday.id === 'shamElNessim')?.day;
      expect(day && weekday(day)).toBe(1);
    }
  });

  it('returns only the fixed dates for a year it does not know', () => {
    const ids = nationalHolidays(2031).map((holiday) => holiday.id);
    expect(ids).toContain('labour');
    expect(ids).not.toContain('fitr');
  });

  it('never lists a day twice, and has a name for every holiday in both languages', () => {
    for (const year of [2026, 2027, 2028]) {
      const holidays = nationalHolidays(year);
      expect(new Set(holidays.map((holiday) => holiday.day)).size).toBe(holidays.length);
      for (const { id } of holidays) expect(holidayNames[id].nameEn && holidayNames[id].nameAr).toBeTruthy();
    }
  });
});

describe('days off that belong together', () => {
  const eid = (day: IsoDate) => ({ day, nameEn: 'Eid al-Adha' });

  it('become one holiday when they stand next to each other and have the same name', () => {
    const groups = groupHolidays([
      { day: '2027-05-15', nameEn: 'Day of Arafat' },
      eid('2027-05-16'),
      eid('2027-05-17'),
      eid('2027-05-18'),
    ]);
    expect(groups.map(({ from, to, days }) => [from, to, days.length])).toEqual([
      ['2027-05-15', '2027-05-15', 1],
      ['2027-05-16', '2027-05-18', 3],
    ]);
  });

  it('stay apart when a day lies between them, such as the same holiday a year later', () => {
    expect(groupHolidays([eid('2027-05-16'), eid('2027-05-18'), eid('2028-05-04')])).toHaveLength(3);
    expect(groupHolidays([])).toEqual([]);
  });

  it('go over the end of a year', () => {
    expect(groupHolidays([eid('2027-12-31'), eid('2028-01-01')])).toMatchObject([
      { from: '2027-12-31', to: '2028-01-01' },
    ]);
  });
});

describe('the Thursday that the Cabinet likes', () => {
  it('is offered for a holiday in the middle of the week', () => {
    // 6 October 2027 is a Wednesday, and 30 June 2027 too. 25 January 2027 is a Monday.
    expect(thursdayAfter('2027-10-06')).toBe('2027-10-07');
    expect(thursdayAfter('2027-01-25')).toBe('2027-01-28');
  });

  it('is not offered when the holiday already touches the weekend', () => {
    // A Thursday, a Friday and a Saturday.
    for (const day of ['2027-01-07', '2027-07-23', '2027-05-01'] as const)
      expect(thursdayAfter(day)).toBeNull();
  });
});

describe('the longest rest', () => {
  it('counts leave days in a row', () => {
    expect(longestRest(['2026-09-06', '2026-09-07', '2026-09-08'], calendar)).toBe(3);
  });

  it('is not broken by a weekend', () => {
    // Sunday to Thursday, then the Sunday after the weekend.
    const week: IsoDate[] = [
      '2026-09-06',
      '2026-09-07',
      '2026-09-08',
      '2026-09-09',
      '2026-09-10',
      '2026-09-13',
    ];
    expect(longestRest(week, calendar)).toBe(6);
  });

  it('is not broken by a holiday next to a weekend', () => {
    expect(longestRest(['2026-10-07', '2026-10-11'], calendar)).toBe(2);
  });

  it('is broken by one day at work', () => {
    expect(longestRest(['2026-09-06', '2026-09-08'], calendar)).toBe(1);
    expect(longestRest([], calendar)).toBe(0);
  });

  it('does not hang on a calendar with no working days', () => {
    expect(longestRest(['2026-09-06'], { restDays: [0, 1, 2, 3, 4, 5, 6], holidays: new Set() })).toBe(1);
  });
});

describe('the payroll schedule', () => {
  it('opens the first month of a new company', () => {
    expect(payrollSchedule('2026-12', null, '2026-12-05')).toEqual({
      open: '2026-12',
      readyOn: '2026-12-20',
      ready: false,
      previews: ['2027-01'],
    });
  });

  it('opens the month after the last approved one', () => {
    const schedule = payrollSchedule('2026-01', '2026-11', '2026-12-30');
    expect(schedule).toMatchObject({ open: '2026-12', ready: true, previews: ['2027-01'] });
    expect(statusOf('2026-11', schedule)).toBe('approved');
    expect(statusOf('2026-12', schedule)).toBe('open');
    expect(statusOf('2027-01', schedule)).toBe('preview');
  });

  it('keeps a late month open and still shows what is ahead', () => {
    expect(payrollSchedule('2026-01', '2026-11', '2027-01-05')).toMatchObject({
      open: '2026-12',
      ready: true,
      previews: ['2027-01', '2027-02'],
    });
  });
});

describe('reading an amount', () => {
  it('accepts the ways people write one', () => {
    for (const text of ['12500', '12,500', ' 12 500 ', '12500.00', '١٢٥٠٠', '١٢٬٥٠٠٫٠٠', '۱۲۵۰۰']) {
      expect(readMoney(text), text).toBe(egp(12_500));
    }
    expect(readMoney('0.5')).toBe(50);
  });

  it('refuses everything else', () => {
    for (const text of ['', '-5', '1.234', '12a', '1e5', '.5', '5.', '99999999999']) {
      expect(readMoney(text), text).toBeNull();
    }
  });

  it('reads back any amount it can hold', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: LARGEST_AMOUNT }), (amount) => {
        expect(readMoney((amount / 100).toFixed(2))).toBe(amount);
      }),
    );
  });
});
