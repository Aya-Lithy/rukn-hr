import { lastDay, type IsoDate, type YearMonth } from '../date';
import { rulesFor, rulesFrom, type PayrollRules } from '../law/rules';
import type { Money } from '../money';
import { explainChange, visibleChange, type ChangeStep } from './change';
import {
  addToYear,
  calendarDays,
  employedDays,
  freshYear,
  inSameTaxYear,
  previousMonth,
  salaryOn,
  type Salary,
} from './month';
import { calculatePayslip, type PayInput, type Payslip } from './payslip';

/** What is special about one person's month. */
export interface MonthExtras {
  bonus: Money;
  overtimeDay: number;
  overtimeNight: number;
  advance: Money;
  unpaidDays: number;
}

export const noExtras: MonthExtras = {
  bonus: 0,
  overtimeDay: 0,
  overtimeNight: 0,
  advance: 0,
  unpaidDays: 0,
};

/** The facts that pay depends on, for one person. */
export interface PayPerson {
  employeeId: string;
  hireDate: IsoDate;
  endDate: IsoDate | null;
  hasDisability: boolean;
  salaries: readonly Salary[];
  extras: Readonly<Record<YearMonth, Partial<MonthExtras>>>;
}

export type PayAmounts = Omit<Payslip, 'lines'>;

/**
 * A month that was approved. Its amounts are history, so they are read and never worked out again. Only the
 * explanation is worked out, from the same input and the same rules.
 */
export interface LockedPay {
  rulesFrom: YearMonth;
  input: PayInput;
  amounts: PayAmounts;
}

export interface MonthPay {
  employeeId: string;
  month: YearMonth;
  rules: PayrollRules;
  input: PayInput;
  slip: Payslip;
  locked: boolean;
}

export interface MonthPayWithChange extends MonthPay {
  /** Null for someone who was not paid the month before. */
  change: { amount: Money; steps: ChangeStep[] } | null;
}

/** Works out pay for any month from the facts, using approved months as they are. */
export class PayrollBook {
  private readonly memo = new Map<YearMonth, MonthPay | null>();

  constructor(
    private readonly person: PayPerson,
    private readonly locked: ReadonlyMap<YearMonth, LockedPay>,
    /** The first month this company ran in Rukn. Earlier months are not known, so tax starts here. */
    private readonly firstMonth: YearMonth,
    /** Every month before this one is approved. Who was not paid in it then is not paid in it later. */
    private readonly openMonth: YearMonth = firstMonth,
  ) {}

  /** Null when the person does not work that month, or was not on its payroll when it was approved. */
  pay(month: YearMonth): MonthPay | null {
    const known = this.memo.get(month);
    if (known !== undefined) return known;
    const result = this.workOut(month);
    this.memo.set(month, result);
    return result;
  }

  withChange(month: YearMonth): MonthPayWithChange | null {
    const now = this.pay(month);
    if (!now) return null;
    const before = month > this.firstMonth ? this.pay(previousMonth(month)) : null;
    if (!before) return { ...now, change: null };
    return {
      ...now,
      change: { amount: now.slip.net - before.slip.net, steps: visibleChange(explainChange(before, now)) },
    };
  }

  private workOut(month: YearMonth): MonthPay | null {
    const { employeeId } = this.person;
    const approved = this.locked.get(month);
    if (approved) {
      const rules = rulesFrom(approved.rulesFrom);
      return {
        employeeId,
        month,
        rules,
        input: approved.input,
        slip: { ...calculatePayslip(approved.input, rules), ...approved.amounts },
        locked: true,
      };
    }

    if (month < this.openMonth) return null;

    const days = employedDays(month, this.person.hireDate, this.person.endDate);
    const salary = salaryOn(this.person.salaries, lastDay(month));
    if (days === 0 || !salary) return null;
    const extras = { ...noExtras, ...this.person.extras[month] };
    // Someone who is away without pay for all 28 days of February is away for the whole month, not for 28 of 30.
    const wasAwayAllMonth =
      extras.unpaidDays >= calendarDays(month, this.person.hireDate, this.person.endDate);
    const input: PayInput = {
      basic: salary.basic,
      allowances: salary.allowances,
      insuranceWage: salary.insuranceWage,
      employedDays: days,
      unpaidDays: wasAwayAllMonth ? days : extras.unpaidDays,
      overtime: { dayHours: extras.overtimeDay, nightHours: extras.overtimeNight },
      bonus: extras.bonus,
      advance: extras.advance,
      hasDisability: this.person.hasDisability,
      yearToDate: this.yearBefore(month),
    };
    const rules = rulesFor(month);
    return { employeeId, month, rules, input, slip: calculatePayslip(input, rules), locked: false };
  }

  private yearBefore(month: YearMonth): PayInput['yearToDate'] {
    let previous = previousMonth(month);
    // A month without pay does not wipe out the tax that was paid before it.
    while (previous >= this.firstMonth && inSameTaxYear(previous, month)) {
      const pay = this.pay(previous);
      if (pay) {
        return addToYear(pay.input.yearToDate, {
          taxable: pay.slip.taxable,
          tax: pay.slip.tax,
          days: pay.input.employedDays,
        });
      }
      previous = previousMonth(previous);
    }
    return freshYear;
  }
}
