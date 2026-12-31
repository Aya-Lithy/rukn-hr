import type { YearMonth } from '../date';
import { rulesFor } from '../law/rules';
import type { Money } from '../money';
import { freshYear } from './month';
import { calculatePayslip, MONTH_DAYS, type Payslip } from './payslip';

/**
 * An ordinary full month at a given pay: no bonus, no overtime, nobody new or leaving.
 *
 * It answers "what will I take home?" before anything is saved. The engine is only arithmetic, so this runs
 * in the browser on every key press, with the same code that later works out the real payslip.
 */
export function ordinaryMonth(
  pay: { basic: Money; allowances: Money; insuranceWage?: Money | null },
  month: YearMonth,
  hasDisability = false,
): Payslip {
  return calculatePayslip(
    {
      basic: pay.basic,
      allowances: pay.allowances,
      insuranceWage: pay.insuranceWage ?? null,
      employedDays: MONTH_DAYS,
      unpaidDays: 0,
      overtime: { dayHours: 0, nightHours: 0 },
      bonus: 0,
      advance: 0,
      hasDisability,
      yearToDate: freshYear,
    },
    rulesFor(month),
  );
}
