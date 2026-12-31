import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonths,
  daysBetween,
  daysInYear,
  eachDay,
  fromDayNumber,
  isIsoDate,
  isYearMonth,
  monthsCompleted,
  shiftMonth,
  toDayNumber,
  todayIn,
  weekday,
  yearsCompleted,
  type IsoDate,
} from './date';

const anyDay = fc
  .integer({ min: toDayNumber('1960-01-01'), max: toDayNumber('2100-12-31') })
  .map(fromDayNumber);

describe('dates', () => {
  it('accepts real days only', () => {
    expect(isIsoDate('2028-02-29')).toBe(true);
    expect(isIsoDate('2027-02-29')).toBe(false);
    expect(isIsoDate('2027-13-01')).toBe(false);
    expect(isIsoDate('27-1-1')).toBe(false);
    expect(isIsoDate(null)).toBe(false);
    // Year 7 is a typing mistake, and the arithmetic of the browser would read it as 1907.
    expect(isIsoDate('0007-01-01')).toBe(false);
    expect(isIsoDate('1899-12-31')).toBe(false);
    expect(isYearMonth('0007-01')).toBe(false);
    expect(isYearMonth('1900-01')).toBe(true);
  });

  it('knows the day of the week', () => {
    expect(weekday('2027-01-01')).toBe(5); // a Friday
    expect(weekday('1965-06-06')).toBe(0); // before 1970, a Sunday
  });

  it('keeps the end of the month when a shorter month follows', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonths('2027-03-31', -1)).toBe('2027-02-28');
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28');
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
  });

  it('counts completed months and years', () => {
    expect(monthsCompleted('2026-07-15', '2027-01-14')).toBe(5);
    expect(monthsCompleted('2026-07-15', '2027-01-15')).toBe(6);
    expect(yearsCompleted('2016-03-01', '2026-02-28')).toBe(9);
    expect(yearsCompleted('2016-03-01', '2026-03-01')).toBe(10);
    expect(monthsCompleted('2027-01-01', '2026-01-01')).toBe(0);
  });

  it('lists every day of a period, both ends included', () => {
    expect(eachDay('2026-12-30', '2027-01-02')).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
    expect(eachDay('2027-01-02', '2027-01-01')).toEqual([]);
  });

  it('reads today from the clock of the company, not of the server', () => {
    const lateEvening = new Date('2026-12-31T22:30:00Z'); // already 00:30 in Cairo
    expect(todayIn('Africa/Cairo', lateEvening)).toBe('2027-01-01');
    expect(todayIn('UTC', lateEvening)).toBe('2026-12-31');
  });

  it('adds and subtracts days without losing any', async () => {
    await fc.assert(
      fc.property(anyDay, fc.integer({ min: -20_000, max: 20_000 }), (date, n) => {
        const moved = addDays(date, n);
        expect(daysBetween(date, moved)).toBe(n);
        expect(isIsoDate(moved)).toBe(true);
      }),
    );
  });

  it('sorts as text in the same order as in time', async () => {
    await fc.assert(
      fc.property(anyDay, anyDay, (a: IsoDate, b: IsoDate) => {
        expect(a < b).toBe(toDayNumber(a) < toDayNumber(b));
      }),
    );
  });

  it('knows leap years', () => {
    expect([2024, 2026, 2100, 2000].map(daysInYear)).toEqual([366, 365, 365, 366]);
  });
});
