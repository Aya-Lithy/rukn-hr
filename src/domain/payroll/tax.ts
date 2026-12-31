import type { PayrollRules } from '../law/rules';
import { percentOf, sum, type BasisPoints, type Money } from '../money';

export interface TaxSlice {
  from: Money;
  to: Money;
  rate: BasisPoints;
  tax: Money;
}

/**
 * The tax on a full year of taxable income, band by band.
 *
 * High incomes lose the cheap bands. For example, above 600,000 a year there is no 0% band any more, and
 * the first 55,000 is taxed at 10%.
 */
export function yearlyTax(income: Money, rules: PayrollRules['tax']): { slices: TaxSlice[]; tax: Money } {
  if (income <= 0) return { slices: [], tax: 0 };
  const firstBand = rules.withdrawal.findLast((step) => income > step.over)?.firstBand ?? 0;

  const slices: TaxSlice[] = [];
  let from = 0;
  for (const band of rules.bands.slice(firstBand)) {
    const to = Math.min(income, band.upTo);
    slices.push({ from, to, rate: band.rate, tax: percentOf(to - from, band.rate) });
    if (income <= band.upTo) break;
    from = band.upTo;
  }
  return { slices, tax: sum(slices.map((slice) => slice.tax)) };
}
