import {
  daysInclusive,
  firstDay,
  lastDay,
  maxDate,
  minDate,
  partsOf,
  shiftMonth,
  type IsoDate,
  type YearMonth,
} from '../date';
import type { Money } from '../money';
import { MONTH_DAYS, type PayInput, type Payslip } from './payslip';

/** Pay from a given day on. A raise is a new record, so the old pay is never lost. */
export interface Salary {
  from: IsoDate;
  basic: Money;
  allowances: Money;
  insuranceWage: Money | null;
}

export const monthlyPay = (salary: Pick<Salary, 'basic' | 'allowances'>): Money =>
  salary.basic + salary.allowances;

/** The salary in force on a day, whatever order the records come in. */
export function salaryOn(salaries: readonly Salary[], date: IsoDate): Salary | null {
  let found: Salary | null = null;
  for (const salary of salaries) {
    if (salary.from <= date && (!found || salary.from > found.from)) found = salary;
  }
  return found;
}

/** The days of the calendar on which someone has the job in a month. */
export function calendarDays(month: YearMonth, hireDate: IsoDate, endDate: IsoDate | null): number {
  const from = maxDate(hireDate, firstDay(month));
  const to = minDate(endDate ?? lastDay(month), lastDay(month));
  return from > to ? 0 : daysInclusive(from, to);
}

/**
 * Days on the job in a month, out of 30. A full month is 30 whether it has 28 days or 31, so nobody's pay
 * changes in February.
 */
export function employedDays(month: YearMonth, hireDate: IsoDate, endDate: IsoDate | null): number {
  const days = calendarDays(month, hireDate, endDate);
  return days === daysInclusive(firstDay(month), lastDay(month)) ? MONTH_DAYS : Math.min(MONTH_DAYS, days);
}

export const freshYear: PayInput['yearToDate'] = { taxable: 0, days: 0, tax: 0 };

/** Adds a finished month to the year so far. */
export const addToYear = (
  year: PayInput['yearToDate'],
  month: { taxable: Money; tax: Money; days: number },
): PayInput['yearToDate'] => ({
  taxable: year.taxable + month.taxable,
  days: year.days + month.days,
  tax: year.tax + month.tax,
});

export const inSameTaxYear = (a: YearMonth, b: YearMonth): boolean => a.slice(0, 4) === b.slice(0, 4);

export const previousMonth = (month: YearMonth): YearMonth => shiftMonth(month, -1);
export const nextMonth = (month: YearMonth): YearMonth => shiftMonth(month, 1);
export const yearOf = (month: YearMonth): number => partsOf(firstDay(month)).year;

export interface PayTotals {
  people: number;
  gross: Money;
  insurance: Money;
  tax: Money;
  martyrs: Money;
  advance: Money;
  net: Money;
  employerInsurance: Money;
  employerCost: Money;
}

export const emptyTotals: PayTotals = {
  people: 0, gross: 0, insurance: 0, tax: 0, martyrs: 0, advance: 0, net: 0, employerInsurance: 0, employerCost: 0,
}; // prettier-ignore

type Summable = Pick<Payslip, Exclude<keyof PayTotals, 'people'>>;

export const totalsOf = (payslips: Iterable<Summable>): PayTotals => {
  const totals = { ...emptyTotals };
  for (const slip of payslips) {
    totals.people += 1;
    totals.gross += slip.gross;
    totals.insurance += slip.insurance;
    totals.tax += slip.tax;
    totals.martyrs += slip.martyrs;
    totals.advance += slip.advance;
    totals.net += slip.net;
    totals.employerInsurance += slip.employerInsurance;
    totals.employerCost += slip.employerCost;
  }
  return totals;
};
