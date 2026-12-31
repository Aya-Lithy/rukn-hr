/**
 * Calendar days, written as YYYY-MM-DD.
 *
 * HR rules are about days, not moments: "hired on 1 March" is the same day in Cairo and in New York.
 * So there is no Date object here, and no time zone. All the arithmetic runs on whole day numbers.
 */
export type IsoDate = `${number}-${number}-${number}`;
/** A month, written as YYYY-MM. */
export type YearMonth = `${number}-${number}`;

const MS_PER_DAY = 86_400_000;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const YEAR_MONTH = /^(\d{4})-(\d{2})$/;

/** Years 0 to 99 mean something else to `Date.UTC`, and Postgres has no year 0. Nobody here is that old. */
const FIRST_YEAR = 1900;

/** Rukn is for companies in Egypt, so every "today" and every time on the screen is the one in Cairo. */
export const TIME_ZONE = 'Africa/Cairo';

const pad = (n: number, width = 2): string => String(n).padStart(width, '0');

export function makeDate(year: number, month: number, day: number): IsoDate {
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}` as IsoDate;
}

/** True only for a real day. "2027-02-30" has the right shape, but it is not a day. */
export function isIsoDate(value: unknown): value is IsoDate {
  if (typeof value !== 'string') return false;
  const match = ISO_DATE.exec(value);
  if (!match) return false;
  const [, y, m, d] = match.map(Number) as [number, number, number, number];
  return y >= FIRST_YEAR && m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

export function isYearMonth(value: unknown): value is YearMonth {
  if (typeof value !== 'string') return false;
  const match = YEAR_MONTH.exec(value);
  if (!match) return false;
  const [, y, m] = match.map(Number) as [number, number, number];
  return y >= FIRST_YEAR && m >= 1 && m <= 12;
}

export function partsOf(date: IsoDate): { year: number; month: number; day: number } {
  return { year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)), day: Number(date.slice(8, 10)) };
}

/** Days since 1970-01-01. */
export function toDayNumber(date: IsoDate): number {
  const { year, month, day } = partsOf(date);
  return Date.UTC(year, month - 1, day) / MS_PER_DAY;
}

export function fromDayNumber(dayNumber: number): IsoDate {
  return new Date(dayNumber * MS_PER_DAY).toISOString().slice(0, 10) as IsoDate;
}

export const daysInMonth = (year: number, month: number): number =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

export const daysInYear = (year: number): number => (daysInMonth(year, 2) === 29 ? 366 : 365);

export const addDays = (date: IsoDate, days: number): IsoDate => fromDayNumber(toDayNumber(date) + days);

/** Adds whole months. 31 January plus one month is the last day of February. */
export function addMonths(date: IsoDate, months: number): IsoDate {
  const { year, month, day } = partsOf(date);
  const index = year * 12 + (month - 1) + months;
  const y = Math.floor(index / 12);
  const m = (index % 12) + 1;
  return makeDate(y, m, Math.min(day, daysInMonth(y, m)));
}

export const addYears = (date: IsoDate, years: number): IsoDate => addMonths(date, years * 12);

/** Days from one date to another. Tomorrow is 1 day after today. */
export const daysBetween = (from: IsoDate, to: IsoDate): number => toDayNumber(to) - toDayNumber(from);

/** Days in a period, counting both ends. */
export const daysInclusive = (from: IsoDate, to: IsoDate): number => daysBetween(from, to) + 1;

/** Whole months completed between two dates. */
export function monthsCompleted(from: IsoDate, to: IsoDate): number {
  if (to < from) return 0;
  const a = partsOf(from);
  const b = partsOf(to);
  const months = (b.year - a.year) * 12 + (b.month - a.month);
  return addMonths(from, months) > to ? months - 1 : months;
}

export const yearsCompleted = (from: IsoDate, to: IsoDate): number =>
  Math.floor(monthsCompleted(from, to) / 12);

/** 0 is Sunday, 6 is Saturday. */
export const weekday = (date: IsoDate): number => (((toDayNumber(date) + 4) % 7) + 7) % 7;

export const minDate = (a: IsoDate, b: IsoDate): IsoDate => (a < b ? a : b);
export const maxDate = (a: IsoDate, b: IsoDate): IsoDate => (a > b ? a : b);

export const monthOf = (date: IsoDate): YearMonth => date.slice(0, 7) as YearMonth;
export const firstDay = (month: YearMonth): IsoDate => `${month}-01` as IsoDate;
export function lastDay(month: YearMonth): IsoDate {
  const { year, month: m } = partsOf(firstDay(month));
  return makeDate(year, m, daysInMonth(year, m));
}
export const shiftMonth = (month: YearMonth, by: number): YearMonth =>
  monthOf(addMonths(firstDay(month), by));

export function eachDay(from: IsoDate, to: IsoDate): IsoDate[] {
  const start = toDayNumber(from);
  return Array.from({ length: Math.max(0, daysInclusive(from, to)) }, (_, i) => fromDayNumber(start + i));
}

/** Today's date on the wall calendar of a given time zone. */
export function todayIn(timeZone: string, now: Date = new Date()): IsoDate {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  return parts as IsoDate;
}
